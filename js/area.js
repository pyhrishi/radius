// The free, keyless version of the Radius engine, running in the browser.
// Range: 0 to 300 km from you in a straight line (engine/config.js).
// Fastest first: ready-made tiles from this site, then live Wikidata (60 km, then 300 km), then OpenStreetMap.
// Speed: every source starts at once. Wikidata (one query) usually answers in seconds and fills the screen;
// OpenStreetMap is asked in ~15 bounding-box sections, two at a time (the public server's fair-use limit),
// with a lean tag set and a timeout per request, so a slow section never holds up the rest.

import { annulusCells, haversineKm, bearingDeg, areaKey, offset } from './engine/geo.js';
import { BAND, CATEGORIES } from './engine/config.js';
import { toCandidate as osmCandidate, fetchCities } from './engine/sources/osm.js';
import { searchWikidata } from './engine/sources/wikidata.js';
import { loadTiles } from './tiles.js';
import { mergeCandidates } from './engine/merge.js';
import { homeCity, isOuting, inBand } from './engine/band.js';
import { estimateMins } from './engine/drive.js';
import { categorise, gemScores, trust } from './engine/score.js';

const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const CAT_NAME = Object.fromEntries(CATEGORIES.map(c => [c.id, c.name]));
// OpenStreetMap has many places whose "name" is just their kind ("Viewpoint", "Waterfall"): not findable, so not shown.
const GENERIC = /^(the )?(view ?point|view|waterfalls?|falls|temple|lake|dam|peak|hill|hills|fort|ruins?|cave|church|mosque|reservoir|park|attraction|picnic (spot|site|area)|sun(set|rise) point|camp ?site|campsite|museum|shrine|monument|tank|pond|rock|cliff|spring|beach|summit|top|tower|statue|garden|unnamed|no name|[0-9 .-]+)$/i;

/** fetch with a time limit, so one slow server can't stall the scan */
export function fetchT(url, init = {}, ms = 30000) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
  return fetch(url, { ...init, signal: ac.signal }).finally(() => clearTimeout(t));
}

function bbox(cell) {
  const n = offset(cell.center, cell.radiusKm, 0).lat, s = offset(cell.center, cell.radiusKm, 180).lat;
  const e = offset(cell.center, cell.radiusKm, 90).lng, w = offset(cell.center, cell.radiusKm, 270).lng;
  return `${s.toFixed(4)},${w.toFixed(4)},${n.toFixed(4)},${e.toFixed(4)}`;
}
const leanQuery = cell => `[out:json][timeout:60][bbox:${bbox(cell)}];
(
  nwr["natural"~"^(peak|waterfall|cave_entrance|hot_spring|cliff|gorge|beach)$"]["name"];
  nwr["waterway"="waterfall"]["name"];
  nwr["tourism"~"^(attraction|viewpoint|museum|zoo)$"]["name"];
  nwr["historic"~"^(castle|fort|ruins|archaeological_site|monument)$"]["name"];
  nwr["leisure"="nature_reserve"]["name"];
  nwr["boundary"="national_park"]["name"];
  nwr["amenity"="place_of_worship"]["name"]["wikidata"];
);
out center tags qt;`;

async function overpassSection(cell, attempt = 0) {
  const url = OVERPASS[attempt % OVERPASS.length];
  try {
    const res = await fetchT(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(leanQuery(cell)) }, 65000);
    if (res.ok) return (await res.json()).elements || [];
    if (attempt < 2 && (res.status === 429 || res.status >= 500)) { await new Promise(r => setTimeout(r, 1500 * (attempt + 1))); return overpassSection(cell, attempt + 1); }
  } catch { if (attempt < 2) return overpassSection(cell, attempt + 1); }
  throw new Error('section failed');
}

function finish(merged, origin, city) {
  const dropped = {};
  const drop = w => { dropped[w] = (dropped[w] || 0) + 1; };
  let places = merged.filter(p => isOuting(p) || (drop('not an outing'), false));
  places = places.filter(p => (p.name.length >= 3 && !GENERIC.test(p.name.trim())) || (drop('no real name'), false));
  places = places.filter(p => { const b = inBand(p, origin, city, null); if (!b.ok) drop(b.why); return b.ok; });
  for (const p of places) {
    p.crowKm = Math.round(haversineKm(origin, p) * 10) / 10;
    p.driveMins = estimateMins(p.crowKm);
    p.bearing = Math.round(bearingDeg(origin, p));
    p.dir = DIRS[Math.round(p.bearing / 45) % 8];
    Object.assign(p, categorise(p));
    const t = trust(p); p.trust = t.trust; p.trustWhy = t.why;
    p.id = p.wikidata || p.refs[0].src + ':' + p.refs[0].id;
  }
  places = places.filter(p => p.driveMins <= BAND.maxDriveMins || (drop('too long a drive'), false));
  gemScores(places);
  // Without ratings, "gem" here means "not famous": label from fame only.
  for (const p of places) p.gemLabel = p.fame >= 0.9 ? 'classic' : p.fame >= 0.6 ? 'known' : p.sitelinks > 0 ? 'lesser-known' : 'hidden';
  return { places: places.sort((a, b) => a.driveMins - b.driveMins || a.name.localeCompare(b.name)), dropped };
}

/**
 * @param {{lat,lng}} origin
 * @param {{onUpdate:(state)=>void, signal?:AbortSignal}} opt
 * state = {phase:'wikidata'|'osm'|'done', done, total, places, city, dropped, errors, steps}
 */
export async function buildAreaLive(origin, opt) {
  const errors = [], cand = [];
  let city = null, cityDone = false, wdDone = false, tilesDone = false, osmDone = 0;
  const inner = BAND.minKmFromUser > 0 ? Math.max(5, BAND.minKmFromUser - 5) : 0;
  const cells = annulusCells(origin, inner, BAND.maxCrowKm, 150).sort((a, b) => a.ring - b.ring);
  const total = cells.length + 2;
  const emit = phase => {
    if (opt.signal?.aborted) return [];
    const { places, dropped } = finish(mergeCandidates(cand), origin, city);
    opt.onUpdate({ phase, done: (cityDone ? 1 : 0) + (wdDone ? 1 : 0) + osmDone, total, places, city, dropped, errors, key: areaKey(origin), origin,
      steps: { city: cityDone, tiles: tilesDone, wikidata: wdDone, osmDone, osmTotal: cells.length } });
    return places;
  };

  // City name: only a label now, so nothing waits for it.
  const cityTask = fetchCities(origin, { fetchImpl: (u, i) => fetchT(OVERPASS[0], i, 20000), onError: e => errors.push(e) })
    .catch(() => []).then(cs => { const c = homeCity(origin, cs); city = c ? { name: c.name, lat: c.lat, lng: c.lng, coreKm: c.coreKm } : null; cityDone = true; });

  // 1. Ready-made tiles (about a second). If they cover the whole area, the live Wikidata query is skipped.
  const tileTask = loadTiles(origin, BAND.maxCrowKm, fetchT).catch(() => null).then(t => {
    if (t?.places.length) { cand.push(...t.places); tilesDone = true; emit('tiles'); }
    return t;
  });
  // 2. Otherwise live Wikidata in two stages: the nearest 60 km first (fast), the full radius alongside it.
  const wdTask = tileTask.then(async t => {
    if (t?.complete) { wdDone = true; return; }
    const ask = r => searchWikidata(origin, r, { fetchImpl: (u, i) => fetchT(u, i, 45000), onError: e => errors.push(e) })
      .catch(e => { errors.push(String(e)); return []; })
      .then(wd => { cand.push(...wd); if (wd.length) emit('wikidata'); });
    await Promise.all([ask(60), ask(BAND.maxCrowKm)]);
    wdDone = true; emit('wikidata');
  });

  // OpenStreetMap: two sections at a time, nearest ring first
  let next = 0;
  const worker = async () => {
    while (next < cells.length && !opt.signal?.aborted) {
      const cell = cells[next++];
      try {
        const els = await overpassSection(cell);
        for (const el of els) { const c = osmCandidate(el); if (c.name && c.lat != null && c.access !== 'private' && c.access !== 'no') cand.push(c); }
      } catch { errors.push(`OpenStreetMap section ${cell.ring}-${cell.sector} did not answer`); }
      osmDone++;
      emit('osm');
    }
  };
  await Promise.all([cityTask, tileTask, wdTask, worker(), worker()]);
  return emit('done');
}
