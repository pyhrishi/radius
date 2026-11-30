#!/usr/bin/env node
// Builds Radius's ready-made world tiles: every notable Wikidata place (waterfalls, peaks, forts, temples,
// lakes, parks, museums...) saved in one small JSON file per 1x1 degree cell, served by GitHub Pages.
// The app loads the ~40 tiles around you in about a second instead of waiting for a live Wikidata query.
//
//   node tools/build-tiles.mjs                          whole world, resuming where the last run stopped
//   node tools/build-tiles.mjs --bbox 6,68,37,98        one region (south,west,north,east), e.g. India first
//   node tools/build-tiles.mjs --budget-min 330         stop after N minutes (GitHub jobs end at 6 h)
//
// Polite to Wikidata: one query at a time, a pause between queries, a User-Agent with contact,
// and boxes that time out are split into four smaller boxes rather than retried as they are.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sparqlBox, toCandidates, CLASSES } from '../js/engine/sources/wikidata.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'tiles');
const STATE = join(OUT, '_state.json');
const ENDPOINT = 'https://query.wikidata.org/sparql';
const UA = 'RadiusTiles/1.0 (https://github.com/pyhrishi/radius; weekly build of public place tiles)';
const STEP = 5;          // first try 5x5 degree boxes
const MIN_STEP = 0.625;  // split down to this before giving up on a box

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

export async function queryBox(sw, ne, fetchImpl = fetch) {
  const res = await fetchImpl(`${ENDPOINT}?format=json&query=${encodeURIComponent(sparqlBox(sw, ne))}`, {
    headers: { Accept: 'application/sparql-results+json', 'User-Agent': UA },
  });
  if (res.status === 429) { const wait = Number(res.headers.get('retry-after') || 30); await sleep(wait * 1000); return queryBox(sw, ne, fetchImpl); }
  if (!res.ok) { const e = new Error(`HTTP ${res.status}`); e.status = res.status; throw e; }
  const text = await res.text();
  try { return toCandidates(JSON.parse(text)); } catch { const e = new Error('cut-off answer'); e.status = 500; throw e; } // a timed-out query can return broken JSON
}

/** Query a box; on timeout split it in four. Returns candidates. */
export async function harvest(s, w, n, e, step, fetchImpl, log = () => {}) {
  try {
    const c = await queryBox({ lat: s, lng: w }, { lat: n, lng: e }, fetchImpl);
    log(`box ${s},${w} ${step}°: ${c.length}`);
    return c;
  } catch (err) {
    if (step / 2 < MIN_STEP) { log(`box ${s},${w} ${step}° failed for good: ${err.message}`); return []; }
    log(`box ${s},${w} ${step}° ${err.message}, splitting`);
    const h = step / 2, out = [];
    for (const [a, b] of [[s, w], [s, w + h], [s + h, w], [s + h, w + h]]) {
      await sleep(pauseMs);
      out.push(...await harvest(a, b, a + h, b + h, h, fetchImpl, log));
    }
    return out;
  }
}

export function writeTiles(cands, outDir = OUT) {
  const byCell = new Map();
  for (const c of cands) {
    const k = cellKey(c.lat, c.lng);
    if (!byCell.has(k)) byCell.set(k, new Map());
    byCell.get(k).set(c.wikidata, toRow(c)); // one row per place, even if found in two boxes
  }
  mkdirSync(outDir, { recursive: true });
  for (const [k, rows] of byCell) writeFileSync(join(outDir, `${k}.json`), JSON.stringify({ v: 1, cell: k, built: new Date().toISOString().slice(0, 10), p: [...rows.values()] }));
  return byCell.size;
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : { done: {}, round: 1 };
  const boxes = [];
  for (let s = Math.floor(S0 / STEP) * STEP; s < N0; s += STEP) for (let w = Math.floor(W0 / STEP) * STEP; w < E0; w += STEP) boxes.push([s, w]);
  // refresh order: never-built first, then oldest
  boxes.sort((a, b) => (state.done[a.join(',')] || '').localeCompare(state.done[b.join(',')] || ''));
  let n = 0, cells = 0;
  for (const [s, w] of boxes) {
    if (Date.now() - started > budgetMs) { console.log('time budget reached; the next run continues'); break; }
    const cands = await harvest(s, w, s + STEP, w + STEP, STEP, fetch, m => console.log(m));
    // each tile file holds exactly one 1-degree cell, and each 5-degree box covers whole cells, so writing is safe
    cells += writeTiles(cands.filter(c => c.lat >= s && c.lat < s + STEP && c.lng >= w && c.lng < w + STEP));
    state.done[`${s},${w}`] = new Date().toISOString();
    writeFileSync(STATE, JSON.stringify(state));
    n++;
    await sleep(pauseMs);
  }
  // index of every tile that exists, so the app never asks for an empty cell
  const { readdirSync } = await import('node:fs');
  const index = readdirSync(OUT).filter(f => /^-?\d+_-?\d+\.json$/.test(f)).map(f => f.replace('.json', ''));
  // boxes = the 5-degree boxes already checked, so the app knows an area with no tile simply has no notable places
  writeFileSync(join(OUT, 'index.json'), JSON.stringify({ v: 1, built: new Date().toISOString(), step: STEP, classes: CLASSES, boxes: Object.keys(state.done).sort(), cells: index.sort() }));
  console.log(`boxes this run: ${n}, cells written: ${cells}, tiles in total: ${index.length}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch(e => { console.error(e); process.exit(1); });
