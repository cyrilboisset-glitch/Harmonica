// Service worker : tout le contenu est mis en cache pour fonctionner hors-ligne.
const VERSION = 'hb-v1.0.0';
const FICHIERS = [
  './', 'index.html', 'manifest.webmanifest', 'css/style.css',
  'js/app.js', 'js/theory.js', 'js/tab.js', 'js/store.js', 'js/wakelock.js',
  'js/audio/engine.js', 'js/audio/backing.js', 'js/audio/player.js', 'js/audio/pitch.js', 'js/audio/mic.js', 'js/correction.js', 'js/ui/micui.js', 'js/ui/harmonica.js', 'js/ui/tabplayer.js',
  'data/lecons.json', 'data/morceaux.json', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FICHIERS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

// Réseau d'abord (pour recevoir les mises à jour), cache en secours hors-ligne.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((r) => {
        const copy = r.clone();
        caches.open(VERSION).then((c) => c.put(e.request, copy));
        return r;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html')))
  );
});
