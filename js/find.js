// Finding a place by name among everything Radius knows here: the scan, what you saved, where you have been and places you added.
// Pure: no DOM, no network. Fast enough to run on every key press over the 28,000 places around Paris.
import { fold } from './worldcities.js';
import { editDistance } from './extras.js';
import { notability } from './smart.js';

const flat = s => fold(s).replace(/['’.]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const memo = new WeakMap();
const info = p => { let i = memo.get(p); if (!i) { const n = flat(p.name), a = (p.aliases || []).map(flat).filter(Boolean); i = { n, a, all: [n, ...a] }; memo.set(p, i); } return i; };
// "Nandi hills", "nandihills" and "Nandi Hill" are the same wish
const squash = s => s.replace(/ /g, '');

/** How well a name answers the text: 0 (no) to 100 (exactly this). */
export function matchScore(p, q) {
  const words = q.split(' '), sq = squash(q); let best = 0;
  info(p).all.forEach((n, i) => {
    let s = 0; const parts = n.split(' ');
    if (n === q) s = 100;
    else if (squash(n) === sq) s = 96;
    else if (n.startsWith(q + ' ')) s = 90;
    else if (n.startsWith(q)) s = 86;
    else if (squash(n).startsWith(sq) && sq.length >= 4) s = 80;
    else if (words.every(w => parts.some(x => x.startsWith(w)))) s = 74 - Math.min(10, parts.length - words.length);
    else if (q.length >= 3 && n.includes(q)) s = 55;
    if (s) best = Math.max(best, s - (i ? 4 : 0));   // a former or local name counts almost as much
  });
  return best;
}
const slackFor = w => (w.length >= 8 ? 2 : w.length >= 4 ? 1 : 0);
/** True when every word of the text is within a typo or two of a word in the name ("Sinhgad", "Nandhi hils"). */
function nearly(p, words) {
  return info(p).all.some(n => { const parts = n.split(' '); return words.every(w => parts.some(x => { const k = slackFor(w); return Math.abs(x.length - w.length) <= k + 1 && (editDistance(w, x) <= k || (x.length > w.length && editDistance(w, x.slice(0, w.length)) <= Math.min(1, k))); })); });
}

/** Best matches first: how well the name fits, then how well known and how near. Typos are only tried when little fits. */
export function findPlaces(text, places, { limit = 12 } = {}) {
  const q = flat(text); if (q.length < 2) return [];
  const rank = p => notability(p) * 9 + (p.mine ? 6 : 0) - Math.min(4, (p.crowKm ?? 0) / 100), seen = new Set(), hits = [];
  for (const p of places) { if (!p?.name || seen.has(p.id)) continue; const s = matchScore(p, q); if (s) { seen.add(p.id); hits.push({ p, s: s + rank(p) }); } }
  if (hits.length < 3 && q.length >= 4) {
    const words = q.split(' ');
    for (const p of places) if (p?.name && !seen.has(p.id) && nearly(p, words)) { seen.add(p.id); hits.push({ p, s: 30 + rank(p) }); }
  }
  return hits.sort((a, b) => b.s - a.s).slice(0, limit).map(h => h.p);
}

const TOWN = /^(city|town|village|municipality|suburb|state|country|county|region|district|state_district|administrative|province|postcode|hamlet|neighbourhood|quarter)$/;
const NOT_A_VISIT = new Set(['railway', 'highway', 'shop', 'office', 'emergency', 'power', 'telecom', 'barrier', 'landuse']);
/** One answer from the world-wide search as a place that can be opened, plus whether it is a town (better used as a start point). */
export function fromWorld(x) {
  const name = x.namedetails?.['name:en'] || x.name || (x.display_name || '').split(',')[0], lat = Number(x.lat), lng = Number(x.lon);
  if (!name || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const cls = x.category || x.class || '', type = x.type || '', t = x.extratags || {};
  if (NOT_A_VISIT.has(cls)) return null;
  return { town: TOWN.test(x.addresstype || type) || cls === 'boundary' && type === 'administrative',
    sub: (x.display_name || '').split(',').slice(1).map(s => s.trim()).filter(Boolean).slice(-3).join(', '), cc: x.address?.country_code || '',
    cand: { src: 'osm', srcId: `${x.osm_type}/${x.osm_id}`, name, lat, lng, types: [`${cls}=${type}`], desc: '', wikidata: /^Q\d+$/.test(t.wikidata || '') ? t.wikidata : null, openingHours: t.opening_hours || null, fee: t.fee || null, sitelinks: 0,
      url: `https://www.openstreetmap.org/${x.osm_type}/${x.osm_id}` } };
}
