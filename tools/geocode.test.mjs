import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { suggest, nominatim, forget, PAUSE, MIN_CHARS } from '../js/geocode.js';
import { fromPhoton, usable } from '../js/worldcities.js';

const ok = features => ({ ok: true, status: 200, json: async () => ({ features }) });
const F = (properties, lng = 76.69, lat = 20.79) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lng, lat] }, properties });

test('typing asks Photon, never Nominatim; short text asks nobody; the same text is asked once', async () => {
  forget(); const urls = [], send = async u => { urls.push(u); return ok([F({ name: 'Shegaon' })]); };
  assert.deepEqual(await suggest('sh', send), []); assert.equal(urls.length, 0); assert.ok(PAUSE >= 300 && MIN_CHARS >= 3);
  await suggest('Shegaon', send); await suggest(' shegaon ', send); assert.equal(urls.length, 1); assert.match(urls[0], /^https:\/\/photon\.komoot\.io\/api\/\?q=shegaon&/); assert.ok(!/lat=|lon=/.test(urls[0]), 'where you are is not sent');
});
test('told to slow down, it stops asking for a minute', async () => {
  forget(); let n = 0, t = 1e6; const busy = async () => { n++; return { ok: false, status: 429 }; }, now = () => t;
  await assert.rejects(suggest('nandi', busy, { now })); await assert.rejects(suggest('nandi hills', busy, { now }), /resting/); assert.equal(n, 1);
  t += 61000; await assert.rejects(suggest('nandi hills', busy, { now })); assert.equal(n, 2);
});
test('Nominatim gets one request a second at most, and no repeats', async () => {
  forget(); let t = 5000; const sent = [], waits = [], opt = { now: () => t, wait: async ms => { waits.push(ms); } }, send = async u => { sent.push(u); return { ok: true, json: async () => [] }; };
  await Promise.all([nominatim('search', { q: 'a' }, send, opt), nominatim('search', { q: 'b' }, send, opt), nominatim('reverse', { lat: 1, lon: 2 }, send, opt)]);
  assert.deepEqual(waits, [1100, 2200]); await nominatim('search', { q: 'a' }, send, opt); assert.equal(sent.length, 3); assert.match(sent[0], /accept-language=en&q=a$/);
});
test('the rule holds in the code: Nominatim is only reached through the spaced helper, and typing never calls it', async () => {
  const dir = new URL('../js/', import.meta.url), hits = [];
  for (const f of await readdir(dir)) if (f.endsWith('.js') && /nominatim\.openstreetmap\.org/.test(await readFile(new URL(f, dir), 'utf8'))) hits.push(f);
  assert.deepEqual(hits, ['geocode.js']);
  const main = await readFile(new URL('main.js', dir), 'utf8'), typing = main.slice(main.indexOf('function search(q) {'), main.indexOf('function freshHits'));
  assert.match(typing, /geo\.suggest/); assert.ok(!/nominatim|searchAll/i.test(typing));
});
test('Photon answers read like the old ones', () => {
  const town = fromPhoton(F({ name: 'Shegaon', osm_key: 'place', osm_value: 'town', type: 'city', county: 'Shegaon', state: 'Maharashtra', country: 'India', countrycode: 'IN' }));
  assert.deepEqual([town.name, town.sub, town.cc, town.kind, town.lat, town.lng], ['Shegaon', 'Maharashtra, India', 'in', 'Town', 20.79, 76.69]); assert.ok(usable(town));
  const state = fromPhoton(F({ name: 'Karnataka', osm_key: 'place', osm_value: 'state', type: 'state', country: 'India', countrycode: 'IN' })); assert.deepEqual([state.sub, state.kind], ['India', 'Region']);
  const land = fromPhoton(F({ name: 'India', osm_key: 'place', osm_value: 'country', type: 'country', country: 'India', countrycode: 'IN' })); assert.deepEqual([land.sub, land.kind], ['', 'Country']);
  const area = fromPhoton(F({ name: 'Horamavu', osm_key: 'place', osm_value: 'suburb', type: 'district', city: 'Bengaluru', state: 'Karnataka', country: 'India', countrycode: 'IN' })); assert.deepEqual([area.sub, area.kind], ['Bengaluru, Karnataka, India', 'Area']);
  const admin = fromPhoton(F({ name: 'Berlin', osm_key: 'boundary', osm_value: 'administrative', type: 'city', country: 'Germany', countrycode: 'DE' })); assert.equal(admin.kind, 'City');
  assert.ok(!usable(fromPhoton(F({ name: 'MG Road', osm_key: 'highway', osm_value: 'primary', type: 'street' })))); assert.ok(!usable(fromPhoton({}))); assert.ok(!usable(fromPhoton(F({ osm_key: 'building' }))));
});
