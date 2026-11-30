import { test } from 'node:test';
import assert from 'node:assert/strict';

import { tokens, samePlace, mergeCandidates } from '../js/engine/merge.js';
import { categorise, gemScores, trust } from '../js/engine/score.js';

const candidate = (overrides = {}) => ({
  src: 'osm',
  srcId: 'node/1',
  name: 'Silver Falls',
  lat: 12.1,
  lng: 77.1,
  types: ['natural=waterfall'],
  ...overrides,
});

test('tokens remove accents, punctuation, brackets and generic place words', () => {
  assert.deepEqual([...tokens('Café Mālā (South)')].sort(), ['cafe', 'mala']);
  assert.deepEqual([...tokens('The Silver Falls')], ['silver']);
});

test('samePlace recognises shared Wikidata identity even if coordinates differ', () => {
  assert.equal(samePlace(
    candidate({ wikidata: 'Q123', lat: 12.1, lng: 77.1 }),
    candidate({ wikidata: 'Q123', lat: 40.7, lng: -74.0, name: 'Different label' }),
  ), true);
});

test('samePlace does not merge distinct nearby names or identical names far apart', () => {
  assert.equal(samePlace(
    candidate({ name: 'Silver Falls' }),
    candidate({ name: 'Golden Falls', lat: 12.101, lng: 77.1 }),
  ), false);
  assert.equal(samePlace(
    candidate({ name: 'Silver Falls' }),
    candidate({ name: 'Silver Falls', lat: 13.1, lng: 77.1 }),
  ), false);
});

test('samePlace rejects malformed coordinates unless a shared canonical ID exists', () => {
  assert.equal(samePlace(candidate({ lat: NaN }), candidate({ lat: 12.1 })), false);
  assert.equal(samePlace(candidate({ lng: Infinity }), candidate({ lng: 77.1 })), false);
  assert.equal(samePlace(candidate({ lat: 91 }), candidate({ lat: 12.1 })), false);
});

test('mergeCandidates drops malformed coordinates and empty names', () => {
  const places = mergeCandidates([
    candidate({ name: 'Valid Falls' }),
    candidate({ name: 'NaN Falls', lat: NaN }),
    candidate({ name: 'Infinite Falls', lng: Infinity }),
    candidate({ name: 'Out of range', lat: 91 }),
    candidate({ name: 'No longitude', lng: null }),
    candidate({ name: '   ' }),
  ]);
  assert.equal(places.length, 1);
  assert.equal(places[0].name, 'Valid Falls');
});

test('mergeCandidates combines OSM and Wikidata while retaining names, source refs and preferred pin', () => {
  const places = mergeCandidates([
    candidate({ src: 'wikidata', srcId: 'Q123', name: 'Silver Falls', wikidata: 'Q123', sitelinks: 4, desc: 'A waterfall' }),
    candidate({ src: 'osm', srcId: 'way/456', name: 'Silver Falls Waterfall', wikidata: 'Q123', lat: 12.1002, lng: 77.1002, url: 'https://www.openstreetmap.org/way/456' }),
  ]);
  assert.equal(places.length, 1);
  assert.equal(places[0].name, 'Silver Falls');
  assert.equal(places[0].lat, 12.1002);
  assert.deepEqual(places[0].sources, ['wikidata', 'osm']);
  assert.equal(places[0].refs.length, 2);
  assert.deepEqual(places[0].aliases, ['Silver Falls Waterfall']);
  assert.equal(places[0].wikidata, 'Q123');
  assert.equal(places[0].sitelinks, 4);
  assert.match(places[0].desc, /A waterfall/);
});

test('mergeCandidates merges bridge records into one group without losing source members', () => {
  const places = mergeCandidates([
    candidate({ name: 'Alpha Beta Delta Ridge', lat: 12, lng: 77 }),
    candidate({ name: 'Alpha Gamma Epsilon Ridge', lat: 12, lng: 77.04, srcId: 'way/2' }),
    candidate({ name: 'Alpha Beta Delta Gamma Epsilon Ridge', lat: 12, lng: 77.02, srcId: 'node/3' }),
  ]);
  assert.equal(places.length, 1);
  assert.equal(places[0].refs.length, 3);
});

test('mergeCandidates safely summarises a user-only candidate', () => {
  const places = mergeCandidates([candidate({ src: 'user', srcId: 'local/1', name: 'My saved waterfall' })]);
  assert.equal(places.length, 1);
  assert.equal(places[0].name, 'My saved waterfall');
  assert.equal(places[0].lat, 12.1);
});

test('categorise keeps the most specific primary category and includes evidence from descriptions', () => {
  assert.equal(categorise({ name: 'Mysore Palace' }).primary, 'history');
  assert.equal(categorise({ name: 'Silver Falls' }).primary, 'water');
  const result = categorise({ name: 'Kere', desc: 'A waterfall near an ancient temple' });
  assert.equal(result.primary, 'water');
  assert.ok(result.cats.includes('spiritual'));
});

test('gemScores stays bounded and describes relative visibility rather than quality guarantees', () => {
  const places = [
    { rating: 4.8, reviews: 500, sitelinks: 20 },
    { rating: 4.2, reviews: 10, sitelinks: 2 },
    { rating: null, reviews: 0, sitelinks: 0 },
  ];
  gemScores(places);
  for (const p of places) {
    assert.ok(p.fame >= 0 && p.fame <= 1);
    assert.ok(p.gem >= 0 && p.gem <= 1);
  }
});

test('trust corroborates only independent provider sources, not user submissions', () => {
  const corroborated = trust({ sources: ['google', 'osm'], status: 'OPERATIONAL' });
  assert.equal(corroborated.trust, 'corroborated');
  assert.match(corroborated.why, /not a manual check/);

  const userOnlyPlusGoogle = trust({ sources: ['google', 'user'], status: 'OPERATIONAL', reviews: 2 });
  assert.equal(userOnlyPlusGoogle.trust, 'unconfirmed');
  assert.match(userOnlyPlusGoogle.why, /Google Places/);

  const userOnlyPlusOsm = trust({ sources: ['osm', 'user'] });
  assert.equal(userOnlyPlusOsm.trust, 'unconfirmed');
});

test('trust treats multiple public source families as corroboration', () => {
  const result = trust({ sources: ['wikidata', 'osm'], status: null });
  assert.equal(result.trust, 'corroborated');
  assert.match(result.why, /Wikidata and OpenStreetMap/);
});

test('trust gives single-source signals a qualified label and flags closed records', () => {
  assert.equal(trust({ sources: ['google'], status: 'OPERATIONAL', reviews: 25 }).trust, 'likely');
  assert.equal(trust({ sources: ['wikidata'], sitelinks: 3 }).trust, 'likely');
  assert.equal(trust({ sources: ['osm'] }).trust, 'unconfirmed');
  assert.equal(trust({ sources: ['google'], status: 'CLOSED_PERMANENTLY' }).trust, 'flagged');
  assert.equal(trust({ sources: [] }).trust, 'unconfirmed');
});
