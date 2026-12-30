// The free, keyless version of the Radius engine, running in the browser.
// Range: 0 to 300 km from you in a straight line (engine/config.js).
// Fastest first: ready-made tiles from this site, then live Wikidata (60 km, then 300 km), then OpenStreetMap.
// Speed: every source starts at once. Wikidata (one query) usually answers in seconds and fills the screen;
// OpenStreetMap is asked in ~15 bounding-box sections, two at a time (the public server's fair-use limit),
// with a lean tag set and a timeout per request, so a slow section never holds up the rest.

import { annulusCells, haversineKm, bearingDeg, areaKey, offset } from './engine/geo.js';
import { BAND, CATEGORIES } from './engine/config.js';
import { SHUT, toCandidate as osmCandidate, fetchCities } from './engine/sources/osm.js';
import { searchWikidata, lookupIds } from './engine/sources/wikidata.js';
import { loadTiles } from './tiles.js';
import { isNonOutingName } from './quality.js';
import { mergeCandidates } from './engine/merge.js';
import { homeCity, isOuting, inBand } from './engine/band.js';
import { estimateMins } from './engine/drive.js';
import { categorise, gemScores, trust } from './engine/score.js';

const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const CAT_NAME = Object.fromEntries(CATEGORIES.map(c => [c.id, c.name]));
// OpenStreetMap has many places whose "name" is just their kind ("Viewpoint", "Waterfall"): not findable, so not shown.
const GENERIC = /^(the )?(view ?point|view|waterfalls?|falls|temple|lake|dam|peak|hill|hills|fort|ruins?|cave|church|mosque|reservoir|park|attraction|picnic (spot|site|area)|sun(set|rise) point|camp ?site|campsite|museum|shrine|monument|tank|pond|rock|cliff|spring|beach|summit|top|tower|statue|garden|unnamed|no name|[0-9 .-]+)$/i;

/**
 * One place from Explore, made ready like a scanned place but without the 300 km band: it can be anywhere in the world.
 * Explore places are famous by definition, so they are labelled "classic".
 */
export function prepareFar(merged, origin) {
  const p = { ...merged };
  const has = origin && Number.isFinite(origin.lat);
  p.crowKm = has ? Math.round(haversineKm(origin, p) * 10) / 10 : null;
  p.driveMins = has ? estimateMins(p.crowKm) : null;
  p.bearing = has ? Math.round(bearingDeg(origin, p)) : 0;
  p.dir = DIRS[Math.round(p.bearing / 45) % 8];
  Object.assign(p, categorise(p));
  const t = trust(p); p.trust = t.trust; p.trustWhy = t.why;
  p.id = p.wikidata || p.refs[0].src + ':' + p.refs[0].id;
  p.fame = 1; p.gemLabel = 'classic'; p.far = !has || p.crowKm > 600;
  return p;
}

/** fetch with a time limit, so one slow server can't stall the scan */
export function fetchT(url, init = {}, ms = 30000) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
  // The limit also covers reading the body: a server that answers the headers and then stalls must not hang the scan.
  return fetch(url, { ...init, signal: ac.signal }).then(res => {
    for (const m of ['json', 'text']) { const f = res[m]?.bind(res); if (f) res[m] = () => f().finally(() => clearTimeout(t)); }
    return res;
  }, e => { clearTimeout(t); throw e; });
}

function bbox(cell) {
  const n = offset(cell.center, cell.radiusKm, 0).lat, s = offset(cell.center, cell.radiusKm, 180).lat;
  const e = offset(cell.center, cell.radiusKm, 90).lng, w = offset(cell.center, cell.radiusKm, 270).lng;
  return `${s.toFixed(4)},${w.toFixed(4)},${n.toFixed(4)},${e.toFixed(4)}`;
}
const leanQuery = bb => `[out:json][timeout:30][bbox:${bb}];
(
  nwr["natural"~"^(peak|waterfall|cave_entrance|hot_spring|cliff|gorge|beach)$"]["name"];
  nwr["waterway"="waterfall"]["name"];
  nwr["tourism"~"^(attraction|viewpoint|museum|zoo|theme_park|aquarium)$"]["name"];
  nwr["leisure"="water_park"]["name"];
  nwr["historic"~"^(castle|fort|ruins|archaeological_site|monument)$"]["name"];
  nwr["leisure"="nature_reserve"]["name"];
  nwr["boundary"="national_park"]["name"];
  nwr["amenity"="place_of_worship"]["name"]["wikidata"];
);
out center tags qt;`;

/** Four equal quarters of a "south,west,north,east" box. */
export function splitBbox(bb) {
  const [s, w, n, e] = bb.split(',').map(Number), m = (s + n) / 2, c = (w + e) / 2;
  return [[s, w, m, c], [s, c, m, e], [m, w, n, c], [m, c, n, e]].map(a => a.map(x => x.toFixed(4)).join(','));
}

// Around Paris or London one 200 km box holds so many monuments and churches that the public server runs out of
// time or memory (it answers 200 with a "runtime error" remark and a partial list, or we give up waiting).
// A box that is too heavy is split into four and each quarter asked on its own, down to MAX_DEPTH levels (about 12 km
// boxes). A box that still fails is never dropped silently: it goes into `missing`, is retried at the end, and what
// is left is reported to the person so a half-empty map is never shown as complete.
const TOO_HEAVY = /runtime error|out of memory|timed out|too (many|much)/i;
export const MAX_DEPTH = 4;
const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function overpassBox(bb, depth = 0, send = fetchT, missing = [], pace = 120, ctx = {}) {
  let heavy = false;
  for (let attempt = 0; attempt < 2 && !heavy; attempt++) {
    const url = OVERPASS[(attempt + depth + (ctx.mirror || 0)) % OVERPASS.length];
    try {
      if (pace) await sleep(pace); // the public servers allow about two requests at a time and answer 429 beyond that
      const res = await send(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(leanQuery(bb)) }, depth ? 30000 : 40000);
      if (res.ok) {
        const j = await res.json();
        if (!TOO_HEAVY.test(j.remark || '')) { const els = j.elements || []; ctx.onBox?.(depth, els); return els; }
        heavy = true;
      } else if (res.status === 429 || res.status >= 500) {
        if (res.status === 504) heavy = true; // the gateway timed out waiting for the query
        else await sleep(pace ? 2000 * (attempt + 1) : 0);
      } else break;
    } catch (e) { if (e?.name === 'AbortError') heavy = true; }
  }
  // past the deadline a failing box is not split any further: it is listed as missing and retried once at the end
  if (depth >= MAX_DEPTH || (ctx.deadline && Date.now() > ctx.deadline)) { missing.push(bb); ctx.onBox?.(depth, []); return []; }
  ctx.onHeavy?.(depth); // lets the rest of the scan skip the big boxes that are already known to be too heavy
  const out = [];
  for (const q of splitBbox(bb)) out.push(...await overpassBox(q, depth + 1, send, missing, pace, ctx));
  return out;
}

// ---------- the town you are in ----------
// Small towns are thinly mapped: their famous temple is often a plain OpenStreetMap point with no Wikidata link,
// so the 300 km scan (which keeps only well-linked temples) misses it. Within 15 km we look at every named
// temple, park, lake and theme park, keep all of them in a small town, and only the linked ones in a big city.
const townQuery = o => `[out:json][timeout:40];(
  nwr(around:15000,${o.lat.toFixed(4)},${o.lng.toFixed(4)})["amenity"="place_of_worship"]["name"];
  nwr(around:15000,${o.lat.toFixed(4)},${o.lng.toFixed(4)})["leisure"~"^(park|garden|water_park)$"]["name"];
  nwr(around:15000,${o.lat.toFixed(4)},${o.lng.toFixed(4)})["tourism"~"^(theme_park|attraction|zoo)$"]["name"];
  nwr(around:15000,${o.lat.toFixed(4)},${o.lng.toFixed(4)})["natural"="water"]["name"];
);out center tags 500;`;
async function townPlaces(origin) {
  for (const url of OVERPASS) {
    try {
      const res = await fetchT(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(townQuery(origin)) }, 45000);
      if (!res.ok) continue;
      const els = (await res.json()).elements || [];
      const dense = els.length > 150;
      return els.filter(e => !dense || e.tags.wikidata || e.tags.wikipedia || e.tags.tourism || e.tags.heritage).map(osmCandidate);
    } catch { /* next mirror */ }
  }
  return [];
}

/** The Wikipedia article about the town, as plain text: places it names are its landmarks. */
async function townText(c) {
  if (!c) return '';
  const wp = /^en:(.+)$/.exec(c.wikipedia || '');
  const title = wp ? wp[1] : c.name;
  try {
    const u = `https://en.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&redirects=1&format=json&origin=*&titles=${encodeURIComponent(title)}`;
    const j = await (await fetchT(u, {}, 15000)).json();
    const page = Object.values(j.query?.pages || {})[0];
    return page?.extract || '';
  } catch { return ''; }
}
const flat = s => s.toLowerCase().normalize('NFKD').replace(/[^a-z]/g, '');
const FILLER = /\b(shri|shree|sri|sree|sant|saint|the|of|and|mandir|temple|devasthan|sansthan|math|park|garden|lake|tank|dam|fort|museum|church|mosque|masjid|dargah|old|new)\b/gi;
/** True when the town's article names this place (its distinctive words, spaces ignored). */
export function namedIn(text, name, town = '') {
  if (!text) return false;
  let core = flat(name.replace(FILLER, ' '));
  if (town) core = core.replace(flat(town), ''); // "Shegaon Lake" is not named just because Shegaon is
  return core.length >= 6 && text.includes(core);
}

function finish(merged, origin, city, text = '') {
  const dropped = {};
  const drop = w => { dropped[w] = (dropped[w] || 0) + 1; };
  let places = merged.filter(p => (isOuting(p) && !(isNonOutingName(p.name) && !(p.sitelinks >= 3))) || (drop('not an outing'), false));
  places = places.filter(p => !SHUT.test(p.access || '') || p.sources.includes('wikidata') || (drop('closed to visitors'), false));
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
  for (const p of places) if (namedIn(text, p.name, city?.name)) {
    p.landmark = city?.name || 'this town'; p.fame = Math.max(p.fame ?? 0, 0.8);
    if (p.trust === 'unconfirmed') { p.trust = 'likely'; p.trustWhy = `Named in the Wikipedia article on ${p.landmark}`; }
  }
  // Without ratings, "gem" here means "not famous": label from fame only.
  // A place that has a Wikidata record nobody has looked up yet gets no label at all: calling the Taj Mahal "Hidden" is worse than saying nothing.
  for (const p of places) p.gemLabel = p.fame >= 0.9 ? 'classic' : p.fame >= 0.6 ? 'known' : p.sitelinks > 0 ? 'lesser-known' : p.wikidata && !p.sources.includes('wikidata') ? '' : 'hidden';
  return { places: places.sort((a, b) => a.driveMins - b.driveMins || a.name.localeCompare(b.name)), dropped };
}

/**
 * @param {{lat,lng}} origin
 * @param {{onUpdate:(state)=>void, signal?:AbortSignal}} opt
 * state = {phase:'wikidata'|'osm'|'done', done, total, places, city, dropped, errors, steps}
 */
export async function buildAreaLive(origin, opt) {
  const errors = [], cand = [];
  let city = null, text = '', cityDone = false, wdDone = false, tilesDone = false, osmDone = 0, osmGaps = 0, osmFrac = 0, wdAsked = 0, retrying = 0;
  const inner = BAND.minKmFromUser > 0 ? Math.max(5, BAND.minKmFromUser - 5) : 0;
  const cells = annulusCells(origin, inner, BAND.maxCrowKm, 150).sort((a, b) => a.ring - b.ring);
  const total = cells.length + 2;
  let lastEmit = 0, finished = false;
  const emit = phase => {
    if (opt.signal?.aborted || (finished && phase !== 'done')) return [];
    lastEmit = Date.now();
    const { places, dropped } = finish(mergeCandidates(cand), origin, city, text);
    opt.onUpdate({ phase, done: phase === 'done' ? total : (cityDone ? 1 : 0) + (wdDone ? 1 : 0) + (wdDone ? 0 : wdAsked / 5) + Math.min(osmFrac, cells.length), total, places, city, dropped, errors, gaps: phase === 'done' ? osmGaps : 0, key: areaKey(origin), origin,
      steps: { city: cityDone, tiles: tilesDone, wikidata: wdDone, osmDone, osmTotal: cells.length, retrying } });
    return places;
  };

  // City name: only a label now, so nothing waits for it.
  const cityTask = fetchCities(origin, { fetchImpl: (u, i) => fetchT(OVERPASS[0], i, 20000), onError: e => errors.push(e) })
    .catch(() => []).then(async cs => {
      const c = homeCity(origin, cs); city = c ? { name: c.name, lat: c.lat, lng: c.lng, coreKm: c.coreKm } : null; cityDone = true;
      // The nearest town within 25 km, for its Wikipedia article (even when you are just outside it).
      const near = cs.map(x => ({ ...x, d: haversineKm(origin, x) })).filter(x => x.d <= 25).sort((a, b) => a.d - b.d)[0];
      text = flat(await townText(c || near));
      if (!city && near) city = { name: near.name, lat: near.lat, lng: near.lng, coreKm: 0 };
      if (text) emit('city');
    });
  const townTask = townPlaces(origin).then(cs => { cand.push(...cs.filter(c => c.name && c.lat != null)); if (cs.length) emit('town'); });

  // 1. Ready-made tiles (about a second). If they cover the whole area, the live Wikidata query is skipped.
  const tileTask = loadTiles(origin, BAND.maxCrowKm, fetchT).catch(() => null).then(t => {
    if (t?.places.length) { cand.push(...t.places); tilesDone = true; emit('tiles'); }
    return t;
  });
  // 2. Otherwise live Wikidata in two stages: the nearest 60 km first (fast), the full radius alongside it.
  const wdTask = tileTask.then(async t => {
    const ask = (r, o = {}, at = origin) => searchWikidata(at, r, { ...o, fetchImpl: (u, i) => fetchT(u, i, 45000), onError: e => errors.push(e) })
      .catch(e => { errors.push(String(e)); return []; })
      .then(wd => { cand.push(...wd); if (at === origin) wdAsked++; emit('wikidata'); return wd.length; });
    // Areas the weekly build could not read (a very dense city centre): ask for their best-known places now, one after the other.
    const holes = (async () => { for (const g of (t?.gaps || []).slice(0, 4)) { if (opt.signal?.aborted) return; if (!await ask(g.km, { minLinks: 4, limit: 1500 }, g)) await ask(Math.min(12, g.km), { minLinks: 8, limit: 600 }, g); } })();
    if (t?.complete) { await holes; wdDone = true; return; }
    // Best-known places first, in three widening rings: these stay small even around Paris or London and always answer.
    await Promise.all([ask(40, { minLinks: 2, limit: 2000 }), ask(120, { minLinks: 6, limit: 2500 }), ask(BAND.maxCrowKm, { minLinks: 10, limit: 3000 })]);
    // Then everything, as before. In a very dense city these may time out; the places above are already on screen.
    await Promise.all([ask(60), ask(BAND.maxCrowKm), holes]);
    wdDone = true; emit('wikidata');
  });

  // OpenStreetMap: two sections at a time, nearest ring first
  let next = 0, halted = false;
  const missing = [];
  // Once a box is found too heavy, later boxes start already split that far (at most two levels), so a dense city
  // does not pay the wait for a failed big query again and again.
  let startDepth = 0;
  const onHeavy = d => { startDepth = Math.max(startDepth, Math.min(2, d + 1)); };
  const presplit = (bb, d) => d <= 0 ? [bb] : splitBbox(bb).flatMap(q => presplit(q, d - 1));
  // Every box that answers adds its places at once (not when the whole 200 km section ends) and moves the bar by its share.
  const addEls = els => { for (const el of els) { const c = osmCandidate(el); if (c.name && c.lat != null && (!SHUT.test(c.access || '') || c.wikidata)) cand.push(c); } };
  const deadline = Date.now() + (opt.osmBudgetMs ?? 180000); // keep splitting dense boxes for at most 3 minutes
  const onBox = (d, els) => { addEls(els); osmFrac += 4 ** -d; if (Date.now() - lastEmit > 2500) emit('osm'); };
  // Three workers, one preferred server each, so the servers' per-client limits are not shared.
  const worker = async mirror => {
    while (next < cells.length && !halted && !opt.signal?.aborted) {
      const cell = cells[next++];
      try {
        for (const bb of presplit(bbox(cell), startDepth)) await overpassBox(bb, startDepth, fetchT, missing, 120, { mirror, onHeavy, onBox, deadline });
      } catch { errors.push(`OpenStreetMap section ${cell.ring}-${cell.sector} did not answer`); }
      osmDone++;
      // Merging is the slow part in a dense city, so not after every section: about every 2.5 s, and always after the last.
      if (osmDone >= cells.length || Date.now() - lastEmit > 2500) emit('osm');
    }
  };
  let osmOver = false;
  const osmTask = Promise.all([worker(0), worker(1), worker(2)].map(p => p.catch(() => {}))).then(() => { osmOver = true; });
  // Nothing may stop the scan from finishing: each task is isolated, and a hard cap ends the wait for stragglers
  // so the person always gets a final result at 100% with whatever was found.
  const safe = p => Promise.resolve(p).catch(e => { errors.push(String(e?.message || e)); });
  // OpenStreetMap often knows a place's Wikidata id but not how famous it is, what it looks like or what it is called in English.
  // Those facts are fetched as the places come in (attractions first, places of worship last), so a famous one is never shown as unknown.
  const asked = new Set();
  const lookUp = async () => {
    const have = new Set(); for (const c of cand) if (c.src === 'wikidata') have.add(c.srcId);
    const todo = cand.filter(c => c.src === 'osm' && /^Q\d+$/.test(c.wikidata || '') && !have.has(c.wikidata) && !asked.has(c.wikidata))
      .sort((a, b) => (a.types.includes('amenity=place_of_worship') ? 1 : 0) - (b.types.includes('amenity=place_of_worship') ? 1 : 0) || haversineKm(origin, a) - haversineKm(origin, b)).slice(0, 600);
    for (const c of todo) asked.add(c.wikidata);
    if (!todo.length) return 0;
    await lookupIds(todo, { signal: opt.signal, fetchImpl: (u, i) => fetchT(u, i, 30000), onError: e => errors.push(e), onGroup: got => { cand.push(...got); } });
    emit('osm'); return todo.length;
  };
  const factsTask = (async () => {
    for (let round = 0; round < 40 && !opt.signal?.aborted && !halted; round++) {
      const last = osmOver, n = await lookUp();
      if (last && !n) return;
      if (!osmOver) await Promise.race([osmTask, sleep(opt.factsEveryMs ?? 15000)]);
    }
  })();
  const all = Promise.all([cityTask, townTask, tileTask, wdTask, osmTask, factsTask].map(safe)).then(() => false);
  const hardCap = new Promise(r => setTimeout(() => r(true), opt.hardCapMs ?? 330000));
  if (await Promise.race([all, hardCap])) { halted = true; errors.push('The scan hit its time limit; showing what was found'); }
  // Second chance for every small box that did not answer: three at a time, one per server, for at most a minute.
  let gaps = missing.splice(0).slice(0, 60);
  const retryEnd = Date.now() + (opt.retryBudgetMs ?? 60000);
  for (let pass = 0; pass < 2 && gaps.length && !opt.signal?.aborted && Date.now() < retryEnd; pass++) {
    await sleep(opt.retrySleepMs ?? 3000);
    retrying = gaps.length; emit('osm');
    const again = []; let k = 0;
    const retryWorker = async mirror => {
      while (k < gaps.length && !halted && !opt.signal?.aborted) {
        const bb = gaps[k++];
        if (Date.now() > retryEnd) { again.push(bb); continue; }
        const onBox = (_d, els) => { addEls(els); if (Date.now() - lastEmit > 2500) emit('osm'); };
        try { await overpassBox(bb, MAX_DEPTH - 1 + pass, fetchT, again, 300, { mirror, deadline: retryEnd, onBox }); } catch { again.push(bb); }
      }
    };
    await Promise.all([retryWorker(0), retryWorker(1), retryWorker(2)]);
    gaps = again; emit('osm');
  }
  if (!halted && !opt.signal?.aborted) await safe(lookUp()); // whatever the second chance brought in
  retrying = 0; osmGaps = gaps.length;
  if (osmGaps) errors.push(`OpenStreetMap: ${osmGaps} small areas did not answer`);
  finished = true;
  return emit('done');
}
