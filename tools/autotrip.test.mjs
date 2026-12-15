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
cluster(40, 200, ['water', 'water', 'hills'], { sitelinks: 5 });                              // more water, south
cluster(55, 300, ['history', 'spiritual', 'crafts'], { sitelinks: 5 });                       // more of the rest, north-west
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
assert.ok(day.every(t => reachMin(t) >= 30), 'a full day gets out of town: its main place is well away from home');
const by = Object.fromEntries(day.map(t => [t.profile, t]));
if (by.easy && by.hits) assert.ok(by.easy.drive <= by.hits.drive, 'the easy trip drives no more than greatest hits');
if (by.gems) assert.ok(by.gems.stops.some(s => s.place.gemLabel === 'hidden'), 'hidden gems picks hidden places');
// A kinds filter is respected, and a visited place is never offered.
const only = buildTrips(home, places, LENGTHS.day, { idx, kinds: new Set(['water']) });
assert.ok(only.every(t => t.stops.every(s => s.place.primary === 'water')));
const doneAll = Object.fromEntries(places.map(p => [p.id, true]));
assert.equal(buildTrips(home, places, LENGTHS.day, { idx, done: doneAll }).length, 0);

// Multi-day: a weekend has two days, every stop is in exactly one day, and the whole trip fits its budget.
const wk = buildTrips(home, places, LENGTHS.wkd, { idx });
assert.ok(wk.length >= 1, 'a weekend trip exists');
for (const t of wk) {
  assert.equal(t.days.length, 2); assert.equal(t.nights, 1);
  assert.deepEqual(t.days.flatMap(d => d.stops.map(s => s.id)), t.stops.map(s => s.id), 'days keep the order and lose nothing');
  assert.ok(t.days.every(d => d.stops.length >= 1), 'each day has a stop');
  assert.ok(t.total <= LENGTHS.wkd.total);
}
// One way: it ends where it ends, so it costs less than the same stops as a loop, and is flagged.
const ow = buildTrips(home, places, LENGTHS.day, { idx, oneWay: true });
assert.ok(ow.length >= 1 && ow.every(t => t.oneWay && !t.loop));
for (const t of ow) {
  const route = t.stops.map(s => ({ p: s.place, stay: s.stay }));
  assert.equal(routeCost(home, route, false).total, t.total);
  assert.ok(routeCost(home, route, false).total < routeCost(home, route, true).total);
}
// Opening hours: a place known to be closed on a Sunday at 11 is left out; unreadable or missing hours count as open.
const sunday = new Date('2026-12-20T11:00:00');
const closed = mk(offset(home, 50, 20), 'Weekday Museum', 'history', { sitelinks: 200, landmark: 'x', openingHours: 'Mo-Fr 09:00-17:00' });
const withClosed = [...places, closed];
const idx2 = buildIndex(withClosed);
const onSunday = buildTrips(home, withClosed, LENGTHS.day, { idx: idx2, when: sunday });
assert.ok(!onSunday.some(t => t.stops.some(s => s.id === closed.id)), 'closed places are not offered');

// Taste: with no taste there is no "Picked for you"; with enough, there is, and it leans towards the liked kind.
import { taste } from '../js/smart.js';
assert.ok(!buildTrips(home, places, LENGTHS.day, { idx }).some(t => t.profile === 'you'));
assert.ok(!buildTrips(home, places, LENGTHS.day, { idx, taste: taste({}, {}) }).some(t => t.profile === 'you'), 'no taste, no profile');
const liked = places.filter(p => p.primary === 'water').slice(0, 3), tst = taste(Object.fromEntries(liked.map(p => [p.id, { place: p }])), {});
assert.ok(tst.ready);
const mine = buildTrips(home, places, LENGTHS.day, { idx, taste: tst }), you = mine.find(t => t.profile === 'you');
assert.ok(you, 'a taste profile appears once there is taste');
const share = t => t.stops.filter(s => s.place.primary === 'water').length / t.stops.length;
const base = buildTrips(home, places, LENGTHS.day, { idx }).find(t => t.profile === 'hits');
assert.ok(share(you) >= share(base), 'it leans towards water, the kind that was saved');
// "Not for me" places never come back.
const hide = Object.fromEntries(places.slice(0, 6).map(p => [p.id, true]));
assert.ok(!buildTrips(home, places, LENGTHS.day, { idx, skipped: hide }).some(t => t.stops.some(s => hide[s.id])));
// A closed place is also kept out as a SIDE stop, not only as an anchor.
const closedAll = places.map(p => ({ ...p, openingHours: 'Mo-Fr 09:00-17:00' }));
assert.equal(buildTrips(home, closedAll, LENGTHS.day, { idx: buildIndex(closedAll), when: sunday }).length, 0, 'everything closed on Sunday, so nothing is offered');
console.log('auto-trips: ok');
