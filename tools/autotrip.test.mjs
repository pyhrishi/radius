// Run: node tools/autotrip.test.mjs
import assert from 'node:assert/strict';
import { buildTrips, routeCost, LENGTHS } from '../js/autotrip.js';
import { buildIndex } from '../js/pockets.js';
import { offset } from '../js/engine/geo.js';

const home = { lat: 12.97, lng: 77.59 };
let n = 0;
const mk = (o, name, primary, extra = {}) => ({ id: 'p' + n++, name, primary, trust: 'verified', sitelinks: 8, ...o, ...extra });
const places = [];
const cluster = (km, bearing, kinds, extra = {}) => { const c = offset(home, km, bearing); kinds.forEach((k, i) => places.push(mk(offset(c, 2 + i * 2, 70 * i), `${bearing}-${k}-${i}`, k, extra))); };
cluster(45, 0, ['hills', 'water', 'history', 'spiritual'], { sitelinks: 40, landmark: 'x' }); // famous, 1 h north
cluster(70, 120, ['wildlife', 'history', 'water'], { sitelinks: 1, gemLabel: 'hidden' });   // hidden, south-east
cluster(20, 250, ['water', 'spiritual', 'crafts'], { sitelinks: 3 });                         // easy, very close
cluster(280, 300, ['hills', 'water', 'history'], { sitelinks: 50 });                          // too far for a day
const idx = buildIndex(places);

for (const key of ['eve', 'half', 'day']) {
  const len = LENGTHS[key], trips = buildTrips(home, places, len, { idx });
  assert.ok(trips.length >= 1, key + ': at least one trip');
  for (const t of trips) {
    const k = routeCost(home, t.stops.map(s => ({ p: s.place, stay: s.stay })));
    assert.ok(k.total <= len.total, `${key}/${t.profile}: ${k.total} min fits ${len.total}`);
    assert.ok(t.stops.length <= len.stops);
    assert.ok(k.drive <= 0.45 * len.total, `${key}/${t.profile}: driving ${k.drive} stays under 45% of the day`);
    assert.equal(k.total, t.total);
  }
  const ids = trips.flatMap(t => t.stops.map(s => s.id));
  assert.equal(new Set(ids).size, ids.length, key + ': three trips never share a stop');
}
const day = buildTrips(home, places, LENGTHS.day, { idx });
assert.ok(day.length >= 2, 'a full day offers at least two different trips');
assert.ok(!day.some(t => t.stops.some(s => s.place.name.startsWith('300-'))), 'places beyond a day trip are never used');
const reachMin = t => Math.round(Math.hypot(t.anchor.lat - home.lat, t.anchor.lng - home.lng) * 111);
assert.ok(day.every(t => reachMin(t) >= 40), 'a full day gets out of town: its main place is well away from home');
const by = Object.fromEntries(day.map(t => [t.profile, t]));
if (by.easy && by.hits) assert.ok(by.easy.drive <= by.hits.drive, 'the easy trip drives no more than greatest hits');
if (by.gems) assert.ok(by.gems.stops.some(s => s.place.gemLabel === 'hidden'), 'hidden gems picks hidden places');
// A kinds filter is respected, and a visited place is never offered.
const only = buildTrips(home, places, LENGTHS.day, { idx, kinds: new Set(['water']) });
assert.ok(only.every(t => t.stops.every(s => s.place.primary === 'water')));
const doneAll = Object.fromEntries(places.map(p => [p.id, true]));
assert.equal(buildTrips(home, places, LENGTHS.day, { idx, done: doneAll }).length, 0);
console.log('auto-trips: ok');
