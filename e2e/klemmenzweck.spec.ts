import type { Page } from '@playwright/test';
import { addCabinet, expect, setField, team, test, tree } from './helpers';
import { canvas, click, place, wire } from './editor';

async function addPage(page: Page) {
  const row = tree(page).locator('.node.locations').first();
  await row.hover();
  await row.getByRole('button', { name: '+ Seite' }).click();
  await expect(canvas(page)).toBeVisible();
}
const note = (page: Page, text: string) => canvas(page).getByTestId('note').filter({ hasText: text });

test('Klemme übernimmt den Verwendungszweck des LS über die Leitung, eigener Zweck übersteuert', async ({ open }) => {
  const t = await team(open, []);
  const { page } = t.admin;
  await addCabinet(page);
  await addPage(page);
  await place(page, 'Leitungsschutzschalter 1', 100, 50);
  await place(page, 'Klemme', 100, 100);
  await wire(page, [100, 55], [100, 97.5]);

  await click(page, 100, 50);
  await setField(page, 'Verwendungszweck', 'Steckdosen Küche');
  await expect(note(page, 'Steckdosen Küche')).toHaveCount(1);

  // Die Klemme zeigt den abgeleiteten Text als Platzhalter; ein eigener Text ersetzt ihn am Blatt.
  await canvas(page).focus();
  await page.keyboard.press('Escape');
  await click(page, 100, 100);
  const own = page.getByRole('region', { name: 'Eigenschaften' }).getByLabel('Zweck der Klemme', { exact: true });
  await expect(own).toHaveAttribute('placeholder', 'Steckdosen Küche');
  await setField(page, 'Zweck der Klemme', 'Reserve');
  await expect(note(page, 'Reserve')).toHaveCount(1);
  await expect(note(page, 'Steckdosen Küche')).toHaveCount(0);
});

test('Zweck der Klemme steht wahlweise oben oder unten; jede RJ45-Buchse hat ihr eigenes Kennzeichen mit der Seitenzahl', async ({ open }) => {
  const t = await team(open, []);
  const { page } = t.admin;
  await addCabinet(page);
  await addPage(page);
  await place(page, 'Klemme', 100, 100);
  await place(page, 'Klemme', 105, 100);
  await place(page, 'RJ45', 150, 100);
  const properties = page.getByRole('region', { name: 'Eigenschaften' });
  const text = (value: string) => note(page, value).locator('text');

  await click(page, 100, 100);
  await setField(page, 'Zweck der Klemme', 'Reserve');
  const side = properties.getByLabel('Zweck steht', { exact: true });
  await expect(side).toHaveValue('');
  await expect(text('Reserve')).not.toHaveAttribute('transform');
  // Oben: senkrecht, von unten nach oben zu lesen, beginnt über der Klemme.
  await side.selectOption('top');
  await expect(text('Reserve')).toHaveAttribute('transform', /^rotate\(-90 /);
  await expect(text('Reserve')).toHaveAttribute('text-anchor', 'start');
  await side.selectOption('bottom');
  await expect(text('Reserve')).toHaveAttribute('text-anchor', 'end');
  // Beide Klemmen gewählt: Die Auswahl gilt für alle, verschiedene Lagen sind als solche angezeigt.
  await click(page, 105, 100, { modifiers: ['Shift'] });
  await expect(side).toHaveValue('mixed');
  await side.selectOption('top');
  await expect(side).toHaveValue('top');
  await expect(text('Reserve')).toHaveAttribute('text-anchor', 'start');
  await canvas(page).focus();
  await page.keyboard.press('Escape');

  // Buchse: Kennzeichen wie ein Gerät, ohne Doppelpunkt und Klemmennummer.
  await click(page, 150, 100);
  await expect(properties.getByTestId('designation')).toHaveText(/-1X\d+$/);
  await canvas(page).focus();
  await page.keyboard.press('Escape');
  await addPage(page);
  await place(page, 'RJ45', 150, 100);
  await click(page, 150, 100);
  await expect(properties.getByTestId('designation')).toHaveText(/-2X\d+$/);
  await expect(canvas(page).locator('text', { hasText: /^-2X\d+$/ })).toHaveCount(1);
});

test('Klemmenblock: eigener Zweck je Kästchen, wahlweise über oder unter dem Block', async ({ open }) => {
  const t = await team(open, []);
  const { page } = t.admin;
  await addCabinet(page);
  await addPage(page);
  const palette = page.getByRole('complementary', { name: 'Symbole' });
  await palette.getByRole('button', { name: '+ Klemmenblock' }).click();
  const form = palette.getByRole('form', { name: 'Klemmenblock' });
  await form.getByLabel('Klemmen', { exact: true }).fill('L N 1 2');
  await form.getByRole('button', { name: 'Setzen' }).click();
  await click(page, 100, 100);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await click(page, 100, 100);
  await setField(page, 'Zweck der Klemme L', 'Ab UV 1.1 1F13');
  await setField(page, 'Zweck der Klemme 1', 'Auf');
  await setField(page, 'Zweck der Klemme 2', 'Ab');
  const text = (value: string) => note(page, value).locator('text');
  await expect(text('Ab UV 1.1 1F13')).toHaveAttribute('transform', /^rotate\(-90 /);
  await expect(text('Auf')).toHaveAttribute('text-anchor', 'start');
  const side = page.getByRole('region', { name: 'Eigenschaften' }).getByLabel('Zweck steht', { exact: true });
  await expect(side).toHaveValue('top');
  await expect(side.locator('option')).toHaveText(['oben', 'unten']);
  if (process.env.SHOT) await canvas(page).screenshot({ path: `${process.env.SHOT}-oben.png` });
  await side.selectOption('bottom');
  await expect(text('Auf')).toHaveAttribute('text-anchor', 'end');
  if (process.env.SHOT) await canvas(page).screenshot({ path: `${process.env.SHOT}-unten.png` });
});

test('Klemmenblock: Verwendungszweck des Blocks über den Block setzen', async ({ open }) => {
  const t = await team(open, []);
  const { page } = t.admin;
  await addCabinet(page);
  await addPage(page);
  const palette = page.getByRole('complementary', { name: 'Symbole' });
  await palette.getByRole('button', { name: '+ Klemmenblock' }).click();
  const form = palette.getByRole('form', { name: 'Klemmenblock' });
  await form.getByLabel('Klemmen', { exact: true }).fill('L N PE');
  await form.getByLabel('Verwendungszweck').fill('Einspeisung');
  await form.getByRole('button', { name: 'Setzen' }).click();
  await click(page, 100, 100);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await click(page, 100, 100);
  const text = canvas(page).locator('text', { hasText: 'Einspeisung' });
  const y = async () => Number(await text.getAttribute('y'));
  const below = await y();
  const side = page.getByRole('region', { name: 'Eigenschaften' }).getByLabel('Verwendungszweck steht', { exact: true });
  await expect(side).toHaveValue('');
  await side.selectOption('top');
  await expect.poll(y).toBeLessThan(below - 500);
});
