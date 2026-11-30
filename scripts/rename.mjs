// Stellt den technischen Namen um: node scripts/rename.mjs <neue-kennung> "<Anzeigename>"
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const [id, displayName] = process.argv.slice(2);
if (!id || !/^[a-z][a-z0-9-]*$/.test(id) || !displayName) {
  console.error('Aufruf: npm run rename -- <kennung> "<Anzeigename>"  (Kennung: a-z, 0-9, -)');
  process.exit(1);
}
const config = JSON.parse(fs.readFileSync('app.config.json', 'utf8'));
const tracked = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n');
const files = tracked.filter((f) => /\.(ts|tsx|json|yml|conf|sh|md|html|mjs)$|Dockerfile|\.env\.example$/.test(f) && f !== 'package-lock.json' && f !== 'app.config.json');
for (const file of files) {
  const before = fs.readFileSync(file, 'utf8');
  const after = before.replaceAll(config.scope, `@${id}`).replaceAll(config.displayName, displayName).replaceAll(config.id, id);
  if (after !== before) fs.writeFileSync(file, after);
}
fs.writeFileSync('app.config.json', JSON.stringify({ ...config, id, displayName, scope: `@${id}`, fileExtension: id }, null, 2) + '\n');
console.log('Umgestellt. Danach: rm -rf node_modules && npm install, dann npm run check && npm test');
