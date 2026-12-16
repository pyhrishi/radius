import test from 'node:test';
import assert from 'node:assert/strict';
import { tileXY, bboxAround, bboxOf, zoomsFor, tilesFor, makePack, exclusiveUrls, fmtBytes } from '../js/offline.js';
import { tripLink, parseTripLink } from '../js/tripshare.js';
import { etaMins, liveState } from '../js/live.js';

test('tile maths: Bengaluru at zoom 12 lands on the known tile', () => {
  assert.deepEqual(tileXY(12.9716, 77.5946, 12), { x: 2930, y: 1899 });
});
test('a pack stays under the tile cap by dropping the deepest zoom', () => {
  const b = bboxAround(12.97, 77.59, 30);
  const z = zoomsFor(b, [10, 12, 13, 14, 15], 150);
  assert.ok(tilesFor(b, z).length <= 150); assert.ok(z.length >= 1 && z[0] === 10);
  assert.ok(makePack({ id: 'x', kind: 'place', name: 'x', points: [{ lat: 12.97, lng: 77.59 }] }).tiles <= 220);
});
test('removing a pack keeps tiles another pack still needs', () => {
  const a = makePack({ id: 'a', kind: 'place', name: 'a', points: [{ lat: 12.97, lng: 77.59 }] });
  const b = makePack({ id: 'b', kind: 'place', name: 'b', points: [{ lat: 12.98, lng: 77.6 }] });
  const only = exclusiveUrls(a, [b]), all = tilesFor(a.bbox, a.zooms);
  assert.ok(only.length < all.length); assert.equal(exclusiveUrls(a, []).length, all.length + a.photos.length);
  assert.match(fmtBytes(5e6), /MB/);
});
test('trip link round-trips and rejects junk', () => {
  const trip = { from: { lat: 12.9716, lng: 77.5946, label: 'Bengaluru' }, date: '2026-12-19', leave: 450, back: 1080,
    days: [[{ name: 'Nandi Hills', lat: 13.37, lng: 77.68, primary: 'hills', stay: 120, wikidata: 'Q1', t: 540 }, { name: 'Bhoga Nandeeshwara Temple', lat: 13.35, lng: 77.7, primary: 'spiritual', stay: 60 }]] };
  const back = parseTripLink(new URL(tripLink(trip, 'https://x/')).hash);
  assert.equal(back.days[0].length, 2); assert.equal(back.days[0][0].name, 'Nandi Hills'); assert.equal(back.from.label, 'Bengaluru'); assert.equal(back.date, '2026-12-19'); assert.equal(back.leave, 450);
  assert.equal(parseTripLink('#t=!!!'), null); assert.equal(parseTripLink('#p=abc'), null);
  const evil = '#t=' + Buffer.from(JSON.stringify([1, 0, 0, '', '', [[['<img>', 999, 0, 'x', 60]]], 0, 0])).toString('base64url');
  assert.equal(parseTripLink(evil), null);
});
test('live: eta blends current speed; arriving flips the phase; delays are named', () => {
  assert.ok(etaMins(10, 80) < etaMins(10, null) + 1);
  const plan = { stops: [{ id: 'a', name: 'A', lat: 13.0, lng: 77.6, arrive: 540, stay: 60 }, { id: 'b', name: 'B', lat: 13.1, lng: 77.7, arrive: 660, stay: 60 }], home: { lat: 12.97, lng: 77.59 }, homeBy: 900 };
  const far = liveState(plan, { idx: 0, arrivedAt: null, skipped: [] }, { lat: 12.9, lng: 77.5, speed: 12 }, 520);
  assert.equal(far.phase, 'driving'); assert.ok(far.etaMin > 0);
  const there = liveState(plan, { idx: 0, arrivedAt: null, skipped: [] }, { lat: 13.0, lng: 77.6001, speed: 0 }, 560);
  assert.equal(there.phase, 'there'); assert.equal(there.behind, 20); assert.equal(there.leaveBy, 620);
  const late = liveState(plan, { idx: 0, arrivedAt: 840, skipped: [] }, { lat: 13.0, lng: 77.6, speed: 0 }, 850);
  assert.ok(late.homeBehind > 25); assert.match(late.tip, /Skipping B/);
  const done = liveState(plan, { idx: 2, arrivedAt: null, skipped: [] }, { lat: 13.1, lng: 77.7, speed: 40 }, 800);
  assert.equal(done.phase, 'headhome');
  const skip = liveState(plan, { idx: 0, arrivedAt: null, skipped: ['a'] }, { lat: 13.0, lng: 77.6, speed: 40 }, 540);
  assert.equal(skip.next.id, 'b');
});
