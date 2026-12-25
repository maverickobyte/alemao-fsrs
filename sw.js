// Service worker: deixa o app funcionar offline. Aumente VERSION quando mudar arquivos do app.
const VERSION = 'v6';
const CACHE = 'alemao-fsrs-' + VERSION;
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'seed.js', 'manifest.webmanifest',
  'vendor/ts-fsrs.umd.js', 'fonts/Barlow-Regular.woff2', 'fonts/Barlow-SemiBold.woff2', 'fonts/Barlow-Bold.woff2', 'fonts/BarlowCondensed-SemiBold.woff2', 'fonts/VT323-Regular.woff2', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('alemao-fsrs-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// cache primeiro, atualiza em segundo plano
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  e.respondWith(caches.match(r, { ignoreSearch: true }).then(hit => {
    const net = fetch(r).then(res => { if (res.ok) caches.open(CACHE).then(c => c.put(r, res.clone())); return res; }).catch(() => hit);
    return hit || net;
  }));
});
