import type { Page } from '@playwright/test';
import { addCabinet, expect, team, test, tree } from './helpers';
import { canvas, elements, openPage } from './editor';

type Open = Parameters<typeof team>[0];
const props = (page: Page) => page.getByRole('region', { name: 'Eigenschaften' });
const potential = (page: Page) => props(page).getByLabel('Potenzial', { exact: true });
const nameField = (page: Page) => props(page).getByLabel('Name des neuen Potenzials', { exact: true });
const following = (page: Page) => props(page).getByRole('button', { name: 'Ab hier für alle folgenden Seiten abtrennen' });
const only = (page: Page) => props(page).getByRole('button', { name: 'Nur diese Schiene abtrennen' });

async function addPage(page: Page) {
  const row = tree(page).locator('.node.locations').first();
  await row.hover();
  await row.getByRole('button', { name: '+ Seite' }).click();
  await expect(canvas(page)).toBeVisible();
}
/** Wählt die Schiene «24V DC» der Seite. */
async function pick(page: Page, nth: number) {
  await openPage(page, nth);
  await canvas(page).click({ position: { x: 5, y: 5 } });
  await elements(page, 'rail').filter({ hasText: '24V DC' }).locator('line, polyline').first().click({ force: true });
  await expect(potential(page)).toBeVisible();
}
const shown = (page: Page) => potential(page).locator('option:checked');

/** Drei Stromlaufplan-Seiten mit je einer Schiene «24V DC» (und «0V»). */
async function plan(open: Open, roles: string[]) {
  const t = await team(open, roles);
  const { page } = t.admin;
  await addCabinet(page);
  for (let i = 0; i < 3; i++) {
    await addPage(page);
    await openPage(page, i);
    await canvas(page).click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('s');
    await page.getByRole('complementary', { name: 'Schienensätze' }).getByRole('button', { name: '24V/0V', exact: true }).click();
    await canvas(page).click({ position: { x: 300, y: 150 } });
    await expect(elements(page, 'rail')).toHaveCount(2);
    await page.keyboard.press('Escape');
  }
  return t;
}

test('Schiene ab Seite 2 auf ein neues Potenzial abtrennen, Namenskonflikt, Rückgängig', async ({ open }) => {
  const { admin: { page } } = await plan(open, []);

  await pick(page, 1);
  await expect(nameField(page)).toHaveValue('24V DC 2');
  // Vier Verweise: je Schiene einer zur Vor- und einer zur Folgeseite.
  await expect(canvas(page).getByTestId('rail-ref')).toHaveCount(4);

  // Vorhandener Name: Meldung, nichts ändert sich.
  await nameField(page).fill('24V DC');
  await following(page).click();
  await expect(props(page).getByText('Ein Potenzial «24V DC» gibt es schon.')).toBeVisible();
  await expect(shown(page)).toHaveText('24V DC');

  // Leerer Name: Knöpfe gesperrt.
  await nameField(page).fill('  ');
  await expect(following(page)).toBeDisabled();
  await expect(only(page)).toBeDisabled();

  // Abtrennen ab hier.
  await nameField(page).fill('24V DC 2');
  await following(page).click();
  await expect(shown(page)).toHaveText('24V DC 2');
  // Der Verweis der 24V-Schiene zurück auf Seite 1 entfällt; 0V (zwei) und 24V DC 2 nach Seite 3 bleiben.
  await expect(canvas(page).getByTestId('rail-ref')).toHaveCount(3);
  await pick(page, 2);
  await expect(shown(page)).toHaveText('24V DC 2');
  await pick(page, 0);
  await expect(shown(page)).toHaveText('24V DC');

  // Rückgängig stellt Seite 2 und 3 wieder her.
  await openPage(page, 1);
  await canvas(page).click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+z');
  await pick(page, 1);
  await expect(shown(page)).toHaveText('24V DC');
  await pick(page, 2);
  await expect(shown(page)).toHaveText('24V DC');
});

test('Nur diese Schiene abtrennen lässt die folgenden Seiten', async ({ open }) => {
  const { admin: { page } } = await plan(open, []);
  await pick(page, 2);
  await only(page).click();
  await expect(shown(page)).toHaveText('24V DC 2');
  await pick(page, 1);
  await expect(shown(page)).toHaveText('24V DC');
});

test('Leser sieht die Abtrennung nicht', async ({ open }) => {
  const { members: [reader] } = await plan(open, ['reader']);
  const page = reader!.page;
  await pick(page, 1);
  await expect(nameField(page)).toHaveCount(0);
  await expect(following(page)).toHaveCount(0);
});
