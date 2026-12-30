// What the app knows about a place beyond its name: how sure it is that it exists, what kind of day it suits, how busy it
// tends to be, and what to watch out for. Pure functions; every claim here is a rule of thumb and is worded as one.

import { notability, smartScore, diversify } from './smart.js';

const NON_OUTING = /\b(atm|bank|branch|office|offices|school|college|university|hospital|clinic|pharmacy|police|post office|petrol|gas station|fuel|parking|garage|workshop|showroom|apartments?|residency|enclave|layout|extension|industrial|factory|warehouse|godown|cold storage|bus stop|bus stand|railway station|toll|substation|transformer)\b/i;
/** True for names that are plainly a service, a business or a building, not somewhere to go. Used on top of the type rules. */
export const isNonOutingName = name => NON_OUTING.test(String(name || ''));

/**
 * How sure we are about a place, 0 to 100, with the reasons. Weighted: sources that agree (35), Wikipedia languages (25),
 * a photo (10), a Wikipedia article (10), hours or entry details from a map (10), a Wikidata record (10). Subtracts for being flagged closed.
 */
export function qualityScore(p) {
  const why = []; let s = 0;
  const src = (p.sources || []).length;
  if (src >= 2) { s += 35; why.push([35, `${src} independent sources agree`]); } else if (src === 1) { s += 12; why.push([12, 'one source only']); }
  const n = Math.round(notability(p) * 25);
  if (n) { s += n; why.push([n, `covered in ${p.sitelinks} Wikipedia languages`]); }
  if (p.image) { s += 10; why.push([10, 'has a photo']); }
  if (p.enwiki) { s += 10; why.push([10, 'has an English Wikipedia article']); }
  if (p.openingHours || p.fee || p.ele) { s += 10; why.push([10, 'hours, fee or height listed on the map']); }
  if (p.wikidata) { s += 10; why.push([10, 'has a Wikidata record']); }
  if (p.status && p.status !== 'OPERATIONAL') { s -= 40; why.push([-40, 'listed as closed']); }
  if (p.reported) { s -= 30; why.push([-30, 'you reported a problem']); }
  const score = Math.max(0, Math.min(100, s));
  return { score, level: score >= 70 ? 'high' : score >= 40 ? 'medium' : 'low', why: why.sort((a, b) => Math.abs(b[0]) - Math.abs(a[0])) };
}

/** What to watch for in a given month, from that area's monthly rain (mm) and daytime high (°C). */
export function seasonNotes(p, climate, month) {
  if (!climate) return [];
  const rain = climate.rain?.[month], hi = climate.tmax?.[month], out = [];
  const outdoors = ['hills', 'water', 'adventure', 'wildlife'].includes(p.primary);
  if (outdoors && rain >= 250) out.push('Heaviest rain of the year: trails and viewpoints can be slippery or closed.');
  if (p.primary === 'wildlife' && rain >= 200) out.push('Some reserves close in the wettest months; check before you go.');
  if (['hills', 'adventure', 'history'].includes(p.primary) && hi >= 36) out.push('Very hot: go at sunrise and carry water.');
  if (hi != null && hi <= 8 && outdoors) out.push('Cold: layers, and check that roads are open.');
  return out;
}

const text = p => `${p.name} ${p.desc || ''} ${(p.types || []).join(' ')} ${(p.aliases || []).join(' ')}`.toLowerCase();
export const MOODS = [
  { id: 'quiet', label: 'Quiet', f: p => (p.gemLabel === 'hidden' || p.gemLabel === 'lesser-known') && ['hills', 'water', 'wildlife', 'spiritual', 'history'].includes(p.primary) },
  { id: 'kids', label: 'With kids', f: p => /park|zoo|museum|garden|aquarium|theme|beach|lake|science|planetarium|boating/.test(text(p)) || p.primary === 'drives' },
  { id: 'romantic', label: 'Romantic', f: p => /view|sunset|lake|fall|garden|palace|beach|point/.test(text(p)) || p.primary === 'water' },
  { id: 'photo', label: 'Photography', f: p => !!p.image && (['hills', 'water', 'history', 'spiritual'].includes(p.primary) || /view|point|palace|fort|temple|fall/.test(text(p))) },
  { id: 'thrill', label: 'Adventure', f: p => p.primary === 'adventure' || /trek|rapid|zip|climb|cave|canyon|peak|rafting|paraglid/.test(text(p)) },
];
export const moodsOf = p => MOODS.filter(m => m.f(p)).map(m => m.id);

/**
 * How busy a place tends to be at a moment: from how famous it is, the day and the hour. An estimate, and it says so in its words.
 * { level: 'quiet'|'moderate'|'busy', tip }
 */
export function crowdLevel(p, date = new Date(), holiday = false) {
  const weekend = holiday || [0, 6].includes(date.getDay()), h = date.getHours();
  let s = notability(p) * 0.55 + (weekend ? 0.3 : 0) + (h >= 10 && h <= 16 ? 0.15 : h < 8 ? -0.2 : 0);
  if (['wildlife', 'hills'].includes(p.primary)) s -= 0.08;
  const level = s >= 0.7 ? 'busy' : s >= 0.4 ? 'moderate' : 'quiet';
  const tip = level === 'busy' ? 'Usually busy late morning to afternoon, most of all on weekends. Go early or on a weekday.'
    : level === 'moderate' ? 'Fills up at weekends; mornings are calmer.' : 'Rarely crowded.';
  return { level, tip };
}

/**
 * Places that suit today, right now: fine weather, close enough to get there, see it and get back in the daylight that is left.
 * `daylightMins` is null when unknown (then up to 2 h 30 away is allowed).
 */
export function todayPicks(places, { taste = null, month = 0, daylightMins = null, n = 5, stayMins = 90 } = {}) {
  const reach = daylightMins == null ? 150 : Math.max(0, (daylightMins - stayMins) / 2);
  const pool = places.filter(p => p.trust !== 'unconfirmed' && (p.driveMins ?? 999) <= reach && (!p.verdict || p.verdict.ok) && (p.openNow?.open !== false))
    .map(p => ({ p, s: smartScore(p, taste, month) })).sort((a, b) => b.s - a.s);
  return { picks: diversify(pool, n), reachMins: Math.round(reach) };
}
