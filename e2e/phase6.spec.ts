import fs from 'node:fs';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { addCabinet, expect, setField, team, test, tree } from './helpers';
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

test('Legendenspalten wählen, benennen, ordnen; PDF folgt', async ({ open }) => {
  const { admin: { page } } = await sheet(open, []);
  await place(page, 'Leitungsschutzschalter 1', 100, 60);
  await page.getByRole('button', { name: 'Legenden' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Spalte hinzufügen').selectOption('busAddress');
  await dialog.getByLabel('Überschrift Verwendungszweck').fill('Raum');
  await dialog.getByLabel('Überschrift Verwendungszweck').press('Enter');
  await dialog.getByRole('button', { name: 'Entfernen Beschriftung' }).click();
  await dialog.getByRole('button', { name: 'Nach oben Verwendungszweck' }).click();
  await dialog.getByRole('button', { name: 'Nach oben Verwendungszweck' }).click();
  const table = dialog.getByRole('table', { name: 'Sicherungslegende' });
  await expect(table.locator('thead th')).toHaveText(['Raum', 'Kennzeichen', 'Typ', 'Physikalische Adresse']);
  await table.getByLabel('Verwendungszweck -1F3').fill('Küche');
  await table.getByLabel('Verwendungszweck -1F3').press('Enter');
  await table.getByLabel('Physikalische Adresse -1F3').fill('1.1.20');
  await table.getByLabel('Physikalische Adresse -1F3').press('Enter');
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('link', { name: 'PDF der Legende' }).click()]);
  const pdf = await getDocument({ data: new Uint8Array(fs.readFileSync(await download.path())), verbosity: 0 }).promise;
  const text = (await (await pdf.getPage(1)).getTextContent()).items.map((i) => ('str' in i ? i.str : ''));
  // Das letzte «Kennzeichen» ist die Spaltenüberschrift, davor steht das Schriftfeld.
  expect(text.indexOf('Raum')).toBeLessThan(text.lastIndexOf('Kennzeichen'));
  expect(text).toEqual(expect.arrayContaining(['Küche', '1.1.20']));
  // Lange Überschriften brechen in schmalen Spalten um, ohne etwas zu verlieren.
  expect(text.join(' ')).toMatch(/Physikalische( |  )+Adresse/);
  expect(text).not.toContain('Beschriftung');
});

test('KNX-Netzteil und Loxone-Gerät platzieren und verdrahten', async ({ open }) => {
  const { admin: { page } } = await sheet(open, []);
  await page.getByLabel('Bibliothek').selectOption('knx');
  await place(page, 'Spannungsversorgung', 80, 100);
  await page.getByLabel('Symbol suchen').fill('');
  await page.getByLabel('Bibliothek').selectOption('loxone');
  await place(page, 'Relay Extension', 220, 100);
  await expect(elements(page, 'placement')).toHaveCount(2);
  await expect(canvas(page).getByText('KNX Spannungsversorgung')).toBeVisible();
  await expect(canvas(page).getByText('Q14.2')).toBeVisible();
  await click(page, 220, 100);
  await expect(page.getByRole('region', { name: 'Eigenschaften' })).toContainText('Quelle: Datenblatt 100038');
  await click(page, 80, 100);
  await page.getByText('Angaben zum Betriebsmittel').click();
  await setField(page, 'Physikalische Adresse', '1.1.1');
  await setField(page, 'Linie', '1.1');
  await page.getByRole('button', { name: 'Listen' }).click();
  await expect(page.getByRole('dialog').getByRole('table', { name: 'Stückliste' })).toContainText('KNX Spannungsversorgung');
});

test('eigene Bibliothek: Symbol zeichnen, speichern, platzieren, exportieren und wieder einlesen', async ({ open }) => {
  const { admin, members: [editor, reader] } = await sheet(open, ['editor', 'reader']);
  const a = admin.page, b = editor!.page;
  await b.getByRole('button', { name: 'Bibliotheken' }).click();
  const dialog = b.getByRole('dialog');
  const name = `Werkstatt ${Date.now()}`;
  await dialog.getByLabel('Name der Bibliothek').fill(name);
  await dialog.getByRole('button', { name: 'Neue Bibliothek' }).click();
  await expect(dialog.getByRole('listitem').filter({ hasText: name })).toContainText('0 Symbole');
  await dialog.getByText('Symboleditor').click();
  await dialog.getByLabel('Symbolname').fill('Mein Heizstab');
  await dialog.getByLabel('Kennbuchstabe').fill('E');
  const area = dialog.getByTestId('symbol-canvas');
  await area.scrollIntoViewIfNeeded();
  const box = (await area.boundingBox())!;
  const scale = Math.min(box.width, box.height) / 6000;
  const point = (x: number, y: number) => ({ x: box.width / 2 + x * scale, y: box.height / 2 + y * scale });
  await dialog.getByRole('button', { name: 'Rechteck', exact: true }).click();
  await area.click({ position: point(-500, -500) });
  await area.click({ position: point(500, 500) });
  await dialog.getByRole('button', { name: 'Anschluss', exact: true }).click();
  await area.click({ position: point(0, -750) });
  await dialog.getByLabel('Richtung').selectOption('down');
  await area.click({ position: point(0, 750) });
  await expect(dialog.getByTestId('symbol-pin')).toHaveCount(2);
  await dialog.getByLabel('SVG einlesen').setInputFiles({ name: 'k.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg><script>alert(1)</script><circle cx="0" cy="0" r="3"/></svg>') });
  await expect(dialog.getByRole('status')).toContainText('script');
  await dialog.getByRole('button', { name: 'Symbol speichern' }).click();
  await expect(dialog.getByRole('status')).toContainText('Version 1');
  const [download] = await Promise.all([b.waitForEvent('download'), dialog.getByRole('listitem').filter({ hasText: name }).getByRole('link', { name: 'Exportieren' }).click()]);
  const file = fs.readFileSync(await download.path());
  await dialog.locator('input[type=file][accept*=json]').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: file });
  await expect(dialog.getByRole('listitem').filter({ hasText: name })).toHaveCount(2);
  await dialog.locator('input[type=file][accept*=json]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') });
  await expect(dialog.getByRole('alert')).toContainText('keine gültige Bibliothek');
  // Beim anderen Benutzer wählbar; platziert reist das Symbol mit dem Projekt.
  await a.getByLabel('Bibliothek').focus();
  const option = a.getByLabel('Bibliothek').locator('option', { hasText: name }).first();
  await expect(option).toBeAttached();
  await a.getByLabel('Bibliothek').selectOption((await option.getAttribute('value')));
  await a.getByRole('complementary', { name: 'Symbole' }).getByRole('button', { name: 'Mein Heizstab' }).click();
  await click(a, 150, 100);
  await a.keyboard.press('Escape');
  await a.getByLabel('Bibliothek').selectOption('basis');
  await place(a, 'Sicherung', 150, 50);
  await wire(a, [150, 57.5], [150, 92.5]);
  await dialog.getByRole('button', { name: 'Schliessen', exact: true }).click();
  await openPage(b);
  await expect(elements(b, 'connection')).toHaveCount(1);
  await expect(canvas(b).getByText('-1E4')).toBeVisible();
  await reader!.page.getByRole('button', { name: 'Bibliotheken' }).click();
  await expect(reader!.page.getByRole('dialog').getByRole('button', { name: 'Neue Bibliothek' })).toHaveCount(0);
  await expect(reader!.page.getByRole('dialog').getByRole('listitem').first().getByRole('button', { name: 'Löschen' })).toHaveCount(0);
});

test('Gerätekasten mit eigenen Anschlüssen aus der Palette', async ({ open }) => {
  const { admin: { page } } = await sheet(open, []);
  await page.getByRole('button', { name: '+ Gerätekasten' }).click();
  const form = page.getByTestId('ask');
  await form.getByLabel('Symbolname').fill('Steuergerät');
  await form.getByLabel('Anschlüsse oben, durch Komma getrennt').fill('L, N');
  await form.getByLabel('Anschlüsse unten, durch Komma getrennt').fill('Q1, Q2, Q3');
  await form.getByRole('button', { name: 'Anlegen' }).click();
  await expect(form).toHaveCount(0);
  await click(page, 150, 120);
  await page.keyboard.press('Escape');
  // Das Schnellfenster fängt das erste Escape ab, das zweite beendet das Werkzeug.
  await page.keyboard.press('Escape');
  await expect(canvas(page).getByText('Steuergerät')).toBeVisible();
  for (const pin of ['L', 'N', 'Q3']) await expect(canvas(page).locator('[data-kind="placement"]').getByText(pin, { exact: true })).toBeVisible();
});
