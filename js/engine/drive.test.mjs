import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateMins, driveTimes } from './drive.js';

test('drive estimate is positive and rounded to five-minute increments', () => {
  const mins = estimateMins(100);
  assert.ok(mins > 0);
  assert.equal(mins % 5, 0);
});

test('default routing stays local and clearly labels estimates', async () => {
  const origin = { lat: 12.97, lng: 77.59 };
  const dests = [{ lat: 13.1, lng: 77.7 }, { lat: 13.2, lng: 77.8 }];
  const result = await driveTimes(origin, dests);
  assert.equal(result.length, 2);
  assert.ok(result.every(x => x.method === 'estimate' && x.mins > 0));
});
