import { addCabinet, expect, team, test, tree } from './helpers';
import { at, canvas, click, elements, openPage } from './editor';

type Open = Parameters<typeof team>[0];
async function sheet(open: Open) {
  const t = await team(open, []);
  await addCabinet(t.admin.page);
  const row = tree(t.admin.page).locator('.node.locations').first();
  await row.hover();
  await row.getByRole('button', { name: '+ Seite' }).click();
  await expect(canvas(t.admin.page)).toBeVisible();
  return t;
}

test('Seitenbereiche: voreingeklappt, Reiter klappen aus, Zustand bleibt, Esc und Doppelklick', async ({ open }) => {
  const { admin: { page } } = await sheet(open);
  // Voreinstellung eines neuen Browsers: beide Seiten eingeklappt (die übrigen Tests starten aufgeklappt).
  await page.evaluate(() => localStorage.setItem('voltaro:side', JSON.stringify({ left: false, right: false, tab: 'properties' })));
  await page.reload();
  await openPage(page);
  const strip = page.getByRole('navigation', { name: 'Seitenbereiche' });
  await expect(canvas(page)).toBeVisible();
  await expect(page.getByRole('region', { name: 'Eigenschaften' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Projektbaum' })).toHaveCount(0);
  await expect(strip).toHaveCount(2);

  // Ein Symbol setzen, dann Doppelklick klappt «Eigenschaften» aus.
  await page.getByLabel('Symbol suchen').fill('Leitungsschutzschalter 1');
  await page.getByLabel('Symbol suchen').press('Enter');
  await click(page, 100, 60);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(elements(page, 'placement')).toHaveCount(1);
  const p = await at(page, 100, 60);
  await page.mouse.dblclick(p.x, p.y);
  await expect(page.getByRole('region', { name: 'Eigenschaften' })).toBeVisible();

  // Reiter zeigen nur ihren Bereich.
  await page.getByRole('tab', { name: /^Prüfungen/ }).click();
  await expect(page.getByRole('region', { name: 'Prüfungen' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Eigenschaften' })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Kommentare' }).click();
  await expect(page.getByRole('region', { name: 'Kommentare' })).toBeVisible();

  // Der Zustand bleibt nach dem Neuladen.
  await page.reload();
  await openPage(page);
  await expect(page.getByRole('region', { name: 'Kommentare' })).toBeVisible();

  // Esc im Bereich klappt ein.
  await page.getByRole('tab', { name: 'Kommentare' }).focus();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: 'Kommentare' })).toHaveCount(0);
  await expect(strip.last().getByRole('button', { name: 'Kommentare' })).toBeVisible();

  // Links: Reiter «Seiten» klappt den Baum aus, «Einklappen» wieder ein.
  await page.getByRole('button', { name: 'Seiten', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Projektbaum' })).toBeVisible();
  await page.getByRole('button', { name: /Einklappen/ }).click();
  await expect(page.getByRole('region', { name: 'Projektbaum' })).toHaveCount(0);
});
