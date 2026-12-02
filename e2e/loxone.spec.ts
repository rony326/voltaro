import { addCabinet, expect, team, test, tree } from './helpers';
import { canvas, click, notes, place } from './editor';

const noteTexts = (page: Parameters<typeof canvas>[0]) => notes(page).locator('text').allTextContents();

test('Loxone-Kanal einem Kontakt im Strompfad zuordnen: Spiegel am Gerät, Rückverweis am Kontakt', async ({ open }) => {
  const { page } = (await team(open, [])).admin;
  await addCabinet(page);
  const row = tree(page).locator('.node.locations').first();
  await row.hover();
  await row.getByRole('button', { name: '+ Seite' }).click();
  await expect(canvas(page)).toBeVisible();
  await place(page, 'Miniserver', 250, 120);
  await place(page, 'Kanalkontakt', 80, 100);
  await click(page, 80, 100);
  // Ohne Gerät mit Kanälen: Hinweis statt Liste.
  await expect(page.getByTestId('channel-none')).toBeVisible();
  const device = page.getByLabel('Betriebsmittel', { exact: true });
  const own = await device.inputValue();
  const miniserver = await device.locator('option').evaluateAll((all, current) => all.map((o) => (o as HTMLOptionElement).value).find((v) => v !== current)!, own);
  await device.selectOption(miniserver);
  const channel = page.getByLabel('Kanal', { exact: true });
  await expect(channel.locator('option')).toHaveCount(21);
  await channel.selectOption({ label: 'Q1 · Relaisausgang' });
  await expect(channel).toHaveValue('Q1');
  await expect.poll(() => noteTexts(page)).toEqual(expect.arrayContaining([expect.stringMatching(/^Q1\.1\/Q1\.2 {2}1\.\d+$/), expect.stringMatching(/^\(1\.\d+\)$/)]));
  // Ein zweiter Kanalkontakt sieht Q1 als belegt.
  await page.keyboard.press('Escape');
  await place(page, 'Kanalkontakt', 120, 100);
  await click(page, 120, 100);
  await page.getByLabel('Betriebsmittel', { exact: true }).selectOption(miniserver);
  await expect(page.getByLabel('Kanal', { exact: true }).locator('option', { hasText: /^Q1 · Relaisausgang \(belegt 1\.\d+\)$/ })).toHaveCount(1);
  // Klick auf den Spiegel springt zum Kontakt.
  await page.keyboard.press('Escape');
  await notes(page).filter({ hasText: /^Q1\.1\/Q1\.2/ }).click();
  await expect(page.getByLabel('Kanal', { exact: true })).toHaveValue('Q1');
  // «Kein Kanal» setzt den Kontakt auf «?» zurück, der Spiegel zeigt «?».
  await page.getByLabel('Kanal', { exact: true }).selectOption({ label: 'Kein Kanal' });
  await expect(page.getByLabel('Kanal', { exact: true })).toHaveValue('');
  await expect.poll(() => noteTexts(page)).toEqual(expect.arrayContaining([expect.stringMatching(/^\?  1\.\d+$/)]));
});

test('Schliesser am Miniserver: Kanal Q1 ersetzt 13/14, «Kein Kanal» gibt die Nummer zurück', async ({ open }) => {
  const { page } = (await team(open, [])).admin;
  await addCabinet(page);
  const row = tree(page).locator('.node.locations').first();
  await row.hover();
  await row.getByRole('button', { name: '+ Seite' }).click();
  await expect(canvas(page)).toBeVisible();
  await place(page, 'Miniserver', 250, 120);
  await place(page, 'Schliesser', 80, 100);
  await click(page, 80, 100);
  // Ohne Gerät mit Kanälen kein Feld.
  await expect(page.getByLabel('Kanal', { exact: true })).toHaveCount(0);
  const device = page.getByLabel('Betriebsmittel', { exact: true });
  const own = await device.inputValue();
  const miniserver = await device.locator('option').evaluateAll((all, current) => all.map((o) => (o as HTMLOptionElement).value).find((v) => v !== current)!, own);
  await device.selectOption(miniserver);
  await expect.poll(() => noteTexts(page)).toEqual(expect.arrayContaining([expect.stringMatching(/^13\/14 {2}1\.\d+$/)]));
  const channel = page.getByLabel('Kanal', { exact: true });
  // Nur die Relais passen zum Schliesser.
  await expect(channel.locator('option')).toHaveCount(9);
  await channel.selectOption({ label: 'Q1 · Relaisausgang' });
  await expect.poll(() => noteTexts(page)).toEqual(expect.arrayContaining([expect.stringMatching(/^Q1\.1\/Q1\.2 {2}1\.\d+$/)]));
  await channel.selectOption({ label: 'Kein Kanal' });
  await expect.poll(() => noteTexts(page)).toEqual(expect.arrayContaining([expect.stringMatching(/^13\/14 {2}1\.\d+$/)]));
});
