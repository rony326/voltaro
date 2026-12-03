import fs from 'node:fs';
import { addCabinet, expect, setField, team, test, tree, showTab } from './helpers';
import { canvas, click, elements, notes, openPage, place, wire } from './editor';

type Open = Parameters<typeof team>[0];
/** Zwei Schränke mit je einer Seite. */
async function twoCabinets(open: Open, roles: string[]) {
  const t = await team(open, roles);
  const a = t.admin.page;
  await addCabinet(a);
  /** Die Schaltflächen einer Zeile erscheinen erst beim Darüberfahren. */
  const addPage = async (cabinet: number) => {
    const row = tree(a).locator('.node.locations').nth(cabinet);
    await row.hover();
    await row.getByRole('button', { name: '+ Seite' }).click();
    await expect(tree(a).locator('.node.pages')).toHaveCount(cabinet + 1);
  };
  await addPage(0);
  await tree(a).locator('.node.plants').hover();
  await a.getByRole('button', { name: '+ Schrank' }).click();
  await addPage(1);
  for (const m of [t.admin, ...t.members]) await expect(tree(m.page).locator('.node.pages')).toHaveCount(2);
  return t;
}
const noteTexts = (page: Parameters<typeof canvas>[0]) => notes(page).locator('text').allTextContents();

test('Verweise über Schränke: setzen, springen, umbenennen, trennen', async ({ open }) => {
  const { admin, members: [editor] } = await twoCabinets(open, ['editor']);
  const a = admin.page, b = editor!.page;
  await openPage(a, 1);
  await place(a, 'Abbruchstelle', 100, 100);
  await openPage(a, 0);
  await place(a, 'Abbruchstelle', 100, 100);
  await showTab(a, /^Prüfungen/);
  await expect(a.getByText('Offener Verweis: Abbruchstelle ohne Ziel')).toHaveCount(2);
  await click(a, 100, 100);
  await showTab(a, 'Eigenschaften');
  await a.getByRole('button', { name: 'Ziel anklicken' }).click();
  await openPage(a, 1);
  await click(a, 100, 100);
  // Zurück bei der Quelle, mit vollem Kennzeichen des anderen Schranks.
  await expect.poll(() => noteTexts(a)).toContain('→ +S2/1.3');
  await expect(a.getByText('Offener Verweis: Abbruchstelle ohne Ziel')).toHaveCount(0);
  await openPage(b, 1);
  await expect.poll(() => noteTexts(b)).toContain('→ +S1/1.3');
  await tree(a).locator('.node.locations .label').first().click();
  await setField(a, 'Kennzeichen', '+HV');
  await expect.poll(() => noteTexts(b)).toContain('→ +HV/1.3');
  // Klick auf den Verweis springt zum Ziel.
  await notes(b).filter({ hasText: '+HV/1.3' }).click();
  await expect.poll(() => noteTexts(b)).toContain('→ +S2/1.3');
  await expect(b.getByRole('region', { name: 'Verweis' })).toBeVisible();
  await b.getByRole('button', { name: 'Verweis trennen' }).count().then(async (n) => { if (n === 0) await notes(b).filter({ hasText: '+S2/1.3' }).click(); });
  await b.getByRole('button', { name: 'Verweis trennen' }).click();
  await showTab(b, /^Prüfungen/);
  await expect(b.getByText('Offener Verweis: Abbruchstelle ohne Ziel')).toHaveCount(2);
  await showTab(b, 'Eigenschaften');
  await b.getByLabel('Freitext-Verweis').fill('Halle 2');
  await b.getByLabel('Freitext-Verweis').press('Enter');
  await showTab(b, /^Prüfungen/);
  await expect(b.getByText('Ungeprüfter Verweis: Halle 2')).toBeVisible();
  await showTab(b, 'Eigenschaften');
  await b.getByRole('button', { name: 'Ziel suchen' }).click();
  await b.getByRole('region', { name: 'Verweis' }).getByRole('button', { name: /\+S2\/1\.3/ }).click();
  await showTab(b, /^Prüfungen/);
  await expect(b.getByText('Ungeprüfter Verweis: Halle 2')).toHaveCount(0);
});

test('Nummerierung nach Seite und Pfad, Zusatz, fixierte Werte überleben Neunummerieren', async ({ open }) => {
  const { admin: { page } } = await twoCabinets(open, []);
  await openPage(page, 0);
  const tags = () => elements(page, 'placement').locator('text').filter({ hasText: /^-/ }).allTextContents().then((t) => t.sort());
  await place(page, 'Schalter rastend', 100, 60);
  await place(page, 'Schalter rastend', 100, 110);
  await expect.poll(tags).toEqual(['-1S3', '-1S3.1']);
  await click(page, 100, 110);
  await setField(page, 'Betriebsmittelkennzeichen', '-S99');
  await place(page, 'Schalter rastend', 200, 60);
  await expect.poll(tags).toEqual(['-1S3', '-1S5', '-S99']);
  await page.getByRole('button', { name: 'Einstellungen' }).click();
  await page.getByRole('dialog').getByLabel('Format', { exact: true }).fill('-{letter}{n}');
  await page.getByRole('dialog').getByLabel('Format', { exact: true }).press('Enter');
  await page.getByRole('dialog').getByRole('button', { name: 'Schliessen' }).click();
  await page.getByRole('button', { name: 'Neu nummerieren' }).click();
  await expect(page.getByRole('dialog').getByRole('row')).toHaveCount(3);
  await page.getByRole('button', { name: '2 Änderungen übernehmen' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Schliessen' }).click();
  await expect.poll(tags).toEqual(['-S1', '-S2', '-S99']);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect.poll(tags).toEqual(['-1S3', '-1S5', '-S99']);
});

test('Kontaktspiegel über Schränke und Potenzialkonflikt', async ({ open }) => {
  const { admin: { page } } = await twoCabinets(open, []);
  await openPage(page, 0);
  await place(page, 'Schützspule', 100, 100);
  await openPage(page, 1);
  await place(page, 'Schliesser', 140, 100);
  await click(page, 140, 100);
  await page.getByLabel('Betriebsmittel', { exact: true }).selectOption({ label: '=A1+S1-1Q3' });
  await expect.poll(() => noteTexts(page)).toContain('(+S1/1.3)');
  await notes(page).filter({ hasText: '+S1/1.3' }).click();
  await expect.poll(() => noteTexts(page)).toContain('13/14  +S2/1.4');
  await page.keyboard.press('Escape');
  await place(page, 'Abbruchstelle', 200, 60);
  await place(page, 'Abbruchstelle', 200, 120);
  await wire(page, [200, 62.5], [200, 122.5]);
  for (const [y, name] of [[60, 'L1'], [120, 'N']] as const) {
    await canvas(page).focus();
    await page.keyboard.press('Escape');
    await click(page, 200, y - 1);
    await page.getByLabel('Neues Potenzial').fill(name);
    await page.getByLabel('Neues Potenzial').press('Enter');
  }
  await showTab(page, /^Prüfungen/);
  await expect(page.getByText('Widersprüchliche Potenziale in einem Netz: L1 / N')).toBeVisible();
});

test('zwei Öffner einem Relais zuordnen: fortlaufende Anschlussnummern', async ({ open }) => {
  const { admin: { page } } = await twoCabinets(open, []);
  await openPage(page, 0);
  await place(page, 'Relaisspule', 60, 100);
  await place(page, 'Öffner', 140, 100);
  await place(page, 'Öffner', 180, 100);
  await click(page, 60, 100);
  const relay = await page.getByTestId('designation').textContent();
  for (const x of [140, 180]) {
    await canvas(page).focus();
    await page.keyboard.press('Escape');
    await click(page, x, 100);
    await page.getByLabel('Betriebsmittel', { exact: true }).selectOption({ label: relay! });
    await expect(page.getByTestId('designation')).toHaveText(relay!);
  }
  // Kontaktspiegel unter der Spule zeigt die vergebenen Nummern.
  await expect.poll(async () => (await noteTexts(page)).map((t) => t.split(' ')[0])).toEqual(expect.arrayContaining(['11/12', '21/22']));
  await expect(page.getByText(/Anschlussnummern an .* mehrfach vergeben/)).toHaveCount(0);
});

test('Verwendungszweck steht beim Kennzeichen, in der Betriebsmittelauswahl und in der Suche', async ({ open }) => {
  const { admin: { page } } = await twoCabinets(open, []);
  await openPage(page, 0);
  await place(page, 'Relaisspule', 60, 100);
  await place(page, 'Relaisspule', 100, 100);
  await place(page, 'Schliesser', 140, 100);
  await click(page, 100, 100);
  const other = (await page.getByTestId('designation').textContent())!;
  await canvas(page).focus();
  await page.keyboard.press('Escape');
  await click(page, 60, 100);
  const relay = (await page.getByTestId('designation').textContent())!;
  // Ohne Aufklappen sichtbar und nur einmal vorhanden.
  await expect(page.getByLabel('Verwendungszweck', { exact: true })).toBeVisible();
  await setField(page, 'Verwendungszweck', 'Audio ELA');
  await expect(page.getByLabel('Verwendungszweck', { exact: true })).toHaveCount(1);
  await expect(page.locator('details.device-data')).not.toHaveAttribute('open');
  await canvas(page).focus();
  await page.keyboard.press('Escape');
  await click(page, 140, 100);
  const select = page.getByLabel('Betriebsmittel', { exact: true });
  const options = select.locator('option');
  await expect(options.filter({ hasText: relay })).toHaveText(`${relay} · Audio ELA`);
  await expect(options.filter({ hasText: other })).toHaveText(other);
  await page.getByLabel('Betriebsmittel suchen').fill('audio');
  // Das eigene Betriebsmittel bleibt immer wählbar.
  await expect(options).toHaveCount(2);
  await expect(options.filter({ hasText: other })).toHaveCount(0);
  await select.selectOption({ label: `${relay} · Audio ELA` });
  await expect(page.getByTestId('designation')).toHaveText(relay);
});

test('gleichzeitig offline gesetzte Verweisziele werden angezeigt und aufgelöst', async ({ open }) => {
  const { admin, members: [editor] } = await twoCabinets(open, ['editor']);
  const a = admin.page, b = editor!.page;
  await openPage(a, 0);
  for (const x of [60, 100, 140]) await place(a, 'Abbruchstelle', x, 100);
  await openPage(b, 0);
  await expect(elements(b, 'placement')).toHaveCount(3);
  await a.waitForTimeout(500);
  await admin.context.setOffline(true);
  await expect(a.getByTestId('status')).toContainText('Offline');
  for (const [p, target] of [[a, /1\.3/], [b, /1\.4/]] as const) {
    await canvas(p).focus();
    await click(p, 60, 100);
    await p.getByRole('button', { name: 'Ziel suchen' }).click();
    await p.getByRole('region', { name: 'Verweis' }).getByRole('button', { name: target }).click();
  }
  await admin.context.setOffline(false);
  await expect(a.getByTestId('status')).toHaveText('Verbunden', { timeout: 20_000 });
  for (const p of [a, b]) {
    await showTab(p, /^Prüfungen/);
    await expect(p.getByText(/Verweis: gleichzeitig gesetzt/)).toBeVisible();
  }
  await showTab(b, 'Eigenschaften');
  await b.getByRole('group', { name: /Gleichzeitig gesetzt/ }).getByRole('button', { name: /1\.4/ }).click();
  for (const p of [a, b]) await expect(p.getByText(/Verweis: gleichzeitig gesetzt/)).toHaveCount(0);
});

test('Tabelle: Suchen und Ersetzen mit Vorschau, CSV-Rundlauf, Leser nur lesend', async ({ open }) => {
  const { admin, members: [reader] } = await twoCabinets(open, ['reader']);
  const a = admin.page;
  await openPage(a, 0);
  await place(a, 'Sicherung', 100, 60);
  await place(a, 'Sicherung', 140, 60);
  await a.getByRole('button', { name: 'Tabellen' }).click();
  const dialog = a.getByRole('dialog');
  await dialog.getByLabel('Suchen').fill('-1F');
  await dialog.getByLabel('Ersetzen durch').fill('-F');
  await dialog.getByRole('button', { name: 'Ersetzen: Vorschau' }).click();
  await dialog.getByRole('button', { name: '2 Änderungen übernehmen' }).click();
  await dialog.getByLabel('Suchen').fill('');
  await expect(dialog.getByRole('textbox', { name: /Betriebsmittel Kennzeichen/ }).first()).toHaveValue('-F3');
  const [download] = await Promise.all([a.waitForEvent('download'), dialog.getByRole('button', { name: 'CSV exportieren' }).click()]);
  const csv = fs.readFileSync(await download.path(), 'utf8');
  expect(csv).toContain(";'-F3;");
  await dialog.locator('input[type=file]').setInputFiles({ name: 'x.csv', mimeType: 'text/csv', buffer: Buffer.from(csv.replace(";'-F3;", ';-F30;')) });
  await dialog.getByRole('button', { name: '1 Änderung übernehmen' }).click();
  await dialog.getByRole('button', { name: 'Schliessen' }).click();
  await expect(canvas(a).getByText('-F30')).toBeVisible();
  await openPage(reader!.page, 0);
  await expect(canvas(reader!.page).getByText('-F30')).toBeVisible();
  await reader!.page.getByRole('button', { name: 'Tabellen' }).click();
  await expect(reader!.page.getByRole('dialog').getByRole('button', { name: 'CSV einlesen' })).toHaveCount(0);
  await expect(reader!.page.getByRole('button', { name: 'Neu nummerieren' })).toHaveCount(0);
});

test('Status wird «Verbunden», auch wenn das Strukturdokument als letztes lokal geladen ist', async ({ open }) => {
  const { id, admin: { page } } = await team(open, []);
  await addCabinet(page);
  await expect(page.getByTestId('status')).toHaveText('Verbunden');
  // Die Verbindung steht dann schon durch andere Dokumente, bevor das Strukturdokument angehängt wird.
  await page.addInitScript(() => {
    const original = indexedDB.open.bind(indexedDB);
    IDBFactory.prototype.open = function (name: string, version?: number) {
      if (!name.endsWith('/index')) return original(name, version);
      const proxy = {} as Record<string, unknown>;
      setTimeout(() => {
        const request = original(name, version);
        for (const handler of ['onsuccess', 'onerror', 'onblocked', 'onupgradeneeded'])
          (request as unknown as Record<string, unknown>)[handler] = (event: Event) => { proxy.result = request.result; (proxy[handler] as ((e: Event) => void) | undefined)?.(event); };
      }, 1500);
      return proxy as unknown as IDBOpenDBRequest;
    };
  });
  await page.goto(`/#/projekt/${id}`);
  await page.reload();
  await expect(tree(page).getByText('+S1')).toBeVisible();
  await expect(page.getByTestId('status')).toHaveText('Verbunden');
});
