/* Flowboard service worker — cache the app shell for offline use.
   Only registered when the app is served over http(s). */
const CACHE = 'flowboard-v3';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './icon.svg',
  './manifest.webmanifest',
  './vendor/yjs.js',
  './vendor/qrcode.js',
  './plugins/example.js',
  './src/00-core.js',
  './src/01-i18n.js',
  './src/10-render.js',
  './src/20-ui.js',
  './src/30-drag.js',
  './src/40-overlays.js',
  './src/50-card-modal.js',
  './src/60-pickers.js',
  './src/70-attachments.js',
  './src/80-actions.js',
  './src/85-features.js',
  './src/90-events.js',
  './src/95-supabase.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (err) { data = {}; }
  event.waitUntil(self.registration.showNotification(data.title || 'Flowboard', {
    body: data.body || '', tag: data.tag || 'flowboard', icon: './icon.svg', badge: './icon.svg',
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(clients.openWindow('./index.html'));
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (data?.type === 'notify') {
    self.registration.showNotification(data.title || 'Flowboard', { body: data.body || '', tag: data.tag || 'flowboard', icon: './icon.svg' });
  }
});

self.addEventListener('sync', (event) => {
  if (event.tag !== 'flowboard-sync') return;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      clients.forEach((client) => client.postMessage({ type: 'flowboard:flush-supabase' }));
    })
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.match(event.request).then((hit) => {
      const network = fetch(event.request)
        .then((response) => {
          if (response.ok) caches.open(CACHE).then((cache) => cache.put(event.request, response.clone()));
          return response;
        })
        .catch(() => hit);
      return hit || network;
    })
  );
});
