/**
 * Anmeldung über einen OpenID-Anbieter (Code-Fluss mit PKCE, State und Nonce). Der Anbieter bestätigt nur,
 * wer jemand ist: Konten legt ein Admin an, Rollen werden hier vergeben.
 */
import type { FastifyInstance, FastifyReply } from 'fastify';
import * as oidc from 'openid-client';
import { z } from 'zod';
import { APP } from '@voltaro/shared';
import type { AuthService } from './auth';
import type { Config } from './config';
import { audit, type Db } from './db';
import { notFound } from './errors';

const flowSchema = z.object({ state: z.string(), nonce: z.string(), verifier: z.string() });
/** Gründe, die die Anmeldeseite erklärt. Mehr erfährt der Browser nicht. */
export type SignInFailure = 'nicht-erreichbar' | 'abgelaufen' | 'fehlgeschlagen' | 'unbestaetigt' | 'kein-konto';

export function oidcRoutes(http: FastifyInstance, config: Config, db: Db, auth: AuthService, setSession: (reply: FastifyReply, token: string) => void): void {
  const settings = config.oidc;
  http.get('/api/auth/options', { config: { public: true } }, () => Promise.resolve({ oidc: settings ? { name: settings.name } : null }));

  const cookieName = `${APP.id}_oidc`;
  const cookieOptions = { httpOnly: true, secure: config.COOKIE_SECURE, sameSite: 'lax', path: '/api/oidc' } as const;
  const redirectUri = `${config.PUBLIC_ORIGIN}/api/oidc/callback`;
  const failed = (reply: FastifyReply, reason: SignInFailure) => reply.redirect(`/?anmeldung=${reason}`, 302);

  let discovered: Promise<oidc.Configuration> | undefined;
  const provider = () => {
    if (!settings) throw notFound();
    discovered ??= oidc.discovery(new URL(settings.issuer), settings.clientId, settings.clientSecret, undefined, {
      // Signaturen auch beim direkten Abruf prüfen. Ohne TLS nur auf dem eigenen Rechner, siehe config.ts.
      execute: [oidc.enableNonRepudiationChecks, ...(settings.issuer.startsWith('http:') ? [oidc.allowInsecureRequests] : [])], timeout: 10,
    }).catch((error: unknown) => { discovered = undefined; throw error; });
    return discovered;
  };

  const limit = { max: config.LOGIN_MAX_PER_IP, timeWindow: '5 minutes' };
  http.get('/api/oidc/start', { config: { public: true, rateLimit: limit } }, async (req, reply) => {
    if (!settings) throw notFound();
    let configuration: oidc.Configuration;
    try { configuration = await provider(); } catch (err) { req.log.error({ err }, 'OIDC-Anbieter nicht erreichbar'); return failed(reply, 'nicht-erreichbar'); }
    const flow = { state: oidc.randomState(), nonce: oidc.randomNonce(), verifier: oidc.randomPKCECodeVerifier() };
    const url = oidc.buildAuthorizationUrl(configuration, {
      redirect_uri: redirectUri, scope: 'openid email profile', state: flow.state, nonce: flow.nonce,
      code_challenge: await oidc.calculatePKCECodeChallenge(flow.verifier), code_challenge_method: 'S256',
    });
    // Das Merkmal bindet den Rücksprung an diesen Browser.
    reply.setCookie(cookieName, Buffer.from(JSON.stringify(flow)).toString('base64url'), { ...cookieOptions, maxAge: 600 });
    return reply.redirect(url.href, 302);
  });

  /** Bekannte Kennung, sonst einmalige Verknüpfung über die bestätigte Adresse. */
  async function account(claims: oidc.IDToken): Promise<{ userId: string } | { failure: SignInFailure }> {
    const { iss, sub } = claims;
    const linked = await db.selectFrom('users').select(['id', 'disabled_at']).where('oidc_issuer', '=', iss).where('oidc_subject', '=', sub).executeTakeFirst();
    if (linked) return linked.disabled_at ? { failure: 'kein-konto' } : { userId: linked.id };
    const email = typeof claims.email === 'string' ? claims.email.trim().toLowerCase() : '';
    if (!email || (!settings!.trustEmail && claims.email_verified !== true)) return { failure: 'unbestaetigt' };
    const claimed = await db.updateTable('users').set({ oidc_issuer: iss, oidc_subject: sub })
      .where('email', '=', email).where('disabled_at', 'is', null).where('oidc_subject', 'is', null).returning('id').executeTakeFirst();
    if (!claimed) return { failure: 'kein-konto' };
    await audit(db, claimed.id, 'oidc.linked', { issuer: iss });
    return { userId: claimed.id };
  }

  // logLevel: Die Adresse enthält den Einmalcode und gehört nicht ins Protokoll.
  http.get('/api/oidc/callback', { logLevel: 'warn', config: { public: true, rateLimit: limit } }, async (req, reply) => {
    if (!settings) throw notFound();
    const cookie = req.cookies[cookieName];
    reply.clearCookie(cookieName, cookieOptions);
    let flow: z.infer<typeof flowSchema>;
    try { flow = flowSchema.parse(JSON.parse(Buffer.from(cookie ?? '', 'base64url').toString())); } catch { return failed(reply, 'abgelaufen'); }
    let claims: oidc.IDToken | undefined;
    try {
      const configuration = await provider();
      const url = new URL(redirectUri);
      url.search = new URL(req.url, redirectUri).search;
      const tokens = await oidc.authorizationCodeGrant(configuration, url, { pkceCodeVerifier: flow.verifier, expectedState: flow.state, expectedNonce: flow.nonce, idTokenExpected: true });
      claims = tokens.claims();
      if (claims && claims.email === undefined && configuration.serverMetadata().userinfo_endpoint)
        claims = { ...(await oidc.fetchUserInfo(configuration, tokens.access_token, claims.sub)), ...claims };
    } catch (err) {
      req.log.warn({ error: err instanceof Error ? err.message : String(err) }, 'OIDC-Anmeldung fehlgeschlagen');
      return failed(reply, 'fehlgeschlagen');
    }
    if (!claims) return failed(reply, 'fehlgeschlagen');
    const result = await account(claims);
    if ('failure' in result) return failed(reply, result.failure);
    setSession(reply, await auth.startSession(result.userId));
    return reply.redirect('/', 302);
  });
}
