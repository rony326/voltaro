import type { Page } from '@playwright/test';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { addCabinet, expect, team, test, tree } from './helpers';
import { canvas, openPage } from './editor';

/** Blattformat je Projekt (Entwurf 2026-12-08-blattformat-design.md). */
async function addPage(page: Page) {
  const row = tree(page).locator('.node.locations').first();
  await row.hover();
  await row.getByRole('button', { name: '+ Seite' }).click();
  await expect(canvas(page)).toBeVisible();
}
/** Breite und Höhe der ersten PDF-Seite in Millimetern. */
async function paper(page: Page): Promise<number[]> {
  await expect(page.getByTestId('status')).toHaveText('Verbunden');
  const response = await page.request.get((await page.getByRole('link', { name: 'PDF der Seite' }).getAttribute('href'))!);
  const pdf = await getDocument({ data: new Uint8Array(await response.body()), verbosity: 0 }).promise;
  const [, , w, h] = (await pdf.getPage(1)).view;
  return [w!, h!].map((v) => Math.round((v * 25.4) / 72));
}

test('Blattformat in den Einstellungen gilt für alle Seiten; die Wahl je Seite entfällt', async ({ open }) => {
  const t = await team(open, []);
  const { page } = t.admin;
  await addCabinet(page);
  await addPage(page);
  await openPage(page, 0);
  const details = page.getByRole('region', { name: 'Eigenschaften' });
  await expect(details.getByLabel('Format')).toHaveValue('A3L');
  expect(await paper(page)).toEqual([420, 297]);

  await page.getByRole('button', { name: 'Einstellungen' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Blattformat')).toHaveValue('');
  await dialog.getByLabel('Blattformat').selectOption('A4L');
  await dialog.getByRole('button', { name: 'Schliessen' }).click();

  await openPage(page, 0);
  await expect(details.getByLabel('Format')).toHaveCount(0);
  await expect(details.getByText('Format: A4 quer (Projekt)')).toBeVisible();
  expect(await paper(page)).toEqual([297, 210]);

  // Zurück auf «je Seite»: Die Seite hat ihr gespeichertes Format behalten.
  await page.getByRole('button', { name: 'Einstellungen' }).click();
  await dialog.getByLabel('Blattformat').selectOption('');
  await dialog.getByRole('button', { name: 'Schliessen' }).click();
  await openPage(page, 0);
  await expect(details.getByLabel('Format')).toHaveValue('A3L');
});
