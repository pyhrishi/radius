import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCountries, parsePlaces, pickTop, boxQuery, countryQuery, parseCountryMap, sweepBox, assignCountries, covered, finalize, countriesQuery, runQuery, regionByCoord, BOX_LIMIT, MIN_LINKS, PER_COUNTRY } from './build-explore.mjs';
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

test('queries: a box query uses the geo index and the language filter; the country lookup is by id', () => {
  const q = boxQuery({ lat: 40, lng: 0 }, { lat: 50, lng: 10 });
  assert.match(q, /wikibase:box/); assert.match(q, new RegExp(`FILTER\\(\\?links >= ${MIN_LINKS}\\)`)); assert.match(q, new RegExp(`LIMIT ${BOX_LIMIT}`));
  assert.doesNotMatch(q, /P17/);
  assert.match(countryQuery(['Q1', 'Q2']), /VALUES \?item \{ wd:Q1 wd:Q2 \}/);
  assert.match(countriesQuery(), /P297/);
});

test('country of a place: the territory it sits inside wins over the state that claims it', () => {
  const b = (id, iso, tiso) => ({ item: lit('http://www.wikidata.org/entity/' + id), iso: lit(iso), ...(tiso ? { tiso: lit(tiso) } : {}) });
  const m = parseCountryMap({ results: { bindings: [b('Q1', 'FR', 'FR'), b('Q2', 'FR', 'RE'), b('Q2', 'FR', 'FR'), b('Q3', 'US', 'GU'), b('Q4', 'GB')] } });
  assert.equal(m.get('Q1'), 'FR'); assert.equal(m.get('Q2'), 'RE'); assert.equal(m.get('Q3'), 'GU'); assert.equal(m.get('Q4'), 'GB');
});

const box = (n, base = 0) => ({ results: { bindings: Array.from({ length: n }, (_, i) => pb('Q' + (base + i), 'Place ' + (base + i), 50, 'Q12518', { lat: i / 100, lng: i / 100 })) } });
const fresh = () => ({ done: {}, failed: [], rows: {}, map: {} });
const quick = { pause: async () => {}, pauseMs: 0 };

test('sweepBox: keeps the places of a good box; splits a box that times out or fills the limit', async () => {
  const st = fresh(); let calls = 0;
  await sweepBox(0, 0, 10, async () => (calls++, box(3)), st, quick);
  assert.equal(calls, 1); assert.equal(Object.keys(st.rows).length, 3); assert.ok(st.done['0,0,10']);
  const st2 = fresh(), sizes = [];
  const run = async q => { const w = +/Point\(([-\d.]+) /.exec(q)[1], e = +/cornerNorthEast "Point\(([-\d.]+) /.exec(q)[1]; sizes.push(e - w); if (e - w === 10) throw new Error('HTTP 504'); return box(2, sizes.length * 10); };
  await sweepBox(0, 0, 10, run, st2, quick);
  assert.deepEqual(sizes, [10, 5, 5, 5, 5]); assert.equal(Object.keys(st2.rows).length, 8);
  const st3 = fresh(); let k = 0;
  await sweepBox(0, 0, 10, async () => (k++ === 0 ? box(BOX_LIMIT) : box(1, 100000 + k)), st3, quick);
  assert.equal(k, 5);
});

test('sweepBox: a box that can never be read is noted, not retried forever', async () => {
  const st = fresh(); let n = 0;
  const ok = await sweepBox(0, 0, 2.5, async () => { n++; throw new Error('boom'); }, st, quick);
  assert.equal(ok, false); assert.equal(st.failed.length, 4); assert.equal(n, 5);
});

test('assignCountries: looks up only places without a country, strongest first, in batches', async () => {
  const st = fresh(); for (let i = 0; i < 160; i++) st.rows['Q' + i] = ['Q' + i, 'P' + i, 0, 0, 10 + i, 0, 0, 0]; st.map.Q159 = 'XX';
  const asked = [];
  await assignCountries(st, async q => { const ids = [...q.matchAll(/wd:(Q\d+)/g)].map(m => m[1]); asked.push(ids.length); return { results: { bindings: ids.map(id => ({ item: lit('http://www.wikidata.org/entity/' + id), iso: lit('FR') })) } }; }, quick);
  assert.deepEqual(asked, [150, 9]); assert.equal(st.map.Q0, 'FR'); assert.equal(st.map.Q159, 'XX');
});

test('covered: a country is published only when the boxes around it were swept', () => {
  const done = {}; for (let s = 30; s <= 60; s += 10) for (let w = -20; w <= 20; w += 10) done[`${s},${w},10`] = 1;
  assert.equal(covered({ lat: 46, lng: 2 }, done), true);
  assert.equal(covered({ lat: 61, lng: 100 }, done), false);
  assert.equal(covered({ lat: 46, lng: 2 }, {}), false);
});

test('finalize: writes the top places of covered countries only', () => {
  const st = fresh(); for (let s = 30; s <= 60; s += 10) for (let w = -20; w <= 20; w += 10) st.done[`${s},${w},10`] = 1;
  for (let i = 0; i < 300; i++) { st.rows['Q' + i] = ['Q' + i, 'Place ' + i, 40 + i / 100, i / 100, 400 - i, 0, 0, 0]; st.map['Q' + i] = i < 250 ? 'FR' : 'RU'; }
  const wrote = [];
  const n = finalize([{ iso2: 'FR', lat: 46, lng: 2 }, { iso2: 'RU', lat: 61, lng: 100 }], st, { write: (c, rows) => wrote.push([c.iso2, rows.length, rows[0][1]]) });
  assert.equal(n, 1); assert.deepEqual(wrote, [['FR', 200, 'Place 0']]);
});

test('runQuery: retries a cut-off answer, then returns the good one; waits on 429', async () => {
  const waits = []; let n = 0;
  const f = async () => { n++; if (n === 1) return { ok: true, status: 200, text: async () => '{"results": {"bind' }; if (n === 2) return { ok: false, status: 429, headers: { get: () => '2' } }; return { ok: true, status: 200, text: async () => '{"results":{"bindings":[]}}' }; };
  const j = await runQuery('x', f, { pause: async ms => waits.push(ms) });
  assert.deepEqual(j, { results: { bindings: [] } }); assert.deepEqual(waits, [5000, 2000]);
});

