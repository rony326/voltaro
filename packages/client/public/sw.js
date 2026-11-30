// Hält die Programmoberfläche offline bereit. Daten (/api, /ws) werden nie zwischengespeichert.
const CACHE = 'shell-v1';
// ignoreVary: Skripte werden mit Origin-Header geladen, ein «Vary» des Servers verhindert sonst den Treffer.
async function storeShell(response) {
  const cache = await caches.open(CACHE);
  const html = await response.clone().text();
  const assets = [...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map((m) => m[1]);
  await Promise.all(assets.map(async (a) => { if (!(await cache.match(a, { ignoreVary: true }))) await cache.add(a); }));
  await cache.put('/', response);
  for (const req of await cache.keys()) { const p = new URL(req.url).pathname; if (p !== '/' && !assets.includes(p)) await cache.delete(req); }
}
self.addEventListener('install', (event) => { self.skipWaiting(); event.waitUntil(fetch('/', { cache: 'no-cache' }).then((r) => storeShell(r))); });
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api') || url.pathname.startsWith('/ws')) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).then((r) => { if (r.ok) event.waitUntil(storeShell(r.clone())); return r; }).catch(async () => (await caches.match('/')) ?? Response.error()));
  } else event.respondWith(caches.match(event.request, { ignoreVary: true }).then((hit) => hit ?? fetch(event.request)));
});
