import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeLink, parsePlaceLink, icsEvent, fuelCost } from '../js/share.js';
test('a place link round-trips, including non-English names', () => {
  const p = { name: 'ಮೈಸೂರು ಅರಮನೆ', lat: 12.3052, lng: 76.6551, primary: 'history', wikidata: 'Q1234' };
  const back = parsePlaceLink(new URL(placeLink(p)).hash);
  assert.deepEqual(back, p);
});
test('bad or hostile links give nothing', () => {
  for (const h of ['', '#p=', '#p=%%%', '#x=1', '#p=' + encodeURIComponent(btoa('[1,2,3]'))]) assert.equal(parsePlaceLink(h), null);
  assert.equal(parsePlaceLink('#p=' + encodeURIComponent(btoa(JSON.stringify(['a', 200, 0, '', ''])))), null);
});
test('ics: valid shape, escapes commas', () => {
  const ics = icsEvent({ id: 'x', name: 'Hogenakkal, Falls', lat: 12.1, lng: 77.8 }, new Date(Date.UTC(2026, 11, 7, 3)), 5);
  assert.match(ics, /^BEGIN:VCALENDAR/); assert.match(ics, /SUMMARY:Hogenakkal\\, Falls/); assert.match(ics, /DTSTART:20261207T030000Z/); assert.match(ics, /DTEND:20261207T080000Z/);
});
test('fuel cost is a return trip', () => { assert.deepEqual(fuelCost(140), { km: 280, litres: 20, cost: 2000 }); });

// ---- opened from another app at a place
{ const { parseAround } = await import('../js/share.js'); const a = (await import('node:assert')).default;
  a.deepEqual(parseAround('?around=35.36%2C138.73%2CMount%20Fuji%2C%20Japan'), { lat: 35.36, lng: 138.73, name: 'Mount Fuji, Japan' });
  a.equal(parseAround('?around=95,10,x'), null); a.equal(parseAround('?view=map'), null); a.equal(parseAround('?around=1,2').name, 'this place'); console.log('around link ok'); }
