// The on-device brain: learns taste from saves and trips, ranks places, groups saved places into days,
// and tracks badges. Worked out on the device; no server is asked.
import { haversineKm } from './engine/geo.js';

/** Trip types, by estimated drive time each way. */
export const TRIPS = [
  { id: '1', name: 'Evening out', range: 'Up to about 1 h 15 away', max: 75 },
  { id: '2', name: 'Half day', range: '1 h 15 to 2 h 30 away', max: 150 },
  { id: '3', name: 'Day trip', range: '2 h 30 to 4 h away', max: 240 },
  { id: '4', name: 'Weekend away', range: 'Over 4 h: stay a night', max: Infinity },
];
export const tripOf = mins => TRIPS.find(t => (mins ?? 0) <= t.max);

const RW = { 1: -0.5, 2: 0.5, 3: 2, 4: 3, 5: 4 };
/** What you like, from what you save (1 point) and where you go (2 points). */
export function taste(saved, done, skipped = {}, ratings = {}, since = 0) {
  const cat = {}, names = {}, kinds = {};
  let gems = 0, n = 0;
  const seen = new Set(Object.keys(done || {}));
  const add = (p, w, how) => {
    if (!p) return;
    n++;
    cat[p.primary] = (cat[p.primary] || 0) + w;
    for (const c of p.cats || []) if (c !== p.primary) cat[c] = (cat[c] || 0) + w * 0.3;
    if (p.gemLabel === 'hidden' || p.gemLabel === 'lesser-known') gems++;
    if (!names[p.primary] || how === 'went' || how === 'loved') { names[p.primary] = p.name; kinds[p.primary] = how; }
  };
  for (const s of Object.values(saved)) if ((s.savedAt || 0) >= since) add(s.place, 1, 'saved');
  for (const [id, d] of Object.entries(done)) if ((d.at || 0) >= since) { const r = ratings[id]; add(d.place, r ? RW[r] : 2, r >= 4 ? 'loved' : 'went'); }
  for (const k of Object.values(skipped)) if (k.place && (k.at || 0) >= since) { cat[k.place.primary] = (cat[k.place.primary] || 0) - 0.7; n++; }
  const max = Math.max(1, ...Object.values(cat));
  for (const k in cat) cat[k] /= max;
  return { cat, names, kinds, seen, n, gemShare: n ? gems / n : 0, ready: n >= 2 };
}

/** How notable a place is on its own, 0 to 1: Wikipedia languages on a log scale (6 languages is about 0.45, 40 is about 0.9). */
export const notability = p => Math.min(1, Math.log2(1 + (p.sitelinks || 0)) / Math.log2(1 + 60));

/** One number for "how good a pick is this right now, for you". Notable, in season, fine weather, a photo, sure it exists, and not a long drive. */
export function smartScore(p, t, month) {
  let s = (p.fits ? p.fits[month] * 0.35 : 0.15)
    + (p.verdict ? (p.verdict.ok ? 0.3 : -0.3) : 0)
    + (p.image ? 0.2 : 0)
    + notability(p) * 0.3
    + (1 - (p.fame ?? 0.5)) * 0.05
    + ({ verified: 0.1, likely: 0.05 }[p.trust] || -0.15)
    + (p.landmark ? 0.3 : 0)
    - Math.min(1, (p.driveMins ?? 0) / 300) * 0.12;
  if (t?.seen?.has(p.id)) s -= 0.5;   // somewhere you have already been is rarely the next suggestion
  if (t?.ready) {
    s += (t.cat[p.primary] || 0) * 0.45;
    if (t.gemShare > 0.5 && (p.gemLabel === 'hidden' || p.gemLabel === 'lesser-known')) s += 0.1;
  }
  return s;
}

/** A short, honest reason a place is suggested; varied so a list does not repeat itself. */
export function reasonFor(p, t) {
  if (p.landmark) return `One of the places ${p.landmark} is known for`;
  const why = [];
  if (t?.ready && (t.cat[p.primary] || 0) >= 0.5 && t.names[p.primary] && t.names[p.primary] !== p.name)
    why.push(t.kinds[p.primary] === 'loved' ? `Like ${t.names[p.primary]}, which you loved` : t.kinds[p.primary] === 'went' ? `Like ${t.names[p.primary]}, where you went` : `Like ${t.names[p.primary]}, which you saved`);
  if (p.inSeason && p.verdict?.ok) why.push('In season, and the weather looks good');
  else if (p.inSeason) why.push('Best around this time of year');
  else if (p.verdict?.ok) why.push(`${p.verdict.word} that day`);
  if (p.gemLabel === 'hidden' && p.trust !== 'unconfirmed') why.push('Barely known, but sources agree');
  if (!why.length) return '';
  let h = 0; for (const c of p.id || p.name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return why[h % why.length];
}

/**
 * Pick n from scored places so the list is a good mix, not ten waterfalls on one hillside: each pick lowers the score of
 * what is left that is the same kind (0.12 each) or within 8 km of it (0.2 each), and a kind never fills more than `perKind` slots.
 * Greedy and exact enough for lists of ten; runs in O(n x pool) on the top of the pool only.
 */
export function diversify(scored, n, { perKind = 3, kindPenalty = 0.12, nearPenalty = 0.2, nearKm = 8, pool = 120 } = {}) {
  const left = scored.slice(0, pool).map(x => ({ ...x })), out = [], kinds = {};
  while (out.length < n && left.length) {
    let best = -1;
    for (let i = 0; i < left.length; i++) if ((kinds[left[i].p.primary] || 0) < perKind && (best < 0 || left[i].s > left[best].s)) best = i;
    if (best < 0) break;
    const [pick] = left.splice(best, 1);
    out.push(pick.p); kinds[pick.p.primary] = (kinds[pick.p.primary] || 0) + 1;
    for (const x of left) {
      if (x.p.primary === pick.p.primary) x.s -= kindPenalty;
      if (x.p.lat != null && pick.p.lat != null && haversineKm(x.p, pick.p) <= nearKm) x.s -= nearPenalty;
    }
  }
  return out;
}

/** Picks for you: not done, not saved, sure enough, and a good mix of kinds and places. */
export function forYou(places, t, done, saved, month, n = 10) {
  const pool = places.filter(p => !done[p.id] && !saved[p.id] && p.trust !== 'unconfirmed')
    .map(p => ({ p, s: smartScore(p, t, month) })).sort((a, b) => b.s - a.s);
  return diversify(pool, n);
}

/** Saved places close enough to each other to fit in one day out (each within 35 km of the first). */
export function dayGroups(places, km = 35) {
  const left = [...places].sort((a, b) => (b.crowKm ?? 0) - (a.crowKm ?? 0)), groups = [];
  while (left.length) {
    const a = left.shift();
    const near = left.filter(p => haversineKm(a, p) <= km).slice(0, 3);
    if (near.length) { groups.push([a, ...near]); for (const p of near) left.splice(left.indexOf(p), 1); }
  }
  return groups;
}

/** Badges earned from trips. Each has a goal and shows progress until it is earned. */
const BADGES = [
  { id: 'first', name: 'First trip', cat: 'drives', goal: 1, count: ds => ds.length },
  { id: 'falls', name: 'Waterfall chaser', cat: 'water', goal: 3, count: ds => ds.filter(p => p.primary === 'water').length },
  { id: 'hills', name: 'Hill hopper', cat: 'hills', goal: 3, count: ds => ds.filter(p => p.primary === 'hills').length },
  { id: 'history', name: 'Fort finder', cat: 'history', goal: 3, count: ds => ds.filter(p => p.primary === 'history').length },
  { id: 'spiritual', name: 'Temple trail', cat: 'spiritual', goal: 3, count: ds => ds.filter(p => p.primary === 'spiritual').length },
  { id: 'wild', name: 'Into the wild', cat: 'wildlife', goal: 2, count: ds => ds.filter(p => p.primary === 'wildlife').length },
  { id: 'gems', name: 'Gem hunter', cat: 'night-sky', goal: 3, count: ds => ds.filter(p => p.gemLabel === 'hidden' || p.gemLabel === 'lesser-known').length },
  { id: 'rings', name: 'Near and far', cat: 'adventure', goal: 4, count: ds => new Set(ds.map(p => tripOf(p.driveMins).id)).size },
  { id: 'kinds', name: 'All-rounder', cat: 'crafts', goal: 5, count: ds => new Set(ds.map(p => p.primary)).size },
  { id: 'ten', name: 'Ten trips', cat: 'farms', goal: 10, count: ds => ds.length },
];
export function badges(donePlaces) {
  return BADGES.map(b => { const have = Math.min(b.goal, b.count(donePlaces)); return { ...b, have, earned: have >= b.goal }; });
}
