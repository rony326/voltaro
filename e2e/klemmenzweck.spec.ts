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
