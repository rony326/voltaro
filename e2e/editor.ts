import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { tree } from './helpers';

export const canvas = (page: Page) => page.getByTestId('canvas');
export const elements = (page: Page, kind: string) => canvas(page).locator(`[data-kind="${kind}"]`);

/**
 * Bildschirmposition zu Blattkoordinaten in Millimetern. Der Hinweis zum Werkzeug kann die Werkzeugleiste umbrechen
 * und die Zeichenfläche verschieben: Lage und Ausschnitt werden gemeinsam gelesen, sobald sie ruhig sind.
 */
export async function at(page: Page, x: number, y: number) {
  const { left, top, view } = await canvas(page).evaluate(async (el) => {
    const read = () => { const r = el.getBoundingClientRect(); return { left: r.x, top: r.y, width: r.width, height: r.height, view: el.querySelector('svg')!.getAttribute('data-view')! }; };
    const frame = () => new Promise<void>((done) => { requestAnimationFrame(() => done()); setTimeout(done, 1000); });
    let last = read();
    for (let calm = 0, i = 0; calm < 2 && i < 60; i++) {
      await frame();
      const next = read();
      calm = JSON.stringify(next) === JSON.stringify(last) ? calm + 1 : 0;
      last = next;
    }
    return last;
  });
  const [vx, vy, scale] = view.split(',').map(Number) as [number, number, number];
  return { x: left + (x * 100 - vx) * scale, y: top + (y * 100 - vy) * scale };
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
  // Betriebsmittel öffnen das Schnellfenster und bleiben gewählt: das erste Escape schliesst es,
  // das zweite beendet das Werkzeug, das dritte hebt die Auswahl auf.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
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
