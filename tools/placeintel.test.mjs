import test from 'node:test'; import assert from 'node:assert/strict';
import { placeIntel, planFor, verdictFor, festivalFor, hoursOn, profileOf } from '../js/placeintel.js';

const origin = { lat: 12.97, lng: 77.59 };
const mk = (o = {}) => ({ id: 'p' + Math.random(), name: 'Test', lat: 13.4, lng: 77.8, primary: 'spiritual', cats: ['spiritual'], crowKm: 62, driveMins: 80, trust: 'verified', sitelinks: 20, ...o });
const hours = (rain = 5) => Array.from({ length: 24 }, (_, h) => ({ h, t: 20 + Math.min(12, Math.max(0, h - 6)), rp: typeof rain === 'function' ? rain(h) : rain }));
const day = (o = {}) => ({ date: '2026-12-19', sunrise: '06:20', sunset: '18:00', code: 1, tmax: 31, rp: 10, hours: hours(), ...o });
const base = (o = {}) => ({ origin, places: [], date: '2026-12-19', dayLabel: 'Saturday', month: 11, people: 2, done: {}, india: true, ...o });

test('plan: leave is arrive minus drive minus a buffer, in 5 minute steps', () => {
  const pl = planFor(mk({ primary: 'spiritual' }), base({ sunrise: 380, sunset: 1080 }));
  assert.equal(pl.arrive % 5, 0); assert.equal(pl.leave % 5, 0);
  assert.ok(pl.arrive - pl.leave >= 80 && pl.arrive - pl.leave <= 95);
  assert.ok(pl.back > pl.arrive);
});
test('plan: nobody is told to leave before 4:30, and opening hours move arrival', () => {
  const far = planFor(mk({ primary: 'hills', driveMins: 200 }), base({ sunrise: 360, sunset: 1080 }));
  assert.ok(far.leave >= 270 || !far.inWindow);
  const open = planFor(mk({ primary: 'history', openingHours: 'Mo-Su 09:30-17:30', driveMins: 60 }), base({ sunrise: 360, sunset: 1080, date: '2026-12-19' }));
  assert.ok(open.arrive >= 9 * 60 + 30);
});
test('plan: night sky arrives after dark; far places have no plan', () => {
  assert.ok(planFor(mk({ primary: 'night-sky' }), base({ sunrise: 360, sunset: 1080 })).arrive >= 1080);
  assert.equal(planFor(mk({ far: true }), base()), null);
});
test('verdict: dry day in season is good; rain makes it not ideal and suggests a better day', () => {
  const p = mk({ primary: 'water', fits: Array(12).fill(0.9), isFall: true });
  const dry = verdictFor(p, base({ wx: day() }), planFor(p, base({ wx: day(), sunrise: 380, sunset: 1080 })));
  assert.equal(dry.level, 'good'); assert.match(dry.headline, /Good for Saturday/);
  const wet = day({ hours: hours(85), rp: 85 }), sun = day({ date: '2026-12-20' });
  const bad = verdictFor(p, base({ wx: wet, days: [wet, sun], sunrise: 380, sunset: 1080 }), planFor(p, base({ wx: wet, sunrise: 380, sunset: 1080 })));
  assert.equal(bad.level, 'poor'); assert.equal(bad.better?.date, '2026-12-20');
});
test('verdict: closed on arrival is poor; no signals still says something honest', () => {
  const p = mk({ primary: 'history', openingHours: 'Mo-Fr 09:00-17:00' });
  const v = verdictFor(p, base({ date: '2026-12-19' }), planFor(p, base({ sunrise: 380, sunset: 1080 })));
  assert.equal(v.level, 'poor');
  const bare = verdictFor(mk({ primary: 'farms' }), base({ date: '2026-12-19' }), null);
  assert.equal(bare.level, 'good'); assert.match(bare.headline, /Worth the trip/);
});
test('hours: day lookup, off days and 24/7', () => {
  assert.equal(hoursOn('Mo-Fr 09:00-17:00', new Date('2026-12-19T12:00:00')).state, 'closed');
  assert.match(hoursOn('Mo-Su 06:00-20:00', new Date('2026-12-19T12:00:00')).text, /6 am to 8 pm/);
  assert.equal(hoursOn('24/7', new Date('2026-12-19T12:00:00')).text, 'Open all day');
  assert.equal(hoursOn('some weird text', new Date()).state, 'unknown');
});
test('festival: fixed holidays, long weekends and the eve', () => {
  assert.equal(festivalFor('2027-01-26')?.kind, 'holiday');
  assert.equal(festivalFor('2026-12-26')?.kind, 'long');     // Saturday after Christmas
  assert.equal(festivalFor('2026-12-24')?.kind, 'holiday');
  assert.equal(festivalFor('2026-12-16'), null);
  assert.equal(festivalFor('2026-10-31', { origin })?.kind, 'eve'); assert.equal(festivalFor('2026-10-31', {}), null); // Rajyotsava only in Karnataka
});
test('categories: spiritual has no season or dry card; hills have effort, bring and no entry card', () => {
  const t = placeIntel(mk({ primary: 'spiritual', fits: Array(12).fill(0.8) }), base({ wx: day() }));
  assert.ok(!t.cards.some(c => c.id === 'season' || c.id === 'dry'));
  const h = placeIntel(mk({ primary: 'hills', name: 'Skandagiri trek', fits: Array(12).fill(0.8) }), base({ wx: day() }));
  const ids = h.cards.map(c => c.id);
  assert.ok(ids.includes('effort') && ids.includes('bring') && ids.includes('dry') && !ids.includes('access'));
  assert.equal(h.cards.find(c => c.id === 'effort').level, 3);
});
test('rank: only with a real pool, ordered by notability', () => {
  const pool = Array.from({ length: 12 }, (_, i) => mk({ id: 'q' + i, primary: 'history', sitelinks: i * 3, crowKm: 40 }));
  const star = pool[11];
  const r = placeIntel(star, base({ places: pool })).cards.find(c => c.id === 'rank');
  assert.equal(r.rank, 1); assert.equal(r.total, 12);
  assert.ok(!placeIntel(mk({ primary: 'history' }), base({ places: pool.slice(0, 3) })).cards.some(c => c.id === 'rank'));
});
test('cost: split by people, hidden outside India', () => {
  const p = mk({ primary: 'water', fee: 'no' });
  const two = placeIntel(p, base({ people: 2 })).cards.find(c => c.id === 'cost'), four = placeIntel(p, base({ people: 4 })).cards.find(c => c.id === 'cost');
  assert.ok(four.each < two.each); assert.equal(two.entry, 'free');
  assert.ok(!placeIntel(p, base({ india: false })).cards.some(c => c.id === 'cost'));
});
test('backup: indoors when the place is outdoors; urgent on a wet day', () => {
  const p = mk({ primary: 'water', lat: 13.4, lng: 77.8 });
  const near = [mk({ id: 'a', primary: 'history', lat: 13.45, lng: 77.8, sitelinks: 30 }), mk({ id: 'b', primary: 'water', lat: 13.41, lng: 77.8 })];
  const wet = day({ hours: hours(90), rp: 90 });
  const b = placeIntel(p, base({ places: near, wx: wet, sunrise: 380, sunset: 1080 })).cards.find(c => c.id === 'backup');
  assert.equal(b.p.id, 'a'); assert.ok(b.urgent);
});
test('drive and novelty', () => {
  const p = mk({ primary: 'hills', driveMins: 170, crowKm: 160, lat: 13.5, lng: 77.9 });
  const mid = mk({ id: 'm', lat: 13.24, lng: 77.75, name: 'Halfway Lake' });
  const d = placeIntel(p, base({ places: [mid] })).cards.find(c => c.id === 'drive');
  assert.equal(d.halfway.id, 'm'); assert.ok(d.long);
  const seen = { x: { place: { primary: 'hills', name: 'Nandi', lat: 13.37, lng: 77.68 }, at: 1 } };
  const n = placeIntel(p, base({ done: seen })).cards.find(c => c.id === 'novelty');
  assert.match(n.title, /1 hill/); assert.equal(placeIntel(mk({ primary: 'water' }), base({ done: seen })).cards.find(c => c.id === 'novelty').tone, 'new');
});
test('every category produces cards without throwing', () => {
  for (const k of ['hills', 'water', 'wildlife', 'history', 'spiritual', 'crafts', 'farms', 'adventure', 'night-sky', 'drives', 'unknown']) {
    const r = placeIntel(mk({ primary: k, fits: Array(12).fill(0.6), best: [11, 12, 1] }), base({ wx: day(), days: [day()], places: [mk({ id: 'z', primary: 'history', lat: 13.41 })] }));
    assert.ok(r.cards.length >= 3, k); assert.ok(profileOf({ primary: k }));
  }
});
