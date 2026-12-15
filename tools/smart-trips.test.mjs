// Run: node tools/smart-trips.test.mjs
import assert from 'node:assert/strict';
import { buildTrips, orderRoute, bestInsertion, routeCost, explain, LENGTHS } from '../js/autotrip.js';
import { buildIndex } from '../js/pockets.js';
import { offset } from '../js/engine/geo.js';

const home = { lat: 12.97, lng: 77.59 };
let n = 0;
const mk = (o, name, primary, extra = {}) => ({ id: 'p' + n++, name, primary, trust: 'verified', sitelinks: 10, ...o, ...extra });
const C = { taste: null, saved: {}, month: 11, date: null, sunrise: 375, sunset: 1090, hasWeather: false };

// ---- time of day: a sunrise hill goes first, a night-sky spot last, whatever order they were found in
const base = offset(home, 60, 0);
const sky = mk(offset(base, 3, 0), 'Dark Sky Meadow', 'night-sky'), temple = mk(offset(base, 4, 90), 'Old Temple', 'spiritual'), hill = mk(offset(base, 2, 180), 'Sunrise Hill', 'hills'), fort = mk(offset(base, 5, 270), 'Hill Fort', 'history');
const route = [sky, temple, hill, fort].map(p => ({ p, stay: 60 }));
const ordered = orderRoute(home, route, C, true, 6 * 60 + 30).map(r => r.p.name);
assert.equal(ordered[0], 'Sunrise Hill', 'the climb is first, for sunrise');
assert.equal(ordered.at(-1), 'Dark Sky Meadow', 'the night sky is last');

// ---- opening hours at ARRIVAL time, not just midday: a place that closes at 10 is reached late, so it is visited first or not at all
const early = mk(offset(base, 1, 45), 'Morning Museum', 'history', { openingHours: 'Mo-Su 08:00-10:30' });
const r2 = orderRoute(home, [temple, hill, early].map(p => ({ p, stay: 60 })), { ...C, date: '2026-12-19' }, true, 6 * 60 + 30).map(r => r.p.name);
assert.equal(r2.indexOf('Morning Museum') <= 1, true, 'the museum that shuts at 10:30 is not left for the late morning');

// ---- cheapest insertion: a new place goes where it costs least, not at the end
const a = mk(offset(home, 30, 0), 'A', 'water'), b = mk(offset(home, 60, 0), 'B', 'water'), mid = mk(offset(home, 45, 0), 'Between', 'history');
const ins = bestInsertion(home, [{ p: a, stay: 60 }, { p: b, stay: 60 }], mid, 60, true);
assert.equal(ins.index, 1, 'it slots between A and B');
const end = routeCost(home, [{ p: a, stay: 60 }, { p: b, stay: 60 }, { p: mid, stay: 60 }]).total - routeCost(home, [{ p: a, stay: 60 }, { p: b, stay: 60 }]).total;
assert.ok(ins.delta < end, 'cheaper than adding it at the end');

// ---- trips explain themselves, from facts
const places = []; const cl = (km, bearing, kinds, extra = {}) => { const c = offset(home, km, bearing); kinds.forEach((k, i) => places.push(mk(offset(c, 2 + i * 2, 70 * i), `${bearing}-${k}-${i}`, k, { fits: Array(12).fill(0.9), inSeason: true, ...extra }))); };
cl(50, 0, ['hills', 'water', 'history', 'spiritual'], { sitelinks: 40 }); cl(70, 120, ['wildlife', 'history', 'water'], { sitelinks: 1, gemLabel: 'hidden' }); cl(40, 200, ['water', 'crafts', 'farms']); cl(55, 300, ['history', 'spiritual', 'hills']);
const idx = buildIndex(places), trips = buildTrips(home, places, LENGTHS.day, { idx, month: 11, when: new Date('2026-12-19T11:00:00') });
assert.ok(trips.length >= 2 && trips.every(t => t.reasons.length >= 1 && t.reasons.length <= 3), 'every trip has one to three reasons');
assert.ok(trips.every(t => t.reasons.every(r => typeof r.text === 'string' && r.text.length > 20)));
assert.ok(trips.some(t => t.reasons.some(r => /within 12 km|in season|best around|lesser-known/.test(r.text))), 'reasons are about the stops');
// a saved list creates its own trip, and it contains the saved places
const saved = Object.fromEntries(places.filter(p => p.name.startsWith('300-')).slice(0, 3).map(p => [p.id, { place: p }]));
const withSaved = buildTrips(home, places, LENGTHS.day, { idx, saved });
const mine = withSaved.find(t => t.profile === 'mine');
assert.ok(mine, 'saved places get their own trip'); assert.ok(mine.stops.filter(s => saved[s.id]).length >= 2);
assert.ok(!buildTrips(home, places, LENGTHS.day, { idx, saved: {} }).some(t => t.profile === 'mine'));

// ---- speed: 3,000 places must plan every length in well under a second even on slow hardware
const big = []; for (let i = 0; i < 3000; i++) { const p = offset(home, 5 + (i * 37) % 295, (i * 53) % 360); big.push(mk(p, 'P' + i, ['hills', 'water', 'history', 'spiritual', 'wildlife', 'crafts'][i % 6], { sitelinks: i % 40, fits: Array(12).fill(0.7) })); }
const t0 = performance.now(); const bidx = buildIndex(big); const t1 = performance.now();
for (const k of ['eve', 'half', 'day', 'wkd', 'd3']) buildTrips(home, big, LENGTHS[k], { idx: bidx, when: new Date('2026-12-19T11:00:00') });
const t2 = performance.now();
console.log(`index ${Math.round(t1 - t0)} ms, five lengths ${Math.round(t2 - t1)} ms`);
assert.ok(t2 - t1 < 600, 'planning all five lengths on 3,000 places stays fast');
console.log('smart trips: ok');
