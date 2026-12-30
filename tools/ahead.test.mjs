import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { longWeekends, usually, daysBetween } from '../js/ahead.js';
import { loadHolidays, holidayOn } from '../js/holidays.js';
const disk = async p => ({ ok: true, status: 200, json: async () => JSON.parse(readFileSync(new URL('../' + p, import.meta.url), 'utf8')) });
test('65: the long weekends ahead, with the day of leave they need', async () => {
  for (const c of ['in', 'fr']) await loadHolidays(c, disk);
  const ka = longWeekends('2026-12-30', d => holidayOn(d, 'in', ['ka'])); assert.equal(ka.length, 5);
  assert.deepEqual(ka[2], { name: 'Republic Day', from: '2027-01-23', to: '2027-01-26', days: 4, leave: '2027-01-25' });
  assert.deepEqual(ka[0], { name: "New Year's Day", from: '2027-01-01', to: '2027-01-03', days: 3, leave: null });   // New Year's Eve is not a day off
  assert.ok(longWeekends('2026-12-30', d => holidayOn(d, 'in', ['mh'])).some(w => w.name === 'Shivaji Jayanti'));
  assert.equal(longWeekends('2027-09-20', d => holidayOn(d, 'in'))[0].name, 'Dussehra');
  assert.equal(longWeekends('2027-05-01', d => holidayOn(d, 'fr'))[0].name, 'Ascension Day');
  for (const w of ka) { assert.equal(daysBetween(w.from, w.to) + 1, w.days); assert.ok(w.days >= (w.leave ? 4 : 3)); }
  assert.deepEqual(longWeekends('2027-01-01', () => null), []);
});
test('what the weather is usually like stands in for a forecast that does not exist yet', () => {
  const c = { rain: [2, 6, 12, 45, 110, 85, 105, 130, 190, 180, 60, 15], tmax: [27.6, 30, 33, 34, 33, 30, 28, 28, 28, 28, 27, 26] };
  assert.equal(usually(c, '2027-01-26'), 'Too early for a forecast. January is usually dry, around 28° by day.'); assert.match(usually(c, '2027-09-04'), /September is usually rainy/); assert.match(usually(null, '2027-01-26'), /about 10 days before/);
});
