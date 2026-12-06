#!/usr/bin/env node
// Builds the data behind Explore: every country and territory, and up to 200 of its major cities (largest by population).
// You pick a city in Explore and Radius scans 0 to 300 km around it.
//
//   npm i all-the-cities --prefix /tmp/cities          (GeoNames cities, public domain / CC-BY, no network needed to build)
//   node tools/build-cities.mjs --src /tmp/cities/node_modules/all-the-cities
//
// Output: explore/index.json (the country list) and explore/<ISO2>.json (the cities), served by GitHub Pages.
// City row: [name, lat, lng, population, isCapital]. Country: { c, n, r, t, k, lat, lng, pop }.

import { writeFileSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'explore');
export const PER_COUNTRY = 200;

const REGIONS = {
  'Africa': 'DZ AO BJ BW BF BI CM CV CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW EH RE YT SH',
  'Asia': 'AF AM AZ BH BD BT BN KH CN CY GE IN ID IR IQ IL JP JO KZ KW KG LA LB MY MV MN MM NP KP OM PK PS PH QA SA SG KR LK SY TW TJ TH TL TR TM AE UZ VN YE HK MO',
  'Europe': 'AL AD AT BY BE BA BG HR CZ DK EE FO FI FR DE GI GR GG HU IS IE IM IT JE XK LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SJ SE CH UA GB VA AX',
  'North America': 'AG BS BB BZ CA CR CU DM DO SV GD GT HT HN JM MX NI PA KN LC VC TT US AI AW BM BQ VG KY CW GL GP MQ MS PR BL MF PM SX TC VI',
  'South America': 'AR BO BR CL CO EC FK GF GY PY PE SR UY VE',
  'Oceania': 'AU FJ KI MH FM NR NZ PW PG WS SB TO TV VU AS CK PF GU NC NU NF MP PN TK WF CC CX',
  'Antarctica': 'AQ TF GS',
};
// Not an independent country: dependencies, overseas regions, special regions, and the like.
const TERRITORIES = new Set('HK MO PR GU VI AS MP AI AW BM BQ VG KY CW GL GP MQ MS BL MF PM SX TC FK GF FO GI GG IM JE AX SJ SH RE YT NC PF WF CK NU NF PN TK CC CX TF GS AQ EH'.split(' '));
const NAMES = { HK: 'Hong Kong', MO: 'Macao', PS: 'Palestine', CD: 'DR Congo', CG: 'Republic of the Congo', CI: "Côte d'Ivoire", TW: 'Taiwan', XK: 'Kosovo', MM: 'Myanmar', CZ: 'Czechia', TR: 'Türkiye', SZ: 'Eswatini', CV: 'Cape Verde', TL: 'Timor-Leste', FK: 'Falkland Islands', VA: 'Vatican City', PN: 'Pitcairn Islands', GB: 'United Kingdom', US: 'United States', MK: 'North Macedonia', VG: 'British Virgin Islands', VI: 'US Virgin Islands', BQ: 'Caribbean Netherlands' };

const regionOf = new Map(Object.entries(REGIONS).flatMap(([r, codes]) => codes.split(' ').map(c => [c, r])));
const round = (n, d = 3) => Math.round(n * 10 ** d) / 10 ** d;

/** Group GeoNames records by country; keep the largest PER_COUNTRY of each, biggest first. A capital is always kept. */
export function buildCountries(all, per = PER_COUNTRY, names = new Intl.DisplayNames(['en'], { type: 'region' })) {
  const by = new Map();
  for (const x of all) { if (!by.has(x.country)) by.set(x.country, []); by.get(x.country).push(x); }
  const countries = [], files = new Map();
  for (const [c, list] of by) {
    const r = regionOf.get(c); if (!r) continue;
    list.sort((a, b) => (b.population || 0) - (a.population || 0));
    // the same name twice within a country is confusing in a list: keep the larger, drop the lesser
    const seen = new Set(), uniq = list.filter(x => { const k = x.name.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
    let keep = uniq.slice(0, per);
    const cap = uniq.find(x => x.featureCode === 'PPLC');
    if (cap && !keep.includes(cap)) keep = [...keep.slice(0, per - 1), cap];
    const rows = keep.map(x => [x.name, round(x.loc.coordinates[1]), round(x.loc.coordinates[0]), x.population || 0, x.featureCode === 'PPLC' ? 1 : 0]);
    const top = keep[0];
    countries.push({ c, n: NAMES[c] || names.of(c), r, t: TERRITORIES.has(c) ? 1 : 0, k: rows.length, lat: round(top.loc.coordinates[1], 1), lng: round(top.loc.coordinates[0], 1), pop: rows.reduce((n, x) => n + x[3], 0) });
    files.set(c, { c, p: rows });
  }
  countries.sort((a, b) => a.n.localeCompare(b.n, 'en'));
  return { countries, files };
}

async function main() {
  const i = process.argv.indexOf('--src');
  if (i < 0) { console.error('Usage: node tools/build-cities.mjs --src <path to the all-the-cities package>'); process.exit(1); }
  const all = createRequire(import.meta.url)(resolve(process.argv[i + 1]));
  const { countries, files } = buildCountries(all);
  mkdirSync(OUT, { recursive: true });
  for (const f of readdirSync(OUT)) if (/^[A-Z]{2}\.json$/.test(f)) unlinkSync(join(OUT, f));
  for (const [c, d] of files) writeFileSync(join(OUT, `${c}.json`), JSON.stringify({ ...d, built: new Date().toISOString().slice(0, 10) }));
  writeFileSync(join(OUT, 'index.json'), JSON.stringify({ v: 2, built: new Date().toISOString(), source: 'GeoNames', countries }));
  console.log(`${countries.length} countries and territories, ${countries.reduce((n, c) => n + c.k, 0)} cities`);
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
