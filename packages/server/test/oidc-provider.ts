/** Kleiner OpenID-Anbieter für Tests: Discovery, Schlüssel und Token-Endpunkt mit PKCE-Prüfung. */
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';

export interface Provider {
  issuer: string;
  /** Wie die Anmeldeseite: liefert den Code zu einer Weiterleitung. */
  issue: (authorize: URL, claims: Record<string, unknown>) => string;
  stop: () => Promise<void>;
}

export async function startProvider(options: { clientId: string; clientSecret: string; port?: number }): Promise<Provider> {
  const keys = await generateKeyPair('RS256');
  const foreign = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(keys.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
  const codes = new Map<string, { challenge: string; nonce: string; claims: Record<string, unknown> }>();
  let issuer = '';
  const issue: Provider['issue'] = (authorize, claims) => {
    const code = randomBytes(16).toString('hex');
    codes.set(code, { challenge: authorize.searchParams.get('code_challenge')!, nonce: authorize.searchParams.get('nonce')!, claims });
    return code;
  };
  const server = createServer((req, res) => {
    const url = new URL(req.url!, issuer);
    const json = (status: number, body: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (url.pathname === '/.well-known/openid-configuration')
      return json(200, {
        issuer, authorization_endpoint: `${issuer}authorize`, token_endpoint: `${issuer}token`, jwks_uri: `${issuer}jwks`,
        response_types_supported: ['code'], subject_types_supported: ['public'], id_token_signing_alg_values_supported: ['RS256'], code_challenge_methods_supported: ['S256'],
      });
    if (url.pathname === '/jwks') return json(200, { keys: [jwk] });
    // Anmeldeseite für Browser-Tests.
    if (url.pathname === '/authorize') {
      const hidden = [...url.searchParams].map(([k, v]) => `<input type="hidden" name="${k}" value="${v.replaceAll('"', '&quot;')}">`).join('');
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(`<!doctype html><meta charset="utf-8"><title>Testanbieter</title><link rel="icon" href="data:,"><form action="/login">${hidden}<label>Adresse beim Anbieter <input name="email"></label><button>Weiter</button></form>`);
    }
    if (url.pathname === '/login') {
      const email = url.searchParams.get('email') ?? '';
      const back = new URL(url.searchParams.get('redirect_uri')!);
      back.searchParams.set('code', issue(url, { sub: email, email, email_verified: true }));
      back.searchParams.set('state', url.searchParams.get('state')!);
      res.writeHead(302, { location: back.href });
      return res.end();
    }
    if (url.pathname !== '/token') return json(404, {});
    let body = '';
    req.on('data', (c: Buffer) => { body += c.toString(); });
    req.on('end', () => {
      void (async () => {
        const form = new URLSearchParams(body);
        const grant = codes.get(form.get('code') ?? '');
        codes.delete(form.get('code') ?? '');
        const challenge = createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url');
        if (form.get('client_id') !== options.clientId || form.get('client_secret') !== options.clientSecret) return json(401, { error: 'invalid_client' });
        if (!grant || grant.challenge !== challenge) return json(400, { error: 'invalid_grant' });
        const { wrongKey, ...claims } = grant.claims;
        const now = Math.floor(Date.now() / 1000);
        const idToken = await new SignJWT({ iss: issuer, aud: options.clientId, iat: now, exp: now + 300, nonce: grant.nonce, ...claims })
          .setProtectedHeader({ alg: 'RS256', kid: 'k1' }).sign(wrongKey ? foreign.privateKey : keys.privateKey);
        json(200, { access_token: randomBytes(16).toString('hex'), token_type: 'bearer', expires_in: 300, id_token: idToken });
      })();
    });
  });
  await new Promise<void>((resolve) => server.listen(options.port ?? 0, '127.0.0.1', resolve));
  issuer = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
  return { issuer, issue, stop: () => new Promise((resolve) => { server.closeAllConnections(); server.close(() => resolve()); }) };
}
