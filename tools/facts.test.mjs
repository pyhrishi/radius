import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gapsAround, loadTiles } from '../js/tiles.js';
import { categorise, trust } from '../js/engine/score.js';
import { lookupIds, sparqlIds } from '../js/engine/sources/wikidata.js';
import { mergeCandidates } from '../js/engine/merge.js';

const b = (q, name, links, cls, clsLabel, pos = true) => ({ item: { value: `http://www.wikidata.org/entity/${q}` }, itemLabel: { value: name }, links: { value: String(links) },
  cls: { value: `http://www.wikidata.org/entity/${cls}` }, clsLabel: { value: clsLabel }, ...(pos ? { lat: { value: '27.175' }, lng: { value: '78.042' } } : {}) });

test('an OpenStreetMap place with a Wikidata id gets its fame, category and a second source', async () => {
  const osm = { src: 'osm', srcId: 'way/1', name: 'Taj Mahal', lat: 27.175, lng: 78.042, types: ['tourism=attraction'], wikidata: 'Q9141' };
  const alone = mergeCandidates([osm])[0];
  assert.equal(trust(alone).trust, 'likely');
  const facts = await lookupIds([osm, osm, { wikidata: 'nonsense' }], { fetchImpl: async u => { assert.match(decodeURIComponent(u), /VALUES \?item \{ wd:Q9141 \}/); return { ok: true, json: async () => ({ results: { bindings: [b('Q9141', 'Taj Mahal', 188, 'Q381885', 'tomb', false), b('Q9141', 'Taj Mahal', 188, 'Q162875', 'mausoleum', false)] } }) }; } });
  assert.equal(facts.length, 1); assert.equal(facts[0].lat, 27.175, 'no position of its own: the one from the map is used');
  const p = mergeCandidates([osm, ...facts])[0];
  assert.equal(p.sitelinks, 188); assert.deepEqual(p.sources.sort(), ['osm', 'wikidata']); assert.equal(categorise(p).primary, 'history');
});

test('a group that fails is left out and the next one still runs', async () => {
  let n = 0; const errors = [];
  const got = await lookupIds(Array.from({ length: 5 }, (_, i) => ({ wikidata: `Q${i + 1}`, lat: 1, lng: 1 })), { group: 3, onError: e => errors.push(e), fetchImpl: async () => (++n === 1 ? { ok: false, status: 500 } : { ok: true, json: async () => ({ results: { bindings: [b('Q4', 'Four', 2, 'Q1', 'hill')] } }) }) });
  assert.equal(n, 2); assert.equal(got.length, 1); assert.equal(errors.length, 1);
  assert.match(sparqlIds(['Q1']), /wikibase:sitelinks/);
});

test('names that say nothing take the category of what the place is', () => {
  const cat = (name, types) => categorise({ name, types }).primary;
  assert.equal(cat('Hawa Mahal', ['cat:history']), 'history');
  assert.equal(cat('Eiffel Tower', ['cat:history']), 'history');
  assert.equal(cat('Girgaum Chowpatty', ['wd:Q40080']), 'water');
  assert.equal(cat('Colaba Woods', ['wd:Q1107656']), 'farms');
  assert.equal(cat('Gol Gumbaz', ['historic=tomb']), 'history');
  assert.equal(cat('Skandagiri', ['natural=peak']), 'hills');
  assert.equal(cat('Dudhsagar Falls', ['cat:history']), 'water', 'the name still comes first');
});

test('tiles: well-known places join the plain ones, and unread areas are reported', async () => {
  const files = { 'tiles/index.json': { step: 5, classes: ['Q34038'], kinds: ['history'], boxes: ['45,0', '45,5', '50,0', '50,5'], cells: ['48_2'], gaps: [[48.75, 1.875, 0.625], [10, 10, 0.625]] },
    'tiles/48_2.json': { p: [['Q1', 'Falls', 48.9, 2.4, 3, 0, 0, 0]], f: [['Q243', 'Eiffel Tower', 48.858, 2.294, 193, 0, 'E.jpg', 'Eiffel Tower']] } };
  const t = await loadTiles({ lat: 48.857, lng: 2.352 }, 60, async u => ({ ok: !!files[u], json: async () => files[u] }));
  assert.deepEqual(t.places.map(p => [p.name, p.types[0]]), [['Falls', 'wd:Q34038'], ['Eiffel Tower', 'cat:history']]);
  assert.equal(t.complete, true); assert.equal(t.gaps.length, 1); assert.equal(t.gaps[0].away, 0); assert.ok(t.gaps[0].km >= 45);
  assert.equal(gapsAround({ lat: 48.857, lng: 2.352 }, 300, undefined).length, 0);
});
