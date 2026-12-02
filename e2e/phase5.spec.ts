import fs from 'node:fs';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { addCabinet, expect, setField, team, test, tree } from './helpers';
import { at, canvas, click, openPage, place } from './editor';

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
async function pdfTexts(page: Parameters<typeof canvas>[0], trigger: () => Promise<void>) {
  const [download] = await Promise.all([page.waitForEvent('download'), trigger()]);
  const pdf = await getDocument({ data: new Uint8Array(fs.readFileSync(await download.path())), verbosity: 0 }).promise;
  return Promise.all(Array.from({ length: pdf.numPages }, async (_, i) => (await (await pdf.getPage(i + 1)).getTextContent()).items.map((x) => ('str' in x ? x.str : '')).join('|')));
}
/** Erzeugt im Browser ein farbiges PNG als Logo. */
const logoPng = async (page: Parameters<typeof canvas>[0]) => Buffer.from((await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 1600; c.height = 500; const g = c.getContext('2d')!; g.fillStyle = '#c00'; g.fillRect(0, 0, 1600, 500); g.fillStyle = '#fff'; g.font = '200px sans-serif'; g.fillText('LOGO', 400, 330); return c.toDataURL('image/png'); })).split(',')[1]!, 'base64');

test('Sicherungslegende: Angaben erfassen, bei allen sichtbar, als PDF', async ({ open }) => {
  const { admin, members: [editor, reader] } = await sheet(open, ['editor', 'reader']);
  const a = admin.page, b = editor!.page;
  await place(a, 'Leitungsschutzschalter 1', 100, 60);
  await place(a, 'FI/LS', 140, 60);
  await place(a, 'Schützspule', 200, 60);
  await click(a, 100, 60);
  await a.getByText('Angaben zum Betriebsmittel').click();
  await setField(a, 'Verwendungszweck', 'Steckdosen Büro');
  await setField(a, 'Typ', 'LS C16');

  await b.getByRole('button', { name: 'Legenden' }).click();
  const dialog = b.getByRole('dialog');
  const table = dialog.getByRole('table', { name: 'Sicherungslegende' });
  await expect(table.getByRole('row')).toHaveCount(3);
  await expect(table.getByLabel('Verwendungszweck -1F3')).toHaveValue('Steckdosen Büro');
  await table.getByLabel('Verwendungszweck -1F4').fill('Aussenbeleuchtung mit sehr langer Beschreibung für den Umbruch im Ausdruck');
  await table.getByLabel('Verwendungszweck -1F4').press('Enter');
  await table.getByLabel('Beschriftung -1F4').fill('F2 Garten');
  await table.getByLabel('Beschriftung -1F4').press('Enter');
  const pages = await pdfTexts(b, () => dialog.getByRole('link', { name: 'PDF der Legende' }).click());
  expect(pages).toHaveLength(1);
  for (const part of ['Sicherungslegende', '-1F3', 'LS C16', 'Steckdosen Büro', 'F2 Garten', 'Umbruch']) expect(pages[0]).toContain(part);
  expect(pages[0]).not.toContain('-1Q5');
  const [csv] = await Promise.all([b.waitForEvent('download'), dialog.getByRole('button', { name: 'CSV exportieren' }).click()]);
  expect(fs.readFileSync(await csv.path(), 'utf8')).toContain("'-1F4;F2 Garten");
  // Eigene Legende für Schütze mit Seitenangabe.
  await dialog.getByLabel('Name der Legende', { exact: true }).fill('Schützlegende');
  await dialog.getByRole('button', { name: 'Neue Legende' }).click();
  await dialog.getByLabel('Schütze und Relais').check();
  await dialog.getByLabel('Schutzorgane').uncheck();
  await dialog.getByLabel('Spalte hinzufügen').selectOption('pageRef');
  await expect(dialog.getByRole('table', { name: 'Schützlegende' })).toContainText('-1Q5');
  await expect(dialog.getByRole('table', { name: 'Schützlegende' })).toContainText('1.5');
  const r = reader!.page;
  await r.getByRole('button', { name: 'Legenden' }).click();
  await expect(r.getByRole('dialog').getByLabel('Verwendungszweck -1F3')).toHaveJSProperty('readOnly', true);
  await expect(r.getByRole('dialog').getByRole('button', { name: 'Neue Legende' })).toHaveCount(0);
});

test('Kenndaten: Vorschlag wählen, eigenen Text tippen, bei Symbolen ohne Vorschläge Freitext', async ({ open }) => {
  const { admin: { page } } = await sheet(open, []);
  await place(page, 'Leitungsschutzschalter 1', 100, 60);
  await place(page, 'Schützspule', 160, 60);
  await click(page, 100, 60);
  await page.getByText('Angaben zum Betriebsmittel').click();
  const field = page.getByRole('region', { name: 'Eigenschaften' }).getByLabel('Kenndaten', { exact: true });
  const options = page.locator(`datalist[id="${await field.getAttribute('list')}"] option`);
  await expect(options.first()).toHaveAttribute('value', 'B6');
  await expect(page.locator(`datalist[id="${await field.getAttribute('list')}"] option[value="C13"]`)).toHaveCount(1);
  await setField(page, 'Kenndaten', 'C13');
  await expect(field).toHaveValue('C13');
  await setField(page, 'Kenndaten', 'Sonderwert 7');
  await expect(field).toHaveValue('Sonderwert 7');
  // Der verwendete Wert wird beim nächsten Öffnen mit angeboten.
  await click(page, 160, 60);
  await click(page, 100, 60);
  const again = page.getByRole('region', { name: 'Eigenschaften' }).getByLabel('Kenndaten', { exact: true });
  await expect(page.locator(`datalist[id="${await again.getAttribute('list')}"] option[value="Sonderwert 7"]`)).toHaveCount(1);
  // Schützspule: Freitext ohne Dropdown.
  await click(page, 160, 60);
  await expect(page.getByRole('region', { name: 'Eigenschaften' }).getByLabel('Kenndaten', { exact: true })).not.toHaveAttribute('list', /.+/);
});

test('Rechtsklick auf Betriebsmittel: Schnellfenster mit Kennzeichen, Kenndaten, Funktion; Klemme ohne Fenster', async ({ open }) => {
  const { admin: { page } } = await sheet(open, []);
  await place(page, 'Leitungsschutzschalter 1', 100, 60);
  await place(page, 'Klemme', 160, 60);
  await place(page, 'Schützspule', 220, 60);
  const menu = page.getByRole('dialog', { name: 'Schnellfenster' });
  const right = async (x: number, y: number) => { const p = await at(page, x, y); await page.mouse.click(p.x, p.y, { button: 'right' }); };
  await right(160, 60);
  await expect(menu).toHaveCount(0);
  await right(100, 60);
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('heading')).toContainText('Leitungsschutzschalter 1-polig');
  await expect(menu.getByLabel('Kennzeichen', { exact: true })).toHaveValue('-1F3');
  const chips = menu.getByRole('group', { name: 'Kenndaten' });
  await chips.getByRole('button', { name: 'B16', exact: true }).click();
  await expect(chips.getByRole('button', { name: 'B16', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await menu.getByRole('button', { name: 'Weitere Kenndaten' }).click();
  await expect(menu.getByRole('combobox', { name: 'Kenndaten', exact: true })).toHaveValue('B16');
  // Werte ausserhalb der ersten sieben Vorschläge gehen über das freie Feld und erscheinen dann als gewählter Knopf.
  await menu.getByRole('combobox', { name: 'Kenndaten', exact: true }).fill('C13');
  await menu.getByRole('combobox', { name: 'Kenndaten', exact: true }).press('Enter');
  await expect(chips.getByRole('button', { name: 'C13', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await menu.getByLabel('Funktion', { exact: true }).fill('Beleuchtung');
  await menu.getByLabel('Funktion', { exact: true }).press('Enter');
  await expect(menu.getByLabel('Funktion', { exact: true })).toHaveValue('Beleuchtung');
  // Der Detailbereich bietet dieselben Schritte.
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Eigenschaften' }).getByRole('group', { name: 'Kenndaten in Schritten' })).toBeVisible();
  // Ein Betriebsmittel ohne Kenndaten-Vorschläge zeigt nur Kennzeichen und Funktion.
  await right(220, 60);
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('group', { name: 'Kenndaten' })).toHaveCount(0);
  await expect(menu.getByLabel('Kennzeichen', { exact: true })).toBeVisible();
  await expect(menu.getByLabel('Funktion', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  // Auch im Werkzeug «Leitung» öffnet der Rechtsklick das Fenster.
  await page.keyboard.press('w');
  await right(100, 60);
  await expect(menu).toBeVisible();
  // Klick daneben schliesst ebenfalls.
  await tree(page).click({ position: { x: 5, y: 5 } });
  await expect(menu).toHaveCount(0);
});

test('Kenndaten in Schritten: halbe Wahl gilt nicht fuer ein anderes Betriebsmittel', async ({ open }) => {
  const { admin: { page } } = await sheet(open, []);
  await place(page, 'Leitungsschutzschalter 1', 100, 60);
  await place(page, 'Leitungsschutzschalter 1', 160, 60);
  // Beide Betriebsmittel haben Angaben, damit der Bereich beim Wechsel geöffnet bleibt.
  for (const x of [160, 100]) {
    await click(page, x, 60);
    await page.getByText('Angaben zum Betriebsmittel').click();
    await setField(page, 'Typ', 'X');
  }
  const steps = page.getByRole('region', { name: 'Eigenschaften' }).getByRole('group', { name: 'Kenndaten in Schritten' });
  await steps.getByRole('button', { name: 'B', exact: true }).click();
  await expect(steps).toContainText('B …');
  await click(page, 160, 60);
  await expect(steps).not.toContainText('…');
  await expect(steps.getByRole('button', { name: 'C', exact: true })).toBeVisible();
});

test('Kenndaten am Symbol: eintippen, sichtbar unter dem Kennzeichen, ziehen, zurücksetzen, im PDF', async ({ open }) => {
  const { admin: { page } } = await sheet(open, []);
  await place(page, 'Leitungsschutzschalter 1', 100, 60);
  await click(page, 100, 60);
  await page.getByText('Angaben zum Betriebsmittel').click();
  const symbol = canvas(page).locator('[data-kind="placement"]').first();
  const tag = symbol.locator('text[data-label="tag"]'), rating = symbol.locator('text[data-label="rating"]');
  await expect(rating).toHaveCount(0);
  await setField(page, 'Kenndaten', 'C13');
  await expect(rating).toHaveText('C13');
  const [tx, ty] = [Number(await tag.getAttribute('x')), Number(await tag.getAttribute('y'))];
  expect(Number(await rating.getAttribute('x'))).toBe(tx);
  expect(Number(await rating.getAttribute('y'))).toBeGreaterThan(ty);
  expect(await pdfTexts(page, () => page.getByRole('link', { name: 'PDF der Seite' }).click())).toEqual([expect.stringContaining('C13')]);
  // Ziehen: nur die Kenndaten wandern.
  const [rx, ry] = [Number(await rating.getAttribute('x')), Number(await rating.getAttribute('y'))];
  const box = (await rating.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => Number(await rating.getAttribute('x'))).toBeGreaterThan(rx);
  expect(Number(await rating.getAttribute('y'))).toBe(ry);
  expect(Number(await tag.getAttribute('x'))).toBe(tx);
  await page.getByRole('button', { name: 'Beschriftungen zurücksetzen' }).click();
  await expect(rating).toHaveAttribute('x', String(rx));
});

test('Projektdaten, Logo, Schriftfeld, Revision und vollständige Schrankdokumentation', async ({ open }) => {
  const { admin: { page } } = await sheet(open, []);
  await place(page, 'Sicherung', 100, 60);
  await page.getByRole('button', { name: 'Projektdaten' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Kunde', { exact: true }).fill('Muster AG');
  await dialog.getByLabel('Kunde', { exact: true }).press('Enter');
  await dialog.getByLabel('Neues Feld').fill('Standort');
  await dialog.getByRole('button', { name: 'Hinzufügen' }).click();
  await dialog.getByLabel('Standort', { exact: true }).fill('Werk 2');
  await dialog.getByLabel('Standort', { exact: true }).press('Enter');
  await dialog.locator('input[type=file]').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: await logoPng(page) });
  await expect(dialog.getByRole('img', { name: 'Logo' })).toBeVisible();
  await dialog.locator('input[type=file]').setInputFiles({ name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('kein Bild') });
  await expect(dialog.getByRole('alert')).toContainText('konnte nicht verwendet werden');
  await dialog.getByLabel('Index', { exact: true }).fill('A');
  await dialog.getByLabel('Änderung', { exact: true }).fill('Erstausgabe');
  await dialog.getByRole('button', { name: 'Revision eintragen' }).click();
  await dialog.getByText('Schriftfeld', { exact: true }).click();
  await dialog.getByLabel('Beschriftung 2', { exact: true }).fill('Anlagenprojekt');
  await dialog.getByLabel('Beschriftung 2', { exact: true }).press('Enter');
  await dialog.getByRole('button', { name: 'Schliessen', exact: true }).click();
  await expect(canvas(page).locator('.frame image')).toHaveCount(1);
  await expect(canvas(page).locator('.frame')).toContainText('Anlagenprojekt');
  await expect(canvas(page).locator('.frame')).toContainText('Muster AG');

  await page.getByRole('button', { name: 'Drucken / PDF' }).click();
  await dialog.getByLabel('Ausgewählte Schränke').check();
  const pages = await pdfTexts(page, () => dialog.getByRole('link', { name: 'PDF erstellen' }).click());
  // Deckblatt, Verzeichnis, Revisionen, Symbolverzeichnis, Stromlaufplan, Sicherungslegende, Stückliste, Farben.
  expect(pages).toHaveLength(8);
  expect(pages[3]).toContain('Symbolverzeichnis');
  expect(pages[3]).toContain('Sicherung|');
  expect(pages[4]).toContain('-1F3');
  expect(pages[5]).toContain('Sicherungslegende');
  expect(pages[0]).toContain('Werk 2');
  expect(pages[1]).toContain('Inhaltsverzeichnis');
  expect(pages[2]).toContain('Erstausgabe');
  expect(pages.at(-2)).toContain('Stückliste');
  expect(pages.at(-1)).toContain('WS-DBL');
  for (const t of pages) expect(t).toContain('Muster AG');
  await expect(dialog.getByLabel('Farben')).toBeChecked();
  await expect(dialog.getByLabel('Symbolverzeichnis')).toBeChecked();
  await dialog.getByLabel('Stückliste').uncheck();
  await dialog.getByLabel('Gesamte Anlage').check();
  const all = await pdfTexts(page, () => dialog.getByRole('link', { name: 'PDF erstellen' }).click());
  expect(all[0]).toContain('Gesamtanlage');
  expect(all.some((t) => t.includes('Stückliste|') && t.includes('Menge'))).toBe(false);
});

test('Listen zeigen Stückliste und Kabelliste mit CSV', async ({ open }) => {
  const { admin: { page } } = await sheet(open, []);
  await place(page, 'Sicherung', 100, 60);
  await page.getByRole('button', { name: 'Listen' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('table', { name: 'Stückliste' })).toContainText('-1F3');
  const [csv] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'CSV exportieren' }).click()]);
  expect(fs.readFileSync(await csv.path(), 'utf8')).toContain("Kennzeichen;Bezeichnung;Menge");
  await dialog.getByLabel('Tabelle').selectOption('cables');
  await expect(dialog.getByRole('table', { name: 'Kabelliste' })).toBeVisible();
});
