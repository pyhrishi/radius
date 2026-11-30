// The free, keyless version of the Radius engine, running in the browser.
// Sources: Wikidata (one query, fast, has fame + photos + Wikipedia links) and OpenStreetMap (ring by ring, near first).
// Results stream in: the caller gets a fresh list after Wikidata and after every OSM ring.

import { annulusCells, haversineKm, bearingDeg, areaKey } from './engine/geo.js';
import { BAND, CATEGORIES } from './engine/config.js';
import { searchOsm, fetchCities } from './engine/sources/osm.js';
import { searchWikidata } from './engine/sources/wikidata.js';
import { mergeCandidates } from './engine/merge.js';
import { homeCity, isOuting, inBand } from './engine/band.js';
import { estimateMins } from './engine/drive.js';
import { categorise, gemScores, trust } from './engine/score.js';

const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
// OpenStreetMap has many places whose "name" is just their kind ("Viewpoint", "Waterfall"): not findable, so not shown.
const GENERIC = /^(the )?(view ?point|view|waterfalls?|falls|temple|lake|dam|peak|hill|hills|fort|ruins?|cave|church|mosque|reservoir|park|attraction|picnic (spot|site|area)|sun(set|rise) point|camp ?site|campsite|museum|shrine|monument|tank|pond|rock|cliff|spring|beach|summit|top|tower|statue|garden|unnamed|no name|[0-9 .-]+)$/i;
export const CAT_NAME = Object.fromEntries(CATEGORIES.map(c => [c.id, c.name]));

// Overpass is shared and rate-limited: one request at a time, retry once on the mirror.
function overpassFetch() {
  let i = 0;
  return async (url, init) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(OVERPASS[i % OVERPASS.length], init);
        if (res.ok) return res;
        if (res.status === 429 || res.status >= 500) { i++; await new Promise(r => setTimeout(r, 2000 * (attempt + 1))); continue; }
        return res;
      } catch { i++; }
    }
    return { ok: false, status: 0, json: async () => ({}), text: async () => '' };
  };
}

function finish(merged, origin, city) {
  const dropped = {};
  const drop = w => { dropped[w] = (dropped[w] || 0) + 1; };
  let places = merged.filter(p => isOuting(p) || (drop('not an outing'), false));
  places = places.filter(p => !GENERIC.test(p.name.trim()) || (drop('no real name'), false));
  places = places.filter(p => p.name.length >= 3 || (drop('no real name'), false));
  places = places.filter(p => { const b = inBand(p, origin, city, null); if (!b.ok) drop(b.why); return b.ok; });
  for (const p of places) {
    p.crowKm = Math.round(haversineKm(origin, p) * 10) / 10;
    p.driveMins = estimateMins(p.crowKm);
    p.bearing = Math.round(bearingDeg(origin, p));
    p.dir = DIRS[Math.round(p.bearing / 45) % 8];
    Object.assign(p, categorise(p));
    const t = trust(p); p.trust = t.trust; p.trustWhy = t.why;
    p.id = (p.wikidata || p.refs[0].src + ':' + p.refs[0].id);
  }
  places = places.filter(p => p.driveMins <= BAND.maxDriveMins || (drop('over 4.5 h'), false));
  gemScores(places);
  // Without ratings, "gem" here means "not famous": label from fame only.
  for (const p of places) p.gemLabel = p.fame >= 0.9 ? 'classic' : p.fame >= 0.6 ? 'known' : p.sitelinks > 0 ? 'lesser-known' : 'hidden';
  return { places: places.sort((a, b) => a.driveMins - b.driveMins || a.name.localeCompare(b.name)), dropped };
}

/**
 * @param {{lat,lng}} origin
 * @param {{onUpdate:(state)=>void, signal?:AbortSignal}} opt
 * state = {phase, done, total, places, city, dropped, errors}
 */
export async function buildAreaLive(origin, opt) {
  const errors = [], onError = e => errors.push(e);
  const ofetch = overpassFetch();
  const cand = [];
  let city = null;
  const emit = (phase, done, total) => {
    const { places, dropped } = finish(mergeCandidates(cand), origin, city);
    opt.onUpdate({ phase, done, total, places, city, dropped, errors, key: areaKey(origin), origin });
    return places;
  };
  const inner = Math.max(5, BAND.minKmFromUser - 5);
  const cells = annulusCells(origin, inner, BAND.maxCrowKm, 90).sort((a, b) => a.ring - b.ring);
  const total = cells.length + 2;

  const [cities, wd] = await Promise.all([
    fetchCities(origin, { fetchImpl: ofetch, onError }),
    searchWikidata(origin, BAND.maxCrowKm, { onError }),
  ]);
  const c = homeCity(origin, cities);
  city = c ? { name: c.name, lat: c.lat, lng: c.lng, coreKm: c.coreKm } : null;
  cand.push(...wd);
  emit('wikidata', 2, total);

  let done = 2;
  for (const cell of cells) {
    if (opt.signal?.aborted) break;
    const osm = await searchOsm([cell], { fetchImpl: ofetch, onError, pauseMs: 400 });
    cand.push(...osm);
    done++;
    emit('osm', done, total);
  }
  return emit('done', total, total);
}
