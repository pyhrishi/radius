import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildCountries, PER_COUNTRY } from './build-cities.mjs';
import { filterCountries, matchingRows, cityRowsHtml, people } from '../js/explore.js';

const city = (name, country, pop, code = 'PPL') => ({ name, country, population: pop, featureCode: code, loc: { coordinates: [10, 20] } });
const names = { of: c => c };

test('keeps the biggest 200 per country, biggest first', () => {
  const all = Array.from({ length: 300 }, (_, i) => city('C' + i, 'FR', i));
  const { countries, files } = buildCountries(all, PER_COUNTRY, names);
  assert.equal(countries[0].k, 200);
  assert.equal(files.get('FR').p[0][0], 'C299');
  assert.equal(files.get('FR').p[199][0], 'C100');
});

test('a capital is always kept, and a repeated name is only listed once', () => {
  const all = [...Array.from({ length: 250 }, (_, i) => city('C' + i, 'FR', 1000 + i)), city('Capital', 'FR', 1, 'PPLC'), city('C249', 'FR', 5)];
  const rows = buildCountries(all, PER_COUNTRY, names).files.get('FR').p;
  assert.equal(rows.length, 200);
  assert.ok(rows.some(r => r[0] === 'Capital' && r[4] === 1));
  assert.equal(rows.filter(r => r[0] === 'C249').length, 1);
});

test('countries outside the region table are skipped; territories are flagged', () => {
  const { countries } = buildCountries([city('A', 'ZZ', 5), city('Hagåtña', 'GU', 5)], 200, names);
  assert.deepEqual(countries.map(c => [c.c, c.t, c.r]), [['GU', 1, 'Oceania']]);
});

test('the shipped data: ~250 countries, each with cities, searchable', () => {
  const idx = JSON.parse(readFileSync(new URL('../explore/index.json', import.meta.url)));
  assert.ok(idx.countries.length >= 240);
  assert.ok(idx.countries.every(c => c.k >= 1 && c.k <= 200));
  assert.deepEqual(filterCountries(idx, { q: 'india' }).map(c => c.c), ['IN']);
  const inData = JSON.parse(readFileSync(new URL('../explore/IN.json', import.meta.url)));
  assert.ok(matchingRows(inData, { q: 'bengal' }).some(({ r }) => r[0] === 'Bengaluru'));
});

test('city rows are buttons that carry the city index', () => {
  const html = cityRowsHtml([{ r: ['Pune', 18.5, 73.8, 3124458, 0], rank: 7 }], { lat: 12.97, lng: 77.59 }, 50);
  assert.match(html, /data-excity="6"/);
  assert.match(html, /3\.1 million/);
  assert.equal(people(48200), '48,200');
});
