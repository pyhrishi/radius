// Auto-trips: "I have this long, build me something good."
// A small orienteering search on the phone. For each good anchor place it grows a trip by cheapest insertion: at every step it adds
// the place that brings the most value per extra minute, as long as the whole day (driving there, between stops, staying, driving home)
// stays inside the time budget. Three profiles give three different trips: greatest hits, hidden gems, and an easy drive.
import { haversineKm } from './engine/geo.js';
import { estimateMins } from './engine/drive.js';
import { stayFor, localLeg } from './plan.js';
import { worth } from './pockets.js';

/** How long the person has. total = minutes from leaving to being back; stops = most places worth fitting in; away = how far (minutes one way) the main place should be, so a full day gets you out of town. */
export const LENGTHS = {
  eve: { id: 'eve', label: 'Evening', total: 4 * 60, stops: 3, away: 0, note: 'about 4 hours' },
  half: { id: 'half', label: 'Half day', total: 7 * 60, stops: 4, away: 40, note: 'about 7 hours' },
  day: { id: 'day', label: 'Full day', total: 11 * 60, stops: 6, away: 80, note: 'about 11 hours' },
};

const gem = p => (p.gemLabel === 'hidden' || p.gemLabel === 'lesser-known' ? 0.5 : 0);
/** What a place is worth under each profile. */
export const PROFILES = {
  hits: { id: 'hits', name: 'Greatest hits', why: 'The best-known places that fit together', value: p => worth(p) + 0.05, drivePenalty: 0.25, share: 0.45 },
  gems: { id: 'gems', name: 'Hidden gems', why: 'Lesser-known places, sources agree they are real', value: p => gem(p) + (1 - Math.min(1, worth(p))) * 0.25 + (p.trust === 'verified' ? 0.2 : 0.08) + (p.image ? 0.05 : 0) + 0.1, drivePenalty: 0.25, share: 0.45 },
  easy: { id: 'easy', name: 'Easy drive', why: 'Less time in the car, more time there', value: p => worth(p) + 0.05, drivePenalty: 1, share: 0.3 },
};

const usable = p => p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && p.trust !== 'unconfirmed';
const stayOf = (p, anchor) => (p.id === anchor.id ? stayFor(p) : Math.min(stayFor(p), 90));

/** Total minutes of a route: home → stops → home, with stays. Also returns driving minutes. */
export function routeCost(origin, route) {
  let prev = origin, drive = 0, stay = 0;
  for (const s of route) { drive += (prev === origin ? estimateMins(haversineKm(origin, s.p)) : localLeg(haversineKm(prev, s.p))); stay += s.stay; prev = s.p; }
  drive += prev === origin ? 0 : estimateMins(haversineKm(prev, origin));
  return { total: drive + stay, drive };
}

/** Grow one trip from an anchor. Returns { route, total, drive, value } or null if the anchor alone does not fit. */
function grow(origin, anchor, pool, len, prof, done) {
  let route = [{ p: anchor, stay: stayOf(anchor, anchor) }];
  let cost = routeCost(origin, route);
  if (cost.total > len.total || cost.drive > prof.share * len.total) return null; // share = most of the day that may be spent driving
  const used = new Set([anchor.id]), kinds = new Set([anchor.primary]);
  while (route.length < len.stops) {
    let best = null;
    for (const c of pool) {
      if (used.has(c.id) || done[c.id]) continue;
      const item = { p: c, stay: stayOf(c, anchor) };
      for (let i = 0; i <= route.length; i++) {
        const cand = [...route.slice(0, i), item, ...route.slice(i)], k = routeCost(origin, cand);
        if (k.total > len.total || k.drive > prof.share * len.total) continue;
        const extra = Math.max(10, k.total - cost.total);
        const ratio = (prof.value(c) + (kinds.has(c.primary) ? 0 : 0.12)) / extra;
        if (!best || ratio > best.ratio) best = { ratio, cand, k, c };
      }
    }
    if (!best) break;
    route = best.cand; cost = best.k; used.add(best.c.id); kinds.add(best.c.primary);
  }
  const value = route.reduce((s, r) => s + prof.value(r.p), 0) + kinds.size * 0.15 - (cost.drive / 60) * prof.drivePenalty;
  return { route, total: cost.total, drive: cost.drive, value, kinds: [...kinds] };
}

/**
 * Three different trips for a time budget. opts: { done:{}, idx (pockets index), kinds:Set|null (only these kinds) }.
 * Anchors are the best places per profile; each trip grows from one anchor, and trips never share more than one stop.
 */
export function buildTrips(origin, places, len, opts = {}) {
  const done = opts.done || {}, want = opts.kinds?.size ? opts.kinds : null;
  const ok = places.filter(p => usable(p) && !p.far && (!want || want.has(p.primary)));
  const out = [];
  for (const prof of Object.values(PROFILES)) {
    const reach = p => estimateMins(haversineKm(origin, p));
    const pick = away => ok.filter(p => !done[p.id] && reach(p) >= away && reach(p) * 2 <= prof.share * len.total && reach(p) * 2 + stayFor(p) <= len.total)
      .map(p => ({ p, s: prof.value(p) + (opts.idx ? opts.idx.density(p) * 0.3 : 0) })).sort((a, b) => b.s - a.s).slice(0, 36).map(x => x.p);
    let anchors = pick(Math.min(len.away || 0, (prof.share * len.total) / 2 * 0.6)); // the easy drive may not leave much driving to spend
    if (!anchors.length) anchors = pick(0); // nothing far enough to be worth it: stay closer rather than offer nothing
    let best = null;
    for (const a of anchors) {
      if (out.some(t => t.stops.some(s => s.id === a.id))) continue;
      const near = (opts.idx ? opts.idx.near(a, 40) : ok.filter(q => haversineKm(a, q) <= 40)).filter(q => (!want || want.has(q.primary)) && usable(q) && !out.some(t => t.stops.some(s => s.id === q.id)));
      const t = grow(origin, a, near, len, prof, done);
      if (t && t.route.length >= Math.min(2, len.stops) && (!best || t.value > best.value)) best = { ...t, anchor: a };
    }
    if (best) out.push({ profile: prof.id, name: prof.name, why: prof.why, anchor: best.anchor, total: best.total, drive: best.drive, kinds: best.kinds,
      stops: best.route.map(r => ({ id: r.p.id, stay: r.stay, place: r.p })) });
  }
  return out;
}
