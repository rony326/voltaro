// Misst in Chromium die Zeit von der Pfeiltaste bis zum nächsten Bild:
//   npm run build
//   npx tsx scripts/make-large.ts ohne.voltaro 2000 40 0
//   npx tsx scripts/make-large.ts mit.voltaro 2000 40 4
//   npx tsx scripts/make-large.ts farben.voltaro 2000 40 4 farben
//   node scripts/e2e-server.mjs                      # in einem zweiten Fenster, danach beenden
//   node scripts/measure-move.mjs ohne.voltaro mit.voltaro farben.voltaro
// Jede Datei wird als neues Projekt in die Testumgebung eingelesen. Drei Durchgänge (anders mit DURCHGAENGE=<n>) abwechselnd über alle Dateien,
// je 40 gemessene Verschiebungen nach 4 zum Einlaufen. Geöffnet wird die zweite Seite des Baums und das Symbol bei
// 110/145 mm gewählt; die Dateien müssen daher von make-large.ts mit 40 Symbolen je Seite stammen.
// Playwright braucht seine Systembibliotheken (siehe CLAUDE.md). Messwerte in PLAN.md, Abschnitt 12.
import fs from 'node:fs';
import { chromium } from '@playwright/test';
const base = 'http://localhost:4173';
const files = process.argv.slice(2);
if (!files.length) throw new Error('Aufruf: node scripts/measure-move.mjs <Datei> [weitere Dateien]');
const rounds = Number(process.env.DURCHGAENGE ?? 3);
const browser = await chromium.launch();
async function session() {
  const context = await browser.newContext({ locale: 'de-CH', viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByLabel('E-Mail').fill('admin@e2e.test');
  await page.getByLabel('Passwort').fill('sehr langes passwort');
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await page.getByRole('heading', { name: 'Projekte' }).waitFor();
  return { context, page };
}
const ids = [];
{
  const { context, page } = await session();
  for (const file of files) {
    const csrf = await page.evaluate(async () => (await (await fetch('/api/me')).json()).csrf);
    const t = performance.now();
    const res = await context.request.post(`${base}/api/projects/import`, { headers: { origin: base, 'x-csrf-token': csrf, 'content-type': 'application/zip' }, data: fs.readFileSync(file), timeout: 600_000 });
    if (!res.ok()) throw new Error(`${res.status()} ${await res.text()}`);
    ids.push((await res.json()).id);
    console.log(`Import ${file.split('/').pop()}: ${Math.round((performance.now() - t) / 1000)} s`);
  }
  await context.close();
}
const stats = (list) => { const s = [...list].sort((a, b) => a - b); return `Median ${s[Math.floor(s.length / 2)].toFixed(0)} ms, 95 % ${s[Math.floor(s.length * 0.95)].toFixed(0)} ms, höchstens ${s.at(-1).toFixed(0)} ms (n=${s.length})`; };
for (let round = 1; round <= rounds; round++) for (const [k, id] of ids.entries()) {
  const { context, page } = await session();
  const start = performance.now();
  await page.goto(`${base}/#/projekt/${id}`);
  await page.reload();
  await page.getByTestId('status').filter({ hasText: 'Verbunden' }).waitFor({ timeout: 600_000 });
  const tree = page.getByRole('region', { name: 'Projektbaum' });
  const nth = tree.locator('.node.pages .label').nth(1);
  await nth.waitFor({ timeout: 600_000 });
  await nth.click({ timeout: 600_000 });
  const canvas = page.getByTestId('canvas');
  await canvas.locator('[data-kind="placement"]').nth(39).waitFor({ timeout: 600_000 });
  const opened = performance.now() - start;
  await page.waitForTimeout(15_000); // Auswertung und Nachladen abklingen lassen.
  // Symbol der letzten Reihe (abgegriffen, mit durchgeschlauftem Anschluss) anklicken.
  const box = await canvas.boundingBox();
  const [vx, vy, scale] = (await canvas.locator('svg').first().getAttribute('data-view')).split(',').map(Number);
  await page.mouse.click(box.x + (11000 - vx) * scale, box.y + (14500 - vy) * scale);
  await canvas.locator('[data-kind="placement"].selected').waitFor();
  await page.waitForTimeout(1000);
  const times = [];
  for (let i = 0; i < 44; i++) {
    const dt = await page.evaluate(async (key) => {
      const svg = document.querySelector('[data-testid="canvas"]');
      const state = () => svg.querySelector('[data-kind="placement"].selected').innerHTML;
      const before = state(), t0 = performance.now();
      window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      do { await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))); if (performance.now() - t0 > 10000) throw new Error('keine Änderung'); } while (state() === before);
      return performance.now() - t0;
    }, i % 2 ? 'ArrowLeft' : 'ArrowRight');
    if (i >= 4) times.push(dt);
    await page.waitForTimeout(250);
  }
  const counts = await canvas.evaluate((c) => ['placement', 'connection', 'rail', 'junction'].map((k) => `${k} ${c.querySelectorAll(`[data-kind="${k}"]`).length}`).join(', '));
  console.log(`Durchgang ${round}, ${files[k].split('/').pop()}: Öffnen ${(opened / 1000).toFixed(1)} s; ${counts}; ${stats(times)}`);
  await context.close();
}
await browser.close();
