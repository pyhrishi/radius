import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sunTimes, daylightLeft, goldenHour } from '../js/sun.js';

test('Bengaluru in December: sunrise about 6:30 and sunset about 17:55 IST', () => {
  const t = sunTimes(12.97, 77.59, new Date(2026, 11, 6, 12));
  const ist = d => { const m = (d.getUTCHours() * 60 + d.getUTCMinutes() + 330) % 1440; return m; };
  assert.ok(Math.abs(ist(t.sunrise) - (6 * 60 + 30)) <= 6, String(ist(t.sunrise)));
  assert.ok(Math.abs(ist(t.sunset) - (17 * 60 + 55)) <= 6, String(ist(t.sunset)));
});
test('polar night has no sunrise; golden hour is the hour before sunset', () => {
  assert.equal(sunTimes(78, 15, new Date(2026, 11, 6, 12)), null);
  const g = goldenHour(12.97, 77.59, new Date(2026, 11, 6, 12));
  assert.equal(g.evening[1] - g.evening[0], 3600000);
});
test('daylight left is zero after sunset', () => {
  const t = sunTimes(12.97, 77.59, new Date(2026, 11, 6, 12));
  assert.equal(daylightLeft(12.97, 77.59, new Date(t.sunset.getTime() + 600000)), 0);
  assert.ok(daylightLeft(12.97, 77.59, new Date(t.sunrise.getTime() + 3600000)) > 600);
});
