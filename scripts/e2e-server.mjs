// Startet PostgreSQL, gebauten Server und Vorschau der gebauten Oberfläche.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { freePort, startPg } from './local-pg.mjs';
import { startProvider } from '../packages/server/test/oidc-provider.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-'));
const pg = await startPg(`${dir}/pg`, await freePort(), false);
const port = await freePort();
const provider = await startProvider({ clientId: 'voltaro', clientSecret: 'nur-fuer-tests', port: 4179 });
const env = { ...process.env, DATABASE_URL: pg.url, PUBLIC_ORIGIN: 'http://localhost:4173', COOKIE_SECURE: 'false', PORT: String(port), LOG_LEVEL: 'warn', LOGIN_MAX_PER_IP: '1000', ARGON2_MEMORY_KIB: '8192', SERVER_URL: `http://127.0.0.1:${port}`, OIDC_ISSUER: provider.issuer, OIDC_CLIENT_ID: 'voltaro', OIDC_CLIENT_SECRET: 'nur-fuer-tests' };
const admin = spawnSync('node', ['packages/server/dist/cli.js', 'create-admin', 'admin@e2e.test', 'Anna Admin'], { env, input: 'sehr langes passwort\n', encoding: 'utf8' });
if (admin.status !== 0) { console.error(admin.stderr); process.exit(1); }
const children = [spawn('node', ['packages/server/dist/main.js'], { env, stdio: 'inherit' }), spawn('npx', ['vite', 'preview'], { cwd: 'packages/client', env, stdio: 'inherit' })];
const stop = async () => { for (const c of children) c.kill('SIGTERM'); await provider.stop(); await pg.stop(); fs.rmSync(dir, { recursive: true, force: true }); process.exit(0); };
process.on('SIGTERM', () => void stop());
process.on('SIGINT', () => void stop());
