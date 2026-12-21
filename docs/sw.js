// دفتري service worker: opens the app instantly from this device, then refreshes the copy in the background.
// - The page (navigation): the saved copy answers at once; a fresh one is fetched and saved for the next open.
//   A request carrying ?b= is the app's own "is there a newer build?" check: it always goes to the network.
// - Libraries (React, Firebase SDK, fonts) have versioned URLs: saved once, then served from here.
// - Everything else (Firestore, sign-in, the sheet backup) is never touched.
const CACHE = 'daftari-shell-v1';
const PAGE = new URL('./', self.location).href;
const LIBS = /^https:\/\/(cdnjs\.cloudflare\.com\/ajax\/libs\/react|www\.gstatic\.com\/firebasejs\/|fonts\.googleapis\.com\/css2|fonts\.gstatic\.com\/)/;
const LOCAL = /\.(png|webmanifest)$/;

self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.add(PAGE)).catch(() => {})); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

function fresh(req, key) {
  return fetch(req).then((r) => {
    if (r && (r.ok || r.type === 'opaque')) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(key, copy)); }
    return r;
  });
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (req.mode === 'navigate' && url.href.startsWith(PAGE)) {
    if (url.searchParams.has('b')) return;
    // ?r=<build> comes from the app after it saw a newer build: get that one from the network.
    if (url.searchParams.has('r')) { e.respondWith(fresh(new Request(PAGE, { cache: 'no-store' }), PAGE).catch(() => caches.match(PAGE))); return; }
    e.respondWith(caches.match(PAGE).then((hit) => {
      const net = fresh(new Request(PAGE, { cache: 'no-cache' }), PAGE);
      if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
      return net;
    }));
    return;
  }
  if (url.searchParams.has('b')) return;
  if (LIBS.test(url.href) || (url.href.startsWith(PAGE) && LOCAL.test(url.pathname))) {
    e.respondWith(caches.match(req).then((hit) => hit || fresh(req, req)));
  }
});
