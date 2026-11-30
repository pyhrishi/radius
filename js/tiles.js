// Ready-made places: 1x1 degree tiles of notable Wikidata places, built weekly by a GitHub Action
// (tools/build-tiles.mjs) and served from this site. ~40 small files cover 300 km, loaded in parallel.

import { haversineKm } from './engine/geo.js';

let indexPromise;
function tileIndex(fetchT) {
  indexPromise ??= fetchT('tiles/index.json', {}, 8000).then(r => (r.ok ? r.json() : null)).catch(() => null);
  return indexPromise;
}

/** Tiles touching a circle of radiusKm around origin. */
export function cellsAround(o, radiusKm) {
  const dLat = radiusKm / 111, dLng = radiusKm / (111 * Math.max(0.15, Math.cos(o.lat * Math.PI / 180)));
  const out = [];
  for (let la = Math.floor(o.lat - dLat); la <= Math.floor(o.lat + dLat); la++) {
    for (let lo = Math.floor(o.lng - dLng); lo <= Math.floor(o.lng + dLng); lo++) {
      // keep the cell if its nearest point to the origin is within range
      const nl = Math.min(Math.max(o.lat, la), la + 1), nn = Math.min(Math.max(o.lng, lo), lo + 1);
      if (haversineKm(o, { lat: nl, lng: nn }) <= radiusKm) out.push(`${la}_${((lo + 180) % 360 + 360) % 360 - 180}`);
    }
  }
  return out;
}

/** Wikidata-style candidates from the ready-made tiles, or null if this area has no tiles yet. */
export async function loadTiles(origin, radiusKm, fetchT) {
  const idx = await tileIndex(fetchT);
  if (!idx?.cells?.length) return null;
  const have = new Set(idx.cells);
  const want = cellsAround(origin, radiusKm);
  const hit = want.filter(k => have.has(k));
  const step0 = idx.step || 5, built0 = new Set(idx.boxes || []);
  if (!hit.length && !want.every(k => built0.has(`${Math.floor(Number(k.split('_')[0]) / step0) * step0},${Math.floor(Number(k.split('_')[1]) / step0) * step0}`))) return null;
  const files = await Promise.all(hit.map(k => fetchT(`tiles/${k}.json`, {}, 10000).then(r => (r.ok ? r.json() : null)).catch(() => null)));
  const cls = idx.classes || [];
  const out = [];
  for (const f of files) for (const [qid, name, lat, lng, links, ci, img, enwiki] of f?.p || []) {
    if (haversineKm(origin, { lat, lng }) > radiusKm) continue;
    out.push({
      src: 'wikidata', srcId: qid, name, lat, lng, types: [`wd:${cls[ci] || ''}`], desc: '', wikidata: qid, sitelinks: links,
      url: `https://www.wikidata.org/wiki/${qid}`, enwiki: enwiki || null,
      image: img ? `http://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(img)}` : null,
    });
  }
  // complete = every cell we wanted lies in a box the builder has checked (cells with no notable places have no file)
  const step = idx.step || 5, built = new Set(idx.boxes || []);
  const boxOf = k => { const [la, lo] = k.split('_').map(Number); return `${Math.floor(la / step) * step},${Math.floor(lo / step) * step}`; };
  return { places: out, complete: want.every(k => built.has(boxOf(k))) };
}
