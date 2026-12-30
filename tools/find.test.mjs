import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findPlaces, fromWorld } from '../js/find.js';
import { cleanPlace, withMine, gpsFromJpeg, guessKind, isMine } from '../js/mine.js';

const P = (name, o = {}) => ({ id: name, name, crowKm: 20, sitelinks: 0, ...o });
const names = (q, ps) => findPlaces(q, ps).map(p => p.name);

test('the place you typed comes first, with near names after it', () => {
  const ps = [P('Yoga Nandeeshwara Temple'), P('Nandi Hills Playground'), P('Nandi Hills', { sitelinks: 13 }), P('Nandidurga'), P('Bull Temple', { aliases: ['Nandi Temple'] }), P('Hogenakal Falls')];
  assert.equal(names('nandi hills', ps)[0], 'Nandi Hills');
  assert.equal(names('nandihills', ps)[0], 'Nandi Hills');
  assert.ok(names('nandi', ps).includes('Bull Temple'), 'other names count');
  assert.deepEqual(names('zzz', ps), []); assert.deepEqual(names('n', ps), []);
});
test('typos and accents still find it', () => {
  const ps = [P('Sinhagad'), P('Shaniwar Wada'), P('Channarāya Betta'), P('Lohagad Fort')];
  assert.equal(names('sinhgad', ps)[0], 'Sinhagad');
  assert.equal(names('Shanivar wada', ps)[0], 'Shaniwar Wada');
  assert.equal(names('channaraya', ps)[0], 'Channarāya Betta');
});
test('of two places with one name, the better known wins, and your own beats both', () => {
  const ps = [P('Lakshmi Temple', { id: 'a' }), P('Lakshmi Temple', { id: 'b', sitelinks: 20 }), P('Lakshmi Temple', { id: 'my:1', mine: true, sitelinks: 20 })];
  assert.deepEqual(findPlaces('lakshmi temple', ps).map(p => p.id), ['my:1', 'b', 'a']);
});
test('28,000 places are searched in well under a tenth of a second', () => {
  const ps = Array.from({ length: 28000 }, (_, i) => P(`Église Saint-${['Martin', 'Pierre', 'Jean', 'Denis'][i % 4]} de Ville${i}`, { id: String(i) }));
  findPlaces('warm up', ps); const t = performance.now(); findPlaces('saint martin', ps); const a = performance.now() - t;
  const t2 = performance.now(); findPlaces('eifel tower', ps); const b = performance.now() - t2;
  assert.ok(a < 100, `plain ${a.toFixed(0)} ms`); assert.ok(b < 400, `typo ${b.toFixed(0)} ms`);
});
test('a world answer becomes a place, or a town to look around', () => {
  const taj = fromWorld({ osm_type: 'way', osm_id: 1, name: 'Taj Mahal', lat: '27.17', lon: '78.04', category: 'tourism', type: 'attraction', addresstype: 'tourism', display_name: 'Taj Mahal, Agra, Uttar Pradesh, India', extratags: { wikidata: 'Q9141' }, address: { country_code: 'in' } });
  assert.equal(taj.town, false); assert.equal(taj.cand.wikidata, 'Q9141'); assert.equal(taj.sub, 'Agra, Uttar Pradesh, India');
  assert.equal(fromWorld({ osm_type: 'relation', osm_id: 2, name: 'Pune', lat: '18.5', lon: '73.8', category: 'boundary', type: 'administrative', addresstype: 'city', display_name: 'Pune, India' }).town, true);
  const janjira = { osm_type: 'way', osm_id: 3, name: 'Janjira Fort', lat: '18.3', lon: '72.96', category: 'place', type: 'islet', addresstype: 'islet', display_name: 'Janjira Fort, Raigad, India' };
  assert.equal(fromWorld(janjira).town, false, 'a fort on an islet is a place to visit, not a town');
  assert.equal(fromWorld({ ...janjira, category: 'railway', type: 'station', addresstype: 'railway' }), null, 'stations and shops are left out');
  assert.equal(fromWorld({ name: '', lat: 'x', lon: 'y' }), null);
});

test('your own place: checked, tidied and given a kind from its name', () => {
  assert.match(cleanPlace({ name: '  ', lat: 1, lng: 1 }).error, /name/); assert.match(cleanPlace({ name: 'X', lat: NaN, lng: 1 }).error, /map/); assert.match(cleanPlace({ name: 'X', lat: 95, lng: 1 }).error, /map/);
  const { place } = cleanPlace({ name: ' Secret   Falls ', lat: 12.3456789, lng: 77.1 });
  assert.equal(place.name, 'Secret Falls'); assert.equal(place.primary, 'water'); assert.equal(place.lat, 12.345679); assert.equal(place.trust, 'likely'); assert.ok(isMine(place));
  assert.equal(cleanPlace({ name: 'Secret Falls', lat: 1, lng: 1, primary: 'history' }).place.primary, 'history');
  assert.equal(guessKind(''), null);
});
test('your own places join the scan when they are in range, once', () => {
  const { place } = cleanPlace({ id: 'my:a', name: 'Uncle farm', lat: 13.1, lng: 77.6 }), far = cleanPlace({ id: 'my:b', name: 'Goa shack', lat: 15.5, lng: 73.8 }).place;
  const mine = { 'my:a': { place }, 'my:b': { place: far } }, o = { lat: 12.97, lng: 77.59 };
  const out = withMine([P('Fort', { crowKm: 2 }), P('Lake', { crowKm: 40 })], mine, o);
  assert.deepEqual(out.map(p => p.name), ['Fort', 'Uncle farm', 'Lake']);
  assert.equal(withMine(out, mine, o).length, 3); assert.equal(withMine(out, {}, o).length, 2, 'a deleted place goes');
  assert.ok(out[1].driveMins > 0 && out[1].dir === 'N');
});

/** A minimal JPEG with GPS tags, as a phone writes them. */
function jpegWithGps(lat, lng, le) {
  const b = new DataView(new ArrayBuffer(400)), T = 12; let o;
  b.setUint16(0, 0xFFD8); b.setUint16(2, 0xFFE1); b.setUint16(4, 380); b.setUint32(6, 0x45786966); b.setUint16(10, 0);
  const u16 = (p, v) => b.setUint16(T + p, v, le), u32 = (p, v) => b.setUint32(T + p, v, le);
  b.setUint16(T, le ? 0x4949 : 0x4D4D); u16(2, 42); u32(4, 8);
  u16(8, 1); u16(10, 0x8825); u16(12, 4); u32(14, 1); u32(18, 40); u32(22, 0);
  const ent = (i, tag, type, n, v) => { o = 42 + i * 12; u16(o, tag); u16(o + 2, type); u32(o + 4, n); if (typeof v === 'string') b.setUint8(T + o + 8, v.charCodeAt(0)); else u32(o + 8, v); };
  u16(40, 4); ent(0, 1, 2, 2, lat < 0 ? 'S' : 'N'); ent(1, 2, 5, 3, 120); ent(2, 3, 2, 2, lng < 0 ? 'W' : 'E'); ent(3, 4, 5, 3, 160);
  const rat = (p, x) => { x = Math.abs(x); const d = Math.floor(x), m = Math.floor((x - d) * 60), s = Math.round(((x - d) * 60 - m) * 6000); [[d, 1], [m, 1], [s, 100]].forEach(([n, q], i) => { u32(p + i * 8, n); u32(p + i * 8 + 4, q); }); };
  rat(120, lat); rat(160, lng); return b.buffer;
}
test('a phone photo gives the spot where it was taken', () => {
  for (const le of [true, false]) for (const [la, lo] of [[18.366, 73.756], [-33.857, 151.215], [40.689, -74.044]]) {
    const g = gpsFromJpeg(jpegWithGps(la, lo, le)); assert.ok(g && Math.abs(g.lat - la) < 1e-4 && Math.abs(g.lng - lo) < 1e-4, `${la},${lo}`);
  }
  assert.equal(gpsFromJpeg(new ArrayBuffer(10)), null); assert.equal(gpsFromJpeg(new TextEncoder().encode('not a photo at all').buffer), null);
});
