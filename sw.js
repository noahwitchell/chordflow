// Network-first so updates show up right away; cache is the offline fallback.
const CACHE = 'chordflow-v27';
self.addEventListener('install', () => self.skipWaiting());
// Other apps share this web address, so only clear this app's own old caches.
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => (k.startsWith('chordflow-') || k.startsWith('fretflow-')) && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())
));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  // 'no-cache' = always check with the server, so a new app.js never pairs with a stale module
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
    const copy = r.clone();
    caches.open(CACHE).then(c => c.put(e.request, copy));
    return r;
  }).catch(() => caches.match(e.request)));
});
