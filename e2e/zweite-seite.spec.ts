import { addCabinet, expect, team, test, tree } from './helpers';
import { place } from './editor';

type Open = Parameters<typeof team>[0];

/** Schrank mit zwei Seiten: «A» trägt ein Symbol, «B» ist leer und gerade offen. */
async function twoPages(open: Open) {
  const t = await team(open, []);
  const page = t.admin.page;
  await addCabinet(page);
  const row = tree(page).locator('.node.locations').first();
  await row.hover();
  await row.getByRole('button', { name: '+ Seite' }).click();
  await expect(page.getByTestId('canvas')).toBeVisible();
  await place(page, 'Leitungsschutzschalter 1', 100, 60);
  await row.hover();
  await row.getByRole('button', { name: '+ Seite' }).click();
  await expect(tree(page).locator('.node.pages')).toHaveCount(2);
  return t;
}

test('zweite Seite: daneben öffnen, nur Ansicht, Breite ziehen, tauschen, schliessen, bleibt nach dem Neuladen', async ({ open }) => {
  const { admin: { page } } = await twoPages(open);
  const first = page.getByTestId('canvas').first();
  await expect(page.getByTestId('second-page')).toHaveCount(0);

  // Seite A daneben öffnen; das erste Blatt (B) bleibt stehen und ist leer.
  await tree(page).locator('.node.pages').nth(0).getByRole('button', { name: /Daneben öffnen/ }).click();
  const second = page.getByTestId('second-page');
  await expect(second).toBeVisible();
  await expect(second.locator('[data-kind="placement"]')).toHaveCount(1);
  await expect(first.locator('[data-kind="placement"]')).toHaveCount(0);
  await expect(second.getByText('Nur Ansicht')).toBeVisible();
  await expect(second.getByLabel('Symbol suchen')).toHaveCount(0);

  // Nur Ansicht: Auswahl ja, Löschen ohne Wirkung.
  await second.locator('[data-kind="placement"]').first().click({ force: true });
  await page.keyboard.press('Delete');
  await expect(second.locator('[data-kind="placement"]')).toHaveCount(1);

  // Trennlinie: Pfeiltasten verschieben, ziehen ebenso.
  const divider = page.getByTestId('split-divider');
  await expect(divider).toHaveAttribute('aria-valuenow', '50');
  await divider.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(divider).toHaveAttribute('aria-valuenow', '45');
  const box = (await divider.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(box.x + 150, box.y + 40, { steps: 5 });
  await page.mouse.up();
  const dragged = Number(await divider.getAttribute('aria-valuenow'));
  expect(dragged).toBeGreaterThan(45);

  // Neuladen: Fenster und Breite bleiben.
  await page.reload();
  await tree(page).locator('.node.pages .label').nth(1).click();
  await expect(page.getByTestId('second-page')).toBeVisible();
  await expect(page.getByTestId('split-divider')).toHaveAttribute('aria-valuenow', String(dragged));

  // Tauschen: A links, B rechts.
  await page.getByTestId('second-page').getByRole('button', { name: 'Tauschen' }).click();
  await expect(page.getByTestId('canvas').first().locator('[data-kind="placement"]')).toHaveCount(1);
  await expect(page.getByTestId('second-page').locator('[data-kind="placement"]')).toHaveCount(0);

  // Schliessen.
  await page.getByTestId('second-page').getByRole('button', { name: 'Schliessen' }).click();
  await expect(page.getByTestId('second-page')).toHaveCount(0);
  await page.reload();
  await tree(page).locator('.node.pages .label').nth(1).click();
  await expect(page.getByTestId('second-page')).toHaveCount(0);
});
