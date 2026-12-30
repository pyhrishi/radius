#!/usr/bin/env node
// Builds data/borders.json: country outlines light enough for a phone, so the app can tell which country (and, for Karnataka and
// Maharashtra, which state) a point is in without asking any server. Outlines are Natural Earth, public domain.
//
//   npm i --prefix /tmp/borders world-atlas@2 topojson-client topojson-simplify datamaps
//   node tools/build-borders.mjs /tmp/borders/node_modules
//
// Borders change rarely, so this is run by hand. It ends by placing every city in explore/ and printing how many land in the right country.

import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { encodeRing, makeWhere } from '../js/where.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), NM = process.argv[2];
if (!NM) { console.error('Give the node_modules folder that holds world-atlas, topojson-client, topojson-simplify and datamaps'); process.exit(1); }
const lib = async (p, f) => import(pathToFileURL(join(NM, p, f)).href);
const { feature } = await lib('topojson-client', 'src/index.js'), { presimplify, simplify } = await lib('topojson-simplify', 'src/index.js');
const read = f => JSON.parse(readFileSync(f, 'utf8'));

// ISO numeric (what the outlines carry) to the two letters the app uses
const A2 = read(join(ROOT, 'tools/iso-numeric.json'));
const BY_NAME = { Kosovo: 'XK', 'N. Cyprus': 'CY', Somaliland: 'SO', 'Siachen Glacier': 'IN' };
// Parts that the outlines file under another country but the app's own city list (GeoNames) counts on their own: [from, to, south, west, north, east]
const PARTS = [['FR', 'GP', 15.7, -62, 16.7, -60.9], ['FR', 'MQ', 14.2, -61.4, 15, -60.7], ['FR', 'GF', 2, -55, 6, -51], ['FR', 'RE', -21.6, 55, -20.7, 56], ['FR', 'YT', -13.2, 44.9, -12.5, 45.5],
  ['NL', 'BQ', 11.8, -69, 18, -62.8], ['NO', 'SJ', 70.5, -10, 81, 36], ['RU', 'UA', 44, 32, 46.4, 36.8]];
const mid = r => { const xs = r.map(p => p[0]), ys = r.map(p => p[1]); return [(Math.min(...ys) + Math.max(...ys)) / 2, (Math.min(...xs) + Math.max(...xs)) / 2]; };
/** A ring that crosses the date line is written with longitudes past 180, so it does not wrap round the whole Earth. */
const unwrap = r => (r.some((p, i) => i && Math.abs(p[0] - r[i - 1][0]) > 90) ? r.map(([x, y]) => [x < 0 ? x + 360 : x, y]) : r);
const polysOf = g => (g?.type === 'Polygon' ? [g.coordinates] : g?.coordinates || []);

let world = read(join(NM, 'world-atlas/countries-10m.json'));
world = simplify(presimplify(world), 0.005);
const c = [];
for (const f of feature(world, world.objects.countries).features) {
  const code = A2[f.id] || BY_NAME[f.properties.name]; if (!code || code === 'AQ') continue;
  for (const poly of polysOf(f.geometry)) {
    const [la, lo] = mid(poly[0]), part = PARTS.find(p => p[0] === code && la >= p[2] && la <= p[4] && lo >= p[3] && lo <= p[5]);
    c.push([(part ? part[1] : code).toLowerCase(), ...poly.map(r => encodeRing(unwrap(r)))]);
  }
}
// territories the outlines leave out, as single points: the nearest one within about 50 km wins
for (const [k, la, lo] of [['cx', -10.48, 105.65], ['cc', -12.17, 96.83], ['tk', -9.2, -171.85]]) c.push([k, encodeRing([[lo, la]])]);
let ind = read(join(NM, 'datamaps/src/js/data/ind.topo.json')); ind = simplify(presimplify(ind), 0.0005);
const s = [];
for (const f of feature(ind, ind.objects.ind).features) { const k = { 'IN.KA': 'ka', 'IN.MH': 'mh' }[f.id]; if (k) for (const poly of polysOf(f.geometry)) s.push([k, ...poly.map(encodeRing)]); }

mkdirSync(join(ROOT, 'data'), { recursive: true });
const out = { v: 1, source: 'Natural Earth (public domain)', c, s };
writeFileSync(join(ROOT, 'data/borders.json'), JSON.stringify(out));

const where = makeWhere(out); let n = 0, right = 0; const miss = {};
for (const file of readdirSync(join(ROOT, 'explore'))) {
  if (file === 'index.json') continue; const j = read(join(ROOT, 'explore', file)); if (!Array.isArray(j.p)) continue;
  for (const r of j.p) { n++; const g = where.countryAt(r[1], r[2]); if (g === j.c.toLowerCase()) right++; else { const k = `${j.c}>${g || 'none'}`; miss[k] = (miss[k] || 0) + 1; } }
}
console.log(`${c.length} outlines, ${Math.round(JSON.stringify(out).length / 1024)} KB; ${right} of ${n} cities in the right country (${(right / n * 100).toFixed(2)}%)`);
console.log('misses:', Object.entries(miss).sort((a, b) => b[1] - a[1]).slice(0, 12).map(x => x.join(' ')).join(', '));
