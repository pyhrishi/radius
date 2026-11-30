// Merge candidates from all sources into places. Two records are one place when they are close AND their names agree,
// or when they share a Wikidata id. Coordinates are validated before records enter the spatial index.

import { haversineKm } from './geo.js';

const STOP = new Set(('the of and a an in at on to sri shri st saint temple falls fall waterfall hill hills mount mt peak fort lake dam river ' +
  'reservoir park national sanctuary wildlife bird view viewpoint point trek trail camp heritage site centre center museum ' +
  'betta durga kere malai konda gudda kote cave caves church view state forest reserve').split(' '));

export function tokens(name) {
  return new Set(String(name || '').normalize('NFKD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase()
    .replace(/\\(.*?\\)/g, ' ').match(/[a-z0-9]+/g)?.filter(t => t.length > 2 && !STOP.has(t)) || []);
}

const jaccard = (a, b) => { let i = 0; for (const t of a) if (b.has(t)) i++; return i / (a.size + b.size - i || 1); };
const subset = (a, b) => [...a].every(t => b.has(t));
const validCoordinates = c => Number.isFinite(c?.lat) && Number.isFinite(c?.lng)
  && c.lat >= -90 && c.lat <= 90 && c.lng >= -180 && c.lng <= 180;

export function samePlace(a, b) {
  // A shared canonical Wikidata identifier is stronger than a coordinate/name heuristic.
  if (a.wikidata && b.wikidata) return a.wikidata === b.wikidata;
  if (!validCoordinates(a) || !validCoordinates(b)) return false;
  const d = haversineKm(a, b);
  if (d > 8) return false;
  const ta = tokens(a.name), tb = tokens(b.name);
  if (!ta.size || !tb.size) return d < 0.15 && (a.name || '').toLowerCase() === (b.name || '').toLowerCase();
  const j = jaccard(ta, tb);
  if (j === 1) return true;
  if (d > 2.5) return false;
  return j >= 0.5 || (d < 1 && (subset(ta, tb) || subset(tb, ta))) || (d < 0.3 && j > 0);
}

/** Group candidates into places. Grid-bucketed so it stays fast with thousands of candidates. */
export function mergeCandidates(cands) {
  const cell = c => `${Math.floor(c.lat * 10)},${Math.floor(c.lng * 10)}`;
  const buckets = new Map(), places = [];
  for (const c of cands) {
    if (!validCoordinates(c) || typeof c.name !== 'string' || !c.name.trim()) continue;
    const [by, bx] = cell(c).split(',').map(Number);
    const hits = new Set();
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      for (const p of buckets.get(`${by + dy},${bx + dx}`) || []) {
        if (!p.dead && p.members.some(m => samePlace(m, c))) hits.add(p);
      }
    }
    const [first, ...others] = [...hits];
    const target = first || { members: [], keys: new Set() };
    if (!first) places.push(target);
    target.members.push(c);
    for (const o of others) { target.members.push(...o.members); for (const k of o.keys) addTo(k, target); o.dead = true; }
    addTo(cell(c), target);
  }
  function addTo(k, p) {
    p.keys ??= new Set();
    if (p.keys.has(k)) return;
    p.keys.add(k);
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(p);
  }
  return places.filter(p => !p.dead).map(summarise);
}

const SRC_RANK = { wikidata: 0, google: 1, osm: 2, user: 3 };

function summarise({ members }) {
  const g = members.find(m => m.src === 'google');
  const w = members.find(m => m.src === 'wikidata');
  const o = members.find(m => m.src === 'osm');
  const named = [...members].sort((a, b) => (SRC_RANK[a.src] ?? 99) - (SRC_RANK[b.src] ?? 99))[0];
  const pin = g || o || w || members[0];
  const googles = members.filter(m => m.src === 'google');
  const bestG = googles.sort((a, b) => (b.reviews || 0) - (a.reviews || 0))[0];
  return {
    name: named.name,
    lat: pin.lat, lng: pin.lng,
    sources: [...new Set(members.map(m => m.src))],
    refs: members.map(m => ({ src: m.src, id: m.srcId, name: m.name, url: m.url || null })),
    types: [...new Set(members.flatMap(m => m.types || []))],
    queries: [...new Set(googles.map(m => m.query).filter(Boolean))],
    desc: [w?.desc, bestG?.desc, o?.desc].filter(Boolean).join(' · '),
    rating: bestG?.rating ?? null,
    reviews: bestG?.reviews ?? 0,
    status: bestG?.status ?? null,
    wikidata: members.find(m => m.wikidata)?.wikidata || null,
    sitelinks: Math.max(0, ...members.map(m => m.sitelinks || 0)),
    ele: o?.ele ?? null, fee: o?.fee ?? null, openingHours: o?.openingHours ?? null,
    address: bestG?.address || '',
    image: w?.image || null, enwiki: w?.enwiki || null, osmUrl: o?.url || null,
    mapsUrl: bestG?.url || null,
    aliases: [...new Set(members.map(m => m.name))].filter(n => n !== named.name),
  };
}
