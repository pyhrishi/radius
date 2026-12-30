// Merge candidates from all sources into places. Same thinking as the Phase 0 dedupe, made generic:
// two records are one place when they are close AND their names agree, or when they share a Wikidata id.

import { haversineKm } from './geo.js';

const STOP = new Set(('the of and a an in at on to sri shri st saint temple falls fall waterfall hill hills mount mt peak fort lake dam river ' +
  'reservoir park national sanctuary wildlife bird view viewpoint point trek trail camp heritage site centre center museum ' +
  'betta durga kere malai konda gudda kote cave caves church view state forest reserve mandir devasthan devasthana sansthan gudi math mutt').split(' '));
// Kannada and Marathi place names often fuse the word for hill, fort or lake: Nandidurga = Nandi + durga.
const SUFFIX = /(durga|droog|drug|betta|gudda|konda|malai|kote|kere|giri|gad|garh)$/;

export function tokens(name) {
  return new Set((name || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/\(.*?\)/g, ' ').match(/[a-z0-9]+/g)?.map(t => (t.length >= 8 && SUFFIX.test(t) ? t.replace(SUFFIX, '') : t)).filter(t => t.length > 2 && !STOP.has(t)) || []);
}

// What kind of thing a name says it is, so a fort and the lake below it (same root word) stay apart.
const KIND = [['water', /(kere|lake|tank|dam|reservoir|sagar|sarovar|talav|falls?|waterfall)\b|kere$/], ['hill', /\b(hills?|peak|mount|betta|gudda|konda|malai|giri)\b|(betta|gudda|konda|malai|giri)\b/], ['fort', /\b(fort|kote|gad|garh)\b/], ['hillfort', /durga|droog|drug\b/], ['temple', /\b(temple|mandir|gudi|devasthana?|math|mutt)\b/]];
const kindOf = name => { const n = (name || '').toLowerCase(); return KIND.find(([, rx]) => rx.test(n))?.[0] || null; };
const KIND_OK = { hillfort: ['hill', 'fort', 'hillfort'], hill: ['hill', 'hillfort'], fort: ['fort', 'hillfort'], water: ['water'], temple: ['temple'] };
const kindsAgree = (a, b) => { const x = kindOf(a), y = kindOf(b); return !x || !y || KIND_OK[x].includes(y); };

const jaccard = (a, b) => { let i = 0; for (const t of a) if (b.has(t)) i++; return i / (a.size + b.size - i || 1); };
const subset = (a, b) => [...a].every(t => b.has(t));

// Tokens and kind are worked out once per record: in a dense city the same record is compared thousands of times.
const memo = new WeakMap();
// Spelling varies between sources ("Mysore"/"Mysuru", "Shivanasamudra"/"Sivanasamudram"): compare the consonant skeleton too.
const skeleton = flat => flat.replace(/ph/g, 'f').replace(/[wz]/g, m => (m === 'w' ? 'v' : 'j')).replace(/([a-z])h/g, '$1').replace(/[aeiouy]/g, '').replace(/(.)\1+/g, '$1');
const info = c => { let i = memo.get(c); if (!i) { const flat = [...tokens(c.name)].join(''); i = { t: tokens(c.name), k: kindOf(c.name), flat, sk: skeleton(flat) }; memo.set(c, i); } return i; };

export function samePlace(a, b) {
  if (a.wikidata && b.wikidata) return a.wikidata === b.wikidata;
  // cheap box test before any trigonometry: 8 km is about 0.072 degrees of latitude
  const dLat = Math.abs(a.lat - b.lat);
  if (dLat > 0.075) return false;
  const d = haversineKm(a, b);
  if (d > 8) return false;
  const ia = info(a), ib = info(b);
  if (ia.k && ib.k && !KIND_OK[ia.k].includes(ib.k)) return false;
  const ta = ia.t, tb = ib.t;
  if (!ta.size || !tb.size) return d < 0.15 && (a.name || '').toLowerCase() === (b.name || '').toLowerCase();
  const j = jaccard(ta, tb);
  if (j === 1 || ia.flat === ib.flat) return true; // also "Anandsagar" = "Anand Sagar"                                      // same distinctive words, within 8 km
  if (d > 2.5) return false;
  if (d < 1.5 && ia.sk.length >= 4 && ia.sk === ib.sk) return true;   // same name, spelled differently
  return j >= 0.5 || (d < 1 && (subset(ta, tb) || subset(tb, ta))) || (d < 0.3 && j > 0);
}

/** Group candidates into places. Grid-bucketed so it stays fast with thousands of candidates. */
export function mergeCandidates(cands) {
  const cell = c => `${Math.floor(c.lat * 10)},${Math.floor(c.lng * 10)}`; // ~11 km buckets
  const buckets = new Map(), places = [];
  for (const c of cands) {
    if (c.lat == null || c.lng == null || !c.name) continue;
    const [by, bx] = cell(c).split(',').map(Number);
    // every existing group this record belongs to; if it bridges two groups, they are one place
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

const OPEN = /^(yes|permissive|public|designated|destination)$/i;   // nothing to warn about
const SRC_RANK = { wikidata: 0, google: 1, osm: 2, user: 3 };

function summarise({ members }) {
  const g = members.find(m => m.src === 'google');
  const w = members.find(m => m.src === 'wikidata');
  const o = members.find(m => m.src === 'osm');
  // Name: Wikidata's English label if there is one, else Google's, else OSM's.
  const named = [...members].sort((a, b) => SRC_RANK[a.src] - SRC_RANK[b.src])[0];
  // Pin: Google's (it is what people navigate to), else OSM's, else Wikidata's.
  const pin = g || o || w;
  const googles = members.filter(m => m.src === 'google');
  const bestG = googles.sort((a, b) => (b.reviews || 0) - (a.reviews || 0))[0];
  return {
    name: named.name,
    lat: pin.lat, lng: pin.lng,
    sources: [...new Set(members.map(m => m.src))],
    refs: members.map(m => ({ src: m.src, id: m.srcId, name: m.name, url: m.url || null })),
    types: [...new Set(members.flatMap(m => m.types || []))],
    queries: [...new Set(googles.map(m => m.query))],
    desc: [w?.desc, bestG?.desc, o?.desc].filter(Boolean).join(' · '),
    rating: bestG?.rating ?? null,
    reviews: bestG?.reviews ?? 0,
    status: bestG?.status ?? null,
    wikidata: members.find(m => m.wikidata)?.wikidata || null,
    sitelinks: Math.max(0, ...members.map(m => m.sitelinks || 0)),
    access: members.map(m => m.access).find(a => a && !OPEN.test(a)) || null,
    ele: o?.ele ?? null, fee: o?.fee ?? null, openingHours: o?.openingHours ?? null,
    address: bestG?.address || '',
    image: w?.image || null, enwiki: w?.enwiki || null, osmUrl: o?.url || null,
    mapsUrl: bestG?.url || null,
    aliases: [...new Set(members.map(m => m.name))].filter(n => n !== named.name),
  };
}
