import { addCabinet, confirmAsk, expect, team, test, tree } from './helpers';
import { canvas } from './editor';

test('Rückfragen sind eigene Fenster: Abbrechen und Esc ändern nichts, die Handlung steht auf dem Knopf', async ({ open }) => {
  const { page } = (await team(open, [])).admin;
  await addCabinet(page);
  const row = tree(page).locator('.node.locations').first();
  await row.hover();
  await row.getByRole('button', { name: '+ Seite' }).click();
  await expect(canvas(page)).toBeVisible();
  const ask = page.getByTestId('ask');
  const paths = () => page.getByRole('dialog').getByLabel('Pfade je Blatt A3 quer');
  await page.getByRole('button', { name: 'Einstellungen' }).click();
  await expect(paths()).toHaveValue('10');

  // Abbrechen: Die Auswahl springt auf den alten Wert zurück.
  await paths().selectOption('8');
  await expect(ask).toContainText('Eine andere Pfadanzahl');
  await expect(ask.getByRole('button', { name: 'Abbrechen' })).toBeFocused();
  await ask.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(ask).toHaveCount(0);
  await expect(paths()).toHaveValue('10');

  // Esc bricht ebenso ab, und das Einstellungsfenster bleibt offen.
  await paths().selectOption('8');
  await expect(ask).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(ask).toHaveCount(0);
  await expect(paths()).toHaveValue('10');

  // Die Handlung trägt ihren eigenen Namen.
  await paths().selectOption('8');
  await expect(ask.getByRole('button', { name: 'OK' })).toHaveCount(0);
  await confirmAsk(page, 'Ändern');
  await expect(paths()).toHaveValue('8');
});
