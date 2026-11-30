import { test } from 'node:test';
import assert from 'node:assert/strict';
import { categorise, gemScores, trust } from './score.js';

test('categorises a named waterfall as water', () => {
  assert.equal(categorise({ name: 'Silver Waterfall', types: [] }).primary, 'water');
});

test('trust never describes a single uncorroborated source as verified', () => {
  assert.equal(trust({ sources: ['wikidata'], sitelinks: 1 }).trust, 'unconfirmed');
});

test('independent source agreement is labelled likely, not manually verified', () => {
  assert.equal(trust({ sources: ['wikidata', 'osm'], sitelinks: 0 }).trust, 'likely');
});

test('gem score remains bounded and does not require external ratings', () => {
  const places = [{ name: 'A', reviews: 0, sitelinks: 0 }, { name: 'B', reviews: 0, sitelinks: 0 }];
  gemScores(places);
  assert.ok(places.every(p => p.gem >= 0 && p.gem <= 1 && p.fame >= 0 && p.fame <= 1));
});
