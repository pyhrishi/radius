import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as off from '../js/offline.js';
import { tripLink, parseTripLink } from '../js/tripshare.js';
import { etaMins, liveState } from '../js/live.js';

test('tile maths: Bengaluru at zoom 12 lands on the known tile', () => {
  assert.deepEqual(off.tileXY(12.9716, 77.5946, 12), { x: 2930, y: 1899 });
});
const NANDI = { lat: 13.37, lng: 77.683 }, HOME = { lat: 12.9716, lng: 77.5946, home: true }, MYSORE = { lat: 12.305, lng: 76.655 };
const zooms = p => p.tiles.reduce((m, k) => { const z = k.split('/')[0]; m[z] = (m[z] || 0) + 1; return m; }, {});
const at = (p, z) => { const t = off.tileXY(p.lat, p.lng, z); return `${z}/${t.x}/${t.y}`; };

test('a place pack holds the streets around it and the wider map, well inside what OpenFreeMap allows', () => {
  const p = off.makePack({ id: 'x', kind: 'place', name: 'Nandi Hills', points: [NANDI] });
  for (const z of [4, 6, 8, 9, 10, 11, 12, 13, 14]) assert.ok(p.tiles.includes(at(NANDI, z)), `zoom ${z}`);
  assert.ok(p.tiles.length < 150); assert.ok(off.covers(p, NANDI)); assert.ok(!off.covers(p, MYSORE));
  assert.ok(off.LIMIT.tiles <= 3000 && off.LIMIT.bytes <= 50e6 && off.LIMIT.parallel <= 4);
});
test('a trip pack follows the road, and saves streets at the stops but not all of home', () => {
  const road = [[12.9716, 77.5946], [12.72, 77.28], [12.52, 76.9], [12.305, 76.655]], p = off.makePack({ id: 't', kind: 'trip', name: 't', points: [HOME, MYSORE], road });
  for (const [la, lo] of [[12.72, 77.28], [12.6, 77.05], [12.52, 76.9]]) { const q = { lat: la, lng: lo === 77.05 ? 77.28 - (12.72 - 12.6) / 0.2 * 0.38 : lo }; for (const z of [11, 12, 13, 14]) assert.ok(p.tiles.includes(at(q, z)), `${la} at ${z}`); }
  const homeStreets = off.tileXY(HOME.lat + 0.03, HOME.lng + 0.03, 14); assert.ok(!p.tiles.includes(`14/${homeStreets.x}/${homeStreets.y}`));
  assert.ok(p.tiles.includes(at({ lat: MYSORE.lat + 0.02, lng: MYSORE.lng }, 14)));
  const blind = off.makePack({ id: 't', kind: 'trip', name: 't', points: [HOME, MYSORE] }); assert.ok(zooms(blind)[12] > 20 && blind.tiles.includes(at({ lat: 12.638, lng: 77.125 }, 12)));
  const huge = off.makePack({ id: 'h', kind: 'trip', name: 'h', points: [{ lat: 8, lng: 77, home: true }, { lat: 34, lng: 77 }], road: [[8, 77], [34, 77]] }); assert.ok(huge.tiles.length <= off.LIMIT.tiles);
  assert.ok(off.makePack({ id: 'n', kind: 'place', name: 'n', points: [{ lat: 71.17, lng: 25.78 }] }).tiles.length < 700);
});
test('nothing is ever fetched from OpenStreetMap’s tile server', async () => {
  const src = await readFile(new URL('../js/offline.js', import.meta.url), 'utf8');
  assert.equal(src.match(/tile\.openstreetmap\.org/g).length, 1); assert.match(src, /only to find, show and delete them, never to fetch/);
  const sw = await readFile(new URL('../sw.js', import.meta.url), 'utf8'); for (const u of off.LIB_URLS) assert.ok(sw.includes(`'${u}'`), u);
  assert.ok(off.KEEP.every(k => !k.startsWith('radius-v')), 'the service worker drops radius-v… caches when it updates');
});

// ---- saving, with a stand-in for the browser's cache and for OpenFreeMap ----
class Box { m = new Map(); #k = r => (typeof r === 'string' ? new Request(r).url : r.url); async match(r) { return this.m.get(this.#k(r))?.clone(); } async put(r, v) { this.m.set(this.#k(r), v); } async delete(r) { return this.m.delete(this.#k(r)); } async keys() { return [...this.m.keys()].map(url => ({ url })); } }
const setUp = () => { const all = new Map(); globalThis.caches = { open: async n => all.get(n) || all.set(n, new Box()).get(n), keys: async () => [...all.keys()], delete: async n => all.delete(n) }; off.reset(); return all; };
const STYLE = { version: 8, sprite: 'https://tiles.openfreemap.org/sprites/a/ofm', glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: { shade: { type: 'raster', tiles: ['https://x/{z}'] }, omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
  layers: [{ id: 'bg', type: 'background' }, { id: 'road', type: 'line', source: 'omt', 'source-layer': 'transportation' }, { id: 'town', type: 'symbol', source: 'omt', layout: { 'text-font': ['Noto Sans Regular'] } }] };
function server({ size = 1000, dead = () => false } = {}) {
  const s = { urls: [], now: 0, most: 0 };
  s.fetch = async u => {
    s.urls.push(u); s.most = Math.max(s.most, ++s.now); await new Promise(r => setTimeout(r, 0)); s.now--;
    if (dead(u, s)) throw new TypeError('Failed to fetch');
    if (u.endsWith('/styles/positron')) return Response.json(STYLE);
    if (u.endsWith('/planet')) return Response.json({ tiles: ['https://tiles.openfreemap.org/planet/2026/{z}/{x}/{y}.pbf'], minzoom: 0, maxzoom: 14 });
    return new Response(new Uint8Array(size));
  };
  return s;
}
const pack = (id, p, more = {}) => off.makePack({ id, kind: 'place', name: id, points: [p], photos: ['https://upload.wikimedia.org/a.jpg'], ...more });

test('saving keeps the map, style, software and photo; at most four requests at a time; the real size is counted', async () => {
  const all = setUp(), s = server(), seen = [], p = pack('p:1', NANDI); await off.load();
  assert.equal(off.style(), null);
  const kept = await off.download(p, { fetchImpl: s.fetch, onProgress: (d, t) => seen.push([d, t]) });
  assert.ok(s.most <= 4, `${s.most} at once`); assert.equal(kept.tiles.length, p.tiles.length); assert.equal(kept.bytes, (p.tiles.length + 7) * 1000 + 60e3);
  assert.ok(!s.urls.some(u => /tile\.openstreetmap/.test(u))); assert.equal(seen.at(-1)[0], seen.at(-1)[1]);
  assert.equal(all.get(off.LIBS).m.size, 5); assert.equal(all.get(off.PHOTOS).m.size, 1);
  const st = off.style(); assert.deepEqual(Object.keys(st.sources), ['omt']); assert.deepEqual(st.sources.omt.tiles, ['radius://tile/{z}/{x}/{y}']); assert.equal(st.sources.omt.maxzoom, 14);
  // the next time the app opens, it is all still there
  off.reset(); await off.load(); assert.equal(off.packs()[0].id, 'p:1'); assert.ok(off.style()); assert.ok(off.savedAt(NANDI));
});
test('saved tiles, icons and letters are read from the device; other tiles from the network; without a signal a gap is an error', async () => {
  setUp(); const s = server(), p = pack('p:1', NANDI); await off.load(); await off.download(p, { fetchImpl: s.fetch });
  const n = s.urls.length, get = (u, t = 'arrayBuffer') => off.serve(u, t, undefined, s.fetch);
  assert.equal((await get(`radius://tile/${at(NANDI, 14)}`)).byteLength, 1000); assert.equal((await get('radius://glyphs/Noto Sans Regular/0-255')).byteLength, 1000); assert.equal((await get('radius://sprite/icons@2x.png')).byteLength, 1000);
  assert.equal(s.urls.length, n, 'nothing was fetched');
  await get(`radius://tile/${at(MYSORE, 14)}`); assert.match(s.urls.at(-1), /planet\/2026\/14\//); await get('radius://glyphs/Noto Sans Regular/3072-3327'); assert.match(s.urls.at(-1), /fonts\/Noto%20Sans%20Regular\/3072-3327\.pbf/);
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: false }, configurable: true });
  try { await assert.rejects(get(`radius://tile/${at(MYSORE, 14)}`)); assert.equal((await get(`radius://tile/${at(NANDI, 14)}`)).byteLength, 1000); } finally { delete globalThis.navigator; }
});
test('a poor connection: the pack is not claimed, nothing is asked for ever, and trying again carries on', async () => {
  const all = setUp(), p = pack('p:1', NANDI); await off.load(); let left = 30;
  const poor = server({ dead: u => /\/planet\/2026\//.test(u) && --left < 0 });
  await assert.rejects(off.download(p, { fetchImpl: poor.fetch }), /partial/); assert.equal(off.packs().length, 0); assert.ok(poor.urls.length < 80, `${poor.urls.length} requests`);
  const s = server(); await off.download(p, { fetchImpl: s.fetch }); assert.equal(s.urls.filter(u => /\/planet\/2026\//.test(u)).length, p.tiles.length - 30); assert.equal(off.packs().length, 1);
  await assert.rejects(off.download(pack('p:2', MYSORE), { fetchImpl: server({ dead: u => /styles/.test(u) }).fetch })); assert.equal(off.packs().length, 1);
  assert.ok(all.get(off.MAPS).m.size > p.tiles.length);
});
test('a heavy city stops at the size limit and keeps the middle', async () => {
  setUp(); const p = pack('p:paris', { lat: 48.8566, lng: 2.3522 }), s = server({ size: 600e3 }); await off.load();
  const kept = await off.download(p, { fetchImpl: s.fetch }); assert.ok(kept.bytes < off.LIMIT.bytes + 5 * 600e3 && kept.bytes <= 50e6, off.fmtBytes(kept.bytes)); assert.ok(kept.tiles.length < p.tiles.length); assert.ok(off.packs().length === 1);
});
test('removing a pack keeps what another still needs, and tidy clears what a failed save left', async () => {
  const all = setUp(), a = pack('p:a', NANDI), b = pack('p:b', { lat: 13.4, lng: 77.7 }), s = server(); await off.load();
  await off.download(a, { fetchImpl: s.fetch }); const n = s.urls.length; await off.download(b, { fetchImpl: s.fetch }); assert.ok(s.urls.length - n < b.tiles.length, 'shared tiles are not fetched twice');
  await off.remove('p:a'); const left = [...all.get(off.MAPS).m.keys()].filter(u => u.includes('/saved/tile/')); assert.equal(left.length, b.tiles.length); assert.equal(all.get(off.PHOTOS).m.size, 1);
  await off.remove('p:b'); assert.equal(off.packs().length, 0); assert.equal(off.style(), null); assert.equal(all.get(off.PHOTOS).m.size, 0);
  let k = 20; await assert.rejects(off.download(a, { fetchImpl: server({ dead: u => /\/planet\/2026\//.test(u) && --k < 0 }).fetch })); assert.equal(await off.tidy(), 20); assert.equal(await off.tidy(), 0);
});
test('maps saved the old way: shown only on the device that has them, usable until saved again, then removed', async () => {
  const all = setUp(), old = { id: 'p:old', kind: 'place', name: 'Old', bbox: off.bboxAround(13.37, 77.683, 6), zooms: [10, 12], photos: ['https://upload.wikimedia.org/o.jpg'], placeIds: ['p'] };
  await off.load([old]); assert.equal(off.oldPacks().length, 0, 'the list synced here, the files did not');
  off.reset(); const box = await caches.open(off.PHOTOS); for (const u of [...off.oldUrls(old), ...old.photos]) await box.put(u, new Response('x'));
  await off.load([old]); assert.equal(off.oldPacks().length, 1); assert.ok(off.oldAt(NANDI)); assert.ok(!off.oldAt(MYSORE)); assert.ok(Math.abs(off.oldPoints(old)[0].lat - 13.37) < 1e-6);
  await off.removeOld('p:old'); assert.equal(all.get(off.PHOTOS).m.size, 0); assert.equal(off.oldPacks().length, 0);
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
