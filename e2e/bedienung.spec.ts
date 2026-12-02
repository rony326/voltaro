import { addCabinet, expect, team, test, tree } from './helpers';
import { at, canvas, click, elements, openPage, place } from './editor';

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
  await click(page, 160, 60); // nächster LS rechts vom ersten: das Fenster liegt darunter und verdeckt die Stelle nicht
  await expect(elements(page, 'placement')).toHaveCount(2);
  await expect(menu).toHaveCount(1);
  // Das neue Fenster steht unterhalb des eben gesetzten Symbols und überdeckt es nicht.
  const symbol = (await elements(page, 'placement').nth(1).boundingBox())!, win = (await menu.boundingBox())!;
  expect(win.y).toBeGreaterThanOrEqual(symbol.y + symbol.height);
  expect(win.x < symbol.x + symbol.width && symbol.x < win.x + win.width && win.y < symbol.y + symbol.height && symbol.y < win.y + win.height).toBe(false);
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
  await expect(canvas(page)).toContainText('Steckdosen'); // bricht um: «Steckdosen» / «Küche»
  await expect(canvas(page)).toContainText('Küche');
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

test('Schnellfenster bei Leserecht: per Rechtsklick nur zum Ansehen, nie automatisch', async ({ open }) => {
  const { admin: { page: a }, members: [reader] } = await sheet(open, ['reader']);
  const r = reader!.page;
  await a.getByLabel('Symbol suchen').fill('Leitungsschutzschalter 1');
  await a.getByLabel('Symbol suchen').press('Enter');
  await click(a, 100, 60);
  const menuA = a.getByRole('dialog', { name: 'Schnellfenster' });
  await menuA.getByRole('group', { name: 'Kenndaten' }).getByRole('button', { name: 'C13' }).click();
  await menuA.getByLabel('Funktion', { exact: true }).fill('Steckdosen Küche');
  await menuA.getByLabel('Funktion', { exact: true }).press('Enter');
  await a.keyboard.press('Escape');
  await a.keyboard.press('Escape');
  await a.keyboard.press('Escape');
  await expect(elements(r, 'placement')).toHaveCount(1);
  const menu = r.getByRole('dialog', { name: 'Schnellfenster' });
  await expect(menu).toHaveCount(0); // beim Leser öffnet nichts von selbst
  const p = await at(r, 100, 60);
  await r.mouse.click(p.x, p.y, { button: 'right' });
  await expect(menu).toBeVisible();
  await expect(menu.getByLabel('Funktion', { exact: true })).toHaveValue('Steckdosen Küche');
  for (const input of await menu.locator('input').all()) await expect(input).toHaveJSProperty('readOnly', true);
  // Die Schaltfläche «…» klappt nur weitere Werte auf (zum Ansehen erlaubt); alle Wertschaltflächen sind gesperrt.
  const chips = menu.getByRole('group', { name: 'Kenndaten' }).locator('button:not([aria-expanded])');
  await expect(chips.first()).toBeVisible();
  for (const chip of await chips.all()) await expect(chip).toBeDisabled();
});

test('Schnellfenster bleibt in der Zeichenfläche, auch am rechten Rand', async ({ open }) => {
  const { admin: { page } } = await sheet(open, []);
  await page.getByLabel('Symbol suchen').fill('Leitungsschutzschalter 1');
  await page.getByLabel('Symbol suchen').press('Enter');
  // Weltposition (mm) ganz rechts im sichtbaren Teil der Zeichenfläche.
  const area = (await canvas(page).boundingBox())!;
  const [a, b] = [await at(page, 0, 60), await at(page, 100, 60)];
  const mm = Math.floor(((area.x + area.width - 30 - a.x) / (b.x - a.x)) * 100);
  await click(page, mm, 60);
  const menu = page.getByRole('dialog', { name: 'Schnellfenster' });
  await expect(menu).toBeVisible();
  const win = (await menu.boundingBox())!, box = (await canvas(page).boundingBox())!;
  expect(win.x).toBeGreaterThanOrEqual(box.x);
  expect(win.y).toBeGreaterThanOrEqual(box.y);
  expect(win.x + win.width).toBeLessThanOrEqual(box.x + box.width);
  expect(win.y + win.height).toBeLessThanOrEqual(box.y + box.height);
});

async function placeWithMenu(page: Parameters<typeof click>[0]) {
  await page.getByLabel('Symbol suchen').fill('Leitungsschutzschalter 1');
  await page.getByLabel('Symbol suchen').press('Enter');
  await click(page, 100, 60);
  const menu = page.getByRole('dialog', { name: 'Schnellfenster' });
  await expect(menu).toBeVisible();
  return menu;
}

test('Text im Schnellfenster erscheint nach der Tipp-Pause ohne Enter, ein Rückgängig-Schritt', async ({ open }) => {
  const { admin: { page } } = await sheet(open, []);
  const menu = await placeWithMenu(page);
  const purpose = menu.getByLabel('Funktion', { exact: true });
  await purpose.pressSequentially('Steckdosen', { delay: 30 });
  await page.waitForTimeout(800);
  await purpose.pressSequentially(' Küche', { delay: 30 });
  await page.waitForTimeout(800);
  await expect(canvas(page)).toContainText('Steckdosen');
  await expect(canvas(page)).toContainText('Küche');
  await menu.getByRole('heading').click(); // Feld verlassen, Fenster bleibt
  await canvas(page).focus();
  await page.keyboard.press('Control+z');
  await expect(purpose).toHaveValue('');
  await expect(canvas(page)).not.toContainText('Steckdosen');
});

test('Esc im Schnellfenster nach der Pause: ein Rückgängig nimmt das Symbol zurück, kein leerer Schritt', async ({ open }) => {
  const { admin: { page } } = await sheet(open, []);
  const menu = await placeWithMenu(page);
  await menu.getByLabel('Funktion', { exact: true }).pressSequentially('Steckdosen', { delay: 30 });
  await page.waitForTimeout(800);
  await expect(canvas(page)).toContainText('Steckdosen');
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(canvas(page)).not.toContainText('Steckdosen');
  await page.keyboard.press('Control+z');
  await expect(elements(page, 'placement')).toHaveCount(0);
});

test('Text im Schnellfenster geht beim sofortigen Schliessen nicht verloren', async ({ open }) => {
  const { admin: { page } } = await sheet(open, []);
  const menu = await placeWithMenu(page);
  await menu.getByLabel('Funktion', { exact: true }).fill('Steckdosen Küche');
  await click(page, 200, 150); // Klick ins Blatt neben dem Fenster: schliesst es sofort
  await expect(menu).toHaveCount(1); // das neue Symbol öffnet sein eigenes Fenster
  await expect(canvas(page)).toContainText('Steckdosen');
  await expect(canvas(page)).toContainText('Küche');
});

test('Eigenschaften: Esc stellt das Kennzeichen her, Rückgängig landet nicht auf einem Zwischenstand', async ({ open }) => {
  const { admin: { page } } = await sheet(open, []);
  await place(page, 'Leitungsschutzschalter 1', 100, 60);
  await click(page, 100, 60);
  const tag = page.getByRole('region', { name: 'Eigenschaften' }).getByLabel('Betriebsmittelkennzeichen', { exact: true });
  const old = await tag.inputValue();
  const purpose = page.getByRole('region', { name: 'Eigenschaften' }).getByLabel('Verwendungszweck', { exact: true });
  await purpose.fill('Früher');
  await purpose.press('Enter'); // frühere, andere Änderung
  await expect(canvas(page)).toContainText('Früher');
  await tag.pressSequentially('X9', { delay: 30 });
  await page.waitForTimeout(800);
  await expect(canvas(page)).toContainText('X9');
  await tag.press('Escape');
  await expect(tag).toHaveValue(old);
  await expect(tag.locator('xpath=ancestor::div[contains(@class,"field")]')).toContainText('Automatischer Vorschlag'); // bleibt automatisch
  await expect(canvas(page)).not.toContainText('X9');
  await canvas(page).focus();
  await page.keyboard.press('Control+z');
  await expect(tag).toHaveValue(old); // kein Zwischenstand
  await expect(purpose).toHaveValue(''); // der erste Schritt nimmt die frühere Änderung zurück, keinen leeren Schritt
  await expect(canvas(page)).not.toContainText('Früher');
});

test('Fremde Änderung während des Tippens: kein Überschreiben, Hinweis «inzwischen geändert»', async ({ open }) => {
  const t = await team(open, ['editor']);
  await addCabinet(t.admin.page);
  const a = t.admin.page, b = t.members[0]!.page;
  await tree(a).locator('.node.locations .label').first().click();
  await tree(b).locator('.node.locations .label').first().click();
  const fa = a.getByRole('region', { name: 'Eigenschaften' }).getByLabel('Kennzeichen', { exact: true });
  const fb = b.getByRole('region', { name: 'Eigenschaften' }).getByLabel('Kennzeichen', { exact: true });
  await fa.fill('');
  await fa.pressSequentially('+A1', { delay: 30 });
  await page_wait(a);
  await expect(fb).toHaveValue('+A1'); // erste Übernahme kam an
  await fb.fill('+B');
  await fb.press('Enter');
  await expect(fb).toHaveValue('+B');
  await expect(tree(a).getByText('+B')).toBeVisible(); // bei A angekommen
  await fa.pressSequentially('2', { delay: 30 });
  await page_wait(a);
  await expect(a.getByText('Inzwischen geändert auf «+B».')).toBeVisible();
  await expect(fb).toHaveValue('+B'); // nichts überschrieben
  await expect(tree(b).getByText('+B')).toBeVisible();
});

test('Freier Text: Änderung ohne Enter erscheint nach der Pause am Blatt', async ({ open }) => {
  const { admin: { page } } = await sheet(open, []);
  await canvas(page).focus();
  await page.keyboard.press('t');
  await click(page, 100, 60);
  await expect(elements(page, 'text')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await click(page, 100, 60);
  const field = page.getByRole('region', { name: 'Eigenschaften' }).getByLabel('Text', { exact: true });
  await field.fill('Halle zwei');
  await page.waitForTimeout(800);
  await expect(canvas(page)).toContainText('Halle zwei');
});

const page_wait = (p: Parameters<typeof click>[0]) => p.waitForTimeout(800);
