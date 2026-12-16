import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanEntry, ratingWeight, goalsFor, milestone, yearRecap } from '../js/journal.js';
import { taste } from '../js/smart.js';

const P = (primary, km = 50, name = primary) => ({ id: name, name, primary, cats: [primary], crowKm: km });
const T = (on, p) => ({ place: p, at: Date.parse(on), on });

test('cleanEntry trims, clamps and drops empties', () => {
  assert.equal(cleanEntry({}), null);
  const e = cleanEntry({ line: '  hello   world ' + 'x'.repeat(300), rating: 9, mood: 'bad' });
  assert.equal(e.rating, 5); assert.equal(e.mood, ''); assert.ok(e.line.length <= 200); assert.ok(e.line.startsWith('hello world'));
  assert.equal(cleanEntry({ photo: true }).photo, true);
});
test('ratingWeight orders stars', () => {
  assert.ok(ratingWeight(5) > ratingWeight(3) && ratingWeight(3) > ratingWeight(2) && ratingWeight(1) < 0);
  assert.equal(ratingWeight(undefined), 2);
});
test('goals count trips, month and week streaks', () => {
  const now = new Date('2026-12-16T10:00:00');
  const done = { a: T('2026-10-04', P('hills', 40, 'a')), b: T('2026-11-08', P('hills', 40, 'b')), c: T('2026-12-06', P('lakes', 40, 'c')), d: T('2026-12-13', P('lakes', 40, 'd')) };
  const g = goalsFor(done, now);
  assert.equal(g.monthStreak, 3);
  assert.equal(g.weekStreak, 2);
  assert.equal(g.goals[0].have, 4);
  assert.equal(g.goals.find(x => x.id === 'new').done, true);
});
test('a streak survives until the current step is over', () => {
  const now = new Date('2026-12-16T10:00:00');
  const g = goalsFor({ a: T('2026-10-04', P('x', 1, 'a')), b: T('2026-11-08', P('x', 1, 'b')) }, now);
  assert.equal(g.monthStreak, 2);
});
test('milestone names the first newly reached thing', () => {
  const now = new Date('2026-12-16T10:00:00');
  assert.match(milestone({}, { a: T('2026-12-15', P('x', 1, 'a')) }, now), /first trip|Goal reached/);
  assert.equal(milestone({ a: T('2026-12-02', P('x', 1, 'a')) }, { a: T('2026-12-02', P('x', 1, 'a')), b: T('2026-12-03', P('x', 1, 'b')) }, now), '');
});
test('year recap sums the year', () => {
  const done = { a: T('2026-03-01', P('hills', 100, 'a')), b: T('2026-03-09', P('lakes', 300, 'b')), c: T('2025-03-09', P('lakes', 9, 'c')) };
  const r = yearRecap(done, { a: { rating: 5, line: 'cold and bright', photo: true } }, 2026);
  assert.equal(r.count, 2); assert.equal(r.km, 800); assert.equal(r.farthest.name, 'b'); assert.equal(r.busy, 2);
  assert.equal(r.best.place.name, 'a'); assert.deepEqual(r.photoIds, ['a']); assert.equal(yearRecap(done, {}, 2020), null);
});
test('taste weighs ratings and can forget', () => {
  const done = { a: { place: P('hills', 1, 'a'), at: 100 }, b: { place: P('lakes', 1, 'b'), at: 100 } };
  const t = taste({}, done, {}, { a: 5, b: 1 });
  assert.ok(t.cat.hills > 0 && t.cat.lakes < 0);
  assert.equal(t.kinds.hills, 'loved');
  assert.equal(taste({}, done, {}, { a: 5 }, 200).n, 0);
});
