import fs from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { addCabinet, expect, team, test, tree, showTab } from './helpers';
import { at, canvas, click, elements, openPage, place, wire } from './editor';

type Open = Parameters<typeof team>[0];
const BR = /color: (rgb\(139, 69, 19\)|#8b4513)/;
const BLACK = /color: (rgb\(0, 0, 0\)|#000000)/;
const GREEN = /color: (rgb\(0, 170, 0\)|#00aa00)/;

const props = (page: Page) => page.getByRole('region', { name: 'Eigenschaften' });
const checks = (page: Page) => page.getByRole('region', { name: 'Prüfungen' });
const colors = (page: Page) => page.getByRole('dialog').getByRole('region', { name: 'Farben' });
const row = (page: Page, code: string) => colors(page).getByRole('row', { name: code, exact: true });
const codes = (page: Page) => colors(page).getByLabel('Kürzel', { exact: true }).evaluateAll((all) => all.map((i) => (i as HTMLInputElement).value));
const openData = async (page: Page) => {
  await page.getByRole('button', { name: 'Projektdaten' }).click();
  await expect(colors(page)).toBeVisible();
};
const close = (page: Page) => page.getByRole('dialog').getByRole('button', { name: 'Schliessen', exact: true }).click();
const fill = async (field: Locator, value: string) => { await field.fill(value); await field.press('Enter'); };
const selected = (page: Page) => canvas(page).locator('[data-kind="connection"].selected');
const shownOption = (select: Locator) => select.locator('option:checked');

/** Schiene L1, Leitung auf einen Schutzschalter und dahinter eine weitere auf einen zweiten. */
async function plan(open: Open, roles: string[]) {
  const t = await team(open, roles);
  const { page } = t.admin;
  await addCabinet(page);
  const node = tree(page).locator('.node.locations').first();
  await node.hover();
  await node.getByRole('button', { name: '+ Seite' }).click();
  await expect(canvas(page)).toBeVisible();
  await canvas(page).click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('s');
  await page.getByRole('complementary', { name: 'Schienensätze' }).getByRole('button', { name: '3L+N', exact: true }).click();
  await click(page, 100, 60);
  await expect(elements(page, 'rail')).toHaveCount(4);
  await page.keyboard.press('Escape');
  await place(page, 'Leitungsschutzschalter 1', 200, 150);
  await place(page, 'Leitungsschutzschalter 1', 200, 220);
  await wire(page, [200, 60], [200, 142.5]);
  await wire(page, [200, 157.5], [200, 212.5]);
  await expect(elements(page, 'connection')).toHaveCount(2);
  return t;
}
/** Die Leitung hinter dem ersten Schutzschalter: Sie erbt die Farbe von L1. */
async function selectLower(page: Page) {
  await click(page, 200, 185);
  await expect(selected(page)).toHaveCount(1);
  await showTab(page, 'Eigenschaften');
  await expect(props(page).getByRole('heading', { name: 'Verbindung' })).toBeVisible();
}
/** Klickt auf die Mitte des ersten Stücks einer Linie. */
async function clickLine(page: Page, element: Locator) {
  const [a, b] = (await element.locator('polyline.hit').first().getAttribute('points'))!.split(' ').map((p) => p.split(',').map((v) => Number(v) / 100)) as [[number, number], [number, number]];
  const p = await at(page, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  await page.mouse.click(p.x, p.y);
}

test('Farbtabelle: Vorlage, Vererbung, sofort bei allen, Wahl an der Leitung, Leser gesperrt', async ({ open }) => {
  const { admin: { page: a }, members: [editor, reader] } = await plan(open, ['editor', 'reader']);
  const e = editor!.page, r = reader!.page;
  await openData(a);
  await expect(colors(a).getByRole('row')).toHaveCount(13);
  expect(await codes(a)).toEqual(['BR', 'SW', 'GR', 'HBL', 'GNGE', 'RT', 'DBL', 'WS-DBL', 'WS-RT', 'OR', 'WS', 'VI']);
  await expect(row(a, 'BR').getByLabel('Farbe', { exact: true })).toHaveValue('#8b4513');
  await expect(row(a, 'BR').getByLabel('Nutzung')).toHaveValue('L1');
  await expect(row(a, 'GNGE').getByLabel('Zweite Farbe')).toHaveValue('#f2d500');
  await expect(colors(a).getByText('Die Angaben zur Nutzung sind gegen keine Norm geprüft.')).toBeVisible();
  await expect(colors(a).getByLabel('Farbkürzel anzeigen')).toBeChecked();
  await close(a);

  // Die Leitung hinter dem Schutzschalter erbt Farbe und Kürzel.
  await openPage(e);
  const lower = elements(e, 'connection').filter({ hasText: 'BR' });
  await expect(lower).toHaveCount(2);
  await expect(lower.last().locator('.colored').first()).toHaveAttribute('style', BR);

  // Ändern wirkt sofort beim zweiten Benutzer.
  await openData(a);
  await row(a, 'BR').getByLabel('Farbe', { exact: true }).fill('#00AA00');
  await fill(row(a, 'BR').getByLabel('Kürzel', { exact: true }), 'BX');
  await expect(elements(e, 'connection').filter({ hasText: 'BX' })).toHaveCount(2);
  await expect(elements(e, 'connection').first().locator('.colored').first()).toHaveAttribute('style', GREEN);
  await fill(row(a, 'BX').getByLabel('Nutzung'), 'Aussenleiter 1');

  // Kürzel ausblenden gilt für alle.
  await colors(a).getByLabel('Farbkürzel anzeigen').uncheck();
  await expect(elements(e, 'connection').filter({ hasText: 'BX' })).toHaveCount(0);
  await colors(a).getByLabel('Farbkürzel anzeigen').check();
  await expect(elements(e, 'connection').filter({ hasText: 'BX' })).toHaveCount(2);
  await close(a);

  // Abweichend wählen und zurück.
  await selectLower(e);
  const select = props(e).getByLabel('Linienfarbe', { exact: true });
  await expect(select).toHaveValue('');
  await expect(select.locator('option')).toHaveText(['keine', 'BX – Aussenleiter 1', 'SW – L2, Laststromkreise', 'GR – L3', 'HBL – N', 'GNGE – PE', /^RT/, /^DBL/, /^WS-DBL/, /^WS-RT/, /^OR/, 'WS – frei', 'VI – frei']);
  await expect(props(e).locator('input[type=color]')).toHaveCount(0);
  await select.selectOption({ label: 'SW – L2, Laststromkreise' });
  await expect(selected(e)).toContainText('SW');
  await expect(elements(e, 'connection').filter({ hasText: 'BX' })).toHaveCount(1);
  await expect(elements(a, 'connection').filter({ hasText: 'SW' })).toHaveCount(1);
  await select.selectOption({ label: 'keine' });
  await expect(elements(e, 'connection').filter({ hasText: 'BX' })).toHaveCount(2);

  // Leser: alles gesperrt.
  await openPage(r);
  await selectLower(r);
  await expect(props(r).getByLabel('Linienfarbe', { exact: true })).toBeDisabled();
  await click(r, 100, 60);
  await expect(props(r).getByLabel('Farbe', { exact: true })).toBeDisabled();
  await openData(r);
  const locked = row(r, 'BX');
  await expect(locked.getByLabel('Kürzel', { exact: true })).not.toBeEditable();
  await expect(locked.getByLabel('Nutzung')).not.toBeEditable();
  await expect(locked.getByLabel('Farbe', { exact: true })).toBeDisabled();
  await expect(locked.getByLabel('Zweite Farbe')).toBeDisabled();
  for (const name of ['Nach oben', 'Nach unten', 'Löschen']) await expect(locked.getByRole('button', { name })).toBeDisabled();
  await expect(colors(r).getByLabel('Farbkürzel anzeigen')).toBeDisabled();
  await expect(colors(r).getByRole('button', { name: 'Standardtabelle übernehmen' })).toBeDisabled();
  await expect(colors(r).getByRole('button', { name: 'Farbe anlegen' })).toHaveCount(0);
  await expect(colors(r).getByRole('textbox', { name: 'Neues Kürzel' })).toHaveCount(0);
  expect(await colors(r).locator('input:enabled:not([readonly]), button:enabled, select:enabled').count()).toBe(0);
});

test('Farbtabelle pflegen: anlegen, verschieben, löschen; Hinweise führen zur Stelle', async ({ open }) => {
  const { admin: { page: a } } = await plan(open, []);
  await openData(a);

  // Anlegen mit Prüfung der Eingabe.
  await colors(a).getByLabel('Neues Kürzel').fill('   ');
  await colors(a).getByRole('button', { name: 'Farbe anlegen' }).click();
  await expect(colors(a).getByRole('alert')).toHaveText('Ungültige Farbe: Kürzel mit 1 bis 20 Zeichen.');
  await colors(a).getByLabel('Neues Kürzel').fill('TQ');
  await colors(a).getByLabel('Neuer Farbwert').fill('#00aa00');
  await colors(a).getByLabel('Neue Nutzung').fill('Reserve');
  await colors(a).getByRole('button', { name: 'Farbe anlegen' }).click();
  await expect(row(a, 'TQ').getByLabel('Nutzung')).toHaveValue('Reserve');
  await expect(colors(a).getByRole('alert')).toHaveCount(0);
  // Ein leeres Kürzel wird nicht übernommen.
  await fill(row(a, 'TQ').getByLabel('Kürzel', { exact: true }), '');
  await expect(row(a, 'TQ').getByLabel('Kürzel', { exact: true })).toHaveValue('TQ');

  // Zweite Farbe setzen und entfernen.
  await row(a, 'TQ').getByLabel('Zweite Farbe').fill('#f2d500');
  await row(a, 'TQ').getByRole('button', { name: 'Keine Farbe' }).click();
  await expect(row(a, 'TQ').getByRole('button', { name: 'Keine Farbe' })).toHaveCount(0);
  // Schwarz als zweite Farbe in einem Schritt: Die Auswahl zeigt ungesetzt schon Schwarz und meldet dafür keine Änderung.
  await row(a, 'TQ').getByRole('button', { name: 'Schwarz setzen' }).click();
  await expect(row(a, 'TQ').getByLabel('Zweite Farbe')).toHaveValue('#000000');
  await expect(row(a, 'TQ').getByLabel('Zweite Farbe')).not.toHaveClass(/unset/);
  await expect(row(a, 'TQ').getByRole('button', { name: 'Schwarz setzen' })).toHaveCount(0);
  await row(a, 'TQ').getByRole('button', { name: 'Keine Farbe' }).click();
  await expect(row(a, 'TQ').getByRole('button', { name: 'Schwarz setzen' })).toBeVisible();

  // Verschieben.
  await expect(row(a, 'BR').getByRole('button', { name: 'Nach oben' })).toBeDisabled();
  await expect(row(a, 'TQ').getByRole('button', { name: 'Nach unten' })).toBeDisabled();
  await row(a, 'TQ').getByRole('button', { name: 'Nach oben' }).click();
  await expect.poll(async () => (await codes(a)).slice(-2)).toEqual(['TQ', 'VI']);
  await row(a, 'BR').getByRole('button', { name: 'Nach unten' }).click();
  await expect.poll(async () => (await codes(a)).slice(0, 3)).toEqual(['SW', 'BR', 'GR']);
  await row(a, 'SW').getByRole('button', { name: 'Nach unten' }).click();
  await expect.poll(async () => (await codes(a)).slice(0, 3)).toEqual(['BR', 'SW', 'GR']);

  // Löschen lässt sich zurückholen; die Vorlage legt Fehlendes neu an.
  await row(a, 'TQ').getByRole('button', { name: 'Löschen' }).click();
  await expect(row(a, 'TQ')).toHaveCount(0);
  await a.getByRole('dialog').getByRole('button', { name: 'Rückgängig' }).click();
  await expect(row(a, 'TQ')).toHaveCount(1);
  await row(a, 'VI').getByRole('button', { name: 'Löschen' }).click();
  await colors(a).getByRole('button', { name: 'Standardtabelle übernehmen' }).click();
  await expect.poll(async () => (await codes(a)).slice(-2)).toEqual(['TQ', 'VI']);

  // Doppeltes Kürzel: Der Hinweis führt zur Zeile.
  await fill(row(a, 'TQ').getByLabel('Kürzel', { exact: true }), 'VI');
  await close(a);
  await showTab(a, /^Prüfungen/);
  await checks(a).getByRole('button', { name: 'Kürzel VI ist mehrfach vergeben' }).first().click();
  await expect(colors(a)).toBeVisible();
  const marked = colors(a).locator('tr[aria-current="true"]');
  await expect(marked).toHaveCount(1);
  await expect(marked).toBeInViewport();
  await fill(marked.getByLabel('Kürzel', { exact: true }), 'PK');
  await close(a);
  await showTab(a, /^Prüfungen/);
  await expect(checks(a).getByRole('button', { name: /mehrfach vergeben/ })).toHaveCount(0);

  // Gelöschter Eintrag an der Leitung: Der Hinweis wählt die Leitung.
  await selectLower(a);
  const line = props(a).getByLabel('Linienfarbe', { exact: true });
  await line.selectOption({ label: 'PK – Reserve' });
  await openData(a);
  await row(a, 'PK').getByRole('button', { name: 'Löschen' }).click();
  await close(a);
  await canvas(a).click({ position: { x: 5, y: 5 } });
  await expect(selected(a)).toHaveCount(0);
  await showTab(a, /^Prüfungen/);
  await checks(a).getByRole('button', { name: 'Farbe ist gelöscht oder unbekannt' }).click();
  await expect(selected(a)).toHaveCount(1);
  await showTab(a, 'Eigenschaften');
  await expect(shownOption(line)).toHaveText('gelöschte Farbe');
  await line.selectOption({ label: 'keine' });
  await showTab(a, /^Prüfungen/);
  await expect(checks(a).getByRole('button', { name: 'Farbe ist gelöscht oder unbekannt' })).toHaveCount(0);

  // Gelöschter Eintrag am Potenzial: Der Hinweis führt zu dessen Eigenschaften.
  await openData(a);
  await row(a, 'BR').getByRole('button', { name: 'Löschen' }).click();
  await close(a);
  await showTab(a, /^Prüfungen/);
  await checks(a).getByRole('button', { name: 'Farbe ist gelöscht oder unbekannt' }).click();
  await expect(props(a).getByRole('heading', { name: 'Potenzial' })).toBeVisible();
  await expect(props(a).getByLabel('Potenzialname', { exact: true }).or(props(a).getByLabel('Name', { exact: true }))).toHaveValue('L1');
  const own = props(a).getByLabel('Farbe', { exact: true });
  await expect(shownOption(own)).toHaveText('gelöschte Farbe');
  await own.selectOption({ label: 'SW – L2, Laststromkreise' });
  await showTab(a, /^Prüfungen/);
  await expect(checks(a).getByRole('button', { name: 'Farbe ist gelöscht oder unbekannt' })).toHaveCount(0);
  await openPage(a);
  await expect(elements(a, 'connection').filter({ hasText: 'SW' })).toHaveCount(2);
  await expect(elements(a, 'connection').first().locator('.colored').first()).toHaveAttribute('style', BLACK);
});

test('Gleichzeitig geändertes Kürzel: nichts wird überschrieben, der Konflikt ist lösbar', async ({ open }) => {
  const { admin, members: [editor] } = await team(open, ['editor']);
  const a = admin.page, e = editor!.page;
  await openData(a);
  await openData(e);

  // Während der Eingabe von aussen geändert: Es wird gefragt.
  await row(e, 'VI').getByLabel('Kürzel', { exact: true }).fill('E1');
  const typing = colors(e).locator('tbody tr').last();
  await fill(row(a, 'VI').getByLabel('Kürzel', { exact: true }), 'A1');
  await expect(typing).toContainText('Inzwischen geändert auf «A1».');
  await typing.getByRole('button', { name: 'Verwerfen' }).click();
  await expect(row(e, 'A1')).toHaveCount(1);

  await admin.context.setOffline(true);
  await expect(a.getByTestId('status')).toContainText('Offline');
  await fill(row(a, 'A1').getByLabel('Kürzel', { exact: true }), 'AA');
  await fill(row(e, 'A1').getByLabel('Kürzel', { exact: true }), 'EE');
  await admin.context.setOffline(false);
  await expect(a.getByTestId('status')).toHaveText('Verbunden', { timeout: 20_000 });
  await close(a);
  await showTab(a, /^Prüfungen/);
  const hint = checks(a).getByRole('button', { name: /^Kürzel: gleichzeitig gesetzt/ });
  await expect(hint).toHaveCount(1);
  await hint.click();
  const marked = colors(a).locator('tr[aria-current="true"]');
  await marked.getByRole('button', { name: 'Übernehmen: EE' }).click();
  await expect(row(a, 'EE')).toHaveCount(1);
  await expect(row(e, 'EE')).toHaveCount(1);
  await expect(colors(e).getByRole('button', { name: /^Übernehmen:/ })).toHaveCount(0);
});

test('Freie Altfarben: «eigene Farbe», «keine» in einem Schritt, Vorlage für bestehende Projekte', async ({ open }) => {
  const { admin: { page } } = await team(open, []);
  await page.getByRole('button', { name: 'Zurück' }).click();
  const file = fs.readFileSync(new URL('../packages/shared/test/fixtures/v7.voltaro', import.meta.url));
  await page.locator('input[type=file]').setInputFiles({ name: 'alt.voltaro', mimeType: 'application/zip', buffer: file });
  await expect(tree(page).locator('.node.pages').first()).toBeVisible();
  await openData(page);
  await expect(colors(page).getByRole('row')).toHaveCount(0);
  await colors(page).getByRole('button', { name: 'Standardtabelle übernehmen' }).click();
  await expect(colors(page).getByRole('row')).toHaveCount(13);
  await close(page);

  // Leitung mit freier Linienfarbe.
  await openPage(page, 0);
  const red = elements(page, 'connection').filter({ has: page.locator('.colored[style*="211, 47, 47"], .colored[style*="d32f2f"]') }).first();
  const id = (await red.getAttribute('data-id'))!;
  const own = canvas(page).locator(`[data-id="${id}"]`);
  await clickLine(page, own);
  const line = props(page).getByLabel('Linienfarbe', { exact: true });
  await expect(shownOption(line)).toHaveText('eigene Farbe');
  await line.selectOption({ label: 'keine' });
  await expect(own.locator('.colored[style*="211, 47, 47"], .colored[style*="d32f2f"]')).toHaveCount(0);
  await expect(line.locator('option', { hasText: 'eigene Farbe' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(shownOption(line)).toHaveText('eigene Farbe');

  // Potenzial L1 mit freier Farbe: Eintrag wählen, dann «keine» leert beides in einem Schritt.
  await openPage(page, 3);
  await clickLine(page, elements(page, 'rail').filter({ hasText: 'L1' }).first());
  const select = props(page).getByLabel('Farbe', { exact: true });
  await expect(shownOption(select)).toHaveText('eigene Farbe');
  await select.selectOption({ label: 'SW – L2, Laststromkreise' });
  await select.selectOption({ label: 'keine' });
  await expect(select.locator('option', { hasText: 'eigene Farbe' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(shownOption(select)).toHaveText('SW – L2, Laststromkreise');
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(shownOption(select)).toHaveText('eigene Farbe');
});
