import fs from 'node:fs';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import * as Y from 'yjs';
import * as S from '../packages/shared/src/index';
import { addCabinet, confirmAsk, expect, team, test, tree, showTab } from './helpers';
import { at, canvas, click, drag, elements, openPage, place, wire } from './editor';

type Open = Parameters<typeof team>[0];
async function sheetFor(open: Open, roles: string[]) {
  const t = await team(open, roles);
  await addCabinet(t.admin.page);
  await tree(t.admin.page).getByRole('button', { name: '+ Seite' }).click();
  await expect(canvas(t.admin.page)).toBeVisible();
  for (const m of t.members) await openPage(m.page);
  return t;
}
const tags = (page: Parameters<typeof canvas>[0]) => canvas(page).locator('[data-kind="placement"] text').filter({ hasText: /^-/ }).allTextContents();

test('zwei Personen zeichnen gemeinsam einen Motorstarter', async ({ open }) => {
  const { admin, members: [editor] } = await sheetFor(open, ['editor']);
  const a = admin.page, b = editor!.page;
  // Die Zeichenfläche passt ins Fenster, das ganze Blatt ist sichtbar.
  for (const p of [a, b]) await expect.poll(async () => { const box = (await canvas(p).boundingBox())!; return box.y + box.height <= p.viewportSize()!.height + 1 && (await at(p, 420, 297)).y <= box.y + box.height; }).toBe(true);
  await place(a, 'Leitungsschutzschalter 3', 100, 60);
  await place(a, 'Hauptkontakte', 100, 100);
  await expect(elements(b, 'placement')).toHaveCount(2);
  await place(b, 'Drehstrommotor', 100, 150);
  await place(b, 'Schützspule', 200, 100);
  await expect(elements(a, 'placement')).toHaveCount(4);
  // Pole mittig auf −5/0/+5 mm: LS unten (y+5) auf Hauptkontakte oben (y−5), Hauptkontakte unten auf den Motor (y−7,5).
  for (const dx of [-5, 0, 5]) await wire(a, [100 + dx, 65], [100 + dx, 95]);
  for (const dx of [-5, 0, 5]) await wire(b, [100 + dx, 105], [100 + dx, 142.5]);
  for (const p of [a, b]) await expect(elements(p, 'connection')).toHaveCount(6);
  await expect.poll(async () => (await tags(a)).sort()).toEqual(['-1F3', '-1M3', '-1Q3', '-1Q5']);
  await expect.poll(async () => (await tags(b)).sort()).toEqual(['-1F3', '-1M3', '-1Q3', '-1Q5']);

  // Präsenz: Cursor und Auswahl der anderen Person, Hinweis beim selben Element.
  const spot = await at(b, 200, 100);
  await b.mouse.move(spot.x, spot.y);
  await expect(canvas(a).getByTestId('cursor-editor 0')).toBeVisible();
  await click(b, 200, 100);
  await expect(canvas(a).locator('.peer-mark')).toHaveCount(1);
  await click(a, 200, 100);
  await expect(a.getByText('editor 0 bearbeitet dieses Element gerade.')).toBeVisible();

  // Undo je Benutzer: B nimmt nur die eigene letzte Verbindung zurück.
  await b.getByRole('button', { name: 'Rückgängig' }).click();
  for (const p of [a, b]) await expect(elements(p, 'connection')).toHaveCount(5);
  await a.getByRole('button', { name: 'Rückgängig' }).click();
  await a.getByRole('button', { name: 'Rückgängig' }).click();
  for (const p of [a, b]) await expect(elements(p, 'connection')).toHaveCount(3);
  await a.getByRole('button', { name: 'Wiederholen' }).click();
  for (const p of [a, b]) await expect(elements(p, 'connection')).toHaveCount(4);
});

test('Verschieben, T-Abzweig, Drehen, Kopieren, Makro und Löschen', async ({ open }) => {
  const { admin: { page } } = await sheetFor(open, []);
  await place(page, 'Sicherung', 100, 60);
  await place(page, 'Schliesser', 100, 120);
  await place(page, 'Meldeleuchte', 150, 120);
  await wire(page, [100, 65], [100, 115]);
  await wire(page, [100, 90], [150, 112.5]);
  await expect(elements(page, 'connection')).toHaveCount(3);
  await expect(canvas(page).locator('.branches circle')).toHaveCount(1);
  const points = () => elements(page, 'connection').locator('polyline:not(.hit)').evaluateAll((l) => l.map((e) => e.getAttribute('points')));
  await drag(page, [100, 120], [80, 130]);
  await expect.poll(async () => (await points()).some((p) => p!.endsWith('8000,12500'))).toBe(true);
  await click(page, 150, 120);
  await page.keyboard.press('r');
  await expect.poll(async () => (await points()).some((p) => p!.endsWith('15750,12000'))).toBe(true);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+c');
  await page.getByRole('region', { name: 'Eigenschaften' }).getByText('Makro', { exact: true }).click();
  await page.getByLabel('Name des Makros').fill('Abzweig');
  await page.getByRole('button', { name: 'Als Makro speichern' }).click();
  await page.keyboard.press('Escape');
  await canvas(page).focus();
  await page.keyboard.press('Control+v');
  await click(page, 200, 60);
  await page.keyboard.press('Escape');
  await expect(elements(page, 'placement')).toHaveCount(6);
  await expect(elements(page, 'connection')).toHaveCount(6);
  await page.getByLabel('Symbol suchen').fill('');
  await page.getByRole('button', { name: 'Abzweig', exact: true }).click();
  await click(page, 290, 60);
  await page.keyboard.press('Escape');
  await expect(elements(page, 'placement')).toHaveCount(9);
  expect(new Set(await tags(page)).size).toBe(9);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');
  await expect(canvas(page).locator('[data-id]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(elements(page, 'placement')).toHaveCount(9);
});

test('Offline auf derselben Seite, mit Neuladen: beides bleibt, doppeltes Kennzeichen wird gemeldet', async ({ open }) => {
  const { admin, members: [editor] } = await sheetFor(open, ['editor']);
  const a = admin.page, b = editor!.page;
  await place(a, 'Sicherung', 60, 60);
  await expect(elements(b, 'placement')).toHaveCount(1);
  await a.evaluate(async () => { await navigator.serviceWorker.ready; });
  await admin.context.setOffline(true);
  await expect(a.getByTestId('status')).toContainText('Offline');
  await place(a, 'Sicherung', 100, 60);
  await place(b, 'Sicherung', 104, 60);
  await a.reload();
  await openPage(a);
  await expect(elements(a, 'placement')).toHaveCount(2);
  await place(a, 'Schliesser', 100, 120);
  await wire(a, [100, 65], [100, 115]);
  await admin.context.setOffline(false);
  await expect(a.getByTestId('status')).toHaveText('Verbunden', { timeout: 20_000 });
  for (const p of [a, b]) {
    await expect(elements(p, 'placement')).toHaveCount(4);
    await expect(elements(p, 'connection')).toHaveCount(1);
    await showTab(p, /^Prüfungen/);
    await expect(p.getByText('Kennzeichen -1F3 ist mehrfach vergeben').first()).toBeVisible();
  }
});

test('Leser sieht die Zeichnung, kann aber nichts ändern', async ({ open }) => {
  const { admin, members: [reader] } = await sheetFor(open, ['reader']);
  const a = admin.page, r = reader!.page;
  await place(a, 'Sicherung', 100, 60);
  await expect(elements(r, 'placement')).toHaveCount(1);
  await expect(r.getByRole('toolbar').getByRole('button')).toHaveCount(0);
  await expect(r.getByLabel('Symbol suchen')).toHaveCount(0);
  await drag(r, [100, 60], [150, 90]);
  await click(r, 150, 90);
  await click(r, 100, 60);
  for (const key of ['r', 'Delete', 'ArrowRight', 'w']) await r.keyboard.press(key);
  await click(r, 100, 67.5);
  await click(r, 100, 100);
  await a.waitForTimeout(500);
  await expect(elements(a, 'connection')).toHaveCount(0);
  await expect(elements(a, 'placement').locator('polyline').first()).toHaveAttribute('points', /^10000,/);
});

test('Pfadanzahl je Projekt und je Schrank, PDF massgenau', async ({ open }) => {
  const { admin: { page } } = await sheetFor(open, []);
  const numbers = () => canvas(page).locator('.frame text').filter({ hasText: /^\d+$/ }).count();
  await expect.poll(numbers).toBe(10);
  await page.getByRole('button', { name: 'Einstellungen' }).click();
  await page.getByRole('dialog').getByLabel('Pfade je Blatt A3 quer').selectOption('8');
  await confirmAsk(page, 'Ändern');
  await page.getByRole('dialog').getByRole('button', { name: 'Schliessen' }).click();
  await expect.poll(numbers).toBe(8);
  await tree(page).locator('.node.locations .label').click();
  await page.getByLabel('Pfade je Blatt A3 quer').selectOption('5');
  await confirmAsk(page, 'Ändern');
  await openPage(page);
  await expect.poll(numbers).toBe(5);
  await place(page, 'Sicherung', 100, 60);
  await expect(page.getByTestId('status')).toHaveText('Verbunden');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'PDF der Seite' }).click()]);
  const pdf = await getDocument({ data: new Uint8Array(fs.readFileSync(await download.path())), verbosity: 0 }).promise;
  const first = await pdf.getPage(1);
  expect(first.view.slice(2).map((v) => Math.round((v / 72) * 25.4))).toEqual([420, 297]);
  const text = (await first.getTextContent()).items.map((i) => ('str' in i ? i.str : ''));
  expect(text).toContain('-1F2');
  expect(text.filter((t) => /^\d$/.test(t)).slice(0, 5)).toEqual(['1', '2', '3', '4', '5']);
});

test('Leistung: 500 Symbole auf einer Seite', async ({ open }) => {
  const { admin: { page } } = await team(open, []);
  const ctx: S.CommandContext = { userId: 'x', now: Date.now };
  const index = new Y.Doc(), location = new Y.Doc(), sheet = new Y.Doc();
  S.initDoc(index); S.initDoc(location); S.initDoc(sheet);
  const plant = S.createPlant(index, ctx, { tag: '=A', name: '' }).id;
  const locationId = S.createLocation(index, ctx, { plantId: plant, tag: '+S', name: '' }).id;
  const pageId = S.createPage(index, ctx, { locationId, name: 'Voll' }).id;
  const symbol = S.LIBRARY.find((s) => s.id === 'basis:schliesser')!;
  const one = S.symbolFragment(symbol);
  const fragment: S.Fragment = {
    symbols: [symbol], junctions: [], texts: [],
    placements: Array.from({ length: 500 }, (_, i) => ({ ...one.placements[0]!, ref: `p${i}`, pos: [(i % 25) * 1500, Math.floor(i / 25) * 1250] as [number, number] })),
    connections: Array.from({ length: 480 }, (_, i) => ({ a: { placement: `p${i}`, pin: '14' }, b: { placement: `p${i + 1}`, pin: '13' }, via: [], color: '', crossSection: '' })),
  };
  S.insertFragment({ indexDoc: index, locationDoc: location, pageDoc: sheet, locationId }, ctx, fragment, [3000, 3000]);
  const file = S.writeProjectFile({ index, locations: new Map([[locationId, location]]), pages: new Map([[pageId, sheet]]) }, 'Last', new Date());
  await page.getByRole('button', { name: 'Zurück' }).click();
  await page.locator('input[type=file]').setInputFiles({ name: 'last.voltaro', mimeType: 'application/zip', buffer: Buffer.from(file) });
  await expect(tree(page).locator('.node.pages')).toHaveCount(1);
  const t0 = Date.now();
  await openPage(page);
  await expect(elements(page, 'placement')).toHaveCount(500);
  const openMs = Date.now() - t0;
  const frames = async (action: () => Promise<void>) => {
    await page.evaluate(() => {
      const w = window as unknown as { frameTimes: number[]; measuring: boolean };
      w.frameTimes = []; w.measuring = true;
      let last = performance.now();
      const tick = (now: number) => { w.frameTimes.push(now - last); last = now; if (w.measuring) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    });
    await action();
    return page.evaluate(() => { const w = window as unknown as { frameTimes: number[]; measuring: boolean }; w.measuring = false; const s = w.frameTimes.slice(1).sort((a, b) => a - b); return { median: s[Math.floor(s.length / 2)]!, p95: s[Math.floor(s.length * 0.95)]! }; });
  };
  const from = await at(page, 30, 30);
  await click(page, 30, 30);
  const dragging = await frames(async () => { await page.mouse.move(from.x, from.y); await page.mouse.down(); for (let i = 1; i <= 60; i++) await page.mouse.move(from.x + i * 3, from.y + i); await page.mouse.up(); });
  const zooming = await frames(async () => { for (let i = 0; i < 30; i++) await page.mouse.wheel(0, -40); await page.waitForTimeout(100); });
  console.log(`500 Symbole: Öffnen ${openMs} ms, Ziehen ${JSON.stringify(dragging)}, Zoomen ${JSON.stringify(zooming)}`);
  // Grosszügige Grenzen für Rechner ohne GPU; die gemessenen Werte stehen in der Ausgabe.
  expect(openMs).toBeLessThan(4000);
  expect(dragging.median).toBeLessThan(70);
  expect(zooming.median).toBeLessThan(50);
});

test('Leitung mit unbekannter Farbe: Die Seite meldet sie in den Prüfungen', async ({ open }) => {
  const { admin: { page } } = await team(open, []);
  const ctx: S.CommandContext = { userId: 'x', now: Date.now };
  const index = new Y.Doc(), location = new Y.Doc(), sheet = new Y.Doc();
  S.initDoc(index); S.initDoc(location); S.initDoc(sheet);
  const plant = S.createPlant(index, ctx, { tag: '=A', name: '' }).id;
  const locationId = S.createLocation(index, ctx, { plantId: plant, tag: '+S', name: '' }).id;
  const pageId = S.createPage(index, ctx, { locationId, name: 'Farbe' }).id;
  const target = { indexDoc: index, locationDoc: location, pageDoc: sheet, locationId };
  const fuse = S.symbolFragment(S.LIBRARY.find((s) => s.id === 'basis:sicherung')!);
  const [a, b] = [5000, 12000].map((y) => S.insertFragment(target, ctx, fuse, [10000, y]).ids[0]!) as [string, string];
  S.connect(sheet, ctx, S.readSymbols(index), { type: 'pin', placement: a, pin: '2' }, { type: 'pin', placement: b, pin: '1' });
  S.setPlain(sheet, ctx, { kind: 'connections', id: [...S.readPage(sheet).connections.keys()][0]!, field: 'colorId' }, S.newId());
  const file = S.writeProjectFile({ index, locations: new Map([[locationId, location]]), pages: new Map([[pageId, sheet]]) }, 'Farbe', new Date());
  await page.getByRole('button', { name: 'Zurück' }).click();
  await page.locator('input[type=file]').setInputFiles({ name: 'farbe.voltaro', mimeType: 'application/zip', buffer: Buffer.from(file) });
  await expect(tree(page).locator('.node.pages')).toHaveCount(1);
  await openPage(page);
  const hint = page.getByRole('region', { name: 'Prüfungen' }).getByRole('button', { name: 'Farbe ist gelöscht oder unbekannt' });
  await showTab(page, /^Prüfungen/);
  await expect(hint).toHaveCount(1);
  await hint.click();
  await expect(canvas(page).locator('[data-kind="connection"].selected')).toHaveCount(1);
});
