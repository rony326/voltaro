import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config';
import { Client, newUser, ORIGIN, start, type Ctx } from './helpers';
import { startProvider, type Provider } from './oidc-provider';

let provider: Provider;
let ctx: Ctx;
beforeAll(async () => {
  provider = await startProvider({ clientId: 'voltaro', clientSecret: 'geheim' });
  ctx = await start(100, { OIDC_ISSUER: provider.issuer, OIDC_CLIENT_ID: 'voltaro', OIDC_CLIENT_SECRET: 'geheim', OIDC_NAME: 'authentik' });
});
afterAll(async () => { await ctx.stop(); await provider.stop(); });

const cookies = (res: Response) => res.headers.getSetCookie().map((c) => c.split(';')[0]!);
/** Ein Anmeldeversuch wie im Browser: Start, Anbieter, Rücksprung. */
async function signIn(claims: Record<string, unknown>, change: (callback: URL, cookie: string) => { cookie?: string } = () => ({})) {
  const started = await fetch(`${ctx.url}/api/oidc/start`, { redirect: 'manual' });
  expect(started.status).toBe(302);
  const authorize = new URL(started.headers.get('location')!);
  const flow = cookies(started).find((c) => c.includes('_oidc='))!;
  const code = provider.issue(authorize, claims);
  const callback = new URL(`${ctx.url}/api/oidc/callback?code=${code}&state=${authorize.searchParams.get('state')}`);
  const override = change(callback, flow);
  const res = await fetch(callback, { redirect: 'manual', headers: { cookie: override.cookie ?? flow } });
  const session = cookies(res).find((c) => c.includes('_session=') && !c.endsWith('='));
  const client = new Client(ctx);
  if (session) client.cookie = session;
  return { status: res.status, location: res.headers.get('location'), session, client, authorize };
}
let n = 0;
const account = async () => { const email = `oidc${n++}@t.ch`; await newUser(ctx, email); return email; };

describe('OIDC', () => {
  it('nennt den Anbieter und leitet mit PKCE, State und Nonce weiter', async () => {
    expect((await new Client(ctx).req('GET', '/api/auth/options')).json).toEqual({ oidc: { name: 'authentik' } });
    const { authorize } = await signIn({ sub: 'x' });
    expect(authorize.origin + '/').toBe(new URL(provider.issuer).origin + '/');
    expect(authorize.searchParams.get('code_challenge_method')).toBe('S256');
    expect(authorize.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/api/oidc/callback`);
    for (const key of ['state', 'nonce', 'code_challenge']) expect(authorize.searchParams.get(key)!.length).toBeGreaterThan(20);
  });

  it('meldet ein bestehendes Konto über die bestätigte Adresse an und danach über die Kennung', async () => {
    const email = await account();
    const first = await signIn({ sub: 'anna', email: email.toUpperCase(), email_verified: true });
    expect([first.status, first.location]).toEqual([302, '/']);
    expect((await first.client.req('GET', '/api/me')).json.user.email).toBe(email);
    const renamed = await signIn({ sub: 'anna', email: 'neu@anderswo.ch' });
    expect((await renamed.client.req('GET', '/api/me')).json.user.email).toBe(email);
    // Eine zweite Kennung übernimmt das verknüpfte Konto nicht.
    const other = await signIn({ sub: 'fremd', email, email_verified: true });
    expect([other.session, other.location]).toEqual([undefined, '/?anmeldung=kein-konto']);
  });

  it('legt keine Konten an und verlangt eine bestätigte Adresse', async () => {
    const unknown = await signIn({ sub: 'neu', email: 'niemand@t.ch', email_verified: true });
    expect([unknown.session, unknown.location]).toEqual([undefined, '/?anmeldung=kein-konto']);
    expect(await ctx.db.selectFrom('users').select('id').where('email', '=', 'niemand@t.ch').execute()).toEqual([]);
    for (const claims of [{ sub: 'u1' }, { sub: 'u2', email_verified: false }, { sub: 'u3', email_verified: 'true' }]) {
      const email = await account();
      const result = await signIn({ email, ...claims });
      expect([result.session, result.location]).toEqual([undefined, '/?anmeldung=unbestaetigt']);
    }
  });

  it('weist gesperrte Konten ab, auch verknüpfte', async () => {
    const admin = await newUser(ctx, `chef${n++}@t.ch`, true);
    const email = await account();
    const first = await signIn({ sub: 'gesperrt', email, email_verified: true });
    const id = (await first.client.req('GET', '/api/me')).json.user.id as string;
    expect((await admin.req('PATCH', `/api/users/${id}`, { disabled: true })).status).toBe(200);
    expect((await first.client.req('GET', '/api/me')).status).toBe(401);
    expect((await signIn({ sub: 'gesperrt', email, email_verified: true })).session).toBeUndefined();
  });

  it('weist falschen State, fehlendes Merkmal, falsche Nonce, fremde Signatur und fremden Empfänger ab', async () => {
    const email = await account();
    const claims = { sub: 'angriff', email, email_verified: true };
    const wrongState = await signIn(claims, (url) => { url.searchParams.set('state', 'falsch'); return {}; });
    const noCookie = await signIn(claims, () => ({ cookie: '' }));
    const garbage = await signIn(claims, () => ({ cookie: 'voltaro_oidc=abc' }));
    const wrongNonce = await signIn({ ...claims, nonce: 'falsch' });
    const wrongKey = await signIn({ ...claims, wrongKey: true });
    const wrongAudience = await signIn({ ...claims, aud: 'anderes' });
    const expired = await signIn({ ...claims, exp: Math.floor(Date.now() / 1000) - 600 });
    for (const r of [wrongState, noCookie, garbage, wrongNonce, wrongKey, wrongAudience, expired]) {
      expect(r.session).toBeUndefined();
      expect(r.location).toMatch(/^\/\?anmeldung=(fehlgeschlagen|abgelaufen)$/);
    }
    expect((await signIn(claims)).session).toBeDefined();
  });

  it('lässt Admins die Verknüpfung lösen', async () => {
    const admin = await newUser(ctx, `chef${n++}@t.ch`, true);
    const email = await account();
    const first = await signIn({ sub: 'alt', email, email_verified: true });
    const id = (await first.client.req('GET', '/api/me')).json.user.id as string;
    const listed = async () => ((await admin.req('GET', '/api/users')).json as { id: string; oidcLinked: boolean }[]).find((u) => u.id === id)!.oidcLinked;
    expect(await listed()).toBe(true);
    expect((await first.client.req('PATCH', `/api/users/${id}`, { oidcUnlink: true })).status).toBe(403);
    expect((await admin.req('PATCH', `/api/users/${id}`, { oidcUnlink: true })).status).toBe(200);
    expect(await listed()).toBe(false);
    expect((await first.client.req('GET', '/api/me')).status).toBe(401);
    expect((await signIn({ sub: 'neu-nach-loesen', email, email_verified: true })).session).toBeDefined();
  });

  it('vertraut Adressen nur auf ausdrückliche Einstellung', async () => {
    const trusting = await start(100, { OIDC_ISSUER: provider.issuer, OIDC_CLIENT_ID: 'voltaro', OIDC_CLIENT_SECRET: 'geheim', OIDC_TRUST_EMAIL: 'true' });
    const previous = ctx;
    ctx = trusting;
    try {
      await newUser(ctx, 'vertraut@t.ch');
      expect((await signIn({ sub: 'v', email: 'vertraut@t.ch' })).session).toBeDefined();
    } finally { ctx = previous; await trusting.stop(); }
  });

  it('bleibt ohne Einstellung aus und prüft die Einstellung', async () => {
    const plain = await start();
    try {
      expect((await new Client(plain).req('GET', '/api/auth/options')).json).toEqual({ oidc: null });
      expect((await new Client(plain).req('GET', '/api/oidc/start')).status).toBe(404);
    } finally { await plain.stop(); }
    const base = { DATABASE_URL: 'x', PUBLIC_ORIGIN: ORIGIN };
    expect(() => loadConfig({ ...base, OIDC_ISSUER: 'https://auth.example/o/v/' })).toThrow(/OIDC/);
    expect(() => loadConfig({ ...base, OIDC_ISSUER: 'http://auth.example/', OIDC_CLIENT_ID: 'a', OIDC_CLIENT_SECRET: 'b' })).toThrow(/https/);
    expect(loadConfig({ ...base, OIDC_ISSUER: '', OIDC_CLIENT_ID: '', OIDC_CLIENT_SECRET: '' }).oidc).toBeNull();
  });

  it('meldet einen nicht erreichbaren Anbieter, ohne die lokale Anmeldung zu stören', async () => {
    const dead = await start(100, { OIDC_ISSUER: 'http://127.0.0.1:1/', OIDC_CLIENT_ID: 'a', OIDC_CLIENT_SECRET: 'b' });
    try {
      const res = await fetch(`${dead.url}/api/oidc/start`, { redirect: 'manual' });
      expect(res.headers.get('location')).toBe('/?anmeldung=nicht-erreichbar');
      await newUser(dead, 'lokal@t.ch');
    } finally { await dead.stop(); }
  });
});
