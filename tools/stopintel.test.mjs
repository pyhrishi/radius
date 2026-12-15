import test from 'node:test'; import assert from 'node:assert/strict';
import { stopIntel, detourOf, addVerdict } from '../js/stopintel.js';
const wx = { hours: Array.from({ length: 24 }, (_, h) => ({ h, rp: h >= 14 && h <= 17 ? 80 : 5 })) };
test('closed on arrival is a warning and comes first', () => {
  const c = stopIntel({ primary: 'history', openingHours: 'Mo-Su 10:00-17:00' }, { arrive: 8 * 60, date: '2026-12-16', sunset: 1100 });
  assert.equal(c[0].tone, 'warn'); assert.match(c[0].text, /Closed when you arrive/);
});
test('open on arrival is good', () => {
  const c = stopIntel({ primary: 'history', openingHours: 'Mo-Su 08:00-17:00' }, { arrive: 9 * 60, date: '2026-12-16' });
  assert.ok(c.some(x => x.k === 'hours' && x.tone === 'good'));
});
test('rain while there is flagged, dry is silent', () => {
  assert.ok(stopIntel({ primary: 'water' }, { arrive: 15 * 60, stay: 60, wx }).some(x => x.k === 'rain' && /80%/.test(x.text)));
  assert.ok(!stopIntel({ primary: 'water' }, { arrive: 9 * 60, stay: 60, wx }).some(x => x.k === 'rain'));
});
test('hills at midday get a best-time tip; at sunrise they are good', () => {
  assert.ok(stopIntel({ primary: 'hills' }, { arrive: 12 * 60, sunrise: 360 }).some(x => x.k === 'time' && x.tone === 'info' && /Sunrise/.test(x.text)));
  assert.ok(stopIntel({ primary: 'hills' }, { arrive: 360, sunrise: 360 }).some(x => x.k === 'time' && x.tone === 'good'));
});
test('after dark and season and detour', () => {
  const c = stopIntel({ primary: 'water', fits: { 5: 0.1 } }, { arrive: 17 * 60 + 30, stay: 60, sunset: 18 * 60, month: 5, detour: 95 });
  assert.ok(c.some(x => x.k === 'dark')); assert.ok(c.some(x => x.k === 'season' && x.tone === 'warn')); assert.ok(c.length <= 4);
  assert.ok(stopIntel({ primary: 'water' }, { arrive: 9 * 60, detour: 25 }).some(x => x.k === 'detour' && /25 min of driving/.test(x.text)));
});
test('detour of a middle stop', () => {
  const legs = { 'O-A': 30, 'A-B': 20, 'B-O': 40, 'A-O': 30, 'O-B': 40, 'B-A': 20 };
  const lm = (x, y) => legs[`${x.n}-${y.n}`] ?? 0, O = { n: 'O' }, A = { n: 'A' }, B = { n: 'B' };
  assert.equal(detourOf([A, B], 1, O, lm), 20 + 40 - 30);
});
test('add verdict', () => {
  assert.equal(addVerdict({ delta: 30 }, { endNow: 15 * 60, sunset: 1100 }).fits, true);
  assert.equal(addVerdict({ delta: 200 }, { endNow: 16 * 60, sunset: 1100 }).fits, false);
});
