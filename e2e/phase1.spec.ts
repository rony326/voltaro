import { addCabinet, api, expect, labels, login, openProject, setField, team, test, tree, showTab } from './helpers';

test('zwei Browser bearbeiten den Projektbaum gleichzeitig', async ({ open }) => {
  const { admin, members: [editor] } = await team(open, ['editor']);
  const a = admin.page, b = editor!.page;
  await expect(a.locator('.avatar[title="editor 0"]')).toBeVisible();
  await addCabinet(a);
  await expect(tree(b).getByText('+S1')).toBeVisible();
  await tree(b).getByText('+S1').click();
  await expect(tree(a).locator('.dot[title="editor 0"]')).toBeVisible();
  await tree(a).getByText('+S1').click();
  await Promise.all(Array.from({ length: 5 }, async () => {
    await tree(a).getByRole('button', { name: '+ Seite' }).first().evaluate((e: HTMLElement) => e.click());
    await tree(b).getByRole('button', { name: '+ Seite' }).first().evaluate((e: HTMLElement) => e.click());
  }));
  await expect(tree(a).locator('.node.pages')).toHaveCount(10);
  await expect.poll(async () => JSON.stringify(await labels(b)) === JSON.stringify(await labels(a))).toBe(true);
  await b.reload();
  await expect(tree(b).locator('.node.pages')).toHaveCount(10);
});

test('Umbenennen, Undo je Benutzer und Soft-Lock', async ({ open }) => {
  const { admin, members: [editor] } = await team(open, ['editor']);
  const a = admin.page, b = editor!.page;
  await addCabinet(a);
  await setField(a, 'Kennzeichen', '+HV');
  await expect(tree(b).getByText('+HV')).toBeVisible();
  await tree(b).getByText('+HV').click();
  await setField(b, 'Name', 'Verteiler');
  await expect(tree(a).getByText('Verteiler')).toBeVisible();
  await a.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(tree(b).getByText('+S1')).toBeVisible();
  await expect(tree(b).getByText('Verteiler')).toBeVisible();
  await b.getByLabel('Kennzeichen', { exact: true }).focus();
  await expect(a.getByText('editor 0 bearbeitet dieses Feld gerade.')).toBeVisible();
  await a.getByLabel('Kennzeichen', { exact: true }).fill('+A');
  await b.getByLabel('Kennzeichen', { exact: true }).fill('+B');
  await b.getByLabel('Kennzeichen', { exact: true }).press('Enter');
  await expect(a.getByText('Inzwischen geändert auf «+B».')).toBeVisible();
  await a.getByRole('button', { name: 'Verwerfen' }).click();
  await expect(tree(a).getByText('+B')).toBeVisible();
});

test('Offline-Phase mit Neuladen: nichts geht verloren, Konflikt wird sichtbar und lösbar', async ({ open }) => {
  const { admin, members: [editor] } = await team(open, ['editor']);
  const a = admin.page, b = editor!.page;
  await addCabinet(a);
  await expect(tree(b).getByText('+S1')).toBeVisible();
  await expect(a.getByTestId('status')).toHaveText('Verbunden');
  await a.evaluate(async () => { await navigator.serviceWorker.ready; });
  await admin.context.setOffline(true);
  await expect(a.getByTestId('status')).toContainText('Offline');
  await setField(a, 'Kennzeichen', '+OFF');
  await tree(b).getByText('+S1').click();
  await setField(b, 'Kennzeichen', '+ON');
  await b.waitForTimeout(800);
  expect(await labels(b)).not.toContain(expect.stringContaining('+OFF'));
  await expect(tree(a).getByText('+ON')).toHaveCount(0);
  await a.reload();
  await expect(tree(a).getByText('+OFF')).toBeVisible();
  await tree(a).getByText('+OFF').click();
  await tree(a).getByRole('button', { name: '+ Seite' }).click();
  await admin.context.setOffline(false);
  await expect(a.getByTestId('status')).toHaveText('Verbunden', { timeout: 20_000 });
  for (const p of [a, b]) {
    await expect(tree(p).locator('.node.pages')).toHaveCount(1);
    await showTab(p, /^Prüfungen/);
    await expect(p.getByText(/Kennzeichen: gleichzeitig gesetzt/)).toBeVisible();
  }
  await tree(b).locator('.node.locations .label').click();
  await b.getByRole('button', { name: 'Übernehmen: +OFF' }).click();
  for (const p of [a, b]) await expect(p.getByText(/gleichzeitig gesetzt/)).toHaveCount(0);
  await expect(tree(a).getByText('+OFF')).toBeVisible();
});

test('Leser sieht Änderungen, kann aber nichts bearbeiten; Rollenwechsel wirkt sofort', async ({ open }) => {
  const { id, admin, members: [reader] } = await team(open, ['reader']);
  const a = admin.page, r = reader!.page;
  await addCabinet(a);
  await expect(tree(r).getByText('+S1')).toBeVisible();
  await expect(r.getByRole('button', { name: '+ Anlage' })).toHaveCount(0);
  await tree(r).getByText('+S1').click();
  await expect(r.getByLabel('Kennzeichen', { exact: true })).toHaveJSProperty('readOnly', true);
  await api(a, 'PUT', `/projects/${id}/members`, { email: reader!.email, role: 'editor' });
  await expect(r.getByRole('button', { name: '+ Anlage' })).toBeVisible({ timeout: 15_000 });
  await api(a, 'PUT', `/projects/${id}/members`, { email: reader!.email, role: 'reader' });
  await expect(r.getByRole('button', { name: '+ Anlage' })).toHaveCount(0, { timeout: 15_000 });
});

test('Duplikate werden gezeigt und nur mit Begründung übersteuert', async ({ open }) => {
  const { admin: { page } } = await team(open, []);
  await addCabinet(page);
  await page.getByRole('button', { name: '+ Schrank' }).click();
  await setField(page, 'Kennzeichen', '+S1');
  await expect(page.getByText('Kennzeichen +S1 ist mehrfach vergeben').first()).toBeVisible();
  await page.getByLabel('Begründung').fill('Bestand');
  await page.getByRole('button', { name: 'Doppelte Vergabe übersteuern' }).click();
  await expect(page.getByText('(übersteuert)')).toBeVisible();
  await page.getByRole('button', { name: 'Protokoll' }).click();
  await expect(page.getByText(/Schrank, Kennzeichen: \+S2 → \+S1/)).toBeVisible();
});

test('Abmelden löscht lokale Kopien', async ({ open }) => {
  const { id, admin: { page } } = await team(open, []);
  await addCabinet(page);
  const count = () => page.evaluate(async () => (await indexedDB.databases()).length);
  expect(await count()).toBeGreaterThan(0);
  await expect(page.getByTestId('status')).toHaveText('Verbunden');
  await page.getByRole('button', { name: 'Abmelden' }).click();
  await expect(page.getByRole('button', { name: 'Anmelden' })).toBeVisible();
  await expect.poll(count).toBe(0);
  await login(page, 'admin@e2e.test');
  await openProject(page, id);
  await expect(tree(page).getByText('+S1')).toBeVisible();
});

test('Projektdatei exportieren und einlesen', async ({ open }) => {
  const { admin: { page } } = await team(open, []);
  await addCabinet(page);
  await expect(page.getByTestId('status')).toHaveText('Verbunden');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Projektdatei exportieren' }).click()]);
  const path = await download.path();
  await page.getByRole('button', { name: 'Zurück' }).click();
  await page.locator('input[type=file]').setInputFiles({ name: 'x.voltaro', mimeType: 'application/zip', buffer: (await import('node:fs')).readFileSync(path) });
  await expect(tree(page).getByText('+S1')).toBeVisible();
});

test('Leser mit spät geladener lokaler Kopie bleibt nicht auf «ausstehend» stehen', async ({ open }) => {
  const { id, admin, members: [reader] } = await team(open, ['reader']);
  await addCabinet(admin.page);
  await expect(tree(reader!.page).getByText('+S1')).toBeVisible();
  // Kritisches Fenster: Anmeldung bestätigt, erster Abgleich noch unterwegs, lokale Kopie trifft dazwischen ein.
  await reader!.page.routeWebSocket(/\/ws$/, (ws) => {
    const server = ws.connectToServer();
    let first = true;
    ws.onMessage((m) => server.send(m));
    server.onMessage((m) => { if (first) { first = false; ws.send(m); } else setTimeout(() => ws.send(m), 1800); });
  });
  await reader!.page.addInitScript(() => {
    const original = indexedDB.open.bind(indexedDB);
    IDBFactory.prototype.open = function (...args: Parameters<IDBFactory['open']>) {
      const proxy = {} as Record<string, unknown>;
      setTimeout(() => {
        const request = original(...args);
        for (const name of ['onsuccess', 'onerror', 'onblocked', 'onupgradeneeded'])
          (request as unknown as Record<string, unknown>)[name] = (event: Event) => { proxy.result = request.readyState === 'done' ? request.result : undefined; (proxy[name] as ((e: Event) => void) | undefined)?.(event); };
      }, 700);
      return proxy as unknown as IDBOpenDBRequest;
    };
  });
  await reader!.page.goto(`/#/projekt/${id}`);
  await reader!.page.reload();
  await expect(tree(reader!.page).getByText('+S1')).toBeVisible();
  await reader!.page.waitForTimeout(6500);
  await expect(reader!.page.getByTestId('status')).toHaveText('Verbunden');
  await expect(reader!.page.getByRole('alert')).toHaveCount(0);
});
