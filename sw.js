// App shell cache. Data (Wikidata, OpenStreetMap, Wikipedia, map tiles) always goes to the network;
// scanned areas are kept by the app itself in IndexedDB.
//
// Code and styles are served from the cache at once and refreshed in the background (the app opens instantly, even on a bad
// connection; a new version is used from the next open). The ready-made data files go network first,
// so fresh data is never hidden behind the cache. The page and its scripts are served together from one cache, so they always match.
const V = 'radius-v108';
const SHELL = ['./', 'index.html', 'cloud-sync.js', 'css/app.css', 'js/main.js', 'js/ideas.js', 'js/ideasui.js', 'js/offline.js', 'js/geocode.js', 'js/tripshare.js', 'js/live.js', 'js/where.js', 'js/holidays.js', 'js/ahead.js', 'js/journal.js', 'js/journalui.js', 'js/find.js', 'js/findui.js', 'js/mine.js', 'js/photosync.js', 'js/area.js', 'js/explore.js', 'js/extras.js', 'js/hours.js', 'js/roads.js', 'js/quality.js', 'js/sun.js', 'js/share.js', 'js/worldcities.js', 'js/store.js', 'js/weather.js', 'js/plan.js', 'js/dial.js', 'js/photos.js', 'js/tiles.js', 'js/icons.js', 'js/smart.js', 'js/links.js', 'js/route.js', 'js/near.js', 'js/pockets.js', 'js/autotrip.js', 'js/stopintel.js', 'js/placeintel.js', 'js/placeui.js',
  'js/engine/geo.js', 'js/engine/config.js', 'js/engine/merge.js', 'js/engine/band.js', 'js/engine/score.js', 'js/engine/drive.js',
  'js/engine/sources/osm.js', 'js/engine/kinds.js', 'js/engine/sources/wikidata.js', 'manifest.webmanifest', 'icons/icon-192.png'];
// The map software comes from jsDelivr at fixed versions. It is kept from the first time the map is opened, so the map also opens without
// a signal. The same list is in js/offline.js; tools/offline.test.mjs checks that they match.
const LIBS = ['https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css', 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js',
  'https://cdn.jsdelivr.net/npm/maplibre-gl@5.24.1/dist/maplibre-gl.css', 'https://cdn.jsdelivr.net/npm/maplibre-gl@5.24.1/dist/maplibre-gl.js',
  'https://cdn.jsdelivr.net/npm/@maplibre/maplibre-gl-leaflet@0.1.4/leaflet-maplibre-gl.js'];
const keptLib = async req => {
  const c = await caches.open('radius-lib'), hit = await c.match(req.url); if (hit) return hit;
  try { const r = await fetch(req.url, { mode: 'cors', credentials: 'omit' }); if (!r.ok) throw new Error(r.status); await c.put(req.url, r.clone()); return r; }
  catch { return fetch(req); }
};
const oldLibs = () => caches.open('radius-lib').then(async c => { for (const r of await c.keys()) if (!LIBS.includes(r.url)) await c.delete(r); });
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('radius-v') && k !== V).map(k => caches.delete(k)))).then(oldLibs).then(() => self.clients.claim())); });

const networkFirst = req => fetch(req).then(r => { if (r.ok) { const copy = r.clone(); caches.open(V).then(c => c.put(req, copy)); } return r; }).catch(() => caches.match(req));
const fromCacheThenRefresh = (req, e) => caches.match(req, { ignoreSearch: e.request.mode === 'navigate' }).then(hit => {
  const fresh = fetch(req).then(r => { if (r.ok) { const copy = r.clone(); caches.open(V).then(c => c.put(req, copy)); } return r; });
  if (hit) { e.waitUntil(fresh.catch(() => {})); return hit; }
  return fresh;
});

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (LIBS.includes(u.href)) return e.respondWith(keptLib(e.request));
  // offline packs: photos the person saved (and map pictures from packs made before 31 December 2026) come from their own cache.
  // Saved vector maps are read by the page itself (js/offline.js). Everything else goes to the network.
  if (u.origin !== location.origin) { if (/^(tile\.openstreetmap\.org|upload\.wikimedia\.org)$/.test(u.hostname)) e.respondWith(caches.open('radius-offline').then(c => c.match(e.request.url)).then(hit => hit || fetch(e.request))); return; }
  const dynamic = /\/(tiles|explore)\//.test(u.pathname);
  e.respondWith(dynamic ? networkFirst(e.request) : fromCacheThenRefresh(e.request, e));
});
