import test from 'node:test';
import assert from 'node:assert/strict';
import { goNow, weekendShape, pickTripFor, savedAlerts, seasonCalendar, peakMonth } from '../js/ideas.js';

const P = (id, o = {}) => ({ id, name: id, primary: 'water', cats: ['water'], driveMins: 40, crowKm: 30, trust: 'verified', best: [10, 11, 12, 1], sitelinks: 10, ...o });
const clear = { code: 0, tmax: 28, rainProb: 5, rainMm: 0, sunrise: '06:20', sunset: '18:00' };
const at = (h, m = 0) => { const d = new Date(2026, 11, 16, h, m); return d; };

test('go now: fits there and back, leaves in the next minutes', () => {
  const r = goNow({ places: [P('a', { driveMins: 40 }), P('b', { driveMins: 100 })], now: at(10, 2), hours: 3, wxOf: () => clear });
  assert.equal(r.picks.length, 1);                          // b: 200 min round trip does not fit 3 h
  assert.equal(r.picks[0].p.id, 'a');
  assert.equal(r.picks[0].leave, 10 * 60 + 10);              // rounded up to the next 5 minutes, plus a five minute head start
  assert.ok(r.picks[0].back <= r.leave + 180);
});
test('go now: daylight places drop out when you would arrive after sunset', () => {
  const r = goNow({ places: [P('a', { driveMins: 30 })], now: at(17, 0), hours: 3, wxOf: () => clear });
  assert.equal(r.none, true);
});
test('go now: night sky wants the dark, temples do not', () => {
  const ps = [P('n', { primary: 'night-sky', driveMins: 40 }), P('t', { primary: 'spiritual', driveMins: 30 })];
  const r = goNow({ places: ps, now: at(17, 40), hours: 4, wxOf: () => clear });
  assert.ok(r.picks.some(x => x.p.id === 'n'));
  const noon = goNow({ places: ps, now: at(11, 0), hours: 4, wxOf: () => clear });
  assert.ok(!noon.picks.some(x => x.p.id === 'n'));
  assert.ok(noon.picks.some(x => x.p.id === 't'));
});
test('go now: rain rules out outdoor picks and closed places drop out', () => {
  const rain = { ...clear, code: 65, rainMm: 30, rainProb: 90 };
  assert.equal(goNow({ places: [P('a', { primary: 'hills' })], now: at(9), hours: 3, wxOf: () => rain }).none, true);
  const closed = P('c', { primary: 'history', openingHours: 'Mo-Su off' });
  assert.equal(goNow({ places: [closed], now: at(9), hours: 3, wxOf: () => clear }).none, true);
});
test('go now: skips what you have done or said no to, and mixes kinds', () => {
  const ps = [P('a'), P('b'), P('c', { primary: 'history', cats: ['history'] }), P('d', { primary: 'history', cats: ['history'] })];
  const r = goNow({ places: ps, now: at(9), hours: 4, wxOf: () => clear, done: { a: 1 }, skipped: { d: 1 } });
  assert.ok(!r.picks.some(x => ['a', 'd'].includes(x.p.id)));
  assert.equal(new Set(r.picks.map(x => x.p.primary)).size, r.picks.length);
});
test('weekend: rain moves the outdoor plan to the dry day', () => {
  const d = weekendShape([{ label: 'Sat', v: { ok: false, level: 'bad' } }, { label: 'Sun', v: { ok: true, level: 'good' } }]);
  assert.equal(d[0].mode, 'indoor'); assert.equal(d[1].mode, 'outdoor');
});
test('weekend: picks indoor trips for wet days and avoids reusing places', () => {
  const trip = (id, kinds) => ({ id, profile: 'hits', days: [{ stops: kinds.map((k, i) => ({ id: id + i, place: { primary: k } })) }] });
  const trips = [trip('x', ['hills', 'water']), trip('y', ['history', 'spiritual'])];
  assert.equal(pickTripFor(trips, 'indoor').id, 'y');
  assert.equal(pickTripFor(trips, 'outdoor').id, 'x');
  assert.equal(pickTripFor(trips, 'outdoor', new Set(['x0'])).id, 'y');
});
test('saved alerts: clear days for saved places, rare ones first', () => {
  const place = P('lake'), dates = [1, 2, 3, 4, 5, 6, 7].map(i => ({ date: '2026-12-' + String(16 + i), label: 'D' + i, weekend: i === 3 }));
  const wx = (p, d) => (['2026-12-19'].includes(d) ? clear : { ...clear, code: 65, rainMm: 30, rainProb: 90 });
  const r = savedAlerts({ saved: { lake: { place } }, dates, wxOf: wx, now: at(9) });
  assert.equal(r.length, 1); assert.equal(r[0].rare, true); assert.match(r[0].text, /only on D3/);
  assert.equal(savedAlerts({ saved: { lake: { place } }, dates, wxOf: wx, done: { lake: 1 }, now: at(9) }).length, 0);
});
test('season calendar: peak month is the middle of the run, including across the year end', () => {
  assert.equal(peakMonth([9, 10, 11, 0, 1]), 11);
  assert.equal(peakMonth([5, 6, 7]), 6);
  const cal = seasonCalendar([P('a', { best: [6, 7, 8] }), P('b', { best: [1, 2] })], 6);
  assert.equal(cal.months[6].count, 1); assert.equal(cal.months[6].peaks, 1); assert.equal(cal.months[3].count, 0);
});

import { placeClock } from '../js/weather.js';
test('placeClock shows the wall clock at the place, from its UTC offset', () => {
  const fc = { cellOf: () => 'c', tz: new Map([['c', 19800]]) };      // India, UTC+5:30
  const t = placeClock(fc, {}, new Date('2026-12-19T12:00:00Z'));
  assert.equal(t.getHours() * 60 + t.getMinutes(), 17 * 60 + 30);
  const now = new Date(); assert.equal(placeClock(null, {}, now), now);  // no offset yet: the phone's clock
});

test('goNow suggests nothing in the small hours, and only places you would reach by 7 pm', () => {
  const places = [{ id: 'a', name: 'A', primary: 'forts-history', driveMins: 30, lat: 0, lng: 0 }];
  const night = goNow({ places, now: new Date(2026, 11, 20, 0, 40), hours: 3 });
  assert.equal(night.picks.length, 0);
  const day = goNow({ places, now: new Date(2026, 11, 20, 10, 0), hours: 3 });
  assert.equal(day.picks.length, 1);
});

import { todayPlan } from '../js/ideas.js';
test('today: weekend gets a long outing leaving early, weekday an after-work window', () => {
  const ps = [P('near', { driveMins: 30 }), P('far', { driveMins: 150, crowKm: 120 })];
  const sat = todayPlan({ places: ps, now: new Date(2026, 11, 19, 6, 0), wxOf: () => clear });   // Saturday
  assert.equal(sat.none, false); assert.equal(sat.weekend, true);
  assert.equal(sat.pick.leave, 6 * 60 + 45);
  const wed = todayPlan({ places: ps, now: new Date(2026, 11, 16, 9, 0), wxOf: () => clear });  // Wednesday
  assert.equal(wed.weekend, false); assert.equal(wed.pick.leave, 16 * 60);
  assert.equal(wed.pick.p.id, 'near');                       // 150 min each way cannot fit after work
});
test('today: nothing in the evening after dark, and skipped or been places are not offered', () => {
  const ps = [P('a', { driveMins: 30 })];
  assert.equal(todayPlan({ places: ps, now: new Date(2026, 11, 16, 20, 0), wxOf: () => clear }).none, true);
  assert.equal(todayPlan({ places: ps, now: new Date(2026, 11, 19, 6, 0), wxOf: () => clear, skipped: { a: true } }).none, true);
  assert.equal(todayPlan({ places: ps, now: new Date(2026, 11, 19, 6, 0), wxOf: () => clear, done: { a: true } }).none, true);
});
test('today: rain moves the pick away from outdoor places', () => {
  const rain = { ...clear, code: 65, rainMm: 30, rainProb: 90 };
  const r = todayPlan({ places: [P('hill', { primary: 'hills' }), P('fort', { primary: 'history' })], now: new Date(2026, 11, 19, 6, 0), wxOf: () => rain });
  assert.ok(r.none || r.pick.p.id !== 'hill');
});
test('today: worth-leaving-for beats the park next door', () => {
  const ps = [P('park', { primary: 'farms', driveMins: 3, sitelinks: 0 }), P('fort', { primary: 'history', driveMins: 35, sitelinks: 60, landmark: 'its walls' })];
  const r = todayPlan({ places: ps, now: new Date(2026, 11, 16, 9, 0), wxOf: () => clear });
  assert.equal(r.pick.p.id, 'fort');
});
test('today: never the place next door when something else fits, but falls back to it', () => {
  const near = P('next', { driveMins: 3, sitelinks: 90, landmark: 'fame' }), mid = P('mid', { primary: 'history', driveMins: 30, sitelinks: 5 });
  const now = new Date(2026, 11, 16, 9, 0);
  assert.equal(todayPlan({ places: [near, mid], now, wxOf: () => clear }).pick.p.id, 'mid');
  assert.equal(todayPlan({ places: [near], now, wxOf: () => clear }).pick.p.id, 'next');
});
