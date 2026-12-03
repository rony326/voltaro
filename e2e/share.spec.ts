import fs from 'node:fs';
import type { Page } from '@playwright/test';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { request } from '@playwright/test';
import { addCabinet, confirmAsk, expect, team, test, tree } from './helpers';
import { canvas, openPage } from './editor';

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
/** Abruf ohne Anmeldung: eigener Kontext ohne Cookies. */
async function anonymous(url: string) {
  const ctx = await request.newContext();
  try { const r = await ctx.get(url, { maxRedirects: 0 }); return { status: r.status(), type: r.headers()['content-type'] ?? '' }; } finally { await ctx.dispose(); }
}

test('Vor-Ort-Link: ausstellen, vor Freigabe 404, danach PDF, Widerruf, Leser sieht nichts', async ({ open }) => {
  const { admin, members: [editor, reader] } = await sheet(open, ['editor', 'reader']);
  const e = editor!.page;

  const dialog = await review(e);
  const section = dialog.getByRole('region', { name: /Link für Vor-Ort-Ansicht/ });
  await expect(section).toContainText('Link vor der Freigabe ausstellen, sonst fehlt der Code im PDF');
  await section.getByRole('button', { name: 'Ausstellen' }).click();
  const link = section.getByLabel('Link', { exact: true });
  await expect(link).toHaveValue(/^http:\/\/localhost:\d+\/s\/[\w-]{20,}$/);
  const url = await link.inputValue();
  expect(await section.getByRole('img', { name: 'QR-Code des Links' }).locator('rect').count()).toBeGreaterThan(100);
  await expect(section).toContainText('Noch nie abgerufen');
  expect(await anonymous(url)).toMatchObject({ status: 404 });

  const a = admin.page;
  const adminRow = (await review(a)).getByTestId('cabinet-+S1');
  await adminRow.getByLabel('Änderungstext').fill('Erstausgabe');
  await adminRow.getByRole('button', { name: 'Zur Prüfung einreichen' }).click();
  await adminRow.getByRole('button', { name: 'Freigeben' }).click();
  await expect(adminRow).toContainText('Freigegeben, Revision A');
  await expect.poll(async () => (await anonymous(url)).status, { timeout: 15_000 }).toBe(200);
  expect((await anonymous(url)).type).toContain('application/pdf');

  await e.reload();
  await expect(e.getByTestId('status')).toHaveText('Verbunden');
  const again = (await review(e)).getByRole('region', { name: /Link für Vor-Ort-Ansicht/ });
  await expect(again).toContainText('Zuletzt abgerufen');
  await again.getByRole('button', { name: 'Neu ausstellen' }).click();
  await expect(e.getByTestId('ask')).toContainText('Bereits gedruckte Codes werden ungültig');
  await confirmAsk(e, 'Neu ausstellen');
  await expect(again.getByLabel('Link', { exact: true })).not.toHaveValue(url);
  expect((await anonymous(url)).status).toBe(404);
  const second = await again.getByLabel('Link', { exact: true }).inputValue();
  expect((await anonymous(second)).status).toBe(200);

  await again.getByRole('button', { name: 'Widerrufen' }).click();
  await expect(e.getByTestId('ask')).toContainText('Bereits gedruckte Codes werden ungültig');
  await confirmAsk(e, 'Widerrufen');
  await expect(again.getByRole('button', { name: 'Ausstellen' })).toBeVisible();
  expect((await anonymous(second)).status).toBe(404);

  const r = reader!.page;
  const readerDialog = await review(r);
  await expect(readerDialog.getByTestId('cabinet-+S1')).toBeVisible();
  await expect(readerDialog.getByText('Link für Vor-Ort-Ansicht')).toHaveCount(0);
});

test('Eigene QR-Adresse je Schrank: prüft die Eingabe, Leser erhalten den Code im PDF', async ({ open }) => {
  const { admin, members: [reader] } = await sheet(open, ['reader']);
  const a = admin.page;
  await a.getByRole('button', { name: 'Projektdaten' }).click();
  const dialog = a.getByRole('dialog');
  await expect(dialog.getByLabel('Adresse für den QR-Code')).toHaveCount(0);
  await dialog.getByLabel('Bereich').selectOption({ index: 1 });
  const field = dialog.getByLabel('Adresse für den QR-Code');
  await field.fill('javascript:alert(1)');
  await field.press('Enter');
  await expect(dialog.getByRole('alert')).toContainText('vollständige Adresse');
  await expect(field).toHaveValue('');
  await field.fill('https://files.example.ch/plaene/S1.pdf');
  await field.press('Enter');
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await expect(field).toHaveValue('https://files.example.ch/plaene/S1.pdf');
  await dialog.getByRole('button', { name: 'Schliessen', exact: true }).click();

  const r = reader!.page;
  await r.getByRole('button', { name: 'Drucken / PDF' }).click();
  const print = r.getByRole('dialog');
  await print.getByLabel('Ausgewählte Schränke').check();
  const [download] = await Promise.all([r.waitForEvent('download'), print.getByRole('link', { name: 'PDF erstellen' }).click()]);
  const pdf = await getDocument({ data: new Uint8Array(fs.readFileSync(await download.path())), verbosity: 0 }).promise;
  const cover = (await (await pdf.getPage(1)).getTextContent()).items.map((x) => ('str' in x ? x.str : '')).join('|');
  expect(cover).toContain('Aktuelles PDF: Code scannen');
});
