#!/usr/bin/env node
// Builds the data behind Explore: every country and territory with an ISO 3166-1 code (about 250, which is the
// usual definition of "recognised countries and territories"), and for each one up to 200 of its most famous places.
// "Famous" = the number of Wikipedia languages that have an article about the place.
//
//   node tools/build-explore.mjs                     everything not built yet, resuming where the last run stopped
//   node tools/build-explore.mjs --only FR,IN,JP     just these (ISO codes)
//   node tools/build-explore.mjs --force             rebuild even if files are fresh
//   node tools/build-explore.mjs --budget-min 300    stop after N minutes
//
// Output: explore/index.json (the country list) and explore/<ISO2>.json (the places). Served by GitHub Pages.
// Polite to Wikidata: one query at a time, a pause between queries, a User-Agent with contact, retries with back-off.

import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KINDS, CLASS_IDS, GROUPS, pickKind } from './explore-kinds.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'explore');
const ENDPOINT = 'https://query.wikidata.org/sparql';
const UA = 'RadiusExplore/1.0 (https://github.com/pyhrishi/radius; monthly build of famous places per country)';
export const PER_COUNTRY = 200;
export const MIN_LINKS = 6;       // a place needs articles in this many languages to be considered
export const BOX_LIMIT = 6000;
export const BOX_SIZE = 10, MIN_BOX = 1.25;
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- queries ----------

export function countriesQuery() {
  return `SELECT ?c ?cLabel ?iso2 ?links ?coord ?contLabel ?pcontLabel ?sov WHERE {
  ?c wdt:P297 ?iso2 .
  FILTER NOT EXISTS { ?c wdt:P576 ?ended }
  ?c wikibase:sitelinks ?links .
  OPTIONAL { ?c wdt:P625 ?coord }
  OPTIONAL { ?c wdt:P30 ?cont }
  OPTIONAL { ?c wdt:P17 ?par . ?par wdt:P30 ?pcont }
  BIND(EXISTS { ?c wdt:P31 wd:Q3624078 } AS ?sov)
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en" . }
}`;
}

/**
 * One box of the world sweep: every place of the wanted kinds inside a lat/lng box that is in MIN_LINKS or more languages.
 * Box queries use Wikidata's geo index, which is what keeps them fast; asking per country (by P17) timed out on big countries.
 */
export function boxQuery(sw, ne, minLinks = MIN_LINKS, limit = BOX_LIMIT) {
  return `SELECT ?item ?itemLabel ?lat ?lng ?links ?cls ?image ?title WHERE {
  SERVICE wikibase:box { ?item wdt:P625 ?loc . bd:serviceParam wikibase:cornerSouthWest "Point(${sw.lng} ${sw.lat})"^^geo:wktLiteral . bd:serviceParam wikibase:cornerNorthEast "Point(${ne.lng} ${ne.lat})"^^geo:wktLiteral . }
  ?item wdt:P31 ?cls . VALUES ?cls { ${CLASS_IDS.map(c => 'wd:' + c).join(' ')} }
  ?item wikibase:sitelinks ?links . FILTER(?links >= ${minLinks})
  OPTIONAL { ?item wdt:P18 ?image . }
  OPTIONAL { ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?title . }
  BIND(geof:latitude(?loc) AS ?lat) BIND(geof:longitude(?loc) AS ?lng)
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul" . }
} ORDER BY DESC(?links) LIMIT ${limit}`;
}

/** Which country each place is in: its P17 country, or the territory (Reunion, Guam, Tahiti) it sits inside. Cheap: a lookup by id. */
export function countryQuery(ids) {
  return `SELECT ?item ?iso ?tiso WHERE {
  VALUES ?item { ${ids.map(i => 'wd:' + i).join(' ')} }
  ?item wdt:P17 ?c . ?c wdt:P297 ?iso .
  OPTIONAL { ?item wdt:P131* ?t . ?t wdt:P297 ?tiso . }
}`;
}

/** id -> ISO code. A territory the place sits inside wins over the sovereign state that claims it. */
export function parseCountryMap(json) {
  const by = new Map();
  for (const b of json.results?.bindings || []) {
    const id = b.item.value.split('/').pop(), o = by.get(id) || { sov: new Set(), terr: new Set() };
    if (b.iso?.value) o.sov.add(b.iso.value);
    if (b.tiso?.value) o.terr.add(b.tiso.value);
    by.set(id, o);
  }
  const out = new Map();
  for (const [id, o] of by) {
    const inside = [...o.terr].filter(t => !o.sov.has(t)).sort();
    const iso = inside[0] || [...o.sov].sort()[0];
    if (iso) out.set(id, iso);
  }
  return out;
}

// ---------- reading answers ----------

const REGION = { 'africa': 'Africa', 'asia': 'Asia', 'europe': 'Europe', 'north america': 'North America', 'south america': 'South America',
  'oceania': 'Oceania', 'australia': 'Oceania', 'antarctica': 'Antarctica', 'eurasia': '', 'americas': '' };
export const REGIONS = ['Africa', 'Asia', 'Europe', 'North America', 'South America', 'Oceania', 'Antarctica'];

/** A rough fallback from the coordinates, for the few territories Wikidata gives no continent for. */
export function regionByCoord(lat, lng) {
  if (lat < -60) return 'Antarctica';
  if (lng < -25) return lat > 11 || lng < -95 ? 'North America' : 'South America';
  if (lng > 110 || (lng > 95 && lat < -10)) return lat < 0 || lng > 140 ? 'Oceania' : 'Asia';
  if (lat > 35 && lng < 45) return 'Europe';
  if (lng < 55 && lat < 35) return 'Africa';
  if (lat < -10 && lng > 100) return 'Oceania';
  return 'Asia';
}

export function parsePoint(wkt) {
  const m = /Point\(([-\d.eE+]+) ([-\d.eE+]+)\)/.exec(wkt || '');
  return m ? { lng: Number(m[1]), lat: Number(m[2]) } : null;
}

/** Countries from the countries query: one per ISO code (the best-linked item wins), plus Kosovo, which ISO has not coded. */
export function parseCountries(json) {
  const best = new Map();
  for (const b of json.results?.bindings || []) {
    const iso2 = b.iso2?.value; if (!iso2 || !/^[A-Z]{2}$/.test(iso2)) continue;
    const links = Number(b.links?.value || 0), prev = best.get(iso2);
    if (prev && prev.links >= links) continue;
    const pt = parsePoint(b.coord?.value);
    const cont = REGION[(b.contLabel?.value || '').toLowerCase()] || REGION[(b.pcontLabel?.value || '').toLowerCase()] || '';
    best.set(iso2, { iso2, q: b.c.value.split('/').pop(), name: b.cLabel?.value || iso2, links, sov: b.sov?.value === 'true' || b.sov?.value === '1',
      lat: pt ? Math.round(pt.lat * 100) / 100 : null, lng: pt ? Math.round(pt.lng * 100) / 100 : null, region: cont });
  }
  if (!best.has('XK')) best.set('XK', { iso2: 'XK', q: 'Q1246', name: 'Kosovo', links: 150, sov: true, lat: 42.6, lng: 20.9, region: 'Europe' });
  const out = [...best.values()].filter(c => !/^Q\d+$/.test(c.name));
  for (const c of out) if (!c.region) c.region = c.lat == null ? 'Asia' : regionByCoord(c.lat, c.lng);
  return out.sort((a, b) => b.links - a.links);
}

/** Rows from a places query: [qid, name, lat, lng, sitelinks, kindIndex, image file or 0, English Wikipedia title or 0], one per place. */
export function parsePlaces(json) {
  const byId = new Map();
  for (const b of json.results?.bindings || []) {
    const id = b.item.value.split('/').pop(), cls = b.cls.value.split('/').pop();
    let r = byId.get(id);
    if (!r) {
      const name = b.itemLabel?.value || '';
      if (!name || /^Q\d+$/.test(name)) continue;
      const lat = Number(b.lat?.value), lng = Number(b.lng?.value);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      r = { id, name, lat, lng, links: Number(b.links?.value || 0), classes: [], img: 0, title: 0 };
      byId.set(id, r);
    }
    r.classes.push(cls);
    if (!r.img && b.image?.value) r.img = decodeURIComponent(b.image.value.split('/').pop());
    if (!r.title && b.title?.value) r.title = b.title.value;
  }
  return [...byId.values()].map(r => [r.id, r.name, Math.round(r.lat * 1e5) / 1e5, Math.round(r.lng * 1e5) / 1e5, r.links, pickKind(r.classes), r.img, r.title]);
}

const norm = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9Ѐ-ӿ぀-ヿ一-鿿]+/g, ' ').trim();
const km = (a, b) => { const r = Math.PI / 180, dy = (a[2] - b[2]) * 111.2, dx = (a[3] - b[3]) * 111.2 * Math.cos(((a[2] + b[2]) / 2) * r); return Math.hypot(dx, dy); };

/** The most famous `limit` places: most Wikipedia languages first; the same name within 3 km is one place. */
export function pickTop(rows, limit = PER_COUNTRY) {
  const sorted = [...rows].sort((a, b) => b[4] - a[4] || a[1].localeCompare(b[1]));
  const out = [];
  for (const r of sorted) {
    const n = norm(r[1]);
    if (out.some(o => norm(o[1]) === n && km(o, r) < 3)) continue;
    out.push(r); if (out.length >= limit) break;
  }
  return out;
}

// ---------- fetching ----------

export async function runQuery(query, fetchImpl = fetch, { retries = 3, pause = sleep } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetchImpl(`${ENDPOINT}?format=json&query=${encodeURIComponent(query)}`, { headers: { Accept: 'application/sparql-results+json', 'User-Agent': UA }, signal: AbortSignal.timeout(90000) });
      if (res.status === 429) { await pause(Number(res.headers?.get?.('retry-after') || 30) * 1000); continue; }
      if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
      const text = await res.text();
      try { return JSON.parse(text); } catch { throw new Error('cut-off answer'); }   // a timed-out query can return broken JSON
    } catch (e) {
      if (attempt >= retries || (e.status === 504 && attempt >= 1)) throw e;
      await pause(5000 * (attempt + 1));
    }
  }
}

const boxKey = (s, w, size) => `${s},${w},${size}`;

/**
 * Sweep one box into state.rows. A box that times out, or that fills the row limit (so the best-known places could be cut off),
 * is split in four and each part asked for separately. Returns false if some part could not be read at all.
 */
export async function sweepBox(s, w, size, run, state, { pause = sleep, pauseMs = 1200, log = () => {} } = {}) {
  if (state.done[boxKey(s, w, size)]) return true;
  let json = null, err = null;
  try { json = await run(boxQuery({ lat: s, lng: w }, { lat: s + size, lng: w + size })); } catch (e) { err = e; }
  const n = json?.results?.bindings?.length ?? 0;
  if (json && n < BOX_LIMIT) {
    for (const r of parsePlaces(json)) state.rows[r[0]] = r;
    state.done[boxKey(s, w, size)] = 1;
    if (n) log(`box ${s},${w} ${size}°: ${n}`);
    return true;
  }
  if (size / 2 < MIN_BOX) {
    if (json) for (const r of parsePlaces(json)) state.rows[r[0]] = r;   // full but cannot be split further: keep what came
    else { state.failed.push(boxKey(s, w, size)); log(`box ${s},${w} ${size}° failed for good: ${err?.message}`); }
    state.done[boxKey(s, w, size)] = 1;
    return !!json;
  }
  log(`box ${s},${w} ${size}° ${err ? err.message : 'full'}, splitting`);
  const h = size / 2; let ok = true;
  for (const [a, b] of [[s, w], [s, w + h], [s + h, w], [s + h, w + h]]) {
    await pause(pauseMs);
    ok = (await sweepBox(a, b, h, run, state, { pause, pauseMs, log })) && ok;
  }
  state.done[boxKey(s, w, size)] = 1;
  return ok;
}

/** Look up the country of every place that has none yet, 150 ids per query. */
export async function assignCountries(state, run, { pause = sleep, pauseMs = 1200, log = () => {}, stop = () => false } = {}) {
  const todo = Object.values(state.rows).filter(r => !(r[0] in state.map)).sort((a, b) => b[4] - a[4]).map(r => r[0]);
  let n = 0;
  for (let i = 0; i < todo.length; i += 150) {
    if (stop()) { log('time budget used up while assigning countries'); return false; }
    const ids = todo.slice(i, i + 150);
    try { for (const [id, iso] of parseCountryMap(await run(countryQuery(ids)))) { state.map[id] = iso; n++; } for (const id of ids) if (!(id in state.map)) state.map[id] = ''; }
    catch (e) { log(`country lookup failed: ${e.message}`); }
    await pause(pauseMs);
  }
  log(`countries assigned for ${n} places`);
  return true;
}

/** A country is only published once the sweep has covered it: its centre and the ground 10 degrees around it. */
export function covered(c, done) {
  if (c.lat == null) return false;
  for (const [dy, dx] of [[0, 0], [10, 0], [-10, 0], [0, 10], [0, -10], [10, 10], [-10, -10], [10, -10], [-10, 10]]) {
    const lat = Math.max(-89, Math.min(89, c.lat + dy)), lng = ((c.lng + dx + 540) % 360) - 180;
    if (!done[boxKey(Math.floor(lat / BOX_SIZE) * BOX_SIZE, Math.floor(lng / BOX_SIZE) * BOX_SIZE, BOX_SIZE)]) return false;
  }
  return true;
}

/** Group the places by country, keep the most famous 200 of each, and write the files of every covered country. */
export function finalize(countries, state, { write = writeCountry, force = false } = {}) {
  const by = new Map();
  for (const r of Object.values(state.rows)) { const iso = state.map[r[0]]; if (iso) (by.get(iso) || by.set(iso, []).get(iso)).push(r); }
  let n = 0;
  for (const c of countries) {
    const rows = by.get(c.iso2); if (!rows?.length || !(force || covered(c, state.done))) continue;
    write(c, pickTop(rows)); n++;
  }
  return n;
}

// ---------- files ----------

const file = iso2 => join(OUT, `${iso2}.json`);
export function writeCountry(c, rows, now = new Date()) {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(file(c.iso2), JSON.stringify({ c: c.iso2, built: now.toISOString().slice(0, 10), p: rows }));
}
export const readBuilt = iso2 => { try { return JSON.parse(readFileSync(file(iso2), 'utf8')); } catch { return null; } };

/** explore/index.json: the countries that have places, with what the list screen needs. */
export function writeIndex(countries, now = new Date()) {
  const list = countries.map(c => ({ ...c, built: readBuilt(c.iso2) })).filter(c => c.built?.p?.length)
    .map(c => ({ c: c.iso2, n: c.name, r: c.region, k: c.built.p.length, lat: c.lat, lng: c.lng, q: c.q, t: c.sov ? 0 : 1 }))
    .sort((a, b) => a.n.localeCompare(b.n));
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'index.json'), JSON.stringify({ v: 1, built: now.toISOString(), kinds: KINDS.map(k => [k[1], k[2], k[0]]), groups: GROUPS, countries: list }));
  return list.length;
}

// ---------- run ----------

const STATE_FILE = join(OUT, '_work', 'state.json');
const loadState = () => { try { return JSON.parse(readFileSync(STATE_FILE, 'utf8')); } catch { return { v: 1, done: {}, failed: [], rows: {}, map: {} }; } };
const saveState = st => { mkdirSync(dirname(STATE_FILE), { recursive: true }); writeFileSync(STATE_FILE, JSON.stringify(st)); };

async function main() {
  const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith('--') ? [...a, [v.slice(2), v === '--force' ? '1' : all[i + 1]]] : a), []));
  const budgetMs = Number(args['budget-min'] || 300) * 60000, started = Date.now(), pauseMs = Number(args['pause-ms'] ?? 1200);
  const log = m => console.log(`[${Math.round((Date.now() - started) / 1000)}s] ${m}`);
  const state = loadState(), out = () => Date.now() - started > budgetMs;
  mkdirSync(OUT, { recursive: true });

  log('listing countries and territories');
  const countries = parseCountries(await runQuery(countriesQuery()));
  log(`${countries.length} countries and territories; ${Object.keys(state.rows).length} places so far`);

  // 1. sweep the world in boxes (roughly 70% of the time; the rest goes to country lookups)
  const sweepUntil = () => Date.now() - started > budgetMs * 0.7;
  let sweptAll = true, count = 0;
  for (let s = -60; s < 80 && sweptAll; s += BOX_SIZE) for (let w = -180; w < 180; w += BOX_SIZE) {
    if (state.done[boxKey(s, w, BOX_SIZE)]) continue;
    if (sweepUntil()) { sweptAll = false; log('sweep paused; the next run continues here'); break; }
    await sweepBox(s, w, BOX_SIZE, runQuery, state, { log, pauseMs });
    await sleep(pauseMs);
    if (++count % 15 === 0) saveState(state);
  }
  saveState(state);

  // 2. country of each place, 3. files
  await assignCountries(state, runQuery, { log, pauseMs, stop: out });
  saveState(state);
  const n = finalize(countries, state, { force: !!args.all });
  const listed = writeIndex(countries);
  log(`done: ${n} countries written, ${listed} in the index, ${Object.keys(state.rows).length} places, ${state.failed.length} unreadable boxes${sweptAll ? ', sweep complete' : ''}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch(e => { console.error(e); process.exit(1); });
