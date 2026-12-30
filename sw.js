// App shell cache. Data (Wikidata, OpenStreetMap, Wikipedia, map tiles) always goes to the network;
// scanned areas are kept by the app itself in IndexedDB.
//
// Code and styles are served from the cache at once and refreshed in the background (the app opens instantly, even on a bad
// connection; a new version is used from the next open). The ready-made data files go network first,
// so fresh data is never hidden behind the cache. The page and its scripts are served together from one cache, so they always match.
const V = 'radius-v106';
const SHELL = ['./', 'index.html', 'cloud-sync.js', 'css/app.css', 'js/main.js', 'js/ideas.js', 'js/ideasui.js', 'js/offline.js', 'js/tripshare.js', 'js/live.js', 'js/where.js', 'js/holidays.js', 'js/ahead.js', 'js/journal.js', 'js/journalui.js', 'js/find.js', 'js/findui.js', 'js/mine.js', 'js/photosync.js', 'js/area.js', 'js/explore.js', 'js/extras.js', 'js/hours.js', 'js/roads.js', 'js/quality.js', 'js/sun.js', 'js/share.js', 'js/worldcities.js', 'js/store.js', 'js/weather.js', 'js/plan.js', 'js/dial.js', 'js/photos.js', 'js/tiles.js', 'js/icons.js', 'js/smart.js', 'js/links.js', 'js/route.js', 'js/near.js', 'js/pockets.js', 'js/autotrip.js', 'js/stopintel.js', 'js/placeintel.js', 'js/placeui.js',
  'js/engine/geo.js', 'js/engine/config.js', 'js/engine/merge.js', 'js/engine/band.js', 'js/engine/score.js', 'js/engine/drive.js',
  'js/engine/sources/osm.js', 'js/engine/kinds.js', 'js/engine/sources/wikidata.js', 'manifest.webmanifest', 'icons/icon-192.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('radius-v') && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });

const networkFirst = req => fetch(req).then(r => { if (r.ok) { const copy = r.clone(); caches.open(V).then(c => c.put(req, copy)); } return r; }).catch(() => caches.match(req));
const fromCacheThenRefresh = (req, e) => caches.match(req, { ignoreSearch: e.request.mode === 'navigate' }).then(hit => {
  const fresh = fetch(req).then(r => { if (r.ok) { const copy = r.clone(); caches.open(V).then(c => c.put(req, copy)); } return r; });
  if (hit) { e.waitUntil(fresh.catch(() => {})); return hit; }
  return fresh;
});

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // offline packs: map tiles and photos the person saved are served from their own cache; everything else goes to the network
  if (u.origin !== location.origin) { if (/^(tile\.openstreetmap\.org|upload\.wikimedia\.org)$/.test(u.hostname)) e.respondWith(caches.open('radius-offline').then(c => c.match(e.request.url)).then(hit => hit || fetch(e.request))); return; }
  const dynamic = /\/(tiles|explore)\//.test(u.pathname);
  e.respondWith(dynamic ? networkFirst(e.request) : fromCacheThenRefresh(e.request, e));
});
