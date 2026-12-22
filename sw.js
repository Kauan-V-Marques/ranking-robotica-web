/* Service worker: offline support for the dashboard (classic script, tested in tests/sw.test.mjs).
 *
 * - App shell and demo data: stale-while-revalidate (instant from cache, refreshed in the background)
 * - Live API (?api=...): network first, falling back to the last response saved for that URL,
 *   so the last standings stay visible when the venue Wi-Fi drops
 * Bump VERSION whenever SHELL changes; old caches are removed on activation.
 */
const VERSION = 'ranking-v2';
const DATA_CACHE = 'ranking-api-v1';

const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'icons/icon.svg',
  'css/style.css',
  'js/app.js',
  'js/chart.js',
  'js/controller.js',
  'js/export.js',
  'js/ranking.js',
  'js/render.js',
  'js/source.js',
  'js/stats.js',
  'js/theme.js',
  'data/demo/categories.json',
  'data/demo/event.json',
  'data/demo/events.json',
  'data/demo/matches-seguidor_de_linha.json',
  'data/demo/matches-sumo_100g.json',
  'data/demo/matches-sumo_3kg.json',
  'data/demo/matches-sumo_500g.json',
  'data/demo/ranking-seguidor_de_linha.json',
  'data/demo/ranking-sumo_100g.json',
  'data/demo/ranking-sumo_3kg.json',
  'data/demo/ranking-sumo_500g.json',
];

function isApiRequest(url) {
  return url.origin !== self.location.origin && url.pathname.startsWith('/api/');
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(VERSION);
  const cached = await cache.match(request, { ignoreSearch: true });
  const refresh = fetch(request)
    .then((response) => {
      if (response && response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => null);
  return cached || (await refresh) || new Response('Offline', { status: 503, statusText: 'Offline' });
}

async function networkFirst(request) {
  const cache = await caches.open(DATA_CACHE);
  try {
    const response = await fetch(request);
    if (response && response.ok) cache.put(request, response.clone());
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    return new Response(JSON.stringify({ error: 'sem conexão e sem dados salvos para esta consulta' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== DATA_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin === self.location.origin) event.respondWith(staleWhileRevalidate(request));
  else if (isApiRequest(url)) event.respondWith(networkFirst(request));
  // other cross-origin requests (fonts) are left to the browser cache
});
