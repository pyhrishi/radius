// Offline packs: the map tiles and photos around a place or a trip, kept on the phone for patchy-signal drives.
// Tiles are only fetched when the person asks, in small numbers (OpenStreetMap's tile policy forbids bulk scraping).

export const CACHE = 'radius-offline';
const TILE = (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
export const MAX_TILES = 220, TILE_BYTES = 18000;

export function tileXY(lat, lng, z) {
  const n = 2 ** z, rad = lat * Math.PI / 180;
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
const countAt = (b, z) => { const a = tileXY(b.n, b.w, z), c = tileXY(b.s, b.e, z); return (c.x - a.x + 1) * (c.y - a.y + 1); };
/** Zoom levels that fit under `cap` tiles: starts from the wanted set and drops the deepest level until it fits. */
export function zoomsFor(bbox, wanted = [10, 12, 13, 14, 15], cap = MAX_TILES) {
  let z = wanted.slice();
  while (z.length > 1 && z.reduce((s, k) => s + countAt(bbox, k), 0) > cap) z.pop();
  return z;
}
export function tilesFor(bbox, zooms) {
  const out = [];
  for (const z of zooms) { const a = tileXY(bbox.n, bbox.w, z), c = tileXY(bbox.s, bbox.e, z); for (let x = a.x; x <= c.x; x++) for (let y = a.y; y <= c.y; y++) out.push(TILE(z, x, y)); }
  return out;
}
export const estimateBytes = n => n * TILE_BYTES;
export const fmtBytes = b => (b >= 1e6 ? `${(b / 1e6).toFixed(b >= 1e7 ? 0 : 1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);

/** A pack record: what it covers and what is kept for it. */
export function makePack({ id, kind, name, points, photos = [], placeIds = [], padKm = 4, now = Date.now() }) {
  const bbox = bboxOf(points, padKm), zooms = zoomsFor(bbox, [10, 12, 13, 14, 15], kind === 'place' ? 110 : MAX_TILES), n = zooms.reduce((s, z) => s + countAt(bbox, z), 0);
  return { id, kind, name, bbox, zooms, tiles: n, photos: photos.slice(0, 24), placeIds, at: now, bytes: estimateBytes(n) + photos.length * 60000 };
}
/** Everything in `pack` that no other pack needs, for removal. */
export function exclusiveUrls(pack, others) {
  const keep = new Set(others.flatMap(p => [...tilesFor(p.bbox, p.zooms), ...(p.photos || [])]));
  return [...tilesFor(pack.bbox, pack.zooms), ...(pack.photos || [])].filter(u => !keep.has(u));
}

// ---- browser side ----
export const supported = () => typeof caches !== 'undefined' && typeof fetch === 'function';
/** Download a pack's tiles and photos into the offline cache. Resolves with how many were stored. */
export async function download(pack, { onProgress, signal, concurrency = 4 } = {}) {
  if (!supported()) throw new Error('Offline storage is not available here');
  const cache = await caches.open(CACHE), urls = [...tilesFor(pack.bbox, pack.zooms), ...(pack.photos || [])];
  let i = 0, done = 0, ok = 0;
  const worker = async () => {
    while (i < urls.length && !signal?.aborted) {
      const u = urls[i++];
      try { if (!(await cache.match(u))) { const r = await fetch(u, { mode: 'no-cors', signal }); await cache.put(u, r); } ok++; } catch { /* a missed tile is fine */ }
      onProgress?.(++done, urls.length);
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));
  return ok;
}
export async function remove(urls) {
  if (!supported()) return;
  const cache = await caches.open(CACHE); await Promise.all(urls.map(u => cache.delete(u)));
}
