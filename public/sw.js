// Only the shell is kept here (never anything under /api/). Code: network first. Pictures, font, scanner: cache first.
const NAME = 'desk-v7';
self.addEventListener('install', (e) => e.waitUntil(caches.open(NAME).then((c) => c.addAll(['/', '/app.css', '/app.js', '/feel.js', '/first.js', '/img/carriage.webp', '/img/carriage-d.webp', '/img/bar.webp', '/img/bar-d.webp', '/img/hammer.webp', '/img/guide.webp'])).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n !== NAME).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  const put = (res) => { if (res.ok) { const copy = res.clone(); caches.open(NAME).then((c) => c.put(e.request, copy)); } return res; };
  if (/^\/(img|font|vendor)\//.test(url.pathname)) e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then(put)));
  else e.respondWith(fetch(e.request).then(put).catch(() => caches.match(e.request).then((hit) => hit || caches.match('/'))));
});
