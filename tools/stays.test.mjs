// Run: node tools/stays.test.mjs
import assert from 'node:assert/strict';
import { parseStays } from '../js/near.js';
import { buildTrips, LENGTHS } from '../js/autotrip.js';
import { buildIndex } from '../js/pockets.js';
import { offset } from '../js/engine/geo.js';

const c = { lat: 12.5, lng: 76.9 };
const at = (km, b) => offset(c, km, b);
const el = (id, tags, pos) => ({ type: 'node', id, lat: pos.lat, lon: pos.lng, tags });
const r = parseStays([
  el(1, { name: 'Lakeview Resort', tourism: 'resort', stars: '4', website: 'x' }, at(3, 10)),
  el(2, { name: 'Near Guest House', tourism: 'guest_house' }, at(1, 90)),
  el(3, { name: 'Far Hotel', tourism: 'hotel' }, at(11, 200)),
  el(4, { name: 'Mandya', place: 'town' }, at(20, 40)), el(5, { name: 'Bigger City', place: 'city' }, at(24, 40)),
  el(6, { name: 'A Museum', tourism: 'museum' }, at(1, 1)), el(7, { tourism: 'hotel' }, at(1, 2)), { type: 'node', id: 8, tags: { name: 'No coords', tourism: 'hotel' } },
  el(1, { name: 'Lakeview Resort', tourism: 'resort' }, at(3, 10)),
], c);
assert.deepEqual(r.stays.map(s => s.name), ['Lakeview Resort', 'Near Guest House', 'Far Hotel'], 'best first; non-lodging, nameless and coordinate-less are dropped, and a duplicate is merged');
assert.equal(r.town.name, 'Mandya', 'the nearest town, not the biggest');
assert.equal(r.stays[0].kind, 'Resort');
assert.deepEqual(parseStays([], c), { stays: [], town: null });

// Building trips from ONE chosen place: every trip contains it, and duplicates are dropped.
const home = { lat: 12.97, lng: 77.59 };
let n = 0; const places = [];
const base = offset(home, 60, 0);
['hills', 'water', 'history', 'spiritual', 'wildlife'].forEach((k, i) => places.push({ id: 'p' + n++, name: k + i, primary: k, trust: 'verified', sitelinks: 5 + i, ...offset(base, 2 + i * 2, 70 * i) }));
const idx = buildIndex(places);
const trips = buildTrips(home, places, LENGTHS.day, { idx, anchor: places[0] });
assert.ok(trips.length >= 1 && trips.every(t => t.stops.some(s => s.id === places[0].id)), 'every trip is built around the chosen place');
assert.equal(new Set(trips.map(t => t.sig)).size, trips.length, 'no two identical trips');
assert.equal(buildTrips(home, places, LENGTHS.eve, { idx, anchor: { ...places[0], ...offset(home, 250, 90) } }).length, 0, 'a place too far for the time gives nothing');
console.log('stays and trips-from-here: ok');
