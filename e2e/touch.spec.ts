import { addCabinet, expect, team, test, tree } from './helpers';
import { canvas, elements, place } from './editor';

test('Zwei Finger zoomen und verschieben das Blatt, ohne etwas zu setzen', async ({ open }) => {
  const { page } = (await team(open, [])).admin;
  await addCabinet(page);
  const row = tree(page).locator('.node.locations').first();
  await row.hover();
  await row.getByRole('button', { name: '+ Seite' }).click();
  await expect(canvas(page)).toBeVisible();
  const view = async () => (await canvas(page).locator('svg').first().getAttribute('data-view'))!.split(',').map(Number) as [number, number, number];
  await place(page, 'Schliesser', 100, 100);
  await expect(elements(page, 'placement')).toHaveCount(1);
  const before = await view();
  const box = (await canvas(page).boundingBox())!;
  const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2];
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: [number, number][]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });

  // Spreizen um die Mitte: Der Massstab wächst, das Blatt bleibt in der Mitte stehen.
  await touch('touchStart', [[cx - 50, cy], [cx + 50, cy]]);
  for (let i = 1; i <= 6; i++) await touch('touchMove', [[cx - 50 - i * 20, cy], [cx + 50 + i * 20, cy]]);
  await touch('touchEnd', []);
  await expect.poll(async () => (await view())[2]).toBeGreaterThan(before[2] * 2);
  const zoomed = await view();
  expect(zoomed[2] / before[2]).toBeCloseTo(320 / 100, 0);

  // Beide Finger nach rechts: Das Blatt folgt, der Massstab bleibt.
  await touch('touchStart', [[cx - 50, cy], [cx + 50, cy]]);
  for (let i = 1; i <= 5; i++) await touch('touchMove', [[cx - 50 + i * 20, cy], [cx + 50 + i * 20, cy]]);
  await touch('touchEnd', []);
  await expect.poll(async () => (await view())[0]).toBeLessThan(zoomed[0]);
  expect((await view())[2]).toBeCloseTo(zoomed[2], 5);

  // Die Finger haben nichts gesetzt, verschoben oder gewählt.
  await expect(elements(page, 'placement')).toHaveCount(1);
  await expect(canvas(page).locator('.selected')).toHaveCount(0);
});
