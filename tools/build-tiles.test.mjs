import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { harvest, writeTiles, cellKey, toRow } from './build-tiles.mjs';
import { cellsAround } from '../js/tiles.js';

const binding = (q, name, lat, lng, links = 3) => ({
  item: { value: `http://www.wikidata.org/entity/${q}` }, itemLabel: { value: name }, lat: { value: String(lat) }, lng: { value: String(lng) },
  links: { value: String(links) }, cls: { value: 'http://www.wikidata.org/entity/Q34038' },
  image: { value: 'http://commons.wikimedia.org/wiki/Special:FilePath/Some%20Falls.jpg' }, title: { value: name },
});
const ok = bindings => ({ ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify({ results: { bindings } }) });

test('a box that times out is split in four, and every place is kept once', async () => {
  const seen = [];
  const fakeFetch = async url => {
    const q = decodeURIComponent(url);
    const sw = q.match(/cornerSouthWest "Point\(([-\d.]+) ([-\d.]+)\)/), ne = q.match(/cornerNorthEast "Point\(([-\d.]+) ([-\d.]+)\)/);
    const size = Number(ne[2]) - Number(sw[2]);
    seen.push(size);
    if (size >= 5) return { ok: false, status: 500, headers: { get: () => null }, text: async () => '' }; // the big box times out
    const s = Number(sw[2]), w = Number(sw[1]);
    return ok([binding(`Q${s}${w}`, `Falls ${s},${w}`, s + 0.5, w + 0.5)]);
  };
  const cands = await harvest(10, 75, 15, 80, 5, fakeFetch);
  assert.deepEqual(seen, [5, 2.5, 2.5, 2.5, 2.5]);
  assert.equal(cands.length, 4);
});

test('tiles: one file per 1-degree cell, compact rows', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tiles-'));
  const c = (q, lat, lng) => ({ wikidata: q, name: q, lat, lng, sitelinks: 2, types: ['wd:Q34038'], image: 'http://x/Special:FilePath/A%20b.jpg', enwiki: 'A b' });
  const n = writeTiles([c('Q1', 12.2, 77.5), c('Q2', 12.9, 77.1), c('Q3', 13.1, 77.5), c('Q1', 12.2, 77.5)], dir);
  assert.equal(n, 2);
  const t = JSON.parse(readFileSync(join(dir, '12_77.json'), 'utf8'));
  assert.equal(t.p.length, 2);                         // duplicate Q1 kept once
  assert.deepEqual(toRow(c('Q9', 1.234567, 2.5)), ['Q9', 'Q9', 1.23457, 2.5, 2, 0, 'A b.jpg', 'A b']);
  assert.equal(cellKey(-0.5, -0.5), '-1_-1');
  assert.ok(readdirSync(dir).includes('13_77.json'));
});

test('cells around a point cover 300 km and no more than needed', () => {
  const cells = cellsAround({ lat: 12.97, lng: 77.59 }, 300);
  assert.ok(cells.includes('12_77') && cells.includes('15_77') && cells.includes('10_75'));
  assert.ok(!cells.includes('20_77') && !cells.includes('12_82'));
  assert.ok(cells.length > 20 && cells.length < 45, `got ${cells.length}`);
  assert.ok(cellsAround({ lat: 0.2, lng: 179.8 }, 100).includes('0_-180'), 'wraps the date line');
});
