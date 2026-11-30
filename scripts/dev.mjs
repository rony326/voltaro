import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { startPg } from './local-pg.mjs';

fs.mkdirSync('.dev', { recursive: true });
const pg = await startPg('.dev/pg', 54329, true);
const env = { ...process.env, DATABASE_URL: pg.url, PUBLIC_ORIGIN: 'http://localhost:5173', COOKIE_SECURE: 'false', LOG_LEVEL: 'warn' };
fs.writeFileSync('.dev/env', Object.entries(env).filter(([k]) => ['DATABASE_URL', 'PUBLIC_ORIGIN', 'COOKIE_SECURE'].includes(k)).map(([k, v]) => `${k}=${v}`).join('\n') + '\n');
const children = [['packages/server'], ['packages/client']].map(([w]) => spawn('npm', ['run', 'dev', '-w', w], { stdio: 'inherit', env }));
console.log('Oberfläche: http://localhost:5173\nErster Admin: npm run admin -- <E-Mail> "<Anzeigename>"');
const stop = async () => { for (const c of children) c.kill('SIGTERM'); await pg.stop(); process.exit(0); };
process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());
