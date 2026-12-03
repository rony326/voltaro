import fs from 'node:fs';
import type { Page } from '@playwright/test';
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { addCabinet, expect, team, test, tree, showTab } from './helpers';
import { at, canvas, click, drag, elements, notes, openPage, place, wire } from './editor';

type Open = Parameters<typeof team>[0];
async function sheet(open: Open) {
  const t = await team(open, []);
  const { page } = t.admin;
  await addCabinet(page);
  await addPage(page);
  return page;
}
async function addPage(page: Page) {
  const row = tree(page).locator('.node.locations').first();
  await row.hover();
  await row.getByRole('button', { name: '+ Seite' }).click();
  await expect(canvas(page)).toBeVisible();
}
const chooser = (page: Page) => page.getByRole('complementary', { name: 'Schienensätze' });
/** Abgriff (Punkt) auf dieser Höhe in Millimetern. */
const tapAt = (page: Page, y: number) => canvas(page).locator(`[data-kind="junction"] circle[cy="${y * 100}"]`);

test('Schienensatz setzen, ziehen, übernehmen und mehrpolig verbinden', async ({ open }) => {
  const page = await sheet(open);

  // Satz wählen und setzen: vier Schienen ab 60 mm.
  await canvas(page).click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('s');
  await chooser(page).getByRole('button', { name: '3L+N', exact: true }).click();
  await click(page, 100, 60);
  await expect(elements(page, 'rail')).toHaveCount(4);
  await expect(elements(page, 'rail').filter({ hasText: 'L1' })).toHaveCount(1);
  await page.keyboard.press('Escape');

  await place(page, 'FI-Schutzschalter 4', 100, 150);
  await place(page, 'Leitungsschutzschalter 3', 200, 150);

  // W, 4, L1: Vorschau zeigt fehlende Pole rot, dann vier Leitungen zum FI.
  await page.keyboard.press('w');
  await page.keyboard.press('4');
  await click(page, 100, 60);
  const ls = await at(page, 195, 145);
  await page.mouse.move(ls.x, ls.y, { steps: 3 });
  await expect(canvas(page).getByTestId('pole-missing').first()).toBeVisible();
  // Der fehlende N-Pol steht in der Spalte der Vorschau (Abgriff bei 200 mm), nicht beim Klick auf L1 bei 100 mm.
  await expect(canvas(page).getByTestId('pole-missing')).toHaveAttribute('cx', String((await canvas(page).getByTestId('pole-preview').first().getAttribute('points'))!.split(',')[0]));
  // Der Hinweis zur roten Marke steht sichtbar auf der Zeichnung, nicht nur als Tooltip.
  await expect(canvas(page).getByTestId('pole-hints')).toBeVisible();
  await expect(canvas(page).getByTestId('pole-hints')).toHaveText('1 Pol hat kein Gegenstück (rot) und wird nicht gezeichnet.');
  await click(page, 95, 145);
  await expect(elements(page, 'connection')).toHaveCount(4);
  await expect(canvas(page).getByTestId('pole-hints')).toHaveCount(0);
  // Ab L2: Die Phase davor bleibt unverbunden, auch das steht da.
  await click(page, 60, 65);
  const again = await at(page, 195, 145);
  await page.mouse.move(again.x, again.y, { steps: 3 });
  await expect(canvas(page).getByTestId('pole-skipped').first()).toBeVisible();
  await expect(canvas(page).getByTestId('pole-hints').getByText('Phasen vor dem angeklickten Pol bleiben unverbunden (gestrichelt rot).')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  // Eine Leitung weicht mit einem Eintrag der Farbtabelle ab (L1 zum ersten Pol, 5 mm links der Pfadmitte).
  await click(page, 95, 100);
  const props = page.getByRole('region', { name: 'Eigenschaften' });
  await expect(props.getByRole('heading', { name: 'Verbindung' })).toBeVisible();
  const line = props.getByLabel('Linienfarbe', { exact: true });
  const shown = canvas(page).locator('[data-kind="connection"].selected .colored').first();
  await line.selectOption({ label: 'RT – Steuerspannung AC' });
  await expect(shown).toHaveAttribute('style', /color: (rgb\(211, 47, 47\)|#d32f2f)/);
  // Eine zweite Wahl gleich danach wird ebenfalls geschrieben.
  await line.selectOption({ label: 'DBL – Steuerspannung DC (+)' });
  await expect(shown).toHaveAttribute('style', /color: (rgb\(13, 47, 129\)|#0d2f81)/);
  // Ohne eigene Farbe gilt wieder die des Potenzials L1 aus der Farbtabelle (BR).
  await line.selectOption({ label: 'keine' });
  await expect(shown).toHaveAttribute('style', /color: (rgb\(139, 69, 19\)|#8b4513)/);
  await page.keyboard.press('Escape');

  // N-Schiene ziehen: Der Abgriff folgt schon in der Vorschau.
  await expect(tapAt(page, 75)).toHaveCount(1);
  const from = await at(page, 60, 75), to = await at(page, 60, 90);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await expect(tapAt(page, 90)).toHaveCount(1);
  await page.mouse.up();
  await expect(tapAt(page, 90)).toHaveCount(1);
  await expect(canvas(page).locator('[data-kind="rail"].selected')).toHaveCount(1);
  await page.keyboard.press('Control+z');
  await expect(tapAt(page, 75)).toHaveCount(1);
  for (let i = 0; i < 4; i++) await page.keyboard.press('Control+z');
  await expect(elements(page, 'connection')).toHaveCount(0);
  await expect(elements(page, 'rail')).toHaveCount(4);

  // Zweite Seite: Schienen der Vorseite übernehmen; der Verweis springt zurück.
  await addPage(page);
  await openPage(page, 1);
  await expect(elements(page, 'rail')).toHaveCount(0);
  await canvas(page).click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('s');
  await chooser(page).getByRole('button', { name: 'Schienen der Vorseite übernehmen' }).click();
  await expect(elements(page, 'rail')).toHaveCount(4);
  await expect(canvas(page).getByTestId('rail-ref')).toHaveCount(4);
  await canvas(page).getByTestId('rail-ref').first().click();
  await expect(canvas(page).locator('[data-kind="rail"].selected')).toHaveCount(1);
  await expect(elements(page, 'placement')).toHaveCount(2);

  // DALI mit geänderten Namen setzen und als eigenen Satz speichern.
  await openPage(page, 1);
  await canvas(page).click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('s');
  await chooser(page).getByRole('button', { name: 'DALI', exact: true }).click();
  await chooser(page).getByLabel('Schiene 1', { exact: true }).fill('DA+ 2');
  await chooser(page).getByLabel('Schiene 2', { exact: true }).fill('DA- 2');
  await click(page, 100, 150);
  await expect(elements(page, 'rail')).toHaveCount(6);
  await expect(elements(page, 'rail').filter({ hasText: 'DA+ 2' })).toHaveCount(1);
  await expect(elements(page, 'rail').filter({ hasText: 'DA- 2' })).toHaveCount(1);
  await chooser(page).getByLabel('Name des Schienensatzes').fill('DALI 2');
  await chooser(page).getByRole('button', { name: 'Als Satz speichern' }).click();
  await expect(chooser(page).getByRole('button', { name: 'DALI 2', exact: true })).toBeVisible();
});

test('Eigene Schienensätze umbenennen und löschen, eingebaute nicht', async ({ open }) => {
  const page = await sheet(open);
  await canvas(page).click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('s');
  const set = (name: string) => chooser(page).getByRole('button', { name, exact: true });
  const newName = chooser(page).getByLabel('Satz umbenennen in');
  const remove = chooser(page).getByRole('button', { name: 'Satz löschen' });
  await expect(set('LoxLink')).toBeVisible();
  await expect(newName).toHaveCount(0);
  await expect(remove).toHaveCount(0);
  await set('LoxLink').click();
  await expect(chooser(page).getByLabel('Schiene 1', { exact: true })).toHaveValue('LoxLink BU');
  await expect(chooser(page).getByLabel('Schiene 2', { exact: true })).toHaveValue('LoxLink WH');
  await expect(remove).toHaveCount(0);

  await chooser(page).getByLabel('Name des Schienensatzes').fill('Eigen');
  await chooser(page).getByRole('button', { name: 'Als Satz speichern' }).click();
  await expect(newName).toHaveValue('Eigen');
  await newName.fill('  ');
  await chooser(page).getByRole('button', { name: 'Satz umbenennen', exact: true }).click();
  await expect(chooser(page).getByText('Der Name des Satzes fehlt.')).toBeVisible();
  await newName.fill('Anders');
  await newName.press('Enter');
  await expect(set('Anders')).toHaveAttribute('aria-pressed', 'true');
  await expect(set('Eigen')).toHaveCount(0);
  await expect(newName).toHaveValue('Anders');

  await remove.click();
  await expect(set('Anders')).toHaveCount(0);
  await expect(remove).toHaveCount(0);
  await expect(set('3L+N')).toHaveAttribute('aria-pressed', 'true');
  const offer = page.getByTestId('undo-offer');
  await expect(offer).toContainText('«Anders» gelöscht.');
  await offer.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(set('Anders')).toBeVisible();
});

test('Fadenkreuz auch beim Schienen- und Textwerkzeug', async ({ open }) => {
  const page = await sheet(open);
  const cross = canvas(page).getByTestId('crosshair');
  const lines = cross.locator('line');
  for (const [key, x, y] of [['s', 100, 50], ['t', 150, 80]] as const) {
    await canvas(page).focus();
    await page.keyboard.press(key);
    const spot = await at(page, x + 0.9, y - 0.8);
    await page.mouse.move(spot.x, spot.y, { steps: 3 });
    await expect(cross).toBeVisible();
    await expect(lines.nth(0)).toHaveAttribute('transform', `translate(${x * 100} 0)`);
    await expect(lines.nth(1)).toHaveAttribute('transform', `translate(0 ${y * 100})`);
    await page.keyboard.press('Escape');
    await expect(cross).toHaveCount(0);
  }
});

test('Teilstück an einem Abgriff ziehen: Der Abgriff wandert auf der Schiene mit', async ({ open }) => {
  const page = await sheet(open);
  await canvas(page).click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('s');
  await chooser(page).getByRole('button', { name: 'L+N+PE', exact: true }).click();
  await click(page, 100, 60);
  await expect(elements(page, 'rail')).toHaveCount(3);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await place(page, 'Sicherung', 100, 150);
  await wire(page, [100, 60], [100, 145]);
  await expect(elements(page, 'connection')).toHaveCount(1);
  expect(await wirePoints(page)).toEqual(['100,60', '100,145']);
  const tap = canvas(page).locator('[data-kind="junction"] circle');

  const from = await at(page, 100, 100), to = await at(page, 120, 100);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  // Schon in der Vorschau.
  await expect(tap).toHaveAttribute('cx', '12000');
  await page.mouse.up();
  await expect(tap).toHaveAttribute('cx', '12000');
  await expect(tap).toHaveAttribute('cy', '6000');
  expect(await wirePoints(page)).toEqual(['120,60', '120,145', '100,145']);
  await page.keyboard.press('Control+z');
  await expect(tap).toHaveAttribute('cx', '10000');
  await expect.poll(() => wirePoints(page)).toEqual(['100,60', '100,145']);
});

test('Hinweise schlucken nur beim Auswählen Klicks, Verweise mit Ziel bleiben anklickbar', async ({ open }) => {
  const page = await sheet(open);
  await place(page, 'Schützspule', 100, 100);
  await place(page, 'Schliesser', 200, 100);
  await click(page, 200, 100);
  const device = page.getByLabel('Betriebsmittel', { exact: true });
  await device.selectOption({ label: (await device.locator('option').allTextContents()).find((o) => o.includes('Q'))! });
  await page.keyboard.press('Escape');
  await place(page, 'Abbruchstelle', 100, 180);
  await click(page, 100, 180);
  await page.getByLabel('Freitext-Verweis').fill('Halle 2');
  await page.getByLabel('Freitext-Verweis').press('Enter');
  await canvas(page).focus();
  await page.keyboard.press('Escape');
  const free = notes(page).filter({ hasText: 'Halle 2' }), mirror = notes(page).filter({ hasText: '13/14' });
  await expect(free).toHaveCount(1);
  await expect(mirror).toHaveCount(1);
  await expect(free).toHaveCSS('cursor', 'move');
  await expect(mirror).toHaveCSS('cursor', 'move');
  const centre = async () => { const box = (await free.locator('text').boundingBox())!; return [box.x + box.width / 2, box.y + box.height / 2] as const; };

  // Text: Der Klick auf den Hinweis setzt den Text.
  await page.keyboard.press('t');
  await expect(free).toHaveCSS('cursor', 'crosshair');
  await expect(mirror).toHaveCSS('cursor', 'pointer');
  await page.mouse.click(...await centre());
  await expect(elements(page, 'text')).toHaveCount(1);
  await page.keyboard.press('Control+z');
  await expect(elements(page, 'text')).toHaveCount(0);

  // Verbinden: Der Klick auf den Hinweis beginnt eine Leitung.
  await canvas(page).focus();
  await page.keyboard.press('w');
  await page.keyboard.press('1');
  const [x, y] = await centre();
  await page.mouse.click(x, y);
  await page.mouse.move(x + 80, y + 60, { steps: 3 });
  await expect(canvas(page).locator('.preview')).toHaveCount(1);
  await page.keyboard.press('Escape');

  // Der Verweis mit Sprungziel springt weiterhin.
  await mirror.click();
  await expect(elements(page, 'placement').nth(1)).toHaveClass(/selected/);
});

test('Pfeil links oder rechts verschiebt keine Schiene senkrecht', async ({ open }) => {
  const page = await sheet(open);
  // A4 hoch hat die Zeichenfläche von A3 hoch (420 mm): die Schienen liegen weit unten.
  await openPage(page);
  await page.getByRole('region', { name: 'Eigenschaften' }).getByLabel('Format').selectOption('A4P');
  await canvas(page).click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('s');
  await chooser(page).getByRole('button', { name: 'L+N+PE', exact: true }).click();
  await click(page, 100, 330);
  await expect(elements(page, 'rail')).toHaveCount(3);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  // Auf dem kleineren Format liegen die Schienen unter der Zeichenfläche.
  await openPage(page);
  await page.getByRole('region', { name: 'Eigenschaften' }).getByLabel('Format').selectOption('A3L');
  const heights = () => elements(page, 'rail').locator('polyline.hit').evaluateAll((lines) => lines.map((l) => l.getAttribute('points')!.split(' ')[0]!.split(',')[1]!).sort());
  const before = ['33000', '33500', '34000'];
  await expect.poll(heights).toEqual(before);
  await canvas(page).focus();
  await page.keyboard.press('Control+a');
  await expect(canvas(page).locator('[data-kind="rail"].selected')).toHaveCount(3);
  for (const key of ['ArrowLeft', 'ArrowRight']) await page.keyboard.press(key);
  expect(await heights()).toEqual(before);
  await page.keyboard.press('ArrowDown');
  expect(await heights()).toEqual(before);
  await page.keyboard.press('ArrowUp');
  await expect.poll(heights).toEqual(['32750', '33250', '33750']);
});

test('Schiene auswählen, Eigenschaften ändern und Prüfhinweis anspringen', async ({ open }) => {
  const page = await sheet(open);
  await canvas(page).click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('s');
  await chooser(page).getByRole('button', { name: 'L+N+PE', exact: true }).click();
  await click(page, 100, 60);
  await expect(elements(page, 'rail')).toHaveCount(3);
  await expect(canvas(page).locator('[data-kind="rail"].selected')).toHaveCount(3);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  await click(page, 60, 60);
  const props = page.getByRole('region', { name: 'Eigenschaften' });
  await expect(props.getByRole('heading', { name: 'Schiene' })).toBeVisible();
  await props.getByLabel('Linienart').selectOption('dash');
  await expect(canvas(page).locator('[data-kind="rail"].selected polyline[stroke-dasharray]')).toHaveCount(1);
  await props.getByLabel('Farbe', { exact: true }).selectOption({ label: 'RT – Steuerspannung AC' });
  await expect(canvas(page).locator('[data-kind="rail"].selected .colored').first()).toHaveAttribute('style', /color: (rgb\(211, 47, 47\)|#d32f2f)/);
  await props.getByLabel('Farbe', { exact: true }).selectOption({ label: 'VI – frei' });
  await expect(canvas(page).locator('[data-kind="rail"].selected .colored').first()).toHaveAttribute('style', /color: (rgb\(123, 31, 162\)|#7b1fa2)/);

  // Pfeiltasten verschieben nur bis an den Rand der Zeichenfläche (oben 20 mm).
  await canvas(page).focus();
  for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowUp');
  await expect(canvas(page).locator('[data-kind="rail"].selected polyline.hit')).toHaveAttribute('points', '3500,2000 39500,2000');

  // Endgriff ziehen kürzt die Schiene.
  const handle = canvas(page).getByTestId('rail-end').last();
  await expect(handle).toHaveCount(1);
  const box = (await handle.boundingBox())!;
  const target = await at(page, 300, 20);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x, target.y, { steps: 6 });
  await page.mouse.up();
  await expect(canvas(page).locator('[data-kind="rail"].selected polyline.hit')).toHaveAttribute('points', /30000,2000$/);

  // Eine zweite Schiene auf gleicher Höhe überlappt: Der Hinweis wählt die Schiene aus.
  await page.keyboard.press('s');
  await chooser(page).getByRole('button', { name: 'L+N+PE', exact: true }).click();
  await click(page, 100, 60);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(canvas(page).locator('[data-kind="rail"].selected')).toHaveCount(0);
  const checks = page.getByRole('region', { name: 'Prüfungen' });
  await showTab(page, /^Prüfungen/);
  await checks.getByRole('button', { name: /überlappt/ }).first().click();
  await expect(canvas(page).locator('[data-kind="rail"].selected')).toHaveCount(1);
});

test('Verweisformat und Zeilen in den Einstellungen, Zeilen auch je Schrank', async ({ open }) => {
  const page = await sheet(open);
  await canvas(page).click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('s');
  await click(page, 100, 60);
  await expect(elements(page, 'rail')).toHaveCount(4);
  await addPage(page);
  await openPage(page, 1);
  await canvas(page).click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('s');
  await chooser(page).getByRole('button', { name: 'Schienen der Vorseite übernehmen' }).click();
  await expect(canvas(page).getByTestId('rail-ref').first()).toHaveText(/^\d+\.\d+$/);
  const letter = (text: string) => canvas(page).locator('.frame text').filter({ hasText: new RegExp(`^${text}$`) });
  await expect(letter('F')).toHaveCount(1);

  await page.getByRole('button', { name: 'Einstellungen' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Verweisformat').selectOption('/');
  await dialog.getByLabel('Zeilen je Blatt A3 quer').selectOption('0');
  await dialog.getByRole('button', { name: 'Schliessen' }).click();
  await expect(canvas(page).getByTestId('rail-ref').first()).toHaveText(/^\d+\/\d+$/);
  await expect(letter('A')).toHaveCount(0);

  await tree(page).locator('.node.locations .label').first().click();
  await page.getByRole('region', { name: 'Eigenschaften' }).getByLabel('Zeilen je Blatt A3 quer').selectOption('4');
  await openPage(page, 1);
  await expect(letter('D')).toHaveCount(1);
  await expect(letter('E')).toHaveCount(0);
});

test('Ohne Ziffer gilt die Polzahl der Geräte: LS 3-polig zu Hauptkontakten gibt drei Leitungen', async ({ open }) => {
  const page = await sheet(open);
  await place(page, 'Leitungsschutzschalter 3', 100, 60);
  await place(page, 'Hauptkontakte', 100, 100);
  await page.keyboard.press('w');
  await expect(page.getByTestId('wire-hint')).toContainText('wie Gerät');
  await click(page, 95, 65);
  const target = await at(page, 95, 95);
  await page.mouse.move(target.x, target.y, { steps: 3 });
  await expect(canvas(page).getByTestId('pole-preview')).toHaveCount(3);
  await expect(page.getByTestId('wire-hint')).toContainText('(3)');
  await click(page, 95, 95);
  await expect(elements(page, 'connection')).toHaveCount(3);
});

/** Weg der Leitung am Bildschirm in Millimetern. */
const wirePoints = async (page: Page) => (await elements(page, 'connection').locator('polyline.hit').getAttribute('points'))!.split(' ').map((p) => p.split(',').map((v) => Number(v) / 100).join(','));

test('Teilstück ziehen, Klick wählt nur aus, Fadenkreuz am Bildschirm und nicht im PDF', async ({ open }) => {
  const t = await team(open, ['reader']);
  const { page } = t.admin;
  await addCabinet(page);
  await addPage(page);
  const cross = canvas(page).getByTestId('crosshair');
  const lines = cross.locator('line');

  // Platzieren: Das Fadenkreuz folgt dem Zeiger, gerastet auf 2,5 mm.
  await page.getByLabel('Symbol suchen').fill('Sicherung');
  await page.getByLabel('Symbol suchen').press('Enter');
  const spot = await at(page, 100.9, 49.2);
  await page.mouse.move(spot.x, spot.y, { steps: 3 });
  await expect(cross).toBeVisible();
  await expect(lines.nth(0)).toHaveAttribute('transform', 'translate(10000 0)');
  await expect(lines.nth(1)).toHaveAttribute('transform', 'translate(0 5000)');
  await page.keyboard.press('Escape');
  await expect(cross).toHaveCount(0);

  await place(page, 'Leitungsschutzschalter 1', 100, 50);
  await place(page, 'Schliesser', 150, 150);
  await page.keyboard.press('w');
  await page.keyboard.press('1');
  await click(page, 100, 55);
  await expect(cross).toBeVisible();
  await click(page, 150, 145);
  await page.keyboard.press('Escape');
  await expect(elements(page, 'connection')).toHaveCount(1);
  const auto = ['100,55', '100,100', '150,100', '150,145'];
  expect(await wirePoints(page)).toEqual(auto);

  // Klick ohne Ziehen, auch mit leichtem Zittern: nur ausgewählt.
  const props = page.getByRole('region', { name: 'Eigenschaften' });
  const middle = await at(page, 125, 100);
  await page.mouse.move(middle.x, middle.y);
  await page.mouse.down();
  await page.mouse.move(middle.x + 1, middle.y + 3);
  await expect(cross).toHaveCount(0);
  await page.mouse.up();
  await expect(canvas(page).locator('[data-kind="connection"].selected')).toHaveCount(1);
  expect(await wirePoints(page)).toEqual(auto);
  await expect(props.getByRole('button', { name: 'Verlauf zurücksetzen' })).toHaveCount(0);

  // Mittleres Teilstück ziehen: Vorschau mit Fadenkreuz, nur die Höhe ändert sich.
  const to = await at(page, 140, 120);
  await page.mouse.move(middle.x, middle.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await expect(cross).toBeVisible();
  await expect(lines.nth(0)).toHaveAttribute('transform', 'translate(14000 0)');
  expect(await wirePoints(page)).toEqual(['100,55', '100,120', '150,120', '150,145']);
  await page.mouse.up();
  await expect(cross).toHaveCount(0);
  expect(await wirePoints(page)).toEqual(['100,55', '100,120', '150,120', '150,145']);

  // Erstes Teilstück: neue Ecke am Anschluss.
  await drag(page, [100, 80], [80, 80]);
  expect(await wirePoints(page)).toEqual(['100,55', '80,55', '80,120', '150,120', '150,145']);
  await page.keyboard.press('Control+z');
  await expect.poll(() => wirePoints(page)).toEqual(['100,55', '100,120', '150,120', '150,145']);

  await props.getByRole('button', { name: 'Verlauf zurücksetzen' }).click();
  await expect.poll(() => wirePoints(page)).toEqual(auto);
  await page.keyboard.press('Control+z');
  await expect.poll(() => wirePoints(page)).toEqual(['100,55', '100,120', '150,120', '150,145']);

  // PDF, während das Fadenkreuz am Bildschirm steht: keine Linie über das ganze Blatt.
  await page.keyboard.press('Escape');
  await page.keyboard.press('w');
  const where = await at(page, 200, 200);
  await page.mouse.move(where.x, where.y, { steps: 3 });
  await expect(cross).toBeVisible();
  await expect(page.getByTestId('status')).toHaveText('Verbunden');
  const response = await page.request.get((await page.getByRole('link', { name: 'PDF der Seite' }).getAttribute('href'))!);
  const boxes = await pathBoxes(new Uint8Array(await response.body()));
  // Die Leitung selbst steht im PDF, in Blattkoordinaten (1/100 mm).
  expect(boxes).toContainEqual([10000, 5500, 15000, 14500]);
  expect(boxes.filter(([x1, y1, x2, y2]) => (x2! - x1! < 1 && y2! - y1! >= 29000) || (y2! - y1! < 1 && x2! - x1! >= 41000))).toEqual([]);

  // Ohne Schreibrecht wählt Ziehen nur aus.
  const other = t.members[0]!.page;
  await openPage(other);
  await expect.poll(() => wirePoints(other)).toEqual(['100,55', '100,120', '150,120', '150,145']);
  const grab = await at(other, 125, 120), aim = await at(other, 125, 170);
  await other.mouse.move(grab.x, grab.y);
  await other.mouse.down();
  await other.mouse.move(aim.x, aim.y, { steps: 6 });
  await expect(canvas(other).getByTestId('crosshair')).toHaveCount(0);
  expect(await wirePoints(other)).toEqual(['100,55', '100,120', '150,120', '150,145']);
  await other.mouse.up();
  await expect(canvas(other).locator('[data-kind="connection"].selected')).toHaveCount(1);
});

test('Zweite Leitung am Anschluss läuft schräg ohne Punkt, umschaltbar auf «Punkt»', async ({ open }) => {
  const page = await sheet(open);
  await place(page, 'Sicherung', 100, 50);
  await place(page, 'Sicherung', 125, 120);
  await place(page, 'Sicherung', 75, 120);
  await wire(page, [100, 55], [125, 115]);
  await wire(page, [100, 55], [75, 115]);
  await expect(elements(page, 'connection')).toHaveCount(2);
  const points = () => elements(page, 'connection').locator('polyline.hit').evaluateAll((lines) => lines.map((l) => l.getAttribute('points')!));
  const dots = canvas(page).locator('g.branches circle');
  const looped = '10000,5500 9750,5750 9750,8500 7500,8500 7500,11500';
  await expect.poll(points).toContain(looped);
  await expect(dots).toHaveCount(0);

  // Auf dem versetzten Teilstück angeklickt, ist die durchgeschlaufte Leitung gewählt.
  await click(page, 97.5, 70);
  const props = page.getByRole('region', { name: 'Eigenschaften' });
  const join = props.getByLabel('Am Anschluss');
  await expect(join).toHaveValue('');
  await join.selectOption({ label: 'Punkt' });
  await expect(dots).toHaveCount(1);
  expect(await points()).not.toContain(looped);
  await page.keyboard.press('Control+z');
  await expect(dots).toHaveCount(0);
  await expect.poll(points).toContain(looped);
});

/** Mitten der Symbolflächen in Millimetern; bei der symmetrischen Sicherung ist das der Einfügepunkt. */
const centres = (page: Page) => elements(page, 'placement').locator('rect.hit').evaluateAll((rects) => rects.map((r) => {
  const n = (a: string) => Number(r.getAttribute(a));
  return [(n('x') + n('width') / 2) / 100, (n('y') + n('height') / 2) / 100].join(',');
}).sort());

test('Zeile und Spalte mittig: Platzieren, Verschieben und gemerkter Schalter', async ({ open }) => {
  const page = await sheet(open);
  const row = page.getByRole('button', { name: 'Zeile mittig' }), column = page.getByRole('button', { name: 'Spalte mittig' });
  await expect(row).toHaveAttribute('aria-pressed', 'false');
  await expect(column).toHaveAttribute('aria-pressed', 'false');
  await row.click();
  await expect(row).toHaveAttribute('aria-pressed', 'true');

  // Zwei Klicks in Zeile B auf verschiedener Höhe: gleiche Höhe, waagrecht wie bisher.
  await place(page, 'Sicherung', 60, 65);
  await place(page, 'Sicherung', 140, 90);
  await expect.poll(() => centres(page)).toEqual(['140,77.5', '60,77.5']);

  // Beide Schalter: Vorschau und Fadenkreuz stehen schon auf dem Einfügepunkt.
  await column.click();
  await page.getByLabel('Symbol suchen').fill('Sicherung');
  await page.getByLabel('Symbol suchen').press('Enter');
  const spot = await at(page, 215, 150);
  await page.mouse.move(spot.x, spot.y, { steps: 3 });
  const lines = canvas(page).getByTestId('crosshair').locator('line');
  await expect(lines.nth(0)).toHaveAttribute('transform', 'translate(23500 0)');
  await expect(lines.nth(1)).toHaveAttribute('transform', 'translate(0 16250)');
  await click(page, 215, 150);
  await page.keyboard.press('Escape');
  // Das Schnellfenster fängt das erste Escape ab, das zweite beendet das Werkzeug.
  await page.keyboard.press('Escape');
  await expect.poll(() => centres(page)).toEqual(['140,77.5', '235,162.5', '60,77.5']);

  // Ein Klick, auch mit leichtem Zittern, verschiebt nichts.
  const still = await at(page, 60, 77.5);
  await page.mouse.move(still.x, still.y);
  await page.mouse.down();
  await page.mouse.move(still.x + 2, still.y + 2);
  await page.mouse.up();
  await expect(canvas(page).locator('[data-kind="placement"].selected')).toHaveCount(1);
  expect(await centres(page)).toEqual(['140,77.5', '235,162.5', '60,77.5']);

  // Zwei Symbole verschieben, neben der Mitte angefasst: Das gegriffene rastet ein, das andere wandert gleich weit.
  await click(page, 140, 77.5, { modifiers: ['Shift'] });
  await drag(page, [61, 79], [101, 154]);
  await expect.poll(() => centres(page)).toEqual(['117.5,162.5', '197.5,162.5', '235,162.5']);
  await page.keyboard.press('Control+z');
  await expect.poll(() => centres(page)).toEqual(['140,77.5', '235,162.5', '60,77.5']);

  // Je Browser gemerkt; ausgeschaltet gilt wieder das Raster.
  await page.reload();
  await openPage(page);
  await expect(row).toHaveAttribute('aria-pressed', 'true');
  await expect(column).toHaveAttribute('aria-pressed', 'true');
  await row.click();
  await column.click();
  await expect(elements(page, 'placement')).toHaveCount(3);
  await drag(page, [60, 77.5], [70, 90]);
  await expect.poll(() => centres(page)).toEqual(['140,77.5', '235,162.5', '70,90']);
});

test('Spalte mittig nach Anschluss und Schienensatz mittig in der Zeile', async ({ open }) => {
  const page = await sheet(open);
  await page.getByRole('button', { name: 'Zeile mittig' }).click();
  await page.getByRole('button', { name: 'Spalte mittig' }).click();
  const lines = canvas(page).getByTestId('crosshair').locator('line');
  const path = elements(page, 'connection').locator('polyline.hit');

  // Schalter und Motor in Spalte 6 (Mitte 235 mm): beide mit ihrer Pfadmitte darin, Pol 3/4 und V1 liegen genau untereinander.
  await place(page, 'FI-Schutzschalter 4', 225, 70);
  await page.getByLabel('Symbol suchen').fill('Drehstrommotor');
  await page.getByLabel('Symbol suchen').press('Enter');
  const spot = await at(page, 245, 150);
  await page.mouse.move(spot.x, spot.y, { steps: 3 });
  // Das Fadenkreuz läuft durch die eingerastete Pfadmitte.
  await expect(lines.nth(0)).toHaveAttribute('transform', 'translate(23500 0)');
  await expect(lines.nth(1)).toHaveAttribute('transform', 'translate(0 16250)');
  await click(page, 245, 150);
  await expect(elements(page, 'placement')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await wire(page, [235, 82.5], [235, 155]);
  await expect(path).toHaveAttribute('points', '23500,8250 23500,15500');

  // Motor verschieben, neben der Mitte angefasst: Seine Pfadmitte (V1) rastet in Spalte 7 ein (Mitte 272,5 mm).
  await drag(page, [238, 164], [276, 164]);
  await expect(path).toHaveAttribute('points', /^23500,8250 .*27250,15500$/);
  await page.keyboard.press('Control+z');
  await expect(path).toHaveAttribute('points', '23500,8250 23500,15500');

  // Einfügen: Der kopierte Motor steht mit seiner Pfadmitte (V1) in der Spalte unter dem Zeiger.
  await click(page, 242.5, 162.5);
  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+v');
  const paste = await at(page, 130, 230);
  await page.mouse.move(paste.x, paste.y, { steps: 3 });
  await expect(lines.nth(0)).toHaveAttribute('transform', 'translate(11750 0)');
  await click(page, 130, 230);
  await page.keyboard.press('Escape');
  await expect(elements(page, 'placement')).toHaveCount(3);
  await wire(page, [117.5, 85 + 123.5], [235, 85]);
  await expect(canvas(page).locator('[data-kind="connection"] polyline.hit[points^="11750,"]')).toHaveCount(1);

  // Schienensatz mit drei Schienen mittig in Zeile C (Mitte 120 mm), schon in der Vorschau; ein Undo-Schritt.
  await canvas(page).focus();
  await page.keyboard.press('s');
  await chooser(page).getByRole('button', { name: 'L+N+PE', exact: true }).click();
  const row = await at(page, 100, 103);
  await page.mouse.move(row.x, row.y, { steps: 3 });
  const ghost = canvas(page).locator('.ghost polyline');
  await expect(lines.nth(1)).toHaveAttribute('transform', 'translate(0 11500)');
  const heights = (points: string[]) => points.map((p) => Number(p.split(' ')[0]!.split(',')[1]));
  await expect.poll(async () => heights(await ghost.evaluateAll((all) => all.map((l) => l.getAttribute('points')!)))).toEqual([11500, 12000, 12500]);
  await click(page, 100, 103);
  await expect(elements(page, 'rail')).toHaveCount(3);
  expect(heights(await elements(page, 'rail').locator('polyline.hit').evaluateAll((all) => all.map((l) => l.getAttribute('points')!)))).toEqual([11500, 12000, 12500]);
  await page.keyboard.press('Control+z');
  await expect(elements(page, 'rail')).toHaveCount(0);
});

/** Umrisse aller gezeichneten Pfade der ersten PDF-Seite, in den Koordinaten ihres Aufrufs. */
async function pathBoxes(data: Uint8Array): Promise<number[][]> {
  const pdf = await getDocument({ data, verbosity: 0 }).promise;
  const { fnArray, argsArray } = await (await pdf.getPage(1)).getOperatorList();
  return fnArray.flatMap((fn, i) => (fn === OPS.constructPath ? [Array.from(argsArray[i]![2] as ArrayLike<number>)] : []));
}

test('Beschriftungen ziehen: Kennzeichen und Verweis, Klick springt weiterhin, PDF zeigt die neue Lage', async ({ open }) => {
  const page = await sheet(open);
  await place(page, 'Schützspule', 100, 100);
  await place(page, 'Schliesser', 200, 100);
  await click(page, 200, 100);
  const device = page.getByLabel('Betriebsmittel', { exact: true });
  const coilTag = (await device.locator('option').allTextContents()).find((o) => o.includes('Q'))!;
  await device.selectOption({ label: coilTag });
  const mirror = notes(page).filter({ hasText: '13/14' });
  await expect(mirror).toHaveCount(1);
  await page.keyboard.press('Escape');
  await canvas(page).focus();
  await page.keyboard.press('Escape');

  const coil = elements(page, 'placement').first();
  const tag = coil.locator('text[data-label="tag"]');
  const tagText = (await tag.textContent())!;
  /** Lage des Kennzeichens der Spule im PDF in Millimetern. */
  const pdfTag = async () => {
    await expect(page.getByTestId('status')).toHaveText('Verbunden');
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'PDF der Seite' }).click()]);
    const pdf = await getDocument({ data: new Uint8Array(fs.readFileSync(await download.path())), verbosity: 0 }).promise;
    const items = (await (await pdf.getPage(1)).getTextContent()).items.flatMap((i) => ('str' in i && i.str === tagText ? [i.transform as number[]] : []));
    // Spule und Kontakt tragen dasselbe Kennzeichen; die Spule steht links.
    expect(items).toHaveLength(2);
    items.sort((a, b) => a[4]! - b[4]!);
    return [items[0]![4]!, items[0]![5]!].map((v) => Math.round((v / 72) * 25.4 * 10) / 10);
  };
  const before = await pdfTag();

  // Kennzeichen 10 mm nach rechts ziehen: nur der Text wandert, das Symbol bleibt. Erst auswählen, damit die
  // Eigenschaften die Ansicht nicht während des Ziehens neu einpassen.
  await click(page, 100, 100);
  await expect(coil).toHaveClass(/selected/);
  // Hineinzoomen, damit ganze Bildpunkte genau genug sind.
  const view = () => canvas(page).locator('svg').first().getAttribute('data-view');
  const fitted = await view();
  const centre = await at(page, 100, 100);
  await page.mouse.move(centre.x, centre.y);
  await page.mouse.wheel(0, -1500);
  await expect.poll(view).not.toBe(fitted);
  const x0 = Number(await tag.getAttribute('x')), y0 = Number(await tag.getAttribute('y'));
  const drawing = coil.locator('polygon, polyline').first();
  const shape = await drawing.getAttribute('points');
  const box = (await tag.boundingBox())!;
  const ten = (await at(page, 10, 0)).x - (await at(page, 0, 0)).x;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + ten, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect(tag).toHaveAttribute('x', String(x0 + 1000));
  await expect(tag).toHaveAttribute('y', String(y0));
  await expect(drawing).toHaveAttribute('points', shape!);

  // Klick auf die Spiegelzeile springt zum Kontakt; Ziehen verschiebt sie, ohne zu springen.
  await mirror.click();
  await expect(elements(page, 'placement').nth(1)).toHaveClass(/selected/);
  await canvas(page).focus();
  await page.keyboard.press('Escape');
  await expect(canvas(page).locator('[data-kind="placement"].selected')).toHaveCount(0);
  const line = mirror.locator('text');
  const my = Number(await line.getAttribute('y'));
  const lineBox = (await line.boundingBox())!;
  const five = (await at(page, 0, 5)).y - (await at(page, 0, 0)).y;
  await page.mouse.move(lineBox.x + lineBox.width / 2, lineBox.y + lineBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(lineBox.x + lineBox.width / 2, lineBox.y + lineBox.height / 2 + five, { steps: 6 });
  await page.mouse.up();
  await expect(line).toHaveAttribute('y', String(my + 500));
  await expect(canvas(page).locator('[data-kind="placement"].selected')).toHaveCount(0);

  const after = await pdfTag();
  expect(Math.abs(after[0]! - before[0]! - 10)).toBeLessThan(0.2);
  expect(Math.abs(after[1]! - before[1]!)).toBeLessThan(0.2);

  // Zurücksetzen in den Eigenschaften: ein Undo-Schritt.
  await click(page, 100, 100);
  await page.getByRole('region', { name: 'Eigenschaften' }).getByRole('button', { name: 'Beschriftungen zurücksetzen' }).click();
  await expect(tag).toHaveAttribute('x', String(x0));
  await expect(line).toHaveAttribute('y', String(my));
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(tag).toHaveAttribute('x', String(x0 + 1000));
  await expect(line).toHaveAttribute('y', String(my + 500));
});

test('Dritte Leitung am Anschluss: rote Marke, Text, nichts gezeichnet', async ({ open }) => {
  const page = await sheet(open);
  await place(page, 'Sicherung', 100, 50);
  for (const x of [75, 125, 175]) await place(page, 'Sicherung', x, 120);
  await wire(page, [100, 57.5], [75, 112.5]);
  await wire(page, [100, 57.5], [125, 112.5]);
  await expect(elements(page, 'connection')).toHaveCount(2);
  const mark = canvas(page).getByTestId('pin-full');
  await page.keyboard.press('w');
  await page.keyboard.press('1');

  // Als Ziel: Die begonnene Leitung bleibt am Zeiger, gezeichnet wird nichts.
  await click(page, 175, 112.5);
  await expect(mark).toHaveCount(0);
  const taken = await at(page, 100, 57.5);
  await page.mouse.move(taken.x, taken.y, { steps: 3 });
  await expect(mark).toBeVisible();
  await expect(mark.getByText('Anschluss belegt (2 Leiter)')).toBeVisible();
  await expect(mark.locator('circle')).toHaveCSS('stroke', 'rgb(200, 30, 30)');
  await click(page, 100, 57.5);
  await expect(elements(page, 'connection')).toHaveCount(2);
  await expect(canvas(page).locator('.preview')).toHaveCount(1);
  await page.keyboard.press('Escape');

  // Als Anfang: Es beginnt keine Leitung.
  await click(page, 100, 57.5);
  await expect(mark).toBeVisible();
  const free = await at(page, 175, 112.5);
  await page.mouse.move(free.x, free.y, { steps: 3 });
  await expect(mark).toHaveCount(0);
  await expect(canvas(page).locator('.preview')).toHaveCount(0);
  await click(page, 175, 112.5);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(elements(page, 'connection')).toHaveCount(2);
});

test('Mehrpolig mit vollem Pol: Marke am vollen Anschluss, die übrigen Leitungen entstehen', async ({ open }) => {
  const page = await sheet(open);
  await place(page, 'Leitungsschutzschalter 3', 100, 60);
  await place(page, 'Hauptkontakte', 100, 120);
  await place(page, 'Sicherung', 200, 120);
  await place(page, 'Sicherung', 225, 120);
  // Erster Pol (5 mm links der Pfadmitte) unten am Schalter: zweimal belegt.
  await wire(page, [95, 65], [200, 115]);
  await wire(page, [95, 65], [225, 115]);
  await page.keyboard.press('w');
  await page.keyboard.press('3');
  await click(page, 95, 65);
  const target = await at(page, 95, 115);
  await page.mouse.move(target.x, target.y, { steps: 3 });
  await expect(canvas(page).getByTestId('pin-full').getByText('Anschluss belegt (2 Leiter)')).toBeVisible();
  await expect(canvas(page).getByTestId('pole-preview')).toHaveCount(2);
  await click(page, 95, 115);
  await expect(elements(page, 'connection')).toHaveCount(4);
});

test('Abgewiesene Leitung bleibt am Zeiger, der volle Anschluss ist markiert', async ({ open }) => {
  const page = await sheet(open);
  await place(page, 'Leitungsschutzschalter 3', 100, 60);
  await place(page, 'Hauptkontakte', 100, 120);
  await place(page, 'Sicherung', 200, 120);
  await place(page, 'Sicherung', 225, 120);
  await wire(page, [95, 65], [200, 115]);
  await wire(page, [95, 65], [225, 115]);
  await expect(elements(page, 'connection')).toHaveCount(2);
  const mark = canvas(page).getByTestId('pin-full'), preview = canvas(page).locator('.preview');

  // Mehrpolig am vollen Anschluss begonnen und frei beendet.
  await page.keyboard.press('w');
  await page.keyboard.press('3');
  await click(page, 95, 65);
  const free = await at(page, 160, 180);
  await page.mouse.move(free.x, free.y, { steps: 3 });
  await page.keyboard.press('Enter');
  await expect(preview).toHaveCount(1);
  await expect(mark.getByText('Anschluss belegt (2 Leiter)')).toBeVisible();
  await expect(elements(page, 'connection')).toHaveCount(2);

  // Auf einen Pol umgeschaltet: Schon über dem Ziel ist der volle Anfang markiert, der Klick verwirft nichts.
  await page.keyboard.press('1');
  const target = await at(page, 95, 115);
  await page.mouse.move(target.x, target.y, { steps: 3 });
  await expect(mark).toHaveCount(1);
  const circle = (await mark.locator('circle').boundingBox())!, start = await at(page, 95, 65);
  expect(Math.hypot(circle.x + circle.width / 2 - start.x, circle.y + circle.height / 2 - start.y)).toBeLessThan(3);
  await click(page, 95, 115);
  await expect(preview).toHaveCount(1);
  await expect(mark).toBeVisible();
  await expect(elements(page, 'connection')).toHaveCount(2);

  // Mit drei Polen geht die begonnene Leitung wieder: die beiden freien Pole entstehen.
  await page.keyboard.press('3');
  await click(page, 95, 115);
  await expect(elements(page, 'connection')).toHaveCount(4);
});

test('Anfangsanschluss währenddessen von jemand anderem belegt: Die Leitung bleibt am Zeiger', async ({ open }) => {
  const t = await team(open, ['editor']);
  const { page } = t.admin;
  await addCabinet(page);
  await addPage(page);
  await place(page, 'Sicherung', 100, 50);
  for (const x of [75, 125, 175]) await place(page, 'Sicherung', x, 120);
  const other = t.members[0]!.page;
  await openPage(other);
  await expect(elements(other, 'placement')).toHaveCount(4);
  await page.keyboard.press('w');
  await page.keyboard.press('1');
  await click(page, 100, 57.5);
  await wire(other, [100, 57.5], [75, 112.5]);
  await wire(other, [100, 57.5], [125, 112.5]);
  await expect(elements(page, 'connection')).toHaveCount(2);
  await click(page, 175, 112.5);
  await expect(canvas(page).locator('.preview')).toHaveCount(1);
  await expect(canvas(page).getByTestId('pin-full').getByText('Anschluss belegt (2 Leiter)')).toBeVisible();
  await expect(elements(page, 'connection')).toHaveCount(2);
});

test('Gleichnamige Potenziale: Hinweis führt zum Namen und lässt sich lösen', async ({ open }) => {
  const page = await sheet(open);
  await canvas(page).click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('s');
  await chooser(page).getByRole('button', { name: 'L+N+PE', exact: true }).click();
  await click(page, 100, 60);
  await expect(elements(page, 'rail')).toHaveCount(3);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  // Ein zweites Potenzial mit dem Namen L, hier über die Tabellen erzeugt.
  await page.getByRole('button', { name: 'Tabellen' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Tabelle').selectOption('potentials');
  const second = dialog.locator('table.grid tbody input').nth(1);
  await expect(second).toHaveValue('N');
  await second.fill('L');
  await second.press('Enter');
  await dialog.getByRole('button', { name: 'Schliessen' }).click();

  const checks = page.getByRole('region', { name: 'Prüfungen' });
  const hint = checks.getByRole('button', { name: 'Potenzialname L ist mehrfach vergeben' });
  await showTab(page, /^Prüfungen/);
  await expect(hint).toHaveCount(2);
  await hint.last().click();
  const props = page.getByRole('region', { name: 'Eigenschaften' });
  await expect(props.getByRole('heading', { name: 'Potenzial' })).toBeVisible();
  const name = props.getByLabel('Name', { exact: true });
  await expect(name).toHaveValue('L');
  await name.fill('N');
  await name.press('Enter');
  await expect(hint).toHaveCount(0);
});
