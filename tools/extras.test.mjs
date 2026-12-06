import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePasted, editDistance, fuzzyMatches, clusterPoints, groupByBand, fmtDistance, countryProgress } from '../js/extras.js';

test('pasted text: plain coordinates and the common Google Maps link shapes', () => {
  assert.deepEqual(parsePasted('12.9716, 77.5946'), { lat: 12.9716, lng: 77.5946, name: '12.972, 77.595' });
  assert.equal(parsePasted('https://www.google.com/maps/place/Lalbagh/@12.9507,77.5848,17z/data=!3m1').lat, 12.9507);
  assert.equal(parsePasted('https://www.google.com/maps/place/X/data=!4m2!3d48.8584!4d2.2945').lng, 2.2945);
  assert.equal(parsePasted('https://maps.google.com/?q=-33.86,151.21').lat, -33.86);
  assert.equal(parsePasted('geo:35.68,139.69').lng, 139.69);
  assert.deepEqual(parsePasted('https://maps.app.goo.gl/abc123'), { short: true });
  assert.equal(parsePasted('Paris'), null);
  assert.equal(parsePasted('95, 200'), null);
});

test('edit distance: swaps and single typos are one change', () => {
  assert.equal(editDistance('paris', 'pairs'), 1); assert.equal(editDistance('london', 'londn'), 1); assert.equal(editDistance('abc', 'abc'), 0); assert.equal(editDistance('', 'ab'), 2);
});

test('fuzzy matches: typos find the city, unrelated words do not', () => {
  const pool = [{ name: 'Paris' }, { name: 'Bengaluru' }, { name: 'London' }, { name: 'Zurich' }];
  assert.equal(fuzzyMatches('pairs', pool)[0].name, 'Paris');
  assert.equal(fuzzyMatches('bangaluru', pool)[0].name, 'Bengaluru');
  assert.equal(fuzzyMatches('londn', pool)[0].name, 'London');
  assert.deepEqual(fuzzyMatches('tokyo', pool), []);
  assert.deepEqual(fuzzyMatches('pa', pool), []);
});

test('clustering: close points share a marker at a low zoom and separate when zoomed in', () => {
  const pts = [{ lat: 12.0, lng: 77.0 }, { lat: 12.01, lng: 77.01 }, { lat: 14, lng: 79 }];
  const low = clusterPoints(pts, 6), high = clusterPoints(pts, 16);
  assert.equal(low.length, 2); assert.equal(low[0].count, 2); assert.equal(low[0].lat, 12.0);
  assert.equal(high.length, 3); assert.ok(high.every(c => c.count === 1));
});

test('grouping by trip band keeps order and drops empty bands', () => {
  const bands = [{ id: '1' }, { id: '2' }, { id: '3' }], of = km => (km < 50 ? '1' : km < 150 ? '2' : '3');
  const g = groupByBand([{ crowKm: 10 }, { crowKm: 20 }, { crowKm: 200 }], bands, of);
  assert.deepEqual(g.map(x => [x.band.id, x.items.length]), [['1', 2], ['3', 1]]);
});

test('distances in km or miles', () => {
  assert.equal(fmtDistance(5), '5 km'); assert.equal(fmtDistance(100, 'mi'), '62 mi'); assert.equal(fmtDistance(1234), '1,234 km'); assert.equal(fmtDistance(null), '');
});

test('country progress counts distinct countries', () => {
  assert.deepEqual(countryProgress([{ cc: 'FR' }, { cc: 'FR' }, { cc: 'IN' }, {}], 250), { n: 2, total: 250, pct: 1 });
});

import { nearbyCountries as _near } from '../js/explore.js';
import { test as _t2 } from 'node:test';
import _a2 from 'node:assert/strict';
_t2('nearby countries are closest first and skip territories and itself', () => {
  const idx = { countries: [{ c: 'IN', lat: 22, lng: 79 }, { c: 'NP', lat: 28, lng: 84 }, { c: 'LK', lat: 7, lng: 81 }, { c: 'FR', lat: 46, lng: 2 }, { c: 'RE', lat: -21, lng: 55, t: 1 }] };
  const r = _near(idx, idx.countries[0], 3);
  _a2.deepEqual(r.map(x => x.c.c), ['NP', 'LK', 'FR']);
});

import { yearSummary as _ys } from '../js/extras.js';
_t2('year summary counts only that year and finds the favourites', () => {
  const at = (y, m) => new Date(y, m, 10).getTime();
  const trips = [{ name: 'A', primary: 'hills', crowKm: 100, at: at(2026, 2) }, { name: 'B', primary: 'hills', crowKm: 250, at: at(2026, 2) }, { name: 'C', primary: 'water', crowKm: 40, at: at(2026, 7) }, { name: 'Old', primary: 'food', crowKm: 5, at: at(2025, 1) }];
  const s = _ys(trips, 2026);
  _a2.equal(s.count, 3); _a2.equal(s.kind, 'hills'); _a2.equal(s.month, 2); _a2.equal(s.farthest.name, 'B'); _a2.equal(s.km, 780); _a2.equal(_ys(trips, 2024), null);
});

import { isIPad as _ip, openInstagramTwice as _ig } from '../js/links.js';
_t2('iPad detection covers iPads and iPadOS in desktop mode, not iPhones or Macs', () => {
  _a2.ok(_ip({ userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)', platform: 'iPad' }));
  _a2.ok(_ip({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 5 }));
  _a2.ok(!_ip({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 0 }));
  _a2.ok(!_ip({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', platform: 'iPhone', maxTouchPoints: 5 }));
});
_t2('the Instagram workaround opens a dummy hashtag first, then the real one', async () => {
  const opened = [], w = { location: { set href(v) { opened.push(['nav', v]); } } };
  const win = { open: u => { opened.push(['open', u]); return w; } };
  _a2.equal(_ig('https://www.instagram.com/explore/tags/hogenakkal/', { win, delay: 5 }), true);
  await new Promise(r => setTimeout(r, 30));
  _a2.deepEqual(opened, [['open', 'https://www.instagram.com/explore/tags/travel/'], ['nav', 'https://www.instagram.com/explore/tags/hogenakkal/']]);
  _a2.equal(_ig('x', { win: { open: () => null } }), false);   // pop-up blocked: caller falls back to the normal link
});
