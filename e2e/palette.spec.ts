import type { Page } from '@playwright/test';
import { addCabinet, expect, team, test, tree } from './helpers';
import { canvas, click, elements, openPage, place } from './editor';

type Open = Parameters<typeof team>[0];
async function sheet(open: Open) {
  const t = await team(open, []);
  const { page } = t.admin;
  await addCabinet(page);
  const row = tree(page).locator('.node.locations').first();
  await row.hover();
  await row.getByRole('button', { name: '+ Seite' }).click();
  await expect(canvas(page)).toBeVisible();
  return page;
}
const palette = (page: Page) => page.getByRole('complementary', { name: 'Symbole' });
const group = (page: Page, name: string) => palette(page).getByRole('button', { name: new RegExp(`^${name}\\s*\\d*$`) });
const symbol = (page: Page, name: string) => palette(page).getByRole('button', { name, exact: true });

test('Gruppen klappen, der Zustand bleibt nach dem Neuladen', async ({ open }) => {
  const page = await sheet(open);
  await expect(group(page, 'Schutzorgane')).toHaveAttribute('aria-expanded', 'true');
  await expect(group(page, 'Kontakte')).toHaveAttribute('aria-expanded', 'false');
  await expect(symbol(page, 'Wechsler')).toHaveCount(0);
  await group(page, 'Kontakte').click();
  await group(page, 'Schutzorgane').click();
  await expect(symbol(page, 'Wechsler')).toBeVisible();
  await expect(symbol(page, 'Sicherung')).toHaveCount(0);
  await page.reload();
  await openPage(page);
  await expect(symbol(page, 'Wechsler')).toBeVisible();
  await expect(symbol(page, 'Sicherung')).toHaveCount(0);
  // Die Suche zeigt auch Treffer zugeklappter Gruppen und ändert den Zustand nicht.
  await page.getByLabel('Symbol suchen').fill('Sicherung');
  await expect(symbol(page, 'Sicherung')).toBeVisible();
  await page.getByLabel('Symbol suchen').fill('');
  await expect(symbol(page, 'Sicherung')).toHaveCount(0);
});

test('Suche und Bibliothek bleiben beim Scrollen stehen, gesucht wird in allen eingebauten Bibliotheken', async ({ open }) => {
  const page = await sheet(open);
  await page.getByLabel('Bibliothek').selectOption('loxone');
  await group(page, 'Loxone Extensions').click();
  const search = page.getByLabel('Symbol suchen');
  const before = await search.boundingBox();
  const list = palette(page).locator('.palette-list');
  await list.evaluate((e) => { e.scrollTop = e.scrollHeight; });
  expect(await list.evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
  expect(await search.boundingBox()).toEqual(before);
  await page.getByLabel('Bibliothek').selectOption('basis');
  await place(page, 'Relay Extension', 150, 100);
  await expect(canvas(page).getByText('Q14.2')).toBeVisible();
});

test('zuletzt verwendete Symbole stehen zuoberst, erst nach dem Setzen', async ({ open }) => {
  const page = await sheet(open);
  await expect(group(page, 'Zuletzt verwendet')).toHaveCount(0);
  await symbol(page, 'Sicherung').click();
  await page.keyboard.press('Escape');
  await expect(group(page, 'Zuletzt verwendet')).toHaveCount(0);
  await place(page, 'Schützspule', 100, 100);
  await page.getByLabel('Symbol suchen').fill('');
  await expect(group(page, 'Zuletzt verwendet')).toHaveAttribute('aria-expanded', 'true');
  await page.reload();
  await openPage(page);
  await symbol(page, 'Schützspule').click();
  await click(page, 180, 100);
  await expect(elements(page, 'placement')).toHaveCount(2);
});

test('Kacheln und Liste umschalten, der volle Name steht im Hinweis, die Wahl bleibt', async ({ open }) => {
  const page = await sheet(open);
  const name = 'Hauptkontakte 3-polig';
  const one = symbol(page, 'Schliesser'), three = symbol(page, name);
  await group(page, 'Kontakte').click();
  const top = async () => [(await one.boundingBox())!.y, (await three.boundingBox())!.y] as const;
  await expect(palette(page).getByRole('button', { name: 'Kacheln' })).toHaveAttribute('aria-pressed', 'true');
  await expect(three).toHaveAttribute('title', name);
  const [a, b] = await top();
  expect(b).toBe(a);
  // Nichts ragt seitlich über die Auswahl hinaus.
  expect(await palette(page).locator('.palette-list').evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
  await three.click();
  await click(page, 100, 100);
  await page.keyboard.press('Escape');
  await expect(elements(page, 'placement')).toHaveCount(1);
  await palette(page).getByRole('button', { name: 'Liste' }).click();
  await page.reload();
  await openPage(page);
  await expect(palette(page).getByRole('button', { name: 'Liste' })).toHaveAttribute('aria-pressed', 'true');
  const boxes = await palette(page).locator('.symbols .symbol').evaluateAll((all) => all.map((e) => e.getBoundingClientRect().top));
  expect(new Set(boxes).size).toBe(boxes.length);
});

test('Klemmenblöcke sind eine eigene Gruppe und auch aus anderen Bibliotheken zu finden', async ({ open }) => {
  const page = await sheet(open);
  await expect(group(page, 'Klemmenblöcke')).toHaveAttribute('aria-expanded', 'false');
  await page.getByLabel('Bibliothek').selectOption('knx');
  await expect(group(page, 'Klemmenblöcke')).toHaveCount(0);
  await page.getByLabel('Symbol suchen').fill('klemmenblöcke');
  await palette(page).getByRole('button', { name: /^LNPE / }).first().click();
  await click(page, 100, 100);
  await page.keyboard.press('Escape');
  await expect(elements(page, 'placement')).toHaveCount(3);
});

test('Ausführung wählen: wird gemerkt, der Meldekontakt bleibt, die Suche zeigt einzelne Symbole', async ({ open }) => {
  const page = await sheet(open);
  const entry = (name: string) => palette(page).getByRole('button', { name, exact: true });
  await expect(entry('Leitungsschutzschalter')).toBeVisible();
  await expect(entry('1P: Leitungsschutzschalter 1-polig')).toHaveAttribute('aria-pressed', 'true');
  await entry('3×1P: Sicherungsgruppe 3 × LS 1-polig').click();
  await click(page, 100, 100);
  await page.keyboard.press('Escape');
  await expect(elements(page, 'placement')).toHaveCount(1);
  // Ein Kennzeichen für alle drei LS.
  await expect(elements(page, 'placement').locator('text').filter({ hasText: /^-/ })).toHaveCount(1);
  await page.reload();
  await openPage(page);
  await entry('Leitungsschutzschalter').click();
  await expect(page.getByText('Sicherungsgruppe 3 × LS 1-polig · ')).toBeVisible();
  await page.keyboard.press('Escape');
  await palette(page).getByLabel('Meldekontakt', { exact: true }).check();
  await entry('3P+N: Überspannungsableiter 3P+N mit Meldekontakt').click();
  await expect(palette(page).getByLabel('Meldekontakt', { exact: true })).toBeChecked();
  await click(page, 200, 100);
  await page.keyboard.press('Escape');
  await expect(canvas(page).getByText('14', { exact: true })).toBeVisible();
  await page.getByLabel('Symbol suchen').fill('schutzschalter 3');
  await expect(entry('Leitungsschutzschalter 3-polig mit Neutralleitertrenner')).toBeVisible();
  await expect(entry('Leitungsschutzschalter')).toHaveCount(0);
  await page.getByLabel('Symbol suchen').fill('Sicherung');
  await page.getByLabel('Symbol suchen').press('Enter');
  await expect(page.getByText('Sicherung · ')).toBeVisible();
});

test('Der Hinweis zum Werkzeug verschiebt die Zeichenfläche nicht und fängt keine Klicks ab', async ({ open }) => {
  const page = await sheet(open);
  const box = async () => { const b = (await canvas(page).boundingBox())!; return [b.y, b.height]; };
  const before = await box();
  await page.keyboard.press('w');
  await expect(page.getByTestId('wire-hint')).toBeVisible();
  expect(await box()).toEqual(before);
  const hint = (await page.getByTestId('wire-hint').boundingBox())!;
  expect(await page.evaluate(([x, y]) => Boolean(document.elementFromPoint(x!, y!)?.closest('[data-testid=canvas]')), [hint.x + hint.width / 2, hint.y + hint.height / 2])).toBe(true);
  await page.keyboard.press('Escape');
  await symbol(page, 'Motorschutzschalter 3-polig').click();
  await expect(page.getByTestId('tool-hint')).toContainText('Motorschutzschalter 3-polig');
  expect(await box()).toEqual(before);
});
