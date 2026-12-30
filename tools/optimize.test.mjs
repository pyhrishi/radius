import test from 'node:test'; import assert from 'node:assert/strict';
import { optimizeRoute, routeCost } from '../js/autotrip.js';
const O = { id: 'H', lat: 12.97, lng: 77.59, label: 'Home' };
const pl = (id, dLat, dLng, primary = 'history', extra = {}) => ({ p: { id, name: id, lat: O.lat + dLat, lng: O.lng + dLng, primary, ...extra }, stay: 45 });
const C = { sunrise: 6 * 60 + 20, sunset: 18 * 60, date: '2026-12-16' };
const ids = r => r.map(x => x.p.id);

test('a zig-zag order is straightened out (exact, 6 stops on a line out and back)', () => {
  const route = [pl('a', 0.2, 0), pl('c', 0.6, 0), pl('b', 0.4, 0), pl('e', 1.0, 0), pl('d', 0.8, 0), pl('f', 1.2, 0)];
  const r = optimizeRoute(O, route, C, { loop: true, start: 7 * 60 });
  assert.deepEqual(ids(r.order), ['a', 'b', 'c', 'd', 'e', 'f']); assert.ok(r.changed); assert.ok(r.saved > 0);
  assert.ok(routeCost(O, r.order, true).drive <= routeCost(O, route, true).drive);
});
test('an order that is already the quickest is left alone', () => {
  const route = [pl('a', 0.2, 0), pl('b', 0.4, 0), pl('c', 0.6, 0)];
  const r = optimizeRoute(O, route, C, { start: 7 * 60 + 15 });
  assert.equal(r.changed, false); assert.deepEqual(ids(r.order), ['a', 'b', 'c']);
});
test('a stop that is closed early goes first even if it costs a little driving', () => {
  const route = [pl('x', 0.3, 0.0), pl('y', 0.5, 0.0), pl('museum', 0.35, 0.02, 'history', { openingHours: 'Mo-Su 08:00-09:00' })];
  const r = optimizeRoute(O, route, { ...C, date: '2026-12-16' }, { start: 7 * 60 + 30 });
  assert.equal(ids(r.order)[0], 'museum');
});
test('a sunrise hill is brought forward from the end of the day', () => {
  const route = [pl('t1', 0.30, 0.05, 'spiritual'), pl('t2', 0.32, 0.07, 'history'), pl('t3', 0.34, 0.05, 'crafts'), pl('hill', 0.33, 0.06, 'hills')];
  const r = optimizeRoute(O, route, C, { start: 5 * 60 + 40 });
  assert.equal(ids(r.order)[0], 'hill'); assert.ok(r.changed);
});
test('one way: no return leg is counted', () => {
  const route = [pl('far', 1.0, 0), pl('near', 0.2, 0)];
  const r = optimizeRoute(O, route, C, { loop: false, start: 7 * 60 });
  assert.deepEqual(ids(r.order), ['near', 'far']);
});
test('heuristic path (10 stops) never returns a worse route than it was given, and is fast', () => {
  const route = Array.from({ length: 10 }, (_, i) => pl('s' + i, ((i * 7) % 10) * 0.08, ((i * 3) % 10) * 0.06));
  const t0 = Date.now(), r = optimizeRoute(O, route, C, { start: 7 * 60 });
  assert.ok(Date.now() - t0 < 500, 'took ' + (Date.now() - t0));
  assert.ok(routeCost(O, r.order, true).drive <= routeCost(O, route, true).drive + 1e-6);
  assert.equal(new Set(ids(r.order)).size, 10);
});
test('exact search beats or equals 200 random orders of 7 stops', () => {
  const route = Array.from({ length: 7 }, (_, i) => pl('r' + i, Math.sin(i * 1.7) * 0.4, Math.cos(i * 2.3) * 0.4));
  const r = optimizeRoute(O, route, C, { start: 7 * 60 }), best = routeCost(O, r.order, true).drive;
  for (let k = 0; k < 200; k++) { const sh = [...route].sort(() => Math.random() - 0.5); assert.ok(best <= routeCost(O, sh, true).drive + 8, 'random order shorter than the optimised one'); }
});
test('stars come last, whatever the driving says', () => {
  const route = [pl('sky', 0.55, 0, 'night-sky'), pl('fort', 0.54, -0.05), pl('temple', 0.54, 0.04, 'spiritual')];
  const r = optimizeRoute(O, route, C, { start: 6 * 60 + 30 }); assert.equal(ids(r.order).at(-1), 'sky');
});
