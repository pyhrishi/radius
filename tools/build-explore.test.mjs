import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCountries, parsePlaces, pickTop, placesQuery, detailsQuery, countriesQuery, fetchCountry, runQuery, regionByCoord, PER_COUNTRY, THRESHOLDS } from './build-explore.mjs';
import { KINDS, CLASS_IDS, pickKind } from './explore-kinds.mjs';

const lit = v => ({ value: String(v) });
const cb = (iso, q, name, o = {}) => ({ c: lit('http://www.wikidata.org/entity/' + q), cLabel: lit(name), iso2: lit(iso), links: lit(o.links ?? 100), coord: lit(`Point(${o.lng ?? 0} ${o.lat ?? 0})`), contLabel: o.cont ? lit(o.cont) : undefined, pcontLabel: o.pcont ? lit(o.pcont) : undefined, sov: lit(o.sov ?? 'true') });
const pb = (q, name, links, cls, o = {}) => ({ item: lit('http://www.wikidata.org/entity/' + q), itemLabel: lit(name), lat: lit(o.lat ?? 10), lng: lit(o.lng ?? 20), links: lit(links), cls: lit('http://www.wikidata.org/entity/' + cls), image: o.img ? lit('http://commons.wikimedia.org/wiki/Special:FilePath/' + encodeURIComponent(o.img)) : undefined, title: o.title ? lit(o.title) : undefined });

test('kinds: unique classes, known groups, and the stored index is stable', () => {
  assert.equal(new Set(CLASS_IDS).size, CLASS_IDS.length);
  assert.ok(KINDS.every(k => ['nature', 'history', 'spiritual', 'culture'].includes(k[2])));
  assert.equal(KINDS[0][0], 'Q34038');   // appended to, never reordered
});

test('a place with a specific class and a generic one is labelled with the specific one', () => {
  assert.equal(KINDS[pickKind(['Q9259', 'Q570116', 'Q23413'])][1], 'Castle');
  assert.equal(KINDS[pickKind(['Q9259', 'Q570116'])][1], 'World Heritage Site');
});

test('countries: one per ISO code (best linked wins), Kosovo added, regions from the continent or its parent', () => {
  const out = parseCountries({ results: { bindings: [
    cb('FR', 'Q142', 'France', { links: 400, cont: 'Europe', lat: 46, lng: 2 }),
    cb('FR', 'Q999', 'Metropolitan France', { links: 20, cont: 'Europe' }),
    cb('GU', 'Q16635', 'Guam', { links: 120, sov: 'false', pcont: 'Oceania', lat: 13.4, lng: 144.8 }),
    cb('TF', 'Q129003', 'French Southern Territories', { links: 60, sov: 'false', lat: -49, lng: 69 }),
    cb('XX', 'Q5', 'Q5'),
  ] } });
  assert.equal(out.filter(c => c.iso2 === 'FR').length, 1);
  assert.equal(out.find(c => c.iso2 === 'FR').q, 'Q142');
  assert.equal(out.find(c => c.iso2 === 'GU').region, 'Oceania');
  assert.equal(out.find(c => c.iso2 === 'GU').sov, false);
  assert.ok(out.find(c => c.iso2 === 'XK'));
  assert.ok(!out.find(c => c.iso2 === 'XX'));
  assert.equal(regionByCoord(-35, -58), 'South America');
  assert.equal(regionByCoord(48, 2), 'Europe');
});

test('places: one row per place, label-less and Q-number items dropped, image and title kept', () => {
  const rows = parsePlaces({ results: { bindings: [
    pb('Q243', 'Eiffel Tower', 190, 'Q12518', { img: 'Tour Eiffel.jpg', title: 'Eiffel Tower' }),
    pb('Q243', 'Eiffel Tower', 190, 'Q570116'),
    pb('Q1', 'Q1', 50, 'Q12518'),
  ] } });
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0][0], rows[0][1], rows[0][4], KINDS[rows[0][5]][1], rows[0][6], rows[0][7]], ['Q243', 'Eiffel Tower', 190, 'Tower', 'Tour Eiffel.jpg', 'Eiffel Tower']);
});

test('pickTop: most languages first, same name within 3 km is one place, capped at the limit', () => {
  const r = (q, n, links, lat = 10, lng = 20) => [q, n, lat, lng, links, 0, 0, 0];
  const top = pickTop([r('a', 'Fort Test', 10), r('b', 'Fort Test', 30, 10.001, 20.001), r('c', 'Fort Test', 5, 40, 40), r('d', 'Other', 20)]);
  assert.deepEqual(top.map(x => x[0]), ['b', 'd', 'c']);
  assert.equal(pickTop(Array.from({ length: 500 }, (_, i) => r('q' + i, 'P' + i, i, i / 100, i / 100))).length, PER_COUNTRY);
});

test('queries: territories also take places located inside them; sovereign states only those of the country', () => {
  assert.match(placesQuery('Q16635', { territory: true }), /UNION[\s\S]*P131\+/);
  assert.doesNotMatch(placesQuery('Q142', {}), /P131/);
  assert.match(placesQuery('Q142', { minLinks: 30 }), /FILTER\(\?links >= 30\)[\s\S]*ORDER BY DESC\(\?links\) LIMIT 700/);
  assert.match(countriesQuery(), /P297/);
});

// A fake Wikidata: stage 1 (no labels) returns n places; stage 2 (VALUES ?item) returns a label for each id asked.
const fake = (counts, log = []) => async q => {
  if (/VALUES \?item \{/.test(q)) { const ids = [...q.matchAll(/wd:(Q\d+)/g)].map(m => m[1]); log.push('details'); return { results: { bindings: ids.map(id => ({ item: lit('http://www.wikidata.org/entity/' + id), itemLabel: lit('Place ' + id) })) } }; }
  const t = +/links >= (\d+)/.exec(q)[1]; log.push(t); const n = counts.shift() ?? 0;
  return { results: { bindings: Array.from({ length: n }, (_, i) => ({ item: lit('http://www.wikidata.org/entity/Q' + (1000 + i)), lat: lit(i / 10), lng: lit(i / 10), links: lit(100 - i / 10), cls: lit('http://www.wikidata.org/entity/Q12518') })) } };
};
const quick = { pause: async () => {}, pauseMs: 0 };

test('fetchCountry: stops as soon as there are enough; loosens when there are too few', async () => {
  const log = [];
  const r = await fetchCountry({ iso2: 'FR', q: 'Q142', sov: true }, fake([50, 260], log), quick);
  assert.deepEqual(log.filter(x => typeof x === 'number'), [30, 15]);
  assert.equal(r.rows.length, PER_COUNTRY);
  assert.equal(r.rows[0][1].startsWith('Place Q'), true);
});

test('details query drops countries and territories inside a sovereign state, but not for a territory page', () => {
  assert.match(detailsQuery(['Q1', 'Q2'], { exclude: 'Q142' }), /FILTER NOT EXISTS \{ \?item wdt:P131\* \?t \. \?t wdt:P297 \?code \. FILTER\(\?t != wd:Q142\)/);
  assert.doesNotMatch(detailsQuery(['Q1']), /NOT EXISTS/);
});

test('fetchCountry: a failing loose step keeps what the strict step found; a territory is asked once', async () => {
  let n = 0;
  const base = fake([1]);
  const run = async q => { if (/VALUES \?item/.test(q) || n++ === 0) return base(q); throw new Error('timeout'); };
  const r = await fetchCountry({ iso2: 'FR', q: 'Q142', sov: true }, run, quick);
  assert.ok(r.ok); assert.equal(r.rows.length, 1);
  const log = []; await fetchCountry({ iso2: 'GU', q: 'Q16635', sov: false }, fake([0], log), quick);
  assert.deepEqual(log, [0]);
});

test('fetchCountry: when the first step fails, stricter steps still give the best known places', async () => {
  const log = []; const base = fake([5], log);
  const run = async q => { if (/links >= 30\)/.test(q)) throw new Error('HTTP 504'); return base(q); };
  const r = await fetchCountry({ iso2: 'TR', q: 'Q43', sov: true }, run, quick);
  assert.ok(r.ok); assert.equal(r.rows.length, 5);
});

test('fetchCountry: gives up (not ok) when even the strictest queries fail', async () => {
  const r = await fetchCountry({ iso2: 'US', q: 'Q30', sov: true }, async () => { throw new Error('boom'); }, quick);
  assert.equal(r.ok, false);
});

test('runQuery: retries a cut-off answer, then returns the good one; waits on 429', async () => {
  const waits = []; let n = 0;
  const f = async () => { n++; if (n === 1) return { ok: true, status: 200, text: async () => '{"results": {"bind' }; if (n === 2) return { ok: false, status: 429, headers: { get: () => '2' } }; return { ok: true, status: 200, text: async () => '{"results":{"bindings":[]}}' }; };
  const j = await runQuery('x', f, { pause: async ms => waits.push(ms) });
  assert.deepEqual(j, { results: { bindings: [] } }); assert.deepEqual(waits, [5000, 2000]);
});

test('thresholds run from strict to loose and end at zero', () => {
  assert.deepEqual([...THRESHOLDS].sort((a, b) => b - a), THRESHOLDS); assert.equal(THRESHOLDS.at(-1), 0);
});
