// Opening hours as people really write them on OpenStreetMap, checked at moments where getting it wrong would send someone to a shut gate.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openNow, parseHours, dayHours, hoursOn, setHoursWorld } from '../js/hours.js';
import { sunMinutes, roughOffset } from '../js/sun.js';
import { zoneOffset } from '../js/weather.js';
import { placeIntel } from '../js/placeintel.js';
import { buildTrips, LENGTHS } from '../js/autotrip.js';

const at = (d, h, m = 0) => new Date(`${d}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`);
const BLR = { lat: 12.97, lng: 77.59 }, AGRA = { lat: 27.175, lng: 78.042 }, PARIS = { lat: 48.86, lng: 2.35 };
const open = (t, d, h, m, p = BLR) => openNow(t, at(d, h, m), p).open;

test('sunrise to sunset follows the real sun, at the place', () => {
  const s = sunMinutes(12.97, 77.59, '2026-12-30', 330); assert.ok(Math.abs(s.sunrise - 401) <= 3 && Math.abs(s.sunset - 1083) <= 3);   // 6:41 am and 6:03 pm
  assert.equal(open('sunrise-sunset', '2026-12-30', 6, 20), false); assert.equal(open('sunrise-sunset', '2026-12-30', 7), true); assert.equal(open('sunrise-sunset', '2026-12-30', 18, 30), false);
  assert.equal(open('sunrise-sunset', '2027-06-21', 19, 0, AGRA), true); assert.equal(open('sunrise-sunset', '2026-12-30', 19, 0, AGRA), false);
  assert.equal(open('(sunrise+01:00)-(sunset-00:30)', '2026-12-30', 7, 20), false); assert.equal(open('(sunrise+01:00)-(sunset-00:30)', '2026-12-30', 8), true);
  assert.equal(open('08:00-dusk', '2026-12-30', 18, 15), true); assert.equal(open('08:00-dusk', '2026-12-30', 18, 45), false);
  assert.match(hoursOn('Mo-Su sunrise-sunset', at('2026-12-30', 12), BLR).text, /^6:4\d am to 6:0\d pm$/);
  assert.equal(roughOffset(12.97, 77.59), 330); assert.equal(zoneOffset('Europe/Paris', '2027-07-14'), 120); assert.equal(zoneOffset('Europe/Paris', '2027-01-14'), 60); assert.equal(zoneOffset('No/Where', '2027-01-14'), null);
});
test('seasons, dates and "last Sunday of March"', () => {
  const t = 'Apr-Sep 09:00-19:00; Oct-Mar 09:00-17:00; Dec 25 off';
  assert.equal(open(t, '2027-07-01', 18), true); assert.equal(open(t, '2027-01-05', 18), false); assert.equal(open(t, '2027-12-25', 12), false); assert.equal(open(t, '2027-12-26', 12), true);
  const w = 'Nov 16-Feb 28 08:00-17:00; Mar 01-Mar Su[-1] 08:00-18:00; Mar Su[-1]-Nov 15 08:00-20:00';
  assert.equal(open(w, '2027-01-10', 17, 30), false); assert.equal(open(w, '2027-03-10', 17, 30), true); assert.equal(open(w, '2027-03-10', 19), false); assert.equal(open(w, '2027-03-29', 19), true);
  assert.equal(open('Jan: 08:00-18:00; Feb: 08:00-19:00', '2027-02-02', 18, 30), true); assert.equal(open('Jan 01-15 off; Mo-Su 10:00-18:00', '2027-01-20', 12), true);
  assert.equal(open('Su[1] 10:00-12:00', '2027-01-03', 11), true); assert.equal(open('Su[1] 10:00-12:00', '2027-01-10', 11), false); assert.equal(open('Th[-1] 10:30-20:00', '2027-01-28', 19), true);
  assert.equal(open('Mo-Su 10:00-18:00; easter off', '2027-03-28', 12), false); assert.equal(open('week 1-13 10:00-16:00; week 14-53 10:00-18:00', '2027-06-01', 17), true);
});
test('loose English, as typed around Pune and Mumbai', () => {
  for (const [t, h, v] of [['6 AM to 6 PM', 17, true], ['6 AM to 6 PM', 19, false], ['7:30am TO 9:30pm', 20, true], ['Mo-Fr 7-9pm', 20, true], ['Mo-Fr 7-9pm', 8, false], ['Mon-Sat 8:00 am - 7:00 pm', 18, true], ['mo-su 06:30-20:00', 19, true], ['Sunrise - Sunset', 12, true], ['Tue-Sun 10 Am - 5 pm', 12, true], ['9 am to 7 pm IST', 18, true], ['4pm-8pm', 17, true], ['05:00-12:00 and 16:00-20:30', 14, false], ['Mo-Su 06:00-10:00 16:00-20:00', 17, true], ['All hours', 3, true], ['Mo-Fr:6:00-11:00', 7, true]]) assert.equal(open(t, '2027-01-05', h, 30), v, `${t} at ${h}:30`);
  assert.equal(open('mo-sun 5am-10pm', '2027-01-03', 21, 30), true); assert.equal(open('10.15-16.15', '2027-01-05', 16, 0), true);
});
test('later rules replace, commas add, closures cut, and a night runs past midnight', () => {
  assert.equal(open('Mo-Su 05:00-10:00, Mo-Su 18:00-20:00', '2027-01-05', 19), true); assert.equal(open('Mo-Su 09:00-18:00; Tu off', '2027-01-05', 12), false);
  assert.equal(open('08:00-20:00; Sa,Su 08:00-09:00 off', '2027-01-09', 8, 30), false); assert.equal(open('08:00-20:00; Sa,Su 08:00-09:00 off', '2027-01-09', 10), true);
  assert.equal(open('open; sunset-sunrise off', '2027-01-05', 0, 20), false); assert.equal(open('open; sunset-sunrise off', '2027-01-05', 12), true);
  assert.equal(open('Fr 22:00-02:00', '2027-01-09', 1), true); assert.equal(open('Fr 22:00-02:00', '2027-01-08', 1), false);
  assert.equal(open('Mo-Su sunrise-sunset; sunset-21:00', '2027-01-05', 12), true); assert.equal(open('Mo-Su 00:00-00:00', '2027-01-05', 23), true);
  assert.deepEqual(dayHours('08:00-17:45, 17:45-19:00', at('2027-01-05', 12)).ranges.map(r => r.slice(0, 2)), [[480, 1140]]);
  assert.equal(open('08:00+', '2027-01-05', 7), false); assert.equal(open('08:00+', '2027-01-05', 10), true); assert.equal(open('08:00+', '2027-01-05', 23), null);
});
test('a holiday may shut a place: said as a may be, never as a fact', () => {
  setHoursWorld({ holiday: (p, d) => (d === '2027-03-23' ? { name: 'Holi' } : null) });
  assert.deepEqual(openNow('Tu-Su 10:00-18:00; PH closed', at('2027-03-23', 12), BLR), { open: null, label: 'May be closed for Holi' });
  assert.equal(open('Tu-Su 10:00-18:00; PH closed', '2027-03-24', 12), true); assert.equal(open('Mo-Fr 11:00-20:00; Sa,Su,PH 11:00-20:30', '2027-03-23', 20, 15), true);
  assert.equal(hoursOn('Mo-Su 09:00-18:00; PH off', at('2027-03-23', 12), BLR).text, 'May be closed for Holi');
  setHoursWorld({ holiday: null });
});
test('what is not hours says nothing', () => {
  for (const t of ['', null, 'Radhe Park', 'some weird text', '"by appointment"', 'Mo-Fr 09:00-17:00 "by appointment"', '2hrs', 'Apr', 'Su', 'summer 10.15 - 16.15 winter 10.15 - 15.45', '06:00-99:99']) assert.equal(openNow(t, at('2027-01-03', 12), BLR).open, null, String(t));
  assert.equal(parseHours('Radhe Park'), null);
});
const mk = o => ({ id: 'p1', name: 'Taj Mahal', ...AGRA, primary: 'history', cats: ['history'], crowKm: 5, driveMins: 20, trust: 'verified', sitelinks: 188, ...o });
test('53: with no hours listed, the quiet time of a monument is in daylight', () => {
  const quiet = o => placeIntel(mk(o), { origin: AGRA, places: [], date: '2026-12-31', month: 11, done: {}, sunrise: 428, sunset: 1056 }).cards.find(c => c.id === 'crowd');
  const q = quiet({}); assert.ok(q.quiet.to <= 18, `quiet until ${q.quiet.to}`); assert.ok(!/7 pm|8 pm|9 pm/.test(q.sub), q.sub); assert.ok(q.bars.filter(b => b.h >= 18).every(b => b.v === 0));
  const w = quiet({ openingHours: 'Mo-Su 06:00-18:30' }); assert.ok(w.quiet.to <= 19);
  assert.ok(placeIntel(mk({ primary: 'crafts' }), { origin: AGRA, places: [], date: '2026-12-31', month: 11, done: {}, sunrise: 428, sunset: 1056 }).cards.find(c => c.id === 'crowd').bars.some(b => b.h >= 18 && b.v > 0));   // indoors may well be open in the evening
});
test('a trip keeps places that open later in the day and drops the ones shut all day', () => {
  let n = 0; const P = (dLat, primary, openingHours) => ({ id: 'q' + n++, name: 'P' + n, lat: 12.97 + dLat, lng: 77.59, primary, cats: [primary], trust: 'verified', sitelinks: 20, openingHours });
  const ps = [P(0.3, 'history', 'Mo off; Tu-Su 09:00-17:00'), P(0.31, 'spiritual', 'Mo-Su 16:00-21:00'), P(0.32, 'water'), P(0.33, 'history'), P(0.34, 'crafts')];
  const ids = buildTrips(BLR, ps, LENGTHS.day, { when: at('2027-01-04', 11), sunrise: 400, sunset: 1085 }).flatMap(t => t.stops.map(s => s.id)); assert.ok(!ids.includes('q0'), 'Monday: shut all day');
});
