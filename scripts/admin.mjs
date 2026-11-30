import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
const env = { ...process.env };
for (const line of fs.readFileSync('.dev/env', 'utf8').split('\n')) { const i = line.indexOf('='); if (i > 0) env[line.slice(0, i)] = line.slice(i + 1); }
process.exit(spawnSync('npm', ['run', '-s', 'cli', '-w', 'packages/server', '--', ...(process.argv[2] === '--demo' ? ['demo'] : ['create-admin', ...process.argv.slice(2)])], { stdio: 'inherit', env }).status ?? 1);
