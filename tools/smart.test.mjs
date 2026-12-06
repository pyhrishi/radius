import { test } from 'node:test';
import assert from 'node:assert/strict';
import { notability, smartScore, diversify, forYou } from '../js/smart.js';

const P = (id, o = {}) => ({ id, name: id, primary: 'hills', lat: 12, lng: 77, sitelinks: 10, trust: 'verified', driveMins: 60, ...o });
const T = { ready: false, cat: {} };

test('notability: more Wikipedia languages is better, on a log scale, capped at 1', () => {
  assert.equal(notability(P('a', { sitelinks: 0 })), 0);
  assert.ok(notability(P('a', { sitelinks: 6 })) > 0.4 && notability(P('a', { sitelinks: 6 })) < 0.55);
  assert.ok(notability(P('a', { sitelinks: 40 })) > 0.85);
  assert.equal(notability(P('a', { sitelinks: 5000 })), 1);
});

test('smartScore: a famous place beats an obscure one, and a nearer one beats a farther one, all else equal', () => {
  assert.ok(smartScore(P('f', { sitelinks: 50 }), T, 0) > smartScore(P('o', { sitelinks: 1 }), T, 0));
  assert.ok(smartScore(P('n', { driveMins: 30 }), T, 0) > smartScore(P('far', { driveMins: 280 }), T, 0));
});

test('diversify: a kind fills at most perKind slots and neighbours are spread out', () => {
  const scored = [];
  for (let i = 0; i < 8; i++) scored.push({ p: P('w' + i, { primary: 'water', lat: 12 + i * 0.5 }), s: 1 - i * 0.01 });
  for (let i = 0; i < 4; i++) scored.push({ p: P('h' + i, { primary: 'history', lat: 20 + i }), s: 0.5 - i * 0.01 });
  const out = diversify(scored, 6, { perKind: 3 });
  assert.equal(out.filter(p => p.primary === 'water').length, 3);
  assert.equal(out.length, 6);
  const close = diversify([{ p: P('a'), s: 1 }, { p: P('b', { lat: 12.01 }), s: 0.95 }, { p: P('c', { primary: 'water', lat: 14 }), s: 0.9 }], 2);
  assert.deepEqual(close.map(p => p.id), ['a', 'c']);   // b is 1 km from a, so c is the better second pick
});

test('diversify: returns fewer than n when the pool runs out, never repeats a place', () => {
  const out = diversify([{ p: P('a'), s: 1 }, { p: P('b', { lat: 13 }), s: 0.9 }], 5);
  assert.deepEqual(out.map(p => p.id), ['a', 'b']);
});

test('forYou: skips done, saved and unconfirmed places', () => {
  const places = [P('a'), P('b', { lat: 13 }), P('c', { lat: 14 }), P('d', { lat: 15, trust: 'unconfirmed' })];
  const out = forYou(places, T, { a: 1 }, { b: 1 }, 0, 10);
  assert.deepEqual(out.map(p => p.id), ['c']);
});

import { taste as _taste, smartScore as _score } from '../js/smart.js';
import { test as _test } from 'node:test';
import _assert from 'node:assert/strict';
_test('a place you have already visited ranks below an unvisited twin', () => {
  const a = { id: 'a', primary: 'hills', sitelinks: 10, trust: 'verified' }, b = { ...a, id: 'b' };
  const t = _taste({}, { a: { place: a } });
  _assert.ok(_score(b, t, 0) > _score(a, t, 0) + 0.4);
});
