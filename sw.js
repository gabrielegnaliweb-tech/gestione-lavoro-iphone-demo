const shell = 'gestione-lavoro-mobile-shell-v2';
const assets = [
  './', './index.html', './style.css', './icon.svg', './app.webmanifest',
  './app.js?v=drive-1', './archive.js', './drive.js?v=drive-1', './config.js?v=drive-1'
];
const assetUrls = new Set(assets.map(asset => new URL(asset, self.registration.scope).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(shell).then(cache => cache.addAll(assets)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('gestione-lavoro-mobile-shell-') && key !== shell)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || !assetUrls.has(event.request.url)) return;
  event.respondWith(caches.open(shell).then(cache =>
    fetch(event.request).then(response => {
      if (!response.ok) return cache.match(event.request).then(saved => saved ?? response);
      return cache.put(event.request, response.clone()).catch(() => {}).then(() => response);
    }).catch(() => cache.match(event.request).then(saved => saved ?? Response.error()))
  ));
});
