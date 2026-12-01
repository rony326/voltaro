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
