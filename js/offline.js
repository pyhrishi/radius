// Offline packs: the map and photos around a place or a trip, kept on this device for patchy-signal drives.
//
// The map comes from OpenFreeMap, whose terms let an app save areas for offline use: the person starts each download, each one is
// at most 3,000 tiles and 50 MB, with 4 requests at a time (openfreemap.org/tos, read 31 December 2026). LIMIT stays under that.
// OpenStreetMap's own tile server forbids it, so nothing is ever saved from there. Packs saved from it before 31 December 2026 are
// "old": they still open, and are swapped for the new kind when the person saves them again.
//
// What is where: MAPS holds the map tiles, the style, icons and letters, and the list of packs, so the list can never claim a map that
// this device does not have. PHOTOS holds the photos (and old packs). LIBS holds the map software, kept by the service worker too.

export const MAPS = 'radius-map', PHOTOS = 'radius-offline', LIBS = 'radius-lib';
export const KEEP = [MAPS, PHOTOS, LIBS];                      // what a refresh of the app must not throw away
const OFM = 'https://tiles.openfreemap.org', SAVED = `${OFM}/saved`;   // SAVED/… are names inside the cache, never real addresses
export const STYLE_URL = `${OFM}/styles/positron`;
export const LIB_URLS = ['https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css', 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js',
  'https://cdn.jsdelivr.net/npm/maplibre-gl@5.24.1/dist/maplibre-gl.css', 'https://cdn.jsdelivr.net/npm/maplibre-gl@5.24.1/dist/maplibre-gl.js',
  'https://cdn.jsdelivr.net/npm/@maplibre/maplibre-gl-leaflet@0.1.4/leaflet-maplibre-gl.js'];
export const LIMIT = { tiles: 1500, bytes: 40e6, parallel: 4 };

// ---- which tiles ----
export function tileXY(lat, lng, z) {
  const n = 2 ** z, rad = Math.max(-85, Math.min(85, lat)) * Math.PI / 180;
  return { x: Math.min(n - 1, Math.max(0, Math.floor((lng + 180) / 360 * n))), y: Math.min(n - 1, Math.max(0, Math.floor((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2 * n))) };
}
/** A box `km` around a point: { s, w, n, e }. */
export function bboxAround(lat, lng, km) {
  const dLat = km / 111, dLng = km / (111 * Math.max(0.2, Math.cos(lat * Math.PI / 180)));
  return { s: lat - dLat, n: lat + dLat, w: lng - dLng, e: lng + dLng };
}
/** The box around a set of { lat, lng } with `padKm` of margin. */
export function bboxOf(points, padKm = 4) {
  const lat = points.map(p => p.lat), lng = points.map(p => p.lng), mid = (Math.min(...lat) + Math.max(...lat)) / 2;
  const dLat = padKm / 111, dLng = padKm / (111 * Math.max(0.2, Math.cos(mid * Math.PI / 180)));
  return { s: Math.min(...lat) - dLat, n: Math.max(...lat) + dLat, w: Math.min(...lng) - dLng, e: Math.max(...lng) + dLng };
}
const inBox = (b, z) => { const a = tileXY(b.n, b.w, z), c = tileXY(b.s, b.e, z), out = []; for (let x = a.x; x <= c.x; x++) for (let y = a.y; y <= c.y; y++) out.push(`${z}/${x}/${y}`); return out; };
/** The tiles within `km` of a point at one zoom, nearest first, so a pack that runs out of room keeps the middle. */
function around(p, km, z) {
  const c = tileXY(p.lat, p.lng, z), far = k => { const [, x, y] = k.split('/'); return Math.hypot(x - c.x, y - c.y); };
  return inBox(bboxAround(p.lat, p.lng, km), z).sort((a, b) => far(a) - far(b));
}
/** The tiles a line of [lat, lng] points passes through at one zoom, with `pad` tiles either side. */
function along(line, z, pad = 0) {
  const out = new Set(), step = 60 / 2 ** z;                    // a sixth of a tile in longitude: tiles are shorter in degrees far north
  for (let i = 0; i < line.length; i++) {
    const a = line[i], b = line[i + 1] || a, n = Math.max(1, Math.ceil(Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) / step));
    for (let k = 0; k < n; k++) { const t = tileXY(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, z); for (let x = t.x - pad; x <= t.x + pad; x++) for (let y = t.y - pad; y <= t.y + pad; y++) if (x >= 0 && y >= 0 && x < 2 ** z && y < 2 ** z) out.add(`${z}/${x}/${y}`); }
  }
  return [...out];
}
/**
 * Every tile a pack wants, most useful first: the wide view, then the road there, then street detail around each stop.
 * `road` is the drawn road as [lat, lng] points when it is known; without it the straight line gets a wider margin.
 * A point marked `home` is where you live: it gets the roads out, not every street.
 */
export function planTiles({ points, road = null, kind = 'place' }) {
  const box = bboxOf(points, 12), out = [], straight = points.map(p => [p.lat, p.lng]);
  for (const z of [4, 6, 8, 9, 10]) { const t = inBox(box, z); if (t.length <= 80) out.push(...t); }
  const stops = kind === 'trip' ? [[11, 12], [12, 8], [13, 5], [14, 3.5]] : [[11, 12], [12, 12], [13, 8], [14, 6]];
  if (kind === 'trip') { const known = road?.length > 1; for (const z of [11, 12]) out.push(...along(known ? road : straight, z, known ? 0 : 1)); }
  for (const [z, km] of stops) for (const p of points) if (!p.home || z <= 12) out.push(...around(p, km, z));
  if (kind === 'trip' && road?.length > 1) for (const z of [13, 14]) out.push(...along(road, z));
  return [...new Set(out)].slice(0, LIMIT.tiles);
}
// Typical size of one saved tile by zoom, only for the "about N MB" before saving. The real size is counted while saving.
const TYPICAL = { 4: 250e3, 6: 250e3, 8: 200e3, 9: 150e3, 10: 120e3, 11: 80e3, 12: 60e3, 13: 35e3, 14: 25e3 };
export const estimate = (tiles, photos = 0) => Math.min(LIMIT.bytes, tiles.reduce((s, k) => s + (TYPICAL[k.split('/')[0]] || 50e3), 0)) + photos * 60e3;
export const fmtBytes = b => (b >= 1e6 ? `${(b / 1e6).toFixed(b >= 1e7 ? 0 : 1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);

/** A pack: what it covers and what is kept for it. */
export function makePack({ id, kind, name, points, road = null, photos = [], placeIds = [], now = Date.now() }) {
  const tiles = planTiles({ points, road, kind }), pics = photos.slice(0, 24);
  return { v: 2, id, kind, name, tiles, photos: pics, placeIds, at: now, bytes: estimate(tiles, pics.length) };
}
/** Is the ground at this spot in the pack, in enough detail to find your way? */
export const covers = (pack, { lat, lng }) => { const t = tileXY(lat, lng, 12); return pack.tiles.includes(`12/${t.x}/${t.y}`); };
/** The tiles and photos only this pack uses, for removal. */
export function exclusive(pack, others) {
  const t = new Set(others.flatMap(p => p.tiles || [])), f = new Set(others.flatMap(p => p.photos || []));
  return { tiles: (pack.tiles || []).filter(k => !t.has(k)), photos: (pack.photos || []).filter(u => !f.has(u)) };
}

// ---- the saved style ----
/** The map style as it is used from this device: only the layers' own source, and every address pointing at `serve` below. */
export function savedStyle(style, tilejson) {
  const used = new Set(style.layers.map(l => l.source).filter(Boolean)), sources = {};
  for (const [id, s] of Object.entries(style.sources)) if (used.has(id) && s.type === 'vector') sources[id] = { type: 'vector', tiles: ['radius://tile/{z}/{x}/{y}'], minzoom: tilejson.minzoom ?? 0, maxzoom: tilejson.maxzoom ?? 14 };
  return { ...style, sources, layers: style.layers.filter(l => !l.source || sources[l.source]), sprite: 'radius://sprite/icons', glyphs: 'radius://glyphs/{fontstack}/{range}' };
}
/** The real addresses of the icons and letters a style needs. Letters outside these ranges are drawn by the phone itself. */
export function styleFiles(style) {
  const sprite = Array.isArray(style.sprite) ? style.sprite[0]?.url : style.sprite, out = [];
  if (sprite) for (const x of ['.json', '.png', '@2x.json', '@2x.png']) out.push([`sprite/icons${x}`, sprite + x]);
  const fonts = new Set(style.layers.flatMap(l => { const f = l.layout?.['text-font']; return Array.isArray(f) && f.every(x => typeof x === 'string' && x !== 'literal') ? [f.join(',')] : []; }));
  if (style.glyphs) for (const f of fonts) for (const r of ['0-255', '256-511', '8192-8447']) out.push([`glyphs/${f}/${r}`, style.glyphs.replace('{fontstack}', encodeURIComponent(f)).replace('{range}', r)]);
  return out;
}
const nameOf = path => `${SAVED}/${encodeURI(decodeURI(path))}`;

// ---- browser side ----
export const supported = () => typeof caches !== 'undefined' && typeof fetch === 'function';
const S = { packs: [], style: null, old: [] };
let loading = null, fresh = null;
export const packs = () => S.packs;
export const style = () => (S.packs.length ? S.style : null);
export const oldPacks = () => S.old;
export const savedAt = spot => S.packs.some(p => covers(p, spot));
const isOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false;
const readJson = async (c, path) => { const r = await c.match(nameOf(path)); return r ? r.json() : null; };
const file = (body, type) => new Response(body, { headers: { 'content-type': type, 'x-size': String(body.byteLength ?? body.length ?? 0) } });

/** Read what this device has. `before` is the list from before 31 December 2026, which synced between devices without the files. */
export function load(before = []) {
  return loading ||= (async () => {
    if (!supported()) return S;
    try {
      const c = await caches.open(MAPS), st = await readJson(c, 'style.json');
      S.style = st; S.packs = st ? (await readJson(c, 'packs.json')) || [] : [];
      if (before.length) { const o = await caches.open(PHOTOS); for (const p of before) if (p.zooms && p.bbox && await o.match(oldUrls(p)[0])) S.old.push(p); }
    } catch { /* no storage here */ }
    return S;
  })();
}
const keepList = async c => { await c.put(nameOf('packs.json'), file(JSON.stringify(S.packs), 'application/json')); };

async function grab(u, { type = 'arrayBuffer', wait = 20000, fetchImpl = fetch, signal } = {}) {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(new Error('slow')), wait), on = () => stop.abort(signal.reason);
  signal?.addEventListener('abort', on, { once: true });
  try { const r = await fetchImpl(u, { signal: stop.signal }); if (!r.ok) throw new Error(`${r.status} ${u}`); return await r[type](); }
  finally { clearTimeout(t); signal?.removeEventListener('abort', on); }
}

/**
 * Save a pack: the map software and style, then the tiles, then the photos. Resolves with the pack as it was really saved.
 * Throws when the connection was too poor to be any use; what did arrive is kept, so trying again carries on from there.
 */
export async function download(pack, { onProgress, fetchImpl = fetch } = {}) {
  if (!supported()) throw new Error('Offline storage is not available here');
  const c = await caches.open(MAPS), pics = await caches.open(PHOTOS), libs = await caches.open(LIBS), opt = { fetchImpl };
  const st = await grab(STYLE_URL, { ...opt, type: 'json' }), src = Object.values(st.sources).find(s => s.type === 'vector');
  const tj = src.tiles ? src : await grab(src.url, { ...opt, type: 'json' }), files = styleFiles(st), tileUrl = tj.tiles[0];
  const total = LIB_URLS.length + files.length + pack.tiles.length + pack.photos.length; let done = 0; const tick = () => onProgress?.(++done, total);
  /** `LIMIT.parallel` at a time. `job` returns false to stop early. */
  const each = async (list, job) => { let i = 0, go = true; await Promise.all(Array.from({ length: LIMIT.parallel }, async () => { while (go && i < list.length) { const x = list[i++]; if (await job(x) === false) go = false; tick(); } })); };
  let bytes = 0, bad = 0, row = 0; const got = [];
  await each(LIB_URLS, async u => { if (!(await libs.match(u))) await libs.put(u, new Response(await grab(u, { ...opt, type: 'blob', wait: 45000 }))); });
  // icons and letters are welcome, not needed: without them the phone draws the letters itself
  await each(files, async ([path, u]) => { try { const b = await grab(u, opt); bytes += b.byteLength; await c.put(nameOf(path), file(b, path.endsWith('json') ? 'application/json' : 'application/octet-stream')); } catch (e) { if (e?.name === 'QuotaExceededError') throw e; } });
  await each(pack.tiles, async k => {
    const have = await c.match(nameOf(`tile/${k}`)); if (have) { bytes += Number(have.headers.get('x-size')) || 0; got.push(k); return true; }
    if (bytes >= LIMIT.bytes) return false;                     // full: what is left out is the least useful
    const [z, x, y] = k.split('/'), u = tileUrl.replace('{z}', z).replace('{x}', x).replace('{y}', y);
    for (let go = 0; go < 2; go++) {
      try { const b = await grab(u, opt); await c.put(nameOf(`tile/${k}`), file(b, 'application/x-protobuf')); bytes += b.byteLength; got.push(k); row = 0; return true; }
      catch (e) { if (e?.name === 'QuotaExceededError') throw e; }
    }
    bad++; return ++row < 8;                                    // eight misses in a row: the signal is gone
  });
  if (row >= 8 || bad > pack.tiles.length * 0.05) throw new Error('partial');
  await each(pack.photos, async u => { try { if (!(await pics.match(u))) await pics.put(u, await fetchImpl(u, { mode: 'no-cors' })); bytes += 60e3; } catch { /* a missed photo is fine */ } });
  S.style = savedStyle(st, tj); await c.put(nameOf('style.json'), file(JSON.stringify(S.style), 'application/json'));
  const kept = { ...pack, tiles: got, bytes, at: Date.now() };
  S.packs = [kept, ...S.packs.filter(p => p.id !== pack.id)]; await keepList(c);
  onProgress?.(total, total);
  return kept;
}

export async function remove(id) {
  const pk = S.packs.find(p => p.id === id); if (!pk) return;
  S.packs = S.packs.filter(p => p.id !== id);
  const c = await caches.open(MAPS), pics = await caches.open(PHOTOS), only = exclusive(pk, [...S.packs, ...S.old]);
  await keepList(c);
  await Promise.all([...only.tiles.map(k => c.delete(nameOf(`tile/${k}`))), ...only.photos.map(u => pics.delete(u))]);
}
/** Throw away tiles that no pack uses: what a save that never finished left behind. */
export async function tidy() {
  if (!supported()) return 0;
  const c = await caches.open(MAPS), used = new Set(S.packs.flatMap(p => p.tiles.map(k => nameOf(`tile/${k}`)))); let n = 0;
  for (const r of await c.keys()) if (r.url.startsWith(`${SAVED}/tile/`) && !used.has(r.url)) { await c.delete(r); n++; }
  return n;
}

/**
 * Answer the map's own requests ("radius://tile/14/11728/7602") from this device first, then from the network.
 * A tile that is neither throws, and the map stretches the nearest wider tile it has over the gap.
 */
export async function serve(url, type, signal, fetchImpl = fetch) {
  const path = url.replace('radius://', ''), c = await caches.open(MAPS), hit = await c.match(nameOf(path));
  if (hit) return type === 'json' ? hit.json() : hit.arrayBuffer();
  if (!isOnline()) throw new Error('not saved');
  const opt = { type: type === 'json' ? 'json' : 'arrayBuffer', wait: 12000, signal, fetchImpl };
  if (path.startsWith('tile/')) {
    fresh ||= grab(`${OFM}/planet`, { type: 'json', wait: 12000, fetchImpl }).then(j => j.tiles[0]).catch(e => { fresh = null; throw e; });
    const [, z, x, y] = path.split('/'); return grab((await fresh).replace('{z}', z).replace('{x}', x).replace('{y}', y), opt);
  }
  if (path.startsWith('glyphs/')) { const [, f, r] = decodeURI(path).split('/'); return grab(`${OFM}/fonts/${encodeURIComponent(f)}/${r}.pbf`, opt); }
  throw new Error('not saved');
}

// ---- packs saved before 31 December 2026 ----
/** The picture tiles of an old pack: only to find, show and delete them, never to fetch. */
export function oldUrls(pack) {
  return pack.zooms.flatMap(z => inBox(pack.bbox, z)).map(k => `https://tile.openstreetmap.org/${k}.png`);
}
export const oldAt = ({ lat, lng }) => S.old.some(p => lat >= p.bbox.s && lat <= p.bbox.n && lng >= p.bbox.w && lng <= p.bbox.e);
/** The spots an old pack was made for, as near as its box tells: the middle for a place, its corners for a trip. */
export const oldPoints = p => p.kind === 'place' ? [{ lat: (p.bbox.s + p.bbox.n) / 2, lng: (p.bbox.w + p.bbox.e) / 2 }] : [{ lat: p.bbox.s, lng: p.bbox.w }, { lat: p.bbox.n, lng: p.bbox.e }];
export async function removeOld(id) {
  const pk = S.old.find(p => p.id === id); if (!pk) return;
  S.old = S.old.filter(p => p.id !== id);
  const o = await caches.open(PHOTOS), keep = new Set([...S.old.flatMap(p => [...oldUrls(p), ...(p.photos || [])]), ...S.packs.flatMap(p => p.photos)]);
  await Promise.all([...oldUrls(pk), ...(pk.photos || [])].filter(u => !keep.has(u)).map(u => o.delete(u)));
}
/** For tests: forget what was read. */
export const reset = () => { loading = null; fresh = null; S.packs = []; S.style = null; S.old = []; };
