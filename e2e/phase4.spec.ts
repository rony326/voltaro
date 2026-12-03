import fs from 'node:fs';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { addCabinet, expect, team, test, tree, showTab } from './helpers';
import { canvas, click, elements, openPage, place, wire } from './editor';

type Open = Parameters<typeof team>[0];
async function sheet(open: Open, roles: string[]) {
  const t = await team(open, roles);
  await addCabinet(t.admin.page);
  const row = tree(t.admin.page).locator('.node.locations').first();
  await row.hover();
  await row.getByRole('button', { name: '+ Seite' }).click();
  await expect(canvas(t.admin.page)).toBeVisible();
  for (const m of t.members) await openPage(m.page);
  return t;
}
const tags = (page: Parameters<typeof canvas>[0]) => elements(page, 'placement').locator('text').filter({ hasText: /^-/ }).allTextContents().then((t) => t.sort());

test('Klemmenplan entsteht aus der Zeichnung; Umnummerieren wirkt in beide Richtungen und bei allen', async ({ open }) => {
  const { admin, members: [editor] } = await sheet(open, ['editor']);
  const a = admin.page, b = editor!.page;
  await place(a, 'Sicherung', 100, 60);
  await place(a, 'Klemme', 100, 120);
  await place(a, 'Klemme', 140, 120);
  await wire(a, [100, 67.5], [100, 117.5]);
  await expect.poll(() => tags(b)).toEqual(['-1F3', '-1X3:1', '-1X3:2']);

  await b.getByRole('button', { name: 'Klemmen', exact: true }).click();
  const dialog = b.getByRole('dialog');
  const rows = dialog.getByTestId('terminal-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('-1F3:2');
  // Im Editor umbenennen: Zeichnung folgt.
  await dialog.getByLabel('Klemme 1', { exact: true }).fill('L1');
  await dialog.getByLabel('Klemme 1', { exact: true }).press('Enter');
  await expect.poll(() => tags(a)).toContain('-1X3:L1');
  // In der Zeichnung umbenennen: Editor folgt.
  await click(a, 140, 120);
  const field = a.getByRole('region', { name: 'Eigenschaften' }).getByLabel('Klemme Nummer');
  await field.fill('7');
  await field.press('Enter');
  await expect(dialog.getByLabel('Klemme 2', { exact: true })).toHaveValue('7');
  // Sortieren, Reserve, Einfügen, Brücke.
  await dialog.getByRole('button', { name: 'Nach unten 1' }).click();
  await expect(dialog.getByLabel('Klemme 1', { exact: true })).toHaveValue('7');
  await dialog.getByRole('button', { name: 'Reserveklemme anfügen' }).click();
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(2)).toContainText('');
  await dialog.getByRole('button', { name: 'Darunter einfügen 1' }).click();
  await expect(rows).toHaveCount(4);
  await dialog.getByLabel('Auswählen 7').check();
  await dialog.getByLabel('Auswählen L1').check();
  await dialog.getByRole('button', { name: 'Brücken', exact: true }).click();
  await expect(dialog.locator('.sheet-preview circle')).toHaveCount(2);
  // Automatische neu nummerieren, von Hand gesetzte bleiben.
  await dialog.getByRole('button', { name: 'Klemmen neu nummerieren: Vorschau' }).click();
  await dialog.getByRole('region', { name: 'Vorschau' }).getByRole('button', { name: /übernehmen/ }).click();
  const numbers = () => dialog.getByTestId('terminal-row').locator('input[aria-label^="Klemme "]').evaluateAll((l) => l.map((i) => (i as HTMLInputElement).value));
  await expect.poll(async () => (await numbers()).includes('7') && (await numbers()).includes('L1')).toBe(true);
  expect(new Set(await numbers()).size).toBe(4);
  const [download] = await Promise.all([b.waitForEvent('download'), dialog.getByRole('link', { name: 'PDF Klemmenplan' }).click()]);
  const pdf = await getDocument({ data: new Uint8Array(fs.readFileSync(await download.path())), verbosity: 0 }).promise;
  const text = (await (await pdf.getPage(1)).getTextContent()).items.map((i) => ('str' in i ? i.str : ''));
  for (const part of ['Externes Ziel', 'L1', '7', '-1F3:2', 'Reserve']) expect(text).toContain(part);
});

test('Kabel anlegen, Ader belegen, Doppelbelegung wird gemeldet', async ({ open }) => {
  const { admin: { page } } = await sheet(open, []);
  await place(page, 'Sicherung', 100, 60);
  await place(page, 'Klemme', 100, 120);
  await place(page, 'Klemme', 140, 120);
  await wire(page, [100, 67.5], [100, 117.5]);
  await wire(page, [100, 52.5], [140, 117.5]);
  await page.getByRole('button', { name: 'Kabel', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Typ', { exact: true }).fill('NYY-J');
  await dialog.getByRole('button', { name: 'Neues Kabel' }).click();
  await expect(dialog.getByText('NYY-J · 3 × Ader')).toBeVisible();
  await dialog.getByRole('button', { name: 'Schliessen' }).click();
  const connections = elements(page, 'connection');
  for (const i of [0, 1]) {
    const id = await connections.nth(i).getAttribute('data-id');
    const box = (await canvas(page).locator(`[data-id="${id}"] polyline.hit`).evaluate((e) => (e as SVGPolylineElement).getAttribute('points')))!.split(' ').map((p) => p.split(',').map(Number) as [number, number]);
    // Auswahl über die Mitte des längsten Stücks.
    const longest = box.slice(1).map((p, k) => [box[k]!, p] as const).sort((x, y) => Math.hypot(y[1][0] - y[0][0], y[1][1] - y[0][1]) - Math.hypot(x[1][0] - x[0][0], x[1][1] - x[0][1]))[0]!;
    await page.keyboard.press('Escape');
    await click(page, (longest[0][0] + longest[1][0]) / 200, (longest[0][1] + longest[1][1]) / 200);
    await page.getByLabel('Kabelader').selectOption({ label: i === 0 ? '-W1/1' : '-W1/1 •' });
  }
  await showTab(page, /^Prüfungen/);
  await expect(page.getByText('Ader -W1/1 ist mehrfach belegt')).toBeVisible();
  await expect(canvas(page).getByText(/-W1\/1/).first()).toBeVisible();
  await showTab(page, 'Eigenschaften');
  await page.getByLabel('Kabelader').selectOption({ label: '-W1/2' });
  await expect(page.getByText('Ader -W1/1 ist mehrfach belegt')).toHaveCount(0);
});

test('zwei ordnen offline dieselbe Klemme zu: Doppelbelegung wird sichtbar; Leser kann nichts ändern', async ({ open }) => {
  const { admin, members: [editor, reader] } = await sheet(open, ['editor', 'reader']);
  const a = admin.page, b = editor!.page;
  for (const x of [60, 100, 140]) await place(a, 'Sicherung', x, 60);
  for (const x of [60, 100, 140]) await place(a, 'Klemme', x, 120);
  await expect(elements(b, 'placement')).toHaveCount(6);
  // Eine Leitung an Klemme 1 liegt schon vor dem Trennen: Zusammen werden es drei.
  await wire(a, [60, 67.5], [60, 117.5]);
  await expect(elements(b, 'connection')).toHaveCount(1);
  await a.waitForTimeout(500);
  await admin.context.setOffline(true);
  await expect(a.getByTestId('status')).toContainText('Offline');
  for (const [p, x] of [[a, 100], [b, 140]] as const) {
    await canvas(p).focus();
    await click(p, x, 120);
    await p.getByRole('combobox', { name: 'Klemme', exact: true }).selectOption({ label: '1' });
    await p.keyboard.press('Escape');
    await canvas(p).focus();
    await wire(p, [x, 67.5], [x, 117.5]);
  }
  await admin.context.setOffline(false);
  await expect(a.getByTestId('status')).toHaveText('Verbunden', { timeout: 20_000 });
  for (const p of [a, b]) {
    await showTab(p, /^Prüfungen/);
    await expect(p.getByText('Klemme -1X2:1 ist mehrfach belegt')).toBeVisible();
  }
  const r = reader!.page;
  await r.getByRole('button', { name: 'Klemmen', exact: true }).click();
  await expect(r.getByRole('dialog').getByTestId('terminal-row')).toHaveCount(3);
  await expect(r.getByRole('dialog').getByRole('button', { name: /anfügen|Brücken|Löschen/ })).toHaveCount(0);
  await expect(r.getByRole('dialog').getByLabel('Klemme 1', { exact: true })).toHaveJSProperty('readOnly', true);
});
