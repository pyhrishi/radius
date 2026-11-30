import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeCandidates, samePlace, tokens } from './merge.js';

const candidate = (overrides = {}) => ({
  src: 'wikidata', srcId: 'Q123', name: 'Example Waterfall',
  lat: 12.97, lng: 77.59, types: ['wd:Q34038'], wikidata: 'Q123',
  ...overrides,
});

test('normalises names into distinctive tokens', () => {
  assert.deepEqual([...tokens('The Sri Example Waterfall')].sort(), ['example']);
});

test('shared Wikidata identity wins even when source coordinates differ', () => {
  assert.equal(samePlace(candidate(), candidate({ lat: 13.1, lng: 77.7 })), true);
});

test('different named places are not merged just because they are nearby', () => {
  assert.equal(samePlace(candidate(), candidate({ wikidata: 'Q999', name: 'Different Fort', lat: 12.98, lng: 77.59 })), false);
});

test('merges cross-source records and retains source references', () => {
  const merged = mergeCandidates([
    candidate(),
    candidate({ src: 'osm', srcId: 'node/42', name: 'Example Waterfall', wikidata: 'Q123', lat: 12.9701, lng: 77.5901 }),
  ]);
  assert.equal(merged.length, 1);
  assert.deepEqual(merged[0].sources.sort(), ['osm', 'wikidata']);
  assert.equal(merged[0].refs.length, 2);
  assert.equal(merged[0].wikidata, 'Q123');
});

test('ignores candidates without usable names or coordinates', () => {
  const merged = mergeCandidates([candidate({ name: '' }), candidate({ lat: null }), candidate()]);
  assert.equal(merged.length, 1);
});
