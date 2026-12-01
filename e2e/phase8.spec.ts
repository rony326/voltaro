import fs from 'node:fs';
import type { Download, Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { addCabinet, api, confirmAsk, expect, login, PASSWORD, team, test, tree } from './helpers';
import { canvas, elements, openPage, place } from './editor';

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
const saved = (page: Page) => expect(page.getByTestId('status')).toHaveText('Verbunden');
/** Anzahl Symbole auf allen Seiten einer Projektdatei. */
async function placements(download: Download) {
  const files = unzipSync(new Uint8Array(fs.readFileSync(await download.path())));
  return Object.entries(files).filter(([name]) => name.startsWith('pages/'))
    .reduce((sum, [, data]) => sum + Object.values((JSON.parse(strFromU8(data)) as { placements?: Record<string, { deletedAt?: number }> }).placements ?? {}).filter((p) => p.deletedAt == null).length, 0);
}
const exportLocal = async (page: Page) => (await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Lokalen Stand sichern' }).click()]))[0];
/** Zwei Symbole: eines gemeinsam gesichert, eines nur offline auf dem Gerät. */
async function offlineEdit(a: Page, e: Page, context: { setOffline: (v: boolean) => Promise<void> }) {
  await place(e, 'Leitungsschutzschalter 1', 100, 60);
  await expect(elements(a, 'placement')).toHaveCount(1);
  await saved(e);
  await e.evaluate(async () => { await navigator.serviceWorker.ready; });
  await context.setOffline(true);
  await expect(e.getByTestId('status')).toContainText('Offline');
  await place(e, 'Leitungsschutzschalter 1', 160, 60);
}

test('Schrank während der Offline-Zeit freigegeben: sichern oder verwerfen, nichts fliesst später ungefragt ein', async ({ open }) => {
  const { admin, members: [editor] } = await sheet(open, ['editor']);
  const a = admin.page, e = editor!.page;
  await openPage(a);
  await offlineEdit(a, e, editor!.context);
  await a.getByRole('button', { name: 'Prüfung', exact: true }).click();
  const row = a.getByRole('dialog').getByTestId('cabinet-+S1');
  await row.getByLabel('Änderungstext').fill('Erstausgabe');
  await row.getByRole('button', { name: 'Zur Prüfung einreichen' }).click();
  await row.getByRole('button', { name: 'Freigeben' }).click();
  await expect(row).toContainText('Freigegeben, Revision A');

  await editor!.context.setOffline(false);
  await expect(e.getByRole('alert')).toContainText('nicht übernommen', { timeout: 20_000 });
  expect(await placements(await exportLocal(e))).toBe(2);
  await e.getByRole('button', { name: 'Lokale Änderungen verwerfen' }).click();
  await confirmAsk(e, 'Lokale Änderungen verwerfen');
  await saved(e);
  await openPage(e);
  await expect(elements(e, 'placement')).toHaveCount(1);
  await expect(e.getByRole('alert')).toHaveCount(0);
  await row.getByRole('button', { name: 'Neue Revision eröffnen' }).click();
  await confirmAsk(a, 'Fortfahren');
  await expect(e.getByLabel('Symbol suchen')).toBeVisible();
  await e.waitForTimeout(1000);
  await expect(elements(a, 'placement')).toHaveCount(1);
});

test('Schreibrecht während der Offline-Zeit entzogen, auch nach Neuladen', async ({ open }) => {
  const { id, admin, members: [editor] } = await sheet(open, ['editor']);
  const a = admin.page, e = editor!.page;
  await openPage(a);
  await offlineEdit(a, e, editor!.context);
  await api(a, 'PUT', `/projects/${id}/members`, { email: editor!.email, role: 'reader' });
  await e.reload();
  await openPage(e);
  await expect(elements(e, 'placement')).toHaveCount(2);
  await editor!.context.setOffline(false);
  await expect(e.getByRole('alert')).toContainText('kein Schreibrecht', { timeout: 20_000 });
  expect(await placements(await exportLocal(e))).toBe(2);
  await e.getByRole('button', { name: 'Lokale Änderungen verwerfen' }).click();
  await confirmAsk(e, 'Lokale Änderungen verwerfen');
  await saved(e);
  await openPage(e);
  await expect(elements(e, 'placement')).toHaveCount(1);
  await expect(e.getByRole('alert')).toHaveCount(0);
  await expect(elements(a, 'placement')).toHaveCount(1);
});

test('Ausschluss während der Offline-Zeit: lokaler Stand sichern und löschen', async ({ open }) => {
  const { id, admin, members: [editor] } = await sheet(open, ['editor']);
  const a = admin.page, e = editor!.page;
  await openPage(a);
  await offlineEdit(a, e, editor!.context);
  const members = await a.evaluate(async (p) => (await (await fetch(`/api/projects/${p}/members`)).json()) as { id: string; email: string }[], id);
  const userId = members.find((m) => m.email === editor!.email)!.id;
  await api(a, 'DELETE', `/projects/${id}/members/${userId}`);
  await editor!.context.setOffline(false);
  await expect(e.getByText('Auf diesem Gerät liegt noch eine lokale Kopie')).toBeVisible({ timeout: 20_000 });
  expect(await placements(await exportLocal(e))).toBe(2);
  await e.getByRole('button', { name: 'Lokale Kopie löschen' }).click();
  await confirmAsk(e, 'Lokale Kopie löschen');
  await expect(e.getByText('Auf diesem Gerät liegt noch eine lokale Kopie')).toHaveCount(0);
  await expect.poll(() => e.evaluate(async (p) => (await indexedDB.databases()).filter((d) => d.name?.includes(p)).length, id)).toBe(0);
  await expect(elements(a, 'placement')).toHaveCount(1);
});

test('Passwort selbst ändern und als Admin neu setzen', async ({ open }) => {
  const admin = await open();
  await login(admin.page, 'admin@e2e.test');
  const email = `pw-${Date.now()}-${process.pid}-${test.info().repeatEachIndex}@e2e.test`;
  await api(admin.page, 'POST', '/users', { email, displayName: 'Petra Passwort', password: PASSWORD });
  const { page } = await open();
  await login(page, email);
  await page.getByRole('link', { name: 'Passwort ändern' }).click();
  await page.getByLabel('Bisheriges Passwort').fill('falsches passwort');
  await page.getByLabel('Neues Passwort').fill('ganz neues passwort');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('alert')).toContainText('bisherige Passwort ist falsch');
  await page.getByLabel('Bisheriges Passwort').fill(PASSWORD);
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('status')).toContainText('Passwort geändert');

  await admin.page.goto('/#/konten');
  const row = admin.page.locator('li', { hasText: email });
  await row.getByRole('button', { name: 'Passwort setzen' }).click();
  await row.getByLabel(`Neues Passwort für ${email}`).fill('vom admin gesetzt');
  await row.getByRole('button', { name: 'Speichern' }).click();
  await expect(row.getByLabel(`Neues Passwort für ${email}`)).toHaveCount(0);
  // Die offene Sitzung endet, das neue Passwort gilt.
  await page.reload();
  await page.getByLabel('E-Mail').fill(email);
  await page.getByLabel('Passwort').fill('vom admin gesetzt');
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await page.getByRole('link', { name: 'Projekte' }).click();
  await expect(page.getByRole('heading', { name: 'Projekte' })).toBeVisible();
});
