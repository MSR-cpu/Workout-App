/* Gym service worker.
   - Caches the app on first visit so it runs fully offline.
   - Serves ONLY from that cache afterwards; never fetches from the network on its own.
   - Updates happen only when you tap "Check for update" in the app (message 'update').
   - Blocks every cross-origin request.
   This file is intentionally never changed between app versions, so the browser's
   routine sw.js re-check can never install or activate anything new by itself. */
const CACHE = 'liftlocal-shell';
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => { e.waitUntil(self.clients.claim()); });

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) { e.respondWith(Response.error()); return; }
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    let r = await c.match(e.request, { ignoreSearch: true });
    if (!r && e.request.mode === 'navigate') r = await c.match('./index.html');
    if (r) return r;
    // Once the app shell is cached, never go to the network for anything else.
    if (await c.match('./index.html')) return new Response('', { status: 404 });
    return fetch(e.request); // only before the first install completes
  })());
});

self.addEventListener('message', e => {
  if (e.data !== 'update') return;
  const reply = msg => e.source && e.source.postMessage({ type: 'update-result', ...msg });
  e.waitUntil((async () => {
    try {
      // download everything first; only replace the cache if every file succeeded
      const got = await Promise.all(FILES.map(async f => {
        const r = await fetch(f, { cache: 'no-store' });
        if (!r.ok) throw new Error(f + ' ' + r.status);
        return [f, r];
      }));
      const c = await caches.open(CACHE);
      for (const [f, r] of got) await c.put(f, r);
      reply({ ok: true });
    } catch (err) { reply({ ok: false, err: String(err && err.message || err) }); }
  })());
});
