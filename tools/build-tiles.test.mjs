import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { harvest, writeTiles, cellKey, toRow, tasksFor, toFamousRow } from './build-tiles.mjs';
import { pickKind, toFamous, KINDS } from '../js/engine/kinds.js';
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

const fail = { ok: false, status: 500, headers: { get: () => null }, text: async () => '' };
test('a box that never answers is written down as a gap, not taken for empty', async () => {
  const gaps = [];
  // everything south of 11.25 and west of 76.25 always times out
  const fakeFetch = async url => {
    const q = decodeURIComponent(url), [, w, s] = q.match(/cornerSouthWest "Point\(([-\d.]+) ([-\d.]+)\)/).map(Number), [, , n] = q.match(/cornerNorthEast "Point\(([-\d.]+) ([-\d.]+)\)/).map(Number);
    if (n - s > 1.25 || (s < 11.25 && w < 76.25)) return fail;
    return ok([binding(`Q${s}${w}`, `Falls ${s},${w}`, s + 0.1, w + 0.1)]);
  };
  const c = await harvest(10, 75, 15, 80, 5, fakeFetch, () => {}, { gaps, pause: 0, minStep: 1.25 });
  assert.deepEqual(gaps, [[10, 75, 1.25]]);
  assert.equal(c.length, 15);
});

test('when Wikidata is down, a box is left for the next run instead of being split into thousands of questions', async () => {
  let asked = 0; const gaps = [], tries = { failed: 0 };
  const c = await harvest(5, 65, 10, 70, 5, async () => { asked++; return { ok: false, status: 502, headers: new Map() }; }, () => {}, { gaps, pause: 0, tries });
  assert.equal(c.length, 0); assert.ok(asked < 20, `asked ${asked} times`); assert.ok(tries.failed >= 10);
  assert.equal(gaps.reduce((a, g) => a + g[2] ** 2, 0), 25, 'the gaps add up to the whole box');
});

test('writing one list leaves the other alone, and a gap keeps its old places', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tiles-'));
  const c = (q, lat, lng) => ({ wikidata: q, name: q, lat, lng, sitelinks: 20, types: ['wd:Q34038'], kind: 'history', image: null, enwiki: null });
  const read = () => JSON.parse(readFileSync(join(dir, '12_77.json'), 'utf8')), ids = f => read()[f].map(r => r[0]).sort();
  writeTiles([c('Q1', 12.2, 77.5), c('Q2', 12.9, 77.9)], dir, { within: [10, 75, 5] });
  writeTiles([c('Q3', 12.3, 77.3)], dir, { kind: 'famous', within: [10, 75, 5] });
  assert.deepEqual([ids('p'), ids('f')], [['Q1', 'Q2'], ['Q3']]);
  writeTiles([c('Q4', 12.1, 77.1)], dir, { within: [10, 75, 5], gaps: [[12.5, 77.5, 0.5]] });
  assert.deepEqual([ids('p'), ids('f')], [['Q2', 'Q4'], ['Q3']], 'Q1 is gone, Q2 sat in the part that did not answer');
  assert.equal(writeTiles([c('Q4', 12.1, 77.1)], dir, { within: [12, 77, 0.5] }), 0, 'nothing changed, so nothing is written');
});

test('gaps come first, then boxes never built, then the oldest', () => {
  const state = { done: { '10,75': '2026-12-20', '10,80': '2026-12-10' }, famous: { '10,75': '2026-12-25' }, gaps: { base: [[12.5, 77.5, 0.625], [60, 10, 0.625]], famous: [] } };
  const t = tasksFor(state, [[10, 75], [10, 80]]);
  assert.deepEqual(t[0], { kind: 'base', box: [12.5, 77.5, 0.625], gap: true, date: '' });
  assert.deepEqual(t.slice(1).map(x => `${x.kind} ${x.box[1]}`), ['famous 80', 'base 80', 'base 75', 'famous 75']);
  assert.equal(tasksFor(state, [[10, 75]], 'gaps').length, 1);
});

test('well-known places are recognised by what they are called, whatever their exact kind', () => {
  assert.equal(pickKind(['tomb', 'mausoleum'], 188), 'history');                    // Taj Mahal
  assert.equal(pickKind(['architectural landmark', 'lattice tower'], 193), 'history'); // Eiffel Tower
  assert.equal(pickKind(['sea fort'], 17), 'history');                                // Murud-Janjira
  assert.equal(pickKind(['fortress'], 12), 'history');                                // Pratapgad
  assert.equal(pickKind(['human settlement'], 13, 'Nandi Hills'), 'hills');
  assert.equal(pickKind(['hill station'], 6), 'hills');
  for (const [labels, n, name] of [[['city', 'big city'], 97], [['siege'], 9], [['metro station'], 9], [['district of India'], 38], [['clock tower'], 2], [['human settlement'], 12, 'Chaksu'], [['business park'], 9], [['road bridge'], 30]]) assert.equal(pickKind(labels, n, name), null, labels.join());
});

test('countries, ranges and seas are not places to go; small islands and bays are', () => {
  for (const [labels, n, name, km2] of [[['sovereign state', 'country', 'island country'], 311, 'Sri Lanka', 65610], [['ancient civilization', 'archaeological culture'], 121, 'Indus Valley Civilization'], [['biodiversity hotspot', 'mountain range'], 84, 'Western Ghats', 160000],
    [['mountain range'], 103, 'Hindu Kush'], [['plateau'], 79, 'Deccan Plateau', 1e6], [['body of water', 'bay'], 131, 'Bay of Bengal', 2172000], [['strait'], 70, 'Palk Strait'], [['island'], 173, 'Great Britain', 228938], [['valley'], 55, 'Kashmir Valley', 15948], [['island'], 67, 'North Sentinel Island', 60]]) assert.equal(pickKind(labels, n, name, km2 ?? null), null, name);
  for (const [labels, n, name, km2, kind] of [[['island'], 31, 'Elephanta Island', 5, 'water'], [['bay'], 87, 'Ha Long Bay', 1500, 'water'], [['island'], 91, 'Capri', 10, 'water'], [['valley'], 23, 'Spiti Valley', null, 'hills'], [['palace', 'artificial island'], 27, 'Jal Mahal', null, 'history'], [['tidal island'], 13, 'Mont Saint-Michel', 4, 'water'], [['mountain'], 92, 'Mount Kailash', null, 'hills']]) assert.equal(pickKind(labels, n, name, km2), kind, name);
});
test('a famous answer with several class rows becomes one place', () => {
  const row = (cls, label) => ({ ...binding('Q9141', 'Taj Mahal', 27.175, 78.042, 188), cls: { value: `http://www.wikidata.org/entity/${cls}` }, clsLabel: { value: label } });
  const [p, ...rest] = toFamous({ results: { bindings: [row('Q381885', 'tomb'), row('Q162875', 'mausoleum')] } });
  assert.equal(rest.length, 0); assert.equal(p.kind, 'history'); assert.deepEqual(p.classes, ['Q381885', 'Q162875']);
  assert.deepEqual(toFamousRow(p).slice(0, 6), ['Q9141', 'Taj Mahal', 27.175, 78.042, 188, KINDS.indexOf('history')]);
});
