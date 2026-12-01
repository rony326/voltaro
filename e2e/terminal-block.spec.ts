import type { Page } from '@playwright/test';
import { addCabinet, expect, team, test, tree } from './helpers';
import { canvas, click, elements, openPage } from './editor';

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
const form = (page: Page) => palette(page).getByRole('form', { name: 'Klemmenblock' });
const boxes = (page: Page) => elements(page, 'placement');

async function define(page: Page, names: string, purpose = '') {
  await palette(page).getByRole('button', { name: '+ Klemmenblock' }).click();
  await form(page).getByLabel('Klemmen', { exact: true }).fill(names);
  if (purpose) await form(page).getByLabel('Verwendungszweck').fill(purpose);
}

test('Klemmenblock eintippen, setzen: ein Kennzeichen, Namen in den Kästchen, Zweck darunter', async ({ open }) => {
  const page = await sheet(open);
  await define(page, 'L N 1 2 DA+ DA- PE', 'Beleuchtung Küche');
  await expect(form(page).locator('.block-preview span')).toHaveText(['L', 'N', '1', '2', 'DA+', 'DA-', 'PE']);
  await form(page).getByRole('button', { name: 'Setzen' }).click();
  await expect(form(page)).toHaveCount(0);
  await click(page, 100, 100);
  await page.keyboard.press('Escape');
  await expect(boxes(page)).toHaveCount(7);
  const texts = await canvas(page).locator('text').allTextContents();
  expect(texts).toEqual(expect.arrayContaining(['L', 'N', '1', '2', 'DA+', 'DA-', 'PE', 'Beleuchtung Küche']));
  expect(texts.filter((t) => /^-\d+X\d+$/.test(t))).toHaveLength(1);
});

test('Fehler im Formular: Doppelte, zu viele, leer; Vorlagen füllen aus', async ({ open }) => {
  const page = await sheet(open);
  await palette(page).getByRole('button', { name: '+ Klemmenblock' }).click();
  const place = form(page).getByRole('button', { name: 'Setzen' });
  await expect(place).toBeDisabled();
  await form(page).getByLabel('Klemmen', { exact: true }).fill('L N L');
  await expect(form(page).getByRole('alert')).toContainText('Doppelter Name: L');
  await expect(place).toBeDisabled();
  await form(page).getByLabel('Klemmen', { exact: true }).fill(Array.from({ length: 51 }, (_, i) => `K${i}`).join(' '));
  await expect(form(page).getByRole('alert')).toContainText('Höchstens 50');
  await form(page).getByRole('button', { name: '3LNPE' }).click();
  await expect(form(page).getByLabel('Klemmen', { exact: true })).toHaveValue('L1 L2 L3 N PE');
  await expect(place).toBeEnabled();
});

test('Ein Klick wählt den ganzen Block, Entf löscht ihn samt Leiste, Rückgängig holt ihn zurück', async ({ open }) => {
  const page = await sheet(open);
  await define(page, 'L N PE');
  await form(page).getByRole('button', { name: 'Setzen' }).click();
  await click(page, 100, 100);
  await page.keyboard.press('Escape');
  await expect(boxes(page)).toHaveCount(3);
  await click(page, 105, 100);
  await expect(canvas(page).locator('.selected[data-kind="placement"]')).toHaveCount(3);
  await page.keyboard.press('r');
  await page.keyboard.press('Delete');
  await expect(boxes(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(boxes(page)).toHaveCount(3);
  await page.reload();
  await openPage(page);
  await expect(boxes(page)).toHaveCount(3);
});

test('Kopieren und Einfügen erzeugt eine zweite Leiste mit neuem Kennzeichen', async ({ open }) => {
  const page = await sheet(open);
  await define(page, 'L N PE', 'Steckdosen');
  await form(page).getByRole('button', { name: 'Setzen' }).click();
  await click(page, 60, 100);
  await page.keyboard.press('Escape');
  await click(page, 65, 100);
  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+v');
  await click(page, 160, 100);
  await page.keyboard.press('Escape');
  await expect(boxes(page)).toHaveCount(6);
  const tags = (await canvas(page).locator('text').allTextContents()).filter((t) => /^-\d+X\d+$/.test(t));
  expect(tags).toHaveLength(2);
  expect(new Set(tags).size).toBe(2);
});
