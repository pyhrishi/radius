#!/usr/bin/env node
// Builds Radius's ready-made world tiles: every notable Wikidata place (waterfalls, peaks, forts, temples,
// lakes, parks, museums...) saved in one small JSON file per 1x1 degree cell, served by GitHub Pages.
// The app loads the ~40 tiles around you in about a second instead of waiting for a live Wikidata query.
//
//   node tools/build-tiles.mjs                          whole world, resuming where the last run stopped
//   node tools/build-tiles.mjs --bbox 6,68,37,98        one region (south,west,north,east), e.g. India first
//   node tools/build-tiles.mjs --budget-min 330         stop after N minutes (GitHub jobs end at 6 h)
//   node tools/build-tiles.mjs --pass famous            only the well-known places (or: base, gaps); default is all of them
//
// Each tile file holds two lists: p = every place of the kinds in CLASSES, f = well-known places of any kind (js/engine/kinds.js).
// A box that Wikidata cannot answer is never counted as empty: it is written down as a gap, asked again first on every run,
// and listed in index.json so the app knows to ask for it live.
//
// Polite to Wikidata: one query at a time, a pause between queries, a User-Agent with contact,
// and boxes that time out are split into four smaller boxes rather than retried as they are.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sparqlBox, toCandidates, CLASSES } from '../js/engine/sources/wikidata.js';
import { sparqlFamous, toFamous, KINDS } from '../js/engine/kinds.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'tiles');
const STATE = join(OUT, '_state.json');
const ENDPOINT = 'https://query.wikidata.org/sparql';
const UA = 'RadiusTiles/1.0 (https://github.com/pyhrishi/radius; weekly build of public place tiles)';
const STEP = 5;          // first try 5x5 degree boxes
const MIN_STEP = 0.078125;  // split down to this (about 8 km) before writing a box down as a gap
const PATIENCE = 10;        // failures in a row (a dense city needs up to 7 on the way down) before it is Wikidata that is down, not the box that is full

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith('--') ? [...a, [v.slice(2), all[i + 1]]] : a), []));
const budgetMs = Number(args['budget-min'] || 330) * 60000;
const pauseMs = Number(args['pause-ms'] ?? 1200);
const started = Date.now();
const [S0, W0, N0, E0] = (args.bbox || '-60,-180,75,180').split(',').map(Number);

export const cellKey = (lat, lng) => `${Math.floor(lat)}_${Math.floor(lng)}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Compact row: [qid, name, lat, lng, sitelinks, classIndex, image file name or 0, English Wikipedia title or 0] */
export function toRow(c) {
  const cls = CLASSES.indexOf(c.types[0].replace('wd:', ''));
  const img = c.image ? decodeURIComponent(c.image.split('/').pop()) : 0;
  return [c.wikidata, c.name, Math.round(c.lat * 1e5) / 1e5, Math.round(c.lng * 1e5) / 1e5, c.sitelinks, cls, img, c.enwiki || 0];
}

/** The same row for a well-known place, with the category in place of the class. */
export const toFamousRow = c => [c.wikidata, c.name, Math.round(c.lat * 1e5) / 1e5, Math.round(c.lng * 1e5) / 1e5, c.sitelinks, KINDS.indexOf(c.kind), c.image ? decodeURIComponent(c.image.split('/').pop()) : 0, c.enwiki || 0];

const KIND = {
  base: { field: 'p', query: sparqlBox, read: toCandidates, row: toRow },
  famous: { field: 'f', query: sparqlFamous, row: toFamousRow,
    // the plain kinds are already in the p list; here they are only repeated when they are really well known, which also covers a gap in p
    read: json => toFamous(json).filter(c => c.sitelinks >= 12 || !c.classes.some(x => CLASSES.includes(x))) },
};

export async function queryBox(sw, ne, fetchImpl = fetch, kind = 'base', opt = {}) {
  const res = await fetchImpl(`${ENDPOINT}?format=json&query=${encodeURIComponent(KIND[kind].query(sw, ne, opt))}`, {
    headers: { Accept: 'application/sparql-results+json', 'User-Agent': UA },
  });
  if (res.status === 429) { const wait = Number(res.headers.get('retry-after') || 30); await sleep(wait * 1000); return queryBox(sw, ne, fetchImpl, kind, opt); }
  if (!res.ok) { const e = new Error(`HTTP ${res.status}`); e.status = res.status; throw e; }
  const text = await res.text();
  try { return KIND[kind].read(JSON.parse(text)); } catch { const e = new Error('cut-off answer'); e.status = 500; throw e; } // a timed-out query can return broken JSON
}

/** Query a box; on timeout split it in four. Returns candidates. A box that still fails goes into `gaps` as [south, west, size]. */
export async function harvest(s, w, n, e, step, fetchImpl, log = () => {}, { kind = 'base', gaps = [], pause = pauseMs, minStep = MIN_STEP, tries = { failed: 0 } } = {}) {
  // nothing has answered for a while: the rest of this box is written down as gaps, not split into thousands of questions
  if (tries.failed >= PATIENCE) { gaps.push([s, w, step]); return []; }
  try {
    const c = await queryBox({ lat: s, lng: w }, { lat: n, lng: e }, fetchImpl, kind);
    log(`${kind} ${s},${w} ${step}°: ${c.length}`); tries.failed = 0;
    return c;
  } catch (err) {
    tries.failed++;
    if (step / 2 < minStep) {
      // the best-known places of a very dense spot, rather than none
      let some = [];
      try { await sleep(pause * 4); some = await queryBox({ lat: s, lng: w }, { lat: n, lng: e }, fetchImpl, kind, { minLinks: 5 }); } catch { /* stays a gap */ }
      log(`${kind} ${s},${w} ${step}° is a gap (${err.message}), kept ${some.length} well-known`);
      gaps.push([s, w, step]); return some;
    }
    log(`${kind} ${s},${w} ${step}° ${err.message}, splitting`);
    const h = step / 2, out = [];
    for (const [a, b] of [[s, w], [s, w + h], [s + h, w], [s + h, w + h]]) {
      await sleep(pause);
      out.push(...await harvest(a, b, a + h, b + h, h, fetchImpl, log, { kind, gaps, pause, minStep, tries }));
    }
    return out;
  }
}

const readTile = file => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };
/**
 * Write places into their 1-degree files, touching only this kind's list and leaving the other one as it was.
 * `within` = [south, west, size]: the box that was asked. Its old rows are replaced; rows outside it, and in the parts that
 * did not answer this time (`gaps`), stay.
 */
export function writeTiles(cands, outDir = OUT, { kind = 'base', within = null, gaps = [] } = {}) {
  const { field, row } = KIND[kind], byCell = new Map();
  for (const c of cands) {
    const k = cellKey(c.lat, c.lng);
    if (!byCell.has(k)) byCell.set(k, new Map());
    byCell.get(k).set(c.wikidata, row(c)); // one row per place, even if found in two boxes
  }
  mkdirSync(outDir, { recursive: true });
  if (within) { // cells of the box that came back empty still have old rows to clear
    const [s, w, d] = within;
    for (let la = Math.floor(s); la < s + d; la++) for (let lo = Math.floor(w); lo < w + d; lo++) if (!byCell.has(`${la}_${lo}`) && existsSync(join(outDir, `${la}_${lo}.json`))) byCell.set(`${la}_${lo}`, new Map());
  }
  let wrote = 0;
  for (const [k, rows] of byCell) {
    const file = join(outDir, `${k}.json`), old = readTile(file) || {};
    const has = ([a, b, d], r) => r[2] >= a && r[2] < a + d && r[3] >= b && r[3] < b + d;
    const kept = (old[field] || []).filter(r => !rows.has(r[0]) && (within && !has(within, r) || gaps.some(g => has(g, r))));
    const next = { v: 1, cell: k, p: old.p || [], ...(old.f ? { f: old.f } : {}), [field]: [...kept, ...rows.values()] };
    // the date only moves when the places did, so a quiet week does not rewrite thousands of files
    const same = JSON.stringify([next.p, next.f || null]) === JSON.stringify([old.p || [], old.f || null]);
    if (same && old.cell) continue;
    writeFileSync(file, JSON.stringify({ v: 1, cell: k, built: new Date().toISOString().slice(0, 10), p: next.p, ...(next.f ? { f: next.f } : {}) })); wrote++;
  }
  return wrote;
}

/** What to ask next: gaps first, then boxes never built, then the oldest. */
export function tasksFor(state, boxes, pass = 'all') {
  const kinds = pass === 'base' || pass === 'famous' ? [pass] : pass === 'gaps' ? [] : ['famous', 'base'], out = [];
  const inside = ([s, w]) => boxes.some(b => s >= b[0] && s < b[0] + STEP && w >= b[1] && w < b[1] + STEP);
  for (const kind of ['base', 'famous']) if (pass === 'all' || pass === 'gaps' || pass === kind) for (const g of state.gaps?.[kind] || []) if (inside(g)) out.push({ kind, box: g, gap: true, date: '' });
  const rest = [];
  for (const kind of kinds) for (const [s, w] of boxes) rest.push({ kind, box: [s, w, STEP], date: (kind === 'base' ? state.done : state.famous)?.[`${s},${w}`] || '' });
  return [...out, ...rest.sort((a, b) => a.date.localeCompare(b.date))];
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : { done: {}, round: 1 };
  state.famous ||= {}; state.gaps ||= {}; state.gaps.base ||= []; state.gaps.famous ||= [];
  const boxes = [];
  for (let s = Math.floor(S0 / STEP) * STEP; s < N0; s += STEP) for (let w = Math.floor(W0 / STEP) * STEP; w < E0; w += STEP) boxes.push([s, w]);
  let n = 0, cells = 0, silent = 0;
  for (const { kind, box, gap } of tasksFor(state, boxes, args.pass || 'all')) {
    if (Date.now() - started > budgetMs) { console.log('time budget reached; the next run continues'); break; }
    if (silent >= 3) { console.log('Wikidata is not answering; the next run continues'); break; }
    const [s, w, d] = box, gaps = [], tries = { failed: 0 };
    const cands = await harvest(s, w, s + d, w + d, d, fetch, m => console.log(m), { kind, gaps, tries });
    silent = tries.failed >= PATIENCE ? silent + 1 : 0;
    const inBox = cands.filter(c => c.lat >= s && c.lat < s + d && c.lng >= w && c.lng < w + d);
    cells += writeTiles(inBox, OUT, { kind, within: box, gaps });
    const overlaps = ([a, b, z]) => a < s + d && a + z > s && b < w + d && b + z > w;
    state.gaps[kind] = [...state.gaps[kind].filter(g => !overlaps(g)), ...gaps];
    if (!gap) (kind === 'base' ? state.done : state.famous)[`${s},${w}`] = new Date().toISOString();
    writeFileSync(STATE, JSON.stringify(state));
    n++;
    await sleep(pauseMs);
  }
  // index of every tile that exists, so the app never asks for an empty cell
  const { readdirSync } = await import('node:fs');
  const index = readdirSync(OUT).filter(f => /^-?\d+_-?\d+\.json$/.test(f)).map(f => f.replace('.json', ''));
  // boxes = the 5-degree boxes already checked, so the app knows an area with no tile simply has no notable places
  writeFileSync(join(OUT, 'index.json'), JSON.stringify({ v: 1, built: new Date().toISOString(), step: STEP, classes: CLASSES, kinds: KINDS, gaps: state.gaps.base, boxes: Object.keys(state.done).sort(), cells: index.sort() }));
  console.log(`boxes this run: ${n}, cells written: ${cells}, tiles in total: ${index.length}, gaps left: ${state.gaps.base.length} base, ${state.gaps.famous.length} famous`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch(e => { console.error(e); process.exit(1); });
