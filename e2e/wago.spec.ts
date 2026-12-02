import { addCabinet, expect, team, test, tree } from './helpers';
import { canvas, click, elements } from './editor';

test('Baugruppe aus Fronten: Module stossen bündig aneinander und gehören zum Gerät im Schema', async ({ open }) => {
  const { page } = (await team(open, [])).admin;
  await addCabinet(page);
  const row = tree(page).locator('.node.locations').first();
  await row.hover();
  await row.getByRole('button', { name: '+ Seite' }).click();
  await expect(canvas(page)).toBeVisible();
  await page.getByLabel('Bibliothek', { exact: true }).selectOption('wago');
  await page.getByLabel('Symbol suchen').fill('750-430');
  const entry = page.locator('.palette button.symbol').filter({ hasText: 'WAGO 750-430' });
  await expect(entry).toHaveCount(2);
  const put = async (index: number, x: number, y: number) => {
    const before = await elements(page, 'placement').count();
    await entry.nth(index).click();
    await click(page, x, y);
    await expect(elements(page, 'placement')).toHaveCount(before + 1);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape'); // erst das Schnellfenster, dann das Werkzeug
  };
  await put(0, 300, 100);
  await put(1, 100, 80);
  await put(1, 112.5, 80);
  const boxes = await elements(page, 'placement').evaluateAll((all) => all.map((e) => e.querySelector('polygon, polyline, path, line')!.getBoundingClientRect()).map((b) => [b.left, b.right, b.height]));
  const [first, second] = boxes.filter((b) => b[2]! > 0).sort((a, b) => a[0]! - b[0]!) as [number[], number[]];
  expect(Math.abs(first[1]! - second[0]!)).toBeLessThan(2);
  // Die Front dem Modul im Schema zuordnen.
  await click(page, 106, 150);
  const device = page.getByLabel('Betriebsmittel', { exact: true });
  await expect(device.locator('option')).toHaveCount(3);
  const module = (await device.locator('option').filter({ hasText: 'K8' }).getAttribute('value'))!;
  await device.selectOption(module);
  await expect(device).toHaveValue(module);
});
