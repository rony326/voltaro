import { addCabinet, expect, openProject, setField, team, test, tree } from './helpers';
import { canvas } from './editor';

test('Standort erfassen, Ansicht umschalten und Seite aus der Standortansicht öffnen', async ({ open }) => {
  const { id, admin: { page } } = await team(open, []);
  await addCabinet(page);
  const cabinets = tree(page).locator('.node.locations');
  await cabinets.first().hover();
  await cabinets.first().getByRole('button', { name: '+ Seite' }).click();
  await expect(canvas(page)).toBeVisible();
  const plant = tree(page).locator('.node.plants');
  for (const count of [2, 3]) {
    await plant.hover();
    await plant.getByRole('button', { name: '+ Schrank' }).click();
    await expect(cabinets).toHaveCount(count);
  }

  const props = page.getByRole('region', { name: 'Eigenschaften' });
  await cabinets.nth(0).locator('.label').click();
  await setField(page, 'Gebäude', 'Werkhof');
  await setField(page, 'Raum', 'Keller');
  await cabinets.nth(1).locator('.label').click();
  // Vorhandene Werte werden vorgeschlagen.
  const building = props.getByLabel('Gebäude', { exact: true });
  const list = await building.getAttribute('list');
  await expect(page.locator(`datalist[id="${list}"] option[value="Werkhof"]`)).toHaveCount(1);
  await setField(page, 'Gebäude', 'Werkhof');
  await setField(page, 'Gebäudeteil', 'Anbau');

  const view = (name: string) => tree(page).getByRole('button', { name, exact: true });
  await expect(view('nach Anlage')).toHaveAttribute('aria-pressed', 'true');
  await view('nach Standort').click();
  await expect(view('nach Standort')).toHaveAttribute('aria-pressed', 'true');
  await expect(tree(page).locator('.site-name')).toHaveText(['Werkhof', 'Anbau', 'Keller', 'Ohne Standort']);
  // Anlegen, Umsortieren und Löschen gibt es nur in der Anlagenansicht.
  for (const name of ['+ Anlage', '+ Schrank', '+ Seite', 'Löschen', 'Nach oben', 'Nach unten']) await expect(tree(page).getByRole('button', { name })).toHaveCount(0);

  // Wählen und Seite öffnen.
  await tree(page).locator('.node.locations .label').filter({ hasText: '+S1' }).click();
  await expect(props.getByLabel('Raum', { exact: true })).toHaveValue('Keller');
  await tree(page).locator('.node.pages .label').click();
  await expect(canvas(page)).toBeVisible();

  // Die Wahl bleibt je Browser gemerkt.
  await openProject(page, id);
  await expect(view('nach Standort')).toHaveAttribute('aria-pressed', 'true');
  await expect(tree(page).locator('.site-name').first()).toHaveText('Werkhof');
  await view('nach Anlage').click();
  await expect(tree(page).getByRole('button', { name: '+ Anlage' })).toBeVisible();
  await expect(tree(page).locator('.site-name')).toHaveCount(0);
});
