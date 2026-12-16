import type { Page } from '@playwright/test';
import { addCabinet, expect, setField, team, test, tree } from './helpers';
import { at, canvas, click, drag, elements, place } from './editor';

/** Fügt am ersten Schrank eine Seite an: «+ Seite» oder «+ Front». */
async function addPage(page: Page, button: string) {
  const row = tree(page).locator('.node.locations').first();
  await row.hover();
  await row.getByRole('button', { name: button, exact: true }).click();
  await expect(canvas(page)).toBeVisible();
}
const paperWidth = async (page: Page) => Number(await canvas(page).locator('rect.paper').getAttribute('width'));
const cabinetDevices = (page: Page) => page.getByRole('group', { name: 'Gerät aus dem Schrank' });

test('Front-Seite: Gehäuse, Ausschnitt, Gerät aus dem Schrank, Massstab; Leser ändert nichts', async ({ open }) => {
  const { admin: { page: a }, members: [reader] } = await team(open, ['reader']);
  const r = reader!.page;
  await addCabinet(a);

  // Im Stromlaufplan zwei Geräte mit Beschriftung.
  await addPage(a, '+ Seite');
  await place(a, 'Not-Halt Öffner', 100, 100);
  await place(a, 'Schützspule', 200, 100);
  for (const [x, label] of [[100, 'Not-Halt'], [200, 'Netz']] as const) {
    await click(a, x, 100);
    await a.getByText('Angaben zum Betriebsmittel').click();
    await setField(a, 'Beschriftung', label);
    await a.keyboard.press('Escape');
  }

  await addPage(a, '+ Front');
  // Das Schriftfeld nennt die Seitenart mit dem Massstab, nicht «Stromlaufplan».
  await expect(canvas(a).locator('text', { hasText: 'Front (1:5)' })).toHaveCount(1);
  await expect(canvas(a).locator('text', { hasText: 'Stromlaufplan' })).toHaveCount(0);
  // Keine Leitungen und Schienen auf einer Front; die Palette zeigt nur Ansichten.
  const toolbar = a.getByRole('toolbar');
  await expect(toolbar.getByRole('button', { name: 'Verbinden (W)' })).toHaveCount(0);
  await expect(toolbar.getByRole('button', { name: /Schiene/ })).toHaveCount(0);
  await expect(a.getByRole('button', { name: /Gerätekasten/ })).toHaveCount(0);
  await expect(a.getByLabel('Bibliothek')).toHaveValue('front22');
  const width5 = await paperWidth(a);

  // Gehäuse aufziehen (Masse in echten mm), Ausschnitt per Klick.
  await toolbar.getByRole('button', { name: 'Gehäuse', exact: true }).click();
  await drag(a, [200, 200], [800, 1200]);
  await expect(elements(a, 'panel')).toHaveCount(1);
  const props = a.getByRole('region', { name: 'Eigenschaften' });
  await expect(props.getByLabel('Breite (mm)')).toHaveValue('600');
  await setField(a, 'Höhe (mm)', '900');
  await expect(props.getByLabel('Höhe (mm)')).toHaveValue('900');
  await setField(a, 'Breite (mm)', '601');
  await expect(props.getByRole('alert')).toHaveText('Masse im Raster von 2,5 mm, grösser als 0.');
  await a.keyboard.press('Escape');
  await toolbar.getByRole('button', { name: 'Ausschnitt', exact: true }).click();
  await click(a, 300, 300);
  await expect(elements(a, 'cutout')).toHaveCount(1);
  await expect(props.getByLabel('Durchmesser (mm)')).toHaveValue('22,5');
  await a.keyboard.press('Escape');
  const openings = canvas(a).getByTestId('opening-count');
  await expect(openings).toHaveText('Ausschnitte: 1');

  // Gerät aus dem Schrank: Not-Halt mit vorgeschlagener Ansicht, beschriftet mit Kennzeichen und Bezeichnung.
  const devices = cabinetDevices(a);
  await expect(devices.getByRole('combobox', { name: /^Ansicht -/ })).toHaveCount(2);
  const notaus = devices.getByRole('button', { name: /Not-Halt/ });
  const tag = (await notaus.innerText()).split(' ')[0]!;
  await expect(devices.getByRole('combobox', { name: `Ansicht ${tag}` })).toHaveValue('front22-view:notaus');
  await notaus.click();
  await click(a, 500, 400);
  await expect(elements(a, 'placement')).toHaveCount(1);
  await expect(canvas(a).locator('[data-kind="placement"] text', { hasText: tag })).toHaveCount(1);
  await expect(canvas(a).locator('[data-kind="placement"] text', { hasText: 'Not-Halt' })).toHaveCount(1);
  await expect(devices.getByRole('button', { name: /Not-Halt/ })).toHaveCount(0);
  await a.keyboard.press('Escape');
  // Berechnet: freier Ausschnitt und Bohrung des Not-Halts.
  await expect(openings).toHaveText('Ausschnitte: 2');

  // Gehäuse am Rand wählen, löschen, rückgängig.
  await click(a, 200, 600);
  await expect(canvas(a).locator('[data-kind="panel"].selected')).toHaveCount(1);
  await a.keyboard.press('Delete');
  await expect(elements(a, 'panel')).toHaveCount(0);
  await a.keyboard.press('Control+z');
  await expect(elements(a, 'panel')).toHaveCount(1);
  await a.keyboard.press('Escape');

  // Massstab 1:10: Rahmen doppelt so gross.
  await a.keyboard.press('Escape');
  await a.getByRole('region', { name: 'Eigenschaften' }).getByLabel('Massstab').selectOption('10');
  await expect(canvas(a).locator('text', { hasText: 'Front (1:10)' })).toHaveCount(1);
  expect(await paperWidth(a)).toBe(width5 * 2);

  // Zoom bei 1:10: Das eingepasste Blatt liegt unter der festen Grenze; ein Radschritt springt nicht, Wegzoomen erreicht wieder das ganze Blatt.
  const zoom = async () => Number((await canvas(a).locator('svg').first().getAttribute('data-view'))!.split(',')[2]);
  await a.keyboard.press('f');
  const fit = await zoom();
  expect(fit).toBeLessThan(0.005);
  const middle = await at(a, 1000, 700);
  await a.mouse.move(middle.x, middle.y);
  await a.mouse.wheel(0, -100);
  await expect.poll(zoom).toBeGreaterThan(fit);
  expect(await zoom()).toBeLessThan(fit * 1.3);
  for (let i = 0; i < 5; i++) await a.mouse.wheel(0, 400);
  await expect.poll(zoom).toBeCloseTo(fit, 6);

  // Einfügen: Schemainhalt kommt nicht auf die Front, eine kopierte Frontansicht wird ein neues Betriebsmittel.
  await tree(a).locator('.node.pages .label').nth(0).click();
  await canvas(a).click({ position: { x: 5, y: 5 } });
  await a.keyboard.press('Control+a');
  await a.keyboard.press('Control+c');
  await tree(a).locator('.node.pages .label').nth(1).click();
  await canvas(a).click({ position: { x: 5, y: 5 } });
  await a.keyboard.press('Control+v');
  await expect(a.getByRole('alert').filter({ hasText: 'Auf einer Front stehen nur Ansichtssymbole.' })).toBeVisible();
  await expect(a.getByTestId('tool-hint')).not.toContainText('Einfügen');
  await click(a, 500, 400);
  await expect(elements(a, 'placement')).toHaveCount(1);
  await a.keyboard.press('Control+c');
  await a.keyboard.press('Control+v');
  await click(a, 700, 800);
  await expect(elements(a, 'placement')).toHaveCount(2);
  await a.keyboard.press('Escape');
  await a.keyboard.press('Escape');
  await a.keyboard.press('Escape');
  await expect(canvas(a).locator('[data-kind="placement"] text', { hasText: tag })).toHaveCount(1);
  await expect(elements(a, 'connection')).toHaveCount(0);
  // Die Kopie lässt sich nicht dem Betriebsmittel zuordnen, das schon auf der Front steht.
  await click(a, 700, 800);
  const choice = a.getByRole('region', { name: 'Eigenschaften' }).getByLabel('Betriebsmittel', { exact: true });
  await expect(choice.locator('option')).not.toHaveCount(0);
  await expect(choice.locator('option', { hasText: new RegExp(`${tag.replace(/[-.]/g, '\\$&')}(\\s|$)`) })).toHaveCount(0);
  await a.keyboard.press('Escape');
  await a.keyboard.press('Control+z');
  await expect(elements(a, 'placement')).toHaveCount(1);

  // Neu laden: alles noch da.
  await a.reload();
  await tree(a).locator('.node.pages .label').nth(1).click();
  await expect(elements(a, 'panel')).toHaveCount(1);
  await expect(elements(a, 'cutout')).toHaveCount(1);
  await expect(canvas(a).locator('[data-kind="placement"] text', { hasText: tag })).toHaveCount(1);
  expect(await paperWidth(a)).toBe(width5 * 2);

  // Leser: sieht alles, Werkzeuge und Massstab gesperrt.
  await tree(r).locator('.node.pages .label').nth(1).click();
  await expect(elements(r, 'panel')).toHaveCount(1);
  await expect(canvas(r).locator('[data-kind="placement"] text', { hasText: tag })).toHaveCount(1);
  await expect(r.getByRole('toolbar').getByRole('button', { name: 'Gehäuse', exact: true })).toHaveCount(0);
  await expect(cabinetDevices(r)).toHaveCount(0);
  await expect(canvas(r).getByTestId('opening-count')).toHaveText('Ausschnitte: 2');
  await expect(r.getByRole('region', { name: 'Eigenschaften' }).getByLabel('Massstab')).toBeDisabled();
  await click(r, 200, 600);
  await expect(r.getByRole('region', { name: 'Eigenschaften' }).getByLabel('Höhe (mm)')).toHaveJSProperty('readOnly', true);
  await r.keyboard.press('Delete');
  await expect(elements(r, 'panel')).toHaveCount(1);
});

test('Front-Seite: wählbares Raster und Fluchten mit Hilfslinie', async ({ open }) => {
  const { admin: { page: a } } = await team(open, []);
  await addCabinet(a);
  await addPage(a, '+ Front');
  const toolbar = a.getByRole('toolbar');
  const props = a.getByRole('region', { name: 'Eigenschaften' });
  const grid = toolbar.getByLabel('Raster');
  await expect(grid).toHaveValue('1000');
  const dots = canvas(a).locator('defs pattern');
  await expect(dots).toHaveAttribute('width', '1000');

  // Raster 50 mm: Das Gehäuse rastet beim Aufziehen darauf.
  await grid.selectOption('5000');
  await expect(dots).toHaveAttribute('width', '5000');
  await toolbar.getByRole('button', { name: 'Gehäuse', exact: true }).click();
  await drag(a, [212, 188], [788, 1212]);
  await expect(props.getByLabel('Breite (mm)')).toHaveValue('600');
  await expect(props.getByLabel('Höhe (mm)')).toHaveValue('1000');
  await a.keyboard.press('Escape');

  // Erster Ausschnitt im Raster; der zweite fluchtet 3 mm daneben mit ihm, die Hilfslinie zeigt es.
  await grid.selectOption('1000');
  await toolbar.getByRole('button', { name: 'Ausschnitt', exact: true }).click();
  await click(a, 350, 400);
  await expect(elements(a, 'cutout')).toHaveCount(1);
  const near = await at(a, 353, 600);
  await a.mouse.move(near.x, near.y);
  await expect(a.getByTestId('guide')).toHaveCount(1);
  await expect(a.getByTestId('guide')).toHaveAttribute('x1', '35000');
  await a.screenshot({ path: process.env.SHOT ?? 'test-results/front-fluchten.png' });
  await click(a, 353, 600);
  await expect(elements(a, 'cutout')).toHaveCount(2);
  await a.keyboard.press('Escape');
  await a.keyboard.press('Escape');
  await expect(a.getByTestId('guide')).toHaveCount(0);

  // Die Wahl bleibt nach dem Neuladen.
  await grid.selectOption('2500');
  await a.reload();
  await tree(a).locator('.node.pages .label').nth(0).click();
  await expect(a.getByRole('toolbar').getByLabel('Raster')).toHaveValue('2500');
});
