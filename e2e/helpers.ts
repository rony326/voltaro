import { test as base, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

export const PASSWORD = 'sehr langes passwort';
let n = 0;

/** Öffnet getrennte Browser-Kontexte und prüft dabei auf fremde Hosts und CSP-Verstösse. */
export const test = base.extend<{ open: () => Promise<{ context: BrowserContext; page: Page }> }>({
  open: async ({ browser }: { browser: Browser }, use) => {
    const problems: string[] = [];
    const contexts: BrowserContext[] = [];
    await use(async () => {
      const context = await browser.newContext();
      // Seitenbereiche aufgeklappt, wie bisher; das Einklappen prüft `sidebars.spec.ts` ohne diesen Wert.
      await context.addInitScript(() => { try { if (!localStorage.getItem('voltaro:side')) localStorage.setItem('voltaro:side', JSON.stringify({ left: true, right: true, tab: 'properties' })); } catch { /* Frame ohne Speicherzugriff */ } });
      contexts.push(context);
      context.on('request', (r) => { const u = new URL(r.url()); if (!['data:', 'blob:'].includes(u.protocol) && u.host !== 'localhost:4173' && u.host !== '127.0.0.1:4179') problems.push(`Fremder Host: ${r.url()}`); });
      context.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) problems.push(m.text()); });
      context.on('weberror', (e) => problems.push(String(e.error())));
      const page = await context.newPage();
      page.on('dialog', (d) => void d.accept());
      return { context, page };
    });
    for (const c of contexts) await c.close();
    expect(problems).toEqual([]);
  },
});
export { expect };

export async function login(page: Page, email: string) {
  await page.goto('/');
  await page.getByLabel('E-Mail').fill(email);
  await page.getByLabel('Passwort').fill(PASSWORD);
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await expect(page.getByRole('heading', { name: 'Projekte' })).toBeVisible();
}

export async function api(page: Page, method: string, path: string, body?: unknown) {
  return page.evaluate(async ([m, p, b]) => {
    const csrf = ((await (await fetch('/api/me')).json()) as { csrf: string }).csrf;
    const r = await fetch(`/api${p}`, { method: m, headers: { 'x-csrf-token': csrf, 'content-type': 'application/json' }, body: JSON.stringify(b) });
    return (await r.json()) as { id: string };
  }, [method, path, body ?? {}] as const);
}

/** Legt als Admin ein Projekt und Konten an, öffnet das Projekt für alle. */
export async function team(open: () => Promise<{ context: BrowserContext; page: Page }>, roles: string[]) {
  const tag = `${Date.now()}-${process.pid}-${n++}`;
  const admin = await open();
  await login(admin.page, 'admin@e2e.test');
  const { id } = await api(admin.page, 'POST', '/projects', { name: `P ${tag}` });
  const members = [];
  for (const [i, role] of roles.entries()) {
    const email = `${role}${i}-${tag}@e2e.test`;
    await api(admin.page, 'POST', '/users', { email, displayName: `${role} ${i}`, password: PASSWORD });
    await api(admin.page, 'PUT', `/projects/${id}/members`, { email, role });
    const m = await open();
    await login(m.page, email);
    members.push({ ...m, email });
  }
  for (const m of [admin, ...members]) await openProject(m.page, id);
  return { id, admin, members };
}
export async function openProject(page: Page, id: string) {
  await page.goto(`/#/projekt/${id}`);
  await page.reload();
  await expect(page.getByTestId('status')).toHaveText('Verbunden');
}
export const tree = (page: Page) => page.getByRole('region', { name: 'Projektbaum' });
export const labels = (page: Page) => tree(page).locator('.label').allInnerTexts();
export const setField = async (page: Page, label: string, value: string) => {
  const input = page.getByRole('region', { name: 'Eigenschaften' }).getByLabel(label, { exact: true });
  await input.fill(value);
  await input.press('Enter');
};
export async function addCabinet(page: Page) {
  await page.getByRole('button', { name: '+ Anlage' }).click();
  await page.getByRole('button', { name: '+ Schrank' }).click();
}

/** Rückfrage der Oberfläche (statt eines Browserfensters) mit der benannten Handlung beantworten. */
export const confirmAsk = async (page: Page, action: string) => {
  const ask = page.getByTestId('ask');
  await ask.getByRole('button', { name: action, exact: true }).click();
  await expect(ask).toHaveCount(0);
};

/** Klappt in der geöffneten Seite den Reiter des rechten Seitenbereichs auf; ohne offene Seite gibt es keine Reiter. */
export const showTab = async (page: Page, name: string | RegExp) => {
  const tab = page.getByRole('tab', { name });
  if (await tab.count()) await tab.click();
};
