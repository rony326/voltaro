import type { Page } from '@playwright/test';
import { addCabinet, expect, setField, team, test, tree } from './helpers';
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
const questions = (page: Page) => { const seen: string[] = []; page.on('dialog', (d) => seen.push(d.message())); return seen; };
const colour = (page: Page, selector: string, property: string) => page.locator(selector).first().evaluate((e, p) => getComputedStyle(e).getPropertyValue(p), property);
const brightness = (css: string) => { const [r, g, b] = css.match(/\d+/g)!.map(Number) as [number, number, number]; return (r * 299 + g * 587 + b * 114) / 1000; };

test('Dunkles Erscheinungsbild folgt dem System, das Blatt bleibt weiss', async ({ open }) => {
  const page = await sheet(open);
  expect(brightness(await colour(page, 'body', 'background-color'))).toBeGreaterThan(200);
  await page.emulateMedia({ colorScheme: 'dark' });
  expect(brightness(await colour(page, 'body', 'background-color'))).toBeLessThan(60);
  for (const [selector, property] of [['.pane', 'background-color'], ['.palette input', 'background-color'], ['.canvas', 'background-color']] as const)
    expect(brightness(await colour(page, selector, property)), selector).toBeLessThan(70);
  expect(brightness(await colour(page, '.pane', 'color'))).toBeGreaterThan(180);
  expect(brightness(await colour(page, '.canvas .paper', 'fill'))).toBe(255);
  expect(brightness(await colour(page, '.canvas', 'color'))).toBeLessThan(60);
  await page.getByRole('button', { name: 'Legenden' }).click();
  expect(brightness(await colour(page, 'dialog', 'background-color'))).toBeLessThan(60);
  expect(brightness(await colour(page, 'dialog', 'color'))).toBeGreaterThan(180);
});

test('Löschen fragt nicht nach und lässt sich im Hinweis rückgängig machen', async ({ open }) => {
  const page = await sheet(open);
  const asked = questions(page);
  const pages = tree(page).locator('.node.pages');
  await pages.first().getByRole('button', { name: 'Löschen' }).click();
  await expect(pages).toHaveCount(0);
  const offer = page.getByTestId('undo-offer');
  await expect(offer).toContainText('Neue Seite» gelöscht');
  await offer.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(pages).toHaveCount(1);
  await expect(offer).toHaveCount(0);
  // Nach einer weiteren Änderung verschwindet das Angebot: Es träfe sonst etwas anderes.
  await tree(page).locator('.node.plants').first().hover();
  await page.getByRole('button', { name: '+ Schrank' }).click();
  await tree(page).locator('.node.locations').nth(1).getByRole('button', { name: 'Löschen' }).click();
  await expect(offer).toBeVisible();
  await tree(page).locator('.node.locations .label').first().click();
  await setField(page, 'Name', 'Umbenannt');
  await expect(offer).toHaveCount(0);
  // Auch in Dialogen erreichbar.
  await page.getByRole('button', { name: 'Kabel', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Anzahl Adern').fill('2');
  await dialog.getByRole('button', { name: 'Neues Kabel' }).click();
  await dialog.getByRole('button', { name: 'Löschen' }).first().click();
  await dialog.getByTestId('undo-offer').getByRole('button', { name: 'Rückgängig' }).click();
  await expect(dialog.getByRole('button', { name: 'Löschen' }).first()).toBeVisible();
  expect(asked).toEqual([]);
});

test('Eigenschaften: Aktionen oben, Seltenes eingeklappt', async ({ open }) => {
  const page = await sheet(open);
  await place(page, 'Leitungsschutzschalter 1', 100, 60);
  await click(page, 100, 60);
  const panel = page.getByRole('region', { name: 'Eigenschaften' });
  const top = async (locator: ReturnType<typeof panel.getByText>) => (await locator.boundingBox())!.y;
  const remove = panel.getByRole('button', { name: 'Löschen' });
  expect(await top(panel.getByLabel('Betriebsmittelkennzeichen'))).toBeLessThan(await top(remove));
  expect(await top(remove)).toBeLessThan(await top(panel.getByLabel('Betriebsmittel', { exact: true })));
  expect(await top(remove)).toBeLessThan(await top(panel.getByText('Angaben zum Betriebsmittel')));
  await expect(panel.getByLabel('Name des Makros')).toBeHidden();
  // Der Prüfstand bleibt ohne Aufklappen sichtbar.
  await expect(panel.getByText('Darstellung fachlich ungeprüft')).toBeVisible();
  await panel.getByText('Makro', { exact: true }).click();
  await expect(panel.getByLabel('Name des Makros')).toBeVisible();
});

test('Projektbaum zeigt den Namen des gewählten Eintrags vollständig', async ({ open }) => {
  const page = await sheet(open);
  await setField(page, 'Name', 'Eine ziemlich lange Seitenbezeichnung für den Förderbandantrieb');
  await openPage(page);
  const node = tree(page).locator('.node.pages').first();
  const label = node.locator('.label');
  await expect(label).toContainText('Förderbandantrieb');
  expect(await label.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  const box = (await label.boundingBox())!;
  const tool = (await node.getByRole('button', { name: 'Löschen' }).boundingBox())!;
  expect(tool.y).toBeGreaterThanOrEqual(box.y + box.height - 1);
  await expect(elements(page, 'placement')).toHaveCount(0);
});
