// App shell cache. Data (Wikidata, OpenStreetMap, Wikipedia, map tiles) always goes to the network;
// scanned areas are kept by the app itself in IndexedDB.
const V = 'radius-v33';
const SHELL = ['./', 'index.html', 'cloud-sync.js', 'css/app.css', 'js/main.js', 'js/area.js', 'js/explore.js', 'js/worldcities.js', 'js/store.js', 'js/weather.js', 'js/plan.js', 'js/dial.js', 'js/photos.js', 'js/tiles.js', 'js/icons.js', 'js/smart.js', 'js/links.js', 'js/route.js', 'js/near.js',
  'js/engine/geo.js', 'js/engine/config.js', 'js/engine/merge.js', 'js/engine/band.js', 'js/engine/score.js', 'js/engine/drive.js',
  'js/engine/sources/osm.js', 'js/engine/sources/wikidata.js', 'manifest.webmanifest', 'icons/icon-192.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // network first so a new version shows up at once; cache when offline
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(V).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});
