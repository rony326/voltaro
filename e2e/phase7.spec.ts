import fs from 'node:fs';
import type { Page } from '@playwright/test';
import { addCabinet, api, confirmAsk, expect, login, openProject, PASSWORD, setField, team, test, tree, showTab } from './helpers';
import { canvas, click, elements, openPage, place } from './editor';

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
const review = async (page: Page) => {
  await page.getByRole('button', { name: 'Prüfung', exact: true }).click();
  return page.getByRole('dialog');
};
const close = (page: Page) => page.getByRole('dialog').getByRole('button', { name: 'Schliessen' }).click();
const saved = (page: Page) => expect(page.getByTestId('status')).toHaveText('Verbunden');
const tag = (page: Page) => canvas(page).locator('[data-kind="placement"] text').filter({ hasText: /^-/ });

test('Einreichen, kommentieren, freigeben: der Schrank ist für alle gesperrt, bis eine neue Revision beginnt', async ({ open }) => {
  test.slow();
  const { admin, members: [editor, reviewer, reader] } = await sheet(open, ['editor', 'reviewer', 'reader']);
  const e = editor!.page, p = reviewer!.page, r = reader!.page;
  await place(e, 'Leitungsschutzschalter 1', 100, 60);
  await expect(elements(p, 'placement')).toHaveCount(1);
  await saved(e);

  let dialog = await review(e);
  const row = (d: typeof dialog) => d.getByTestId('cabinet-+S1');
  await expect(row(dialog).getByRole('button', { name: 'Freigeben' })).toHaveCount(0);
  await row(dialog).getByLabel('Änderungstext').fill('Erstausgabe');
  await row(dialog).getByRole('button', { name: 'Zur Prüfung einreichen' }).click();
  await expect(row(dialog)).toContainText('Revision A wartet auf Prüfung');
  await close(e);

  // Prüfer kommentiert am Element; die anderen sehen Marke und Text sofort.
  await click(p, 100, 60);
  const comments = (page: Page) => page.getByRole('region', { name: 'Kommentare' });
  await showTab(p, 'Kommentare');
  await comments(p).getByLabel('Kommentar zur Auswahl').fill('Charakteristik prüfen');
  await comments(p).getByRole('button', { name: 'Kommentieren' }).click();
  await showTab(e, 'Kommentare');
  await expect(comments(e)).toContainText('Charakteristik prüfen');
  await expect(canvas(e).getByTestId('comment-mark')).toHaveCount(1);
  await showTab(r, 'Kommentare');
  await expect(comments(r)).toContainText('Charakteristik prüfen');
  await expect(comments(r).getByRole('button')).toHaveCount(0);
  await expect(comments(r).getByRole('textbox')).toHaveCount(0);
  await r.getByRole('button', { name: 'Kommentare (1)' }).click();
  await expect(r.getByRole('dialog')).toContainText('+S1/1');
  await close(r);

  dialog = await review(p);
  await row(dialog).getByRole('button', { name: 'Freigeben' }).click();
  await expect(row(dialog)).toContainText('Freigegeben, Revision A');
  await expect(row(dialog).getByRole('button', { name: 'Neue Revision eröffnen' })).toHaveCount(0);
  const [pdf] = await Promise.all([p.waitForEvent('download'), dialog.getByRole('link', { name: 'PDF' }).click()]);
  expect(fs.readFileSync(await pdf.path()).subarray(0, 5).toString()).toBe('%PDF-');
  await close(p);

  for (const page of [e, admin.page, r]) {
    await expect(page.getByText('Freigegeben (Revision A), schreibgeschützt').first()).toBeVisible();
    await expect(tree(page).getByText('Rev. A')).toBeVisible();
  }
  await expect(e.getByLabel('Symbol suchen')).toHaveCount(0);
  await expect(e.getByRole('button', { name: 'Leitung' })).toHaveCount(0);
  await click(e, 100, 60);
  await e.keyboard.press('Delete');
  await e.keyboard.press('Control+z');
  await expect(elements(e, 'placement')).toHaveCount(1);
  await expect(e.getByRole('alert')).toContainText('Schrank ist freigegeben');
  await saved(e);
  await comments(e).getByRole('button', { name: 'Erledigt' }).click();
  await expect(canvas(p).getByTestId('comment-mark')).toHaveCount(0);

  dialog = await review(e);
  await row(dialog).getByRole('button', { name: 'Neue Revision eröffnen' }).click();
  await confirmAsk(e, 'Fortfahren');
  await expect(row(dialog)).toContainText('In Bearbeitung nach Revision A');
  await expect(row(dialog).getByLabel('Revisionsindex')).toHaveValue('B');
  await close(e);
  await place(e, 'Leitungsschutzschalter 1', 140, 60);
  await expect(elements(r, 'placement')).toHaveCount(2);

  dialog = await review(r);
  await expect(row(dialog).getByRole('button')).toHaveCount(0);
  await dialog.locator('li', { hasText: '· A' }).getByRole('button', { name: 'Vergleichen' }).click();
  await expect(dialog.getByTestId('changes')).toContainText('neu');
  await expect(dialog.getByTestId('page-diff').locator('.diff-added text')).not.toHaveCount(0);
});

test('Versionsstand sichern, vergleichen und wiederherstellen', async ({ open }) => {
  const { members: [editor, other] } = await sheet(open, ['editor', 'editor']);
  const e = editor!.page, o = other!.page;
  await place(e, 'Leitungsschutzschalter 1', 100, 60);
  // Farbige Schienen (Farbtabelle der Vorlage) erscheinen im Vergleich in der Farbe des Vergleichs.
  await canvas(e).click({ position: { x: 5, y: 5 } });
  await e.keyboard.press('s');
  await e.getByRole('complementary', { name: 'Schienensätze' }).getByRole('button', { name: '3L+N', exact: true }).click();
  await click(e, 100, 30);
  await expect(elements(e, 'rail')).toHaveCount(4);
  await e.keyboard.press('Escape');
  await saved(e);
  let dialog = await review(e);
  await dialog.getByLabel('Name des Versionsstands').fill('Vor Umbau');
  await dialog.getByRole('button', { name: 'Versionsstand sichern' }).click();
  await expect(dialog).toContainText('Vor Umbau');
  await close(e);
  await click(e, 100, 60);
  await setField(e, 'Betriebsmittelkennzeichen', '-F99');
  await expect(tag(o)).toHaveText('-F99');
  await saved(e);
  dialog = await review(e);
  const item = dialog.locator('li', { hasText: 'Vor Umbau' }).first();
  await item.getByRole('button', { name: 'Vergleichen' }).click();
  await expect(dialog.getByTestId('changes')).toContainText('→ -F99');
  const same = dialog.getByTestId('page-diff').locator('.diff-same .colored');
  await expect(same).not.toHaveCount(0);
  for (const shape of await same.all()) expect(await shape.evaluate((x) => getComputedStyle(x).color)).toBe('rgb(167, 173, 169)');
  await item.getByRole('button', { name: 'Wiederherstellen' }).click();
  await confirmAsk(e, 'Wiederherstellen');
  await expect(dialog).toContainText('Vor Wiederherstellung von Vor Umbau');
  await close(e);
  await expect(tag(o)).not.toHaveText('-F99');
  await expect(tag(e)).not.toHaveText('-F99');
});

test('Offline: Kommentare warten, Änderungen an inzwischen Freigegebenem werden gemeldet', async ({ open }) => {
  const { admin, members: [editor] } = await sheet(open, ['editor']);
  const a = admin.page, e = editor!.page;
  await openPage(a);
  await place(e, 'Leitungsschutzschalter 1', 100, 60);
  await expect(elements(a, 'placement')).toHaveCount(1);
  await saved(e);
  await editor!.context.setOffline(true);
  await expect(e.getByTestId('status')).toContainText('Offline');
  const comments = e.getByRole('region', { name: 'Kommentare' });
  await showTab(e, 'Kommentare');
  await comments.getByLabel('Kommentar zur Seite').fill('Von unterwegs');
  await comments.getByRole('button', { name: 'Kommentieren' }).click();
  await expect(comments).toContainText('wartet auf Verbindung');
  await place(e, 'Leitungsschutzschalter 1', 160, 60);

  await saved(a);
  const dialog = await review(a);
  const row = dialog.getByTestId('cabinet-+S1');
  await row.getByLabel('Änderungstext').fill('Erstausgabe');
  await row.getByRole('button', { name: 'Zur Prüfung einreichen' }).click();
  await row.getByRole('button', { name: 'Freigeben' }).click();
  await expect(row).toContainText('Freigegeben, Revision A');
  await close(a);

  await editor!.context.setOffline(false);
  await showTab(a, 'Kommentare');
  await expect(a.getByRole('region', { name: 'Kommentare' })).toContainText('Von unterwegs');
  await expect(comments).not.toContainText('wartet auf Verbindung');
  await expect(e.getByRole('alert')).toContainText('nicht übernommen', { timeout: 20_000 });
  await expect(elements(a, 'placement')).toHaveCount(1);
});

test('Anmeldung über den Anbieter: nur für vorhandene Konten', async ({ open }) => {
  const admin = await open();
  await login(admin.page, 'admin@e2e.test');
  const email = `oidc-${Date.now()}-${process.pid}-${test.info().repeatEachIndex}@e2e.test`;
  await api(admin.page, 'POST', '/users', { email, displayName: 'Olga Anbieter', password: PASSWORD });
  const { id } = await api(admin.page, 'POST', '/projects', { name: `OIDC ${email}` });
  await api(admin.page, 'PUT', `/projects/${id}/members`, { email, role: 'reader' });

  const { page } = await open();
  await page.goto('/');
  await page.getByRole('link', { name: 'Mit authentik anmelden' }).click();
  await page.getByLabel('Adresse beim Anbieter').fill('unbekannt@e2e.test');
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(page.getByRole('alert')).toContainText('kein Konto');
  await page.getByRole('link', { name: 'Mit authentik anmelden' }).click();
  await page.getByLabel('Adresse beim Anbieter').fill(email);
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(page.getByText('Olga Anbieter')).toBeVisible();
  await openProject(page, id);
  await admin.page.goto('/#/konten');
  await expect(admin.page.locator('li', { hasText: email })).toContainText('mit Anmeldedienst verknüpft');
});

test('Stände in die Revisionsliste übernehmen', async ({ open }) => {
  test.slow();
  const { admin, members: [reader] } = await sheet(open, ['reader']);
  const a = admin.page;
  await saved(a);
  let dialog = await review(a);
  await dialog.getByLabel('Name des Versionsstands').fill('Stand Mai');
  await dialog.getByLabel('Bemerkung').fill('Vor der Abnahme');
  await dialog.getByRole('button', { name: 'Versionsstand sichern' }).click();
  const item = dialog.getByRole('listitem').filter({ hasText: 'Stand Mai' });
  await item.getByRole('button', { name: 'In Revisionsliste übernehmen' }).click();
  await expect(item).toContainText('bereits übernommen');
  await expect(item.getByRole('button', { name: 'In Revisionsliste übernehmen' })).toHaveCount(0);
  await close(a);

  await a.getByRole('button', { name: 'Projektdaten' }).click();
  dialog = a.getByRole('dialog');
  const table = dialog.getByRole('region', { name: 'Revisionen' });
  await expect(table.getByRole('row', { name: /Stand Mai.*Vor der Abnahme/ })).toHaveCount(1);
  await table.getByRole('button', { name: /^.* Stand Mai$/ }).click();
  await expect(table.getByRole('row', { name: /Stand Mai/ })).toHaveCount(0);
  await close(a);

  dialog = await review(a);
  await expect(dialog.getByRole('listitem').filter({ hasText: 'Stand Mai' }).getByRole('button', { name: 'In Revisionsliste übernehmen' })).toBeVisible();

  // Freigabe schreibt die Zeile selbst: «bereits übernommen».
  const row = dialog.getByTestId('cabinet-+S1');
  await row.getByLabel('Änderungstext').fill('Erstausgabe');
  await row.getByRole('button', { name: 'Zur Prüfung einreichen' }).click();
  await row.getByRole('button', { name: 'Freigeben' }).click();
  await expect(row).toContainText('Freigegeben, Revision A');
  const approved = dialog.getByRole('listitem').filter({ hasText: 'freigegeben' });
  await expect(approved).toContainText('bereits übernommen');
  await close(a);

  const r = reader!.page;
  const readerDialog = await review(r);
  await expect(readerDialog.getByRole('listitem').filter({ hasText: 'Stand Mai' })).toBeVisible();
  await expect(readerDialog.getByRole('button', { name: 'In Revisionsliste übernehmen' })).toHaveCount(0);
});
