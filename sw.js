/* Blocklike offline cache. The game is fetched fresh when you're online and played from this cache when you're not. */
const CACHE = 'blocklike-v3';
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/style.css', 'fonts/LilitaOne-Regular.ttf',
  'js/util.js', 'js/data.js', 'js/jokers.js', 'js/bosses.js', 'js/engine.js', 'js/icons.js',
  'js/audio.js', 'js/fx.js', 'js/ui.js', 'js/ui-flow.js', 'js/ui-packs.js', 'js/main.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  // One missing file shouldn't stop the rest from being saved for offline play.
  e.waitUntil(caches.open(CACHE)
    .then((c) => Promise.all(FILES.map((f) => c.add(new Request(f, { cache: 'reload' })).catch(() => {}))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('blocklike-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const fresh = fetch(url.href, { cache: 'no-cache', credentials: 'same-origin' }).then((res) => {
    if (res.ok && !res.redirected) {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy));
    }
    return res;
  });
  e.waitUntil(fresh.then(() => {}, () => {}));
  e.respondWith((async () => {
    const cached = await caches.match(req, { ignoreSearch: true });
    if (!cached) return fresh.catch(() => caches.match('index.html'));
    // Online: use the fresh copy. Offline or a slow connection: play from the cache straight away.
    const slow = new Promise((r) => setTimeout(() => r(cached), 2500));
    return Promise.race([fresh.then((res) => (res.ok ? res : cached), () => cached), slow]);
  })());
});
