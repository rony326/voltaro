import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { tree } from './helpers';

export const canvas = (page: Page) => page.getByTestId('canvas');
export const elements = (page: Page, kind: string) => canvas(page).locator(`[data-kind="${kind}"]`);

/** Bildschirmposition zu Blattkoordinaten in Millimetern. */
export async function at(page: Page, x: number, y: number) {
  const box = (await canvas(page).boundingBox())!;
  const [vx, vy, scale] = (await canvas(page).locator('svg').first().getAttribute('data-view'))!.split(',').map(Number) as [number, number, number];
  return { x: box.x + (x * 100 - vx) * scale, y: box.y + (y * 100 - vy) * scale };
}
export async function click(page: Page, x: number, y: number, options: { modifiers?: 'Shift'[] } = {}) {
  const p = await at(page, x, y);
  for (const m of options.modifiers ?? []) await page.keyboard.down(m);
  await page.mouse.click(p.x, p.y);
  for (const m of options.modifiers ?? []) await page.keyboard.up(m);
}
export async function drag(page: Page, from: [number, number], to: [number, number]) {
  const a = await at(page, ...from), b = await at(page, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();
}
export async function place(page: Page, search: string, x: number, y: number) {
  await page.getByLabel('Symbol suchen').fill(search);
  await page.getByLabel('Symbol suchen').press('Enter');
  const before = await elements(page, 'placement').count();
  await click(page, x, y);
  await expect(elements(page, 'placement')).toHaveCount(before + 1);
  await page.keyboard.press('Escape');
}
export async function wire(page: Page, from: [number, number], to: [number, number]) {
  await page.keyboard.press('w');
  // Einpolig: Die Polzahl der Geräte gilt sonst von selbst.
  await page.keyboard.press('1');
  await click(page, ...from);
  await click(page, ...to);
  await page.keyboard.press('Escape');
}
export async function openPage(page: Page, nth = 0) {
  await tree(page).locator('.node.pages .label').nth(nth).click();
  await expect(canvas(page)).toBeVisible();
}
export const notes = (page: Page) => canvas(page).getByTestId('note');
