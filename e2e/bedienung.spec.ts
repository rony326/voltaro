import { addCabinet, expect, team, test, tree } from './helpers';
import { canvas, click, elements, openPage } from './editor';

type Open = Parameters<typeof team>[0];
async function sheet(open: Open, roles: string[]) {
  const t = await team(open, roles);
  await addCabinet(t.admin.page);
  const row = tree(t.admin.page).locator('.node.locations').first();
  await row.hover();
  await row.getByRole('button', { name: '+ Seite' }).click();
  await expect(canvas(t.admin.page)).toBeVisible();
  for (const m of t.members) await openPage(m.page);
  return t;
}

test('Schnellfenster nach dem Setzen: Fokus Funktion, C13, nächstes Symbol, Escape-Folge', async ({ open }) => {
  const { admin: { page } } = await sheet(open, []);
  await page.getByLabel('Symbol suchen').fill('Leitungsschutzschalter 1');
  await page.getByLabel('Symbol suchen').press('Enter');
  await click(page, 100, 60);
  const menu = page.getByRole('dialog', { name: 'Schnellfenster' });
  await expect(menu).toBeVisible();
  await expect(menu.getByLabel('Funktion', { exact: true })).toBeFocused();
  const first = await menu.getByRole('heading').innerText();
  await menu.getByRole('group', { name: 'Kenndaten' }).getByRole('button', { name: 'C13' }).click();
  await menu.getByLabel('Funktion', { exact: true }).fill('Steckdosen Küche');
  await menu.getByLabel('Funktion', { exact: true }).press('Enter');
  await click(page, 40, 60); // nächster LS (links vom Fenster): altes Fenster zu, neues offen
  await expect(elements(page, 'placement')).toHaveCount(2);
  await expect(menu).toHaveCount(1);
  await expect(menu.getByRole('heading')).toContainText('F');
  await expect(menu.getByRole('heading')).not.toHaveText(first);
  await page.keyboard.press('Escape'); // schliesst das Fenster
  await expect(menu).toHaveCount(0);
  await click(page, 40, 110); // Werkzeug noch aktiv
  await expect(elements(page, 'placement')).toHaveCount(3);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape'); // beendet das Setzen
  await click(page, 40, 160);
  await expect(elements(page, 'placement')).toHaveCount(3);
  // Kenndaten und Funktion des ersten LS stehen am Blatt.
  await expect(canvas(page)).toContainText('C13');
  await expect(canvas(page)).toContainText('Steckdosen Küche');
});

test('Schnellfenster zeigt keine Statuszeilen, die Eigenschaften schon', async ({ open }) => {
  const { admin: { page } } = await sheet(open, []);
  await page.getByLabel('Symbol suchen').fill('Leitungsschutzschalter 1');
  await page.getByLabel('Symbol suchen').press('Enter');
  await click(page, 100, 60);
  const menu = page.getByRole('dialog', { name: 'Schnellfenster' });
  await menu.getByLabel('Funktion', { exact: true }).fill('Steckdosen Küche');
  await menu.getByLabel('Funktion', { exact: true }).press('Enter');
  await expect(menu.getByLabel('Funktion', { exact: true })).toHaveValue('Steckdosen Küche');
  await expect(menu).not.toContainText('Automatischer Vorschlag');
  await expect(menu).not.toContainText('Von Hand gesetzt');
  await expect(menu.getByRole('button', { name: 'Fixierung aufheben' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await click(page, 100, 60); // Symbol wählen
  await expect(page.getByRole('region', { name: 'Eigenschaften' }).getByRole('button', { name: 'Fixierung aufheben' }).first()).toBeVisible();
});
