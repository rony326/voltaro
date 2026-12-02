import type { Page } from '@playwright/test';
import { addCabinet, expect, team, test, tree } from './helpers';
import { canvas, elements, place } from './editor';

async function addPage(page: Page) {
  const row = tree(page).locator('.node.locations').first();
  await row.hover();
  await row.getByRole('button', { name: '+ Seite' }).click();
  await expect(canvas(page)).toBeVisible();
}

test('Schnellsuche: Strg+K, tippen, Enter springt zum Betriebsmittel auf der anderen Seite', async ({ open }) => {
  const t = await team(open, ['reader']);
  const { page } = t.admin;
  await addCabinet(page);
  await addPage(page);
  await place(page, 'Leitungsschutzschalter 1', 100, 50);
  await expect(elements(page, 'placement')).toHaveCount(1);
  await addPage(page);
  await expect(elements(page, 'placement')).toHaveCount(0);

  await canvas(page).click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+k');
  const dialog = page.getByRole('dialog', { name: 'Suchen' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('combobox').fill('leitungsschutz');
  const first = dialog.getByRole('option').first();
  await expect(first).toContainText('Betriebsmittel');
  await expect(first).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(elements(page, 'placement')).toHaveCount(1);
  await expect(canvas(page).locator('[data-kind="placement"].selected')).toHaveCount(1);

  // Knopf in der Kopfzeile, Esc schliesst, nichts gefunden wird gemeldet.
  await page.getByRole('button', { name: 'Suchen', exact: true }).click();
  await dialog.getByRole('combobox').fill('gibt es nicht');
  await expect(dialog.getByText('Nichts gefunden.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});
