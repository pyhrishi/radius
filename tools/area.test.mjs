import { test } from 'node:test';
import assert from 'node:assert/strict';
import { overpassBox, splitBbox, MAX_DEPTH } from '../js/area.js';
import { sparql } from '../js/engine/sources/wikidata.js';
import { mergeCandidates } from '../js/engine/merge.js';

const json = body => ({ ok: true, status: 200, json: async () => body });
const area = bb => { const [s, w, n, e] = bb.split(',').map(Number); return (n - s) * (e - w); };
const bbOf = init => init.body && decodeURIComponent(init.body).match(/\[bbox:([^\]]+)\]/)[1];

test('splitBbox gives four quarters that tile the box', () => {
  const q = splitBbox('47.0000,1.0000,50.0000,4.0000');
  assert.equal(q.length, 4);
  assert.equal(q.reduce((a, b) => a + area(b), 0), 9);
});

test('a box the server cannot finish is split, and every quarter is kept', async () => {
  const asked = [];
  const send = async (_url, init) => {
    const bb = bbOf(init); asked.push(bb);
    if (area(bb) > 5) return json({ elements: [{ id: 0 }], remark: 'runtime error: Query timed out in "query" at line 1' });
    return json({ elements: [{ id: asked.length }] });
  };
  const els = await overpassBox('47.0000,1.0000,50.0000,4.0000', 0, send, [], 0);
  assert.equal(els.length, 4);            // the partial answer from the big box is dropped
  assert.equal(asked.length, 1 + 4);      // one heavy try, then four quarters
});

test('a box that times out (abort) is split straight away, not retried whole', async () => {
  let big = 0;
  const send = async (_u, init) => {
    const bb = bbOf(init);
    if (area(bb) > 5) { big++; const e = new Error('aborted'); e.name = 'AbortError'; throw e; }
    return json({ elements: [{ id: 1 }] });
  };
  const els = await overpassBox('47.0000,1.0000,50.0000,4.0000', 0, send, [], 0);
  assert.equal(big, 1);
  assert.equal(els.length, 4);
});

test('a box that never answers is reported as missing, not silently dropped', async () => {
  const missing = [];
  const els = await overpassBox('47,1,50,4', 0, async () => ({ ok: false, status: 504 }), missing, 0);
  assert.equal(els.length, 0);
  assert.equal(missing.length, 4 ** MAX_DEPTH);
});

test('only the failing corner is missing; the rest of the box is kept', async () => {
  const missing = [];
  const send = async (_u, init) => {
    const bb = bbOf(init), [s, w] = bb.split(',').map(Number);
    if (area(bb) > 0.2) return { ok: false, status: 504 };      // anything big is too heavy
    if (s < 47.5 && w < 1.5) return { ok: false, status: 504 }; // one corner never answers
    return json({ elements: [{ id: 1 }] });
  };
  const els = await overpassBox('47,1,50,4', 0, send, missing, 0);
  assert.ok(els.length > 0 && missing.length > 0);
  assert.ok(missing.every(bb => { const [s, w] = bb.split(',').map(Number); return s < 47.5 && w < 1.5; }));
});

test('a light box is asked once', async () => {
  let n = 0;
  const els = await overpassBox('47,1,48,2', 0, async () => (n++, json({ elements: [{ id: 1 }, { id: 2 }] })), [], 0);
  assert.equal(n, 1); assert.equal(els.length, 2);
});

test('sparql: fame filter and limit are added only when asked for', () => {
  const o = { lat: 48.86, lng: 2.35 };
  assert.match(sparql(o, 300, { minLinks: 10, limit: 3000 }), /FILTER\(\?links >= 10\)[\s\S]*ORDER BY DESC\(\?links\) LIMIT 3000/);
  assert.doesNotMatch(sparql(o, 60), /LIMIT|FILTER\(\?links/);
});

test('merge still joins a Wikidata place with its OpenStreetMap twin and keeps neighbours apart', () => {
  const c = (src, srcId, name, lat, lng, wikidata = null) => ({ src, srcId, name, lat, lng, types: [], wikidata, sitelinks: src === 'wikidata' ? 9 : 0 });
  const out = mergeCandidates([
    c('wikidata', 'Q1', 'Sainte-Chapelle', 48.8554, 2.3450, 'Q1'),
    c('osm', 'n1', 'Sainte-Chapelle', 48.8555, 2.3451),
    c('osm', 'n2', 'Musee Carnavalet', 48.8574, 2.3626),
  ]);
  assert.equal(out.length, 2);
  assert.equal(out.find(p => p.name === 'Sainte-Chapelle').sources.length, 2);
});

import { localMatches, fromNominatim, usable, fold, flag, WORLD } from '../js/worldcities.js';
test('picker: instant matches ignore accents, prefer names that start with the text, and put recents in', () => {
  assert.equal(localMatches('zur')[0].name, 'Zurich');
  assert.equal(localMatches('male')[0].name, 'Malé');
  assert.equal(localMatches('par')[0].name, 'Paris');
  const r = localMatches('par', [{ name: 'Paris, Texas', sub: 'United States', cc: 'us', lat: 33.66, lng: -95.55 }]);
  assert.equal(r[0].name, 'Paris, Texas'); assert.ok(r[0].recent);
  assert.equal(localMatches('').length, 0);
  assert.ok(WORLD.every(c => Number.isFinite(c.lat) && Math.abs(c.lat) <= 90 && Math.abs(c.lng) <= 180));
});
test('picker: Nominatim results become short rows with a region, country, flag and kind', () => {
  const r = fromNominatim({ name: 'Rome', display_name: 'Rome, Roma Capitale, Lazio, Italy', lat: '41.89', lon: '12.48', addresstype: 'city', category: 'boundary', address: { city: 'Rome', state: 'Lazio', country: 'Italy', country_code: 'it' } });
  assert.deepEqual([r.name, r.sub, r.kind, flag(r.cc)], ['Rome', 'Lazio, Italy', 'City', '🇮🇹']);
  assert.ok(usable(r));
  assert.ok(!usable({ ...r, cls: 'highway' }));
  assert.equal(fold('Zürich'), 'zurich');
});

import { buildAreaLive } from '../js/area.js';
const mockFetch = overpass => async url => {
  const u = String(url);
  if (u.includes('overpass') || u.includes('kumi') || u.includes('private.coffee')) return overpass(u);
  if (u.includes('query.wikidata')) return json({ results: { bindings: [] } });
  if (u.includes('nominatim')) return json({ address: { city: 'Paris', country: 'France', country_code: 'fr' }, name: 'Paris' });
  return { ok: false, status: 404, json: async () => ({}) };      // tiles, weather and the rest
};
const run = async (overpass, extra = {}) => {
  const real = globalThis.fetch, ups = [];
  globalThis.fetch = mockFetch(overpass);
  try { await buildAreaLive({ lat: 48.86, lng: 2.35 }, { ...extra, onUpdate: s => ups.push({ phase: s.phase, pct: s.done / s.total, steps: s.steps, gaps: s.gaps, n: s.places.length }) }); }
  finally { globalThis.fetch = real; }
  return ups;
};

test('scan: progress never goes backwards and ends at exactly 100% (every server answering)', { timeout: 60000 }, async () => {
  const els = [{ type: 'node', id: 1, lat: 48.9, lon: 2.4, tags: { name: 'Fort Test', historic: 'fort' } }];
  const ups = await run(async () => json({ elements: els }), { osmBudgetMs: 1000 });
  const last = ups.at(-1);
  assert.equal(last.phase, 'done'); assert.equal(last.pct, 1);
  for (let i = 1; i < ups.length - 1; i++) assert.ok(ups[i].pct >= ups[i - 1].pct - 1e-9, `step ${i}`);
  assert.ok(ups.some(u => u.n > 0 && u.phase !== 'done'));   // places showed up before the end
});

test('scan: when the OpenStreetMap servers keep failing it still finishes, at 100%, and reports the gaps', { timeout: 120000 }, async () => {
  const ups = await run(async () => ({ ok: false, status: 504 }), { osmBudgetMs: 200, retryBudgetMs: 600, retrySleepMs: 50 });
  const last = ups.at(-1);
  assert.equal(last.phase, 'done'); assert.equal(last.pct, 1); assert.ok(last.gaps > 0);
});

test('scan: places from a box appear as soon as that box answers, not when the whole section ends', async () => {
  const seen = [];
  await overpassBox('47,1,50,4', 0, async (_u, init) => json({ elements: [{ id: 1 }] }), [], 0, { onBox: (d, els) => seen.push([d, els.length]) });
  assert.deepEqual(seen, [[0, 1]]);
});

import { fetchT } from '../js/area.js';

test('fetchT: a server that answers headers then stalls the body is cut off at the limit', { timeout: 5000 }, async () => {
  const real = globalThis.fetch;
  globalThis.fetch = (_u, init) => Promise.resolve({ ok: true, json: () => new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(new Error('aborted')))) });
  try {
    const res = await fetchT('http://x', {}, 100);
    await assert.rejects(res.json(), /aborted/);
  } finally { globalThis.fetch = real; }
});

test('scan: if every server hangs it still ends at 100% once the hard cap passes', { timeout: 20000 }, async () => {
  const ups = await run(() => new Promise(() => {}), { hardCapMs: 800, osmBudgetMs: 100, retryBudgetMs: 100, retrySleepMs: 10 });
  const last = ups.at(-1);
  assert.equal(last.phase, 'done'); assert.equal(last.pct, 1);
});
