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
export const THRESHOLDS = [30, 15, 7, 3, 1, 0];   // minimum Wikipedia languages, strictest first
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
 * Stage 1, kept light on purpose: only the ids, coordinates, language counts and classes of a country's places.
 * Labels, photos and article titles are joined in stage 2 for the few hundred places that matter; joining them here is what timed out.
 * Territories (not sovereign states) also take everything located inside them.
 */
export function placesQuery(qid, { minLinks = 0, limit = 700, territory = false } = {}) {
  const where = territory ? `{ ?item wdt:P17 wd:${qid} } UNION { ?item wdt:P131+ wd:${qid} }` : `?item wdt:P17 wd:${qid} .`;
  return `SELECT ?item ?lat ?lng ?links ?cls WHERE {
  ${where}
  ?item wdt:P31 ?cls . VALUES ?cls { ${CLASS_IDS.map(c => 'wd:' + c).join(' ')} }
  ?item wikibase:sitelinks ?links . FILTER(?links >= ${minLinks})
  ?item wdt:P625 ?loc .
  BIND(geof:latitude(?loc) AS ?lat) BIND(geof:longitude(?loc) AS ?lng)
} ORDER BY DESC(?links) LIMIT ${limit}`;
}

/**
 * Stage 2: name, photo and English article title for a short list of places. For a sovereign state, a place that is itself
 * a country or territory (Reunion, Guam) or sits inside one (Tahiti) is left out: it belongs to that territory's own page.
 */
export function detailsQuery(ids, { exclude = '' } = {}) {
  return `SELECT ?item ?itemLabel ?image ?title WHERE {
  VALUES ?item { ${ids.map(i => 'wd:' + i).join(' ')} }
  ${exclude ? `FILTER NOT EXISTS { ?item wdt:P131* ?t . ?t wdt:P297 ?code . FILTER(?t != wd:${exclude}) }` : ''}
  OPTIONAL { ?item wdt:P18 ?image . }
  OPTIONAL { ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?title . }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul" . }
}`;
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

/** Stage 1 and 2 together for one threshold: the places of a country with names, photos and titles, territories removed. */
async function placesAt(c, t, run, pause, pauseMs) {
  const first = (await run(placesQuery(c.q, { minLinks: t, territory: !c.sov }))).results?.bindings || [];
  const bestLinks = new Map();
  for (const b of first) { const id = b.item.value.split('/').pop(); bestLinks.set(id, Number(b.links?.value || 0)); }
  const ids = [...bestLinks.entries()].sort((x, y) => y[1] - x[1]).slice(0, 360).map(x => x[0]);
  const info = new Map();
  for (let i = 0; i < ids.length; i += 120) {
    await pause(pauseMs);
    for (const b of (await run(detailsQuery(ids.slice(i, i + 120), { exclude: c.sov ? c.q : '' }))).results?.bindings || []) {
      const id = b.item.value.split('/').pop(), o = info.get(id) || { label: b.itemLabel?.value, image: null, title: null };
      if (b.image?.value && !o.image) o.image = b.image.value;
      if (b.title?.value && !o.title) o.title = b.title.value;
      info.set(id, o);
    }
  }
  const joined = [];
  for (const b of first) {
    const o = info.get(b.item.value.split('/').pop()); if (!o) continue;
    joined.push({ ...b, itemLabel: o.label ? { value: o.label } : undefined, image: o.image ? { value: o.image } : undefined, title: o.title ? { value: o.title } : undefined });
  }
  return pickTop(parsePlaces({ results: { bindings: joined } }));
}

/**
 * Up to PER_COUNTRY famous places of one country. Starts strict (places in 30+ languages) so big countries answer fast,
 * and loosens step by step until there are enough or nothing more exists. A step that fails keeps what the stricter steps found.
 * If the very first step fails, stricter ones are tried (60, 100) so a heavy country still gets its best known places.
 */
export async function fetchCountry(c, run, { pause = sleep, pauseMs = 1200, log = () => {} } = {}) {
  const steps = c.sov ? THRESHOLDS : [0];
  let best = [], answered = false;
  for (const t of steps) {
    try {
      const rows = await placesAt(c, t, run, pause, pauseMs);
      answered = true; if (rows.length >= best.length) best = rows;
      log(`${c.iso2} >=${t}: ${rows.length}`);
      if (rows.length >= PER_COUNTRY) break;
    } catch (e) {
      log(`${c.iso2} >=${t} failed: ${e.message}`);
      if (!answered) {
        for (const stricter of [60, 100, 160]) {
          try { best = await placesAt(c, stricter, run, pause, pauseMs); answered = true; log(`${c.iso2} >=${stricter}: ${best.length}`); break; } catch (e2) { log(`${c.iso2} >=${stricter} failed: ${e2.message}`); }
        }
        if (!answered) return { ok: false, rows: [] };
      }
      break;
    }
    await pause(pauseMs);
  }
  return { ok: answered, rows: best };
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

async function main() {
  const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith('--') ? [...a, [v.slice(2), v === '--force' ? '1' : all[i + 1]]] : a), []));
  const budgetMs = Number(args['budget-min'] || 300) * 60000, refreshDays = Number(args['refresh-days'] || 120), started = Date.now();
  const only = args.only ? new Set(args.only.split(',').map(s => s.trim().toUpperCase())) : null;
  const log = m => console.log(`[${Math.round((Date.now() - started) / 1000)}s] ${m}`);
  mkdirSync(OUT, { recursive: true });

  log('listing countries and territories');
  const countries = parseCountries(await runQuery(countriesQuery()));
  log(`${countries.length} countries and territories`);
  let done = 0, failed = [];
  for (const c of countries) {
    if (only && !only.has(c.iso2)) continue;
    const prev = readBuilt(c.iso2);
    if (prev && !args.force && (Date.now() - Date.parse(prev.built)) / 864e5 < refreshDays) continue;
    if (Date.now() - started > budgetMs) { log('time budget used up; the next run continues here'); break; }
    const r = await fetchCountry(c, runQuery, { log });
    if (!r.ok) { failed.push(c.iso2); continue; }
    if (r.rows.length) writeCountry(c, r.rows);
    done++; if (done % 5 === 0) writeIndex(countries);
    await sleep(Number(args['pause-ms'] ?? 1200));
  }
  const n = writeIndex(countries);
  log(`done: ${done} built this run, ${n} countries in the index${failed.length ? `, failed: ${failed.join(' ')}` : ''}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch(e => { console.error(e); process.exit(1); });
