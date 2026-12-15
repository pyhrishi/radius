// Auto-trips: "I have this long, build me something good."
// A small orienteering search on the phone. For each good anchor place it grows a trip by cheapest insertion: at every step it adds
// the place that brings the most value per extra minute, as long as the whole day (driving there, between stops, staying, driving home)
// stays inside the time budget. Three profiles give three different trips: greatest hits, hidden gems, and an easy drive.
import { haversineKm } from './engine/geo.js';
import { estimateMins } from './engine/drive.js';
import { stayFor, localLeg } from './plan.js';
import { worth } from './pockets.js';
import { openNow } from './hours.js';

/** How long the person has. total = minutes from leaving to being back; stops = most places worth fitting in; away = how far (minutes one way) the main place should be, so a full day gets you out of town. */
export const LENGTHS = {
  eve: { id: 'eve', label: 'Evening', days: 1, total: 4 * 60, stops: 3, away: 0, note: 'about 4 hours' },
  half: { id: 'half', label: 'Half day', days: 1, total: 7 * 60, stops: 4, away: 40, note: 'about 7 hours' },
  day: { id: 'day', label: 'Full day', days: 1, total: 11 * 60, stops: 6, away: 80, note: 'about 11 hours' },
  wkd: { id: 'wkd', label: 'Weekend', days: 2, total: 16 * 60, stops: 7, away: 110, share: 0.5, note: 'two days and a night away' },
  d3: { id: 'd3', label: '3 days', days: 3, total: 24 * 60, stops: 10, away: 130, share: 0.5, note: 'three days and two nights away' },
};

const gem = p => (p.gemLabel === 'hidden' || p.gemLabel === 'lesser-known' ? 0.5 : 0);
/** What a place is worth under each profile. */
export const PROFILES = {
  hits: { id: 'hits', name: 'Greatest hits', why: 'The best-known places that fit together', value: p => worth(p) + 0.05, drivePenalty: 0.25, share: 0.45 },
  gems: { id: 'gems', name: 'Hidden gems', why: 'Lesser-known places, sources agree they are real', value: p => gem(p) + (1 - Math.min(1, worth(p))) * 0.25 + (p.trust === 'verified' ? 0.2 : 0.08) + (p.image ? 0.05 : 0) + 0.1, drivePenalty: 0.25, share: 0.45 },
  you: { id: 'you', name: 'Picked for you', why: 'Leans towards what you save and visit', value: p => worth(p) + 0.05, drivePenalty: 0.25, share: 0.45, needsTaste: true },
  easy: { id: 'easy', name: 'Easy drive', why: 'Less time in the car, more time there', value: p => worth(p) + 0.05, drivePenalty: 1, share: 0.3 },
};

const usable = p => p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && p.trust !== 'unconfirmed';
const stayOf = (p, anchor) => (p.id === anchor.id ? stayFor(p) : Math.min(stayFor(p), 90));

/** How much a place suits what the person likes: -0.3 to +0.4, from their saves, visits and skips (smart.js taste). 0 until there is enough to go on. */
export const tasteBonus = (t, p) => (t?.ready ? Math.max(-0.3, Math.min(0.4, (t.cat[p.primary] || 0) * 0.4)) : 0);

/** Total minutes of a route: home → stops → home, with stays. Also returns driving minutes. */
export function routeCost(origin, route, loop = true) {
  let prev = origin, drive = 0, stay = 0;
  for (const s of route) { drive += (prev === origin ? estimateMins(haversineKm(origin, s.p)) : localLeg(haversineKm(prev, s.p))); stay += s.stay; prev = s.p; }
  if (loop && prev !== origin) drive += estimateMins(haversineKm(prev, origin));
  return { total: drive + stay, drive };
}
/** The share of the time that may be spent driving: longer trips may drive more, and the easy profile always drives least. */
const shareOf = (len, prof) => (len.share ? len.share * (prof.share / 0.45) : prof.share);

/** Cut a trip into days: stops go into a day until it holds its share of the time, then the night is spent near the last stop. */
export function splitDays(origin, route, nDays, loop = true) {
  const { total } = routeCost(origin, route, loop), per = total / nDays, days = [];
  let cur = [], m = 0, prev = origin;
  const leg = (a, b) => (a === origin || b === origin ? estimateMins(haversineKm(a, b)) : localLeg(haversineKm(a, b)));
  for (const s of route) {
    const lm = leg(prev, s.p);
    if (days.length < nDays - 1 && cur.length && m + lm + s.stay > per) { days.push(cur); cur = []; m = 0; prev = days[days.length - 1].at(-1).p; }
    const l2 = leg(prev, s.p); cur.push(s); m += l2 + s.stay; prev = s.p;
  }
  days.push(cur);
  return days.map((stops, i) => {
    let from = i === 0 ? origin : days[i - 1].at(-1).p, drive = 0, stay = 0;
    for (const s of stops) { drive += leg(from, s.p); stay += s.stay; from = s.p; }
    if (loop && i === days.length - 1) drive += leg(from, origin);
    return { stops, drive, stay, minutes: drive + stay };
  });
}

/** Grow one trip from an anchor. Returns { route, total, drive, value } or null if the anchor alone does not fit. */
function grow(origin, anchor, pool, len, prof, done, loop = true, val = prof.value) {
  const cap = shareOf(len, prof) * len.total;
  let route = [{ p: anchor, stay: stayOf(anchor, anchor) }];
  let cost = routeCost(origin, route, loop);
  if (cost.total > len.total || cost.drive > cap) return null; // cap = most of the time that may be spent driving
  const used = new Set([anchor.id]), kinds = new Set([anchor.primary]);
  while (route.length < len.stops) {
    let best = null;
    for (const c of pool) {
      if (used.has(c.id) || done[c.id]) continue;
      const item = { p: c, stay: stayOf(c, anchor) };
      for (let i = 0; i <= route.length; i++) {
        const cand = [...route.slice(0, i), item, ...route.slice(i)], k = routeCost(origin, cand, loop);
        if (k.total > len.total || k.drive > cap) continue;
        const extra = Math.max(10, k.total - cost.total);
        const ratio = (val(c) + (kinds.has(c.primary) ? 0 : 0.12)) / extra;
        if (!best || ratio > best.ratio) best = { ratio, cand, k, c };
      }
    }
    if (!best) break;
    route = best.cand; cost = best.k; used.add(best.c.id); kinds.add(best.c.primary);
  }
  const value = route.reduce((s, r) => s + val(r.p), 0) + kinds.size * 0.15 - (cost.drive / 60) * prof.drivePenalty;
  return { route, total: cost.total, drive: cost.drive, value, kinds: [...kinds] };
}

/**
 * Three different trips for a time budget. opts: { done:{}, idx (pockets index), kinds:Set|null (only these kinds) }.
 * Anchors are the best places per profile; each trip grows from one anchor, and trips never share more than one stop.
 */
export function buildTrips(origin, places, len, opts = {}) {
  const done = opts.done || {}, want = opts.kinds?.size ? opts.kinds : null;
  const loop = !opts.oneWay, taste = opts.taste?.ready ? opts.taste : null, skip = opts.skipped || {};
  // a place known to be closed at midday on the chosen day is left out (hours we cannot read count as open)
  const openOk = p => !opts.when || !p.openingHours || openNow(p.openingHours, opts.when).open !== false;
  const ok = places.filter(p => usable(p) && !p.far && (!want || want.has(p.primary)) && openOk(p) && !skip[p.id]);
  const okIds = new Set(ok.map(p => p.id)), out = [];
  for (const prof of Object.values(PROFILES)) {
    if (prof.needsTaste && !taste) continue; // "Picked for you" appears once there are enough saves and visits to learn from
    // every profile gets a gentle nudge towards what the person likes; their own profile leans on it harder
    const val = p => prof.value(p) + tasteBonus(taste, p) * (prof.needsTaste ? 2 : 1);
    const reach = p => estimateMins(haversineKm(origin, p));
    const cap = shareOf(len, prof) * len.total, back = loop ? 2 : 1;
    const pick = away => ok.filter(p => !done[p.id] && reach(p) >= away && reach(p) * back <= cap && reach(p) * back + stayFor(p) <= len.total)
      .map(p => ({ p, s: val(p) + (opts.idx ? opts.idx.density(p) * 0.3 : 0) })).sort((a, b) => b.s - a.s).slice(0, 36).map(x => x.p);
    let anchors = opts.anchor ? [opts.anchor] : pick(Math.min(len.away || 0, cap / 2 * 0.6)); // the easy drive may not leave much driving to spend
    if (!anchors.length) anchors = pick(0); // nothing far enough to be worth it: stay closer rather than offer nothing
    let best = null;
    for (const a of anchors) {
      if (!opts.anchor && out.some(t => t.stops.some(s => s.id === a.id))) continue;
      const near = (opts.idx ? opts.idx.near(a, 40) : ok.filter(q => haversineKm(a, q) <= 40)).filter(q => okIds.has(q.id) && (opts.anchor || !out.some(t => t.stops.some(s => s.id === q.id)))); // only places that passed every filter (kinds, hours, hidden)
      const t = grow(origin, a, near, len, prof, done, loop, val);
      if (t && t.route.length >= Math.min(2, len.stops) && (!best || t.value > best.value)) best = { ...t, anchor: a };
    }
    // building from one chosen place, three profiles can land on the same trip: keep it once
    const sig = best && best.route.map(r => r.p.id).sort().join();
    if (best && opts.anchor && out.some(t => t.sig === sig)) best = null;
    if (best) out.push({ sig, profile: prof.id, name: prof.name, why: prof.why, anchor: best.anchor, total: best.total, drive: best.drive, kinds: best.kinds,
      loop, oneWay: !loop, nights: len.days - 1, days: splitDays(origin, best.route, len.days, loop).map(d => ({ drive: d.drive, minutes: d.minutes, stops: d.stops.map(r => ({ id: r.p.id, stay: r.stay, place: r.p })) })),
      stops: best.route.map(r => ({ id: r.p.id, stay: r.stay, place: r.p })) });
  }
  return out;
}
