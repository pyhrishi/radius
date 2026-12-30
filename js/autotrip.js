// Auto-trips: "I have this long, build me something good."
//
// A small orienteering search that runs on the phone, tuned to be fast (a few milliseconds per trip):
//  1. value:    every place gets one number from the app's own brain (smartScore: season, weather that day, trust, notability, photo,
//               landmark, taste), reshaped by the profile (greatest hits, hidden gems, easy drive, picked for you, your saved list).
//  2. grow:     from a good anchor, add the place with the best value per extra minute, using cheapest insertion with O(1) cost changes
//               and a pruned candidate pool, until the day is full. Driving is capped to a share of the day.
//  3. order:    stops are re-ordered for the time of day: sunrise places first, sunset and night sky last, heat-sensitive climbs early,
//               and nothing reached when it is closed or after dark.
//  4. explain:  every trip says why it was picked, from facts about its stops.
import { haversineKm, approxKm } from './engine/geo.js';
import { stayFor, localLeg, homeLeg } from './plan.js';
import { notability, smartScore } from './smart.js';
import { openNow, dayHours } from './hours.js';

/** How long the person has. total = minutes from leaving to being back; stops = most places worth fitting in; away = how far (minutes one way) the main place should be, so a full day gets you out of town. */
export const LENGTHS = {
  eve: { id: 'eve', label: 'Evening', days: 1, total: 4 * 60, stops: 3, away: 0, start: 15 * 60, note: 'about 4 hours' },
  half: { id: 'half', label: 'Half day', days: 1, total: 7 * 60, stops: 4, away: 40, start: 8 * 60 + 30, note: 'about 7 hours' },
  day: { id: 'day', label: 'Full day', days: 1, total: 11 * 60, stops: 6, away: 80, start: 7 * 60 + 30, note: 'about 11 hours' },
  wkd: { id: 'wkd', label: 'Weekend', days: 2, total: 16 * 60, stops: 7, away: 110, share: 0.5, start: 7 * 60 + 30, note: 'two days and a night away' },
  d3: { id: 'd3', label: '3 days', days: 3, total: 24 * 60, stops: 10, away: 130, share: 0.5, start: 7 * 60 + 30, note: 'three days and two nights away' },
};

const gem = p => (p.gemLabel === 'hidden' || p.gemLabel === 'lesser-known' ? 1 : 0);
/** What a place is worth under each profile. `b` is its base value (from smartScore) and `c` the context. */
export const PROFILES = {
  hits: { id: 'hits', name: 'Greatest hits', why: 'The best-known places that fit together', value: (p, b) => b + (p.landmark ? 0.15 : 0), share: 0.45, penalty: 0.25 },
  gems: { id: 'gems', name: 'Hidden gems', why: 'Lesser-known places that more than one source agrees are real', value: (p, b) => b * 0.5 + gem(p) * 0.5 + (1 - Math.min(1, notability(p))) * 0.25 + (p.trust === 'verified' ? 0.15 : 0), share: 0.45, penalty: 0.25 },
  you: { id: 'you', name: 'Picked for you', why: 'Leans towards what you save and visit', value: (p, b, c) => b + tasteBonus(c.taste, p) * 2, share: 0.45, penalty: 0.25, needs: c => !!c.taste },
  mine: { id: 'mine', name: 'From your saved list', why: 'Places you saved, joined into one outing', value: (p, b, c) => b + (c.saved[p.id] ? 1.2 : 0), share: 0.45, penalty: 0.25, needs: c => Object.keys(c.saved).length >= 2 },
  easy: { id: 'easy', name: 'Easy drive', why: 'Less time in the car, more time there', value: (p, b) => b, share: 0.3, penalty: 1 },
};

/** How much a place suits what the person likes: -0.3 to +0.4, from their saves, visits and skips (smart.js taste). 0 until there is enough to go on. */
export const tasteBonus = (t, p) => (t?.ready ? Math.max(-0.3, Math.min(0.4, (t.cat[p.primary] || 0) * 0.4)) : 0);

const usable = p => p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && p.trust !== 'unconfirmed';
const stayOf = (p, anchor) => (p.id === anchor.id ? stayFor(p) : Math.min(stayFor(p), 90));
const shareOf = (len, prof) => (len.share ? len.share * (prof.share / 0.45) : prof.share);
const hhmm = x => { if (!x) return null; const [h, m] = String(x).split(':').map(Number); return Number.isFinite(h) ? h * 60 + (m || 0) : null; };

// ---------- legs ----------
/** Drive minutes between two points, cached for one planning run. The home point has id 'H'. */
function legger(H) {
  const memo = new Map();
  return (a, b) => {
    const k = a.id < b.id ? a.id + '|' + b.id : b.id + '|' + a.id;
    let v = memo.get(k);
    if (v === undefined) { const km = haversineKm(a, b); v = a.id === 'H' || b.id === 'H' ? homeLeg(km, a.id === 'H' ? b : a) : localLeg(km); memo.set(k, v); }
    return v;
  };
}
const asHome = o => ({ id: 'H', lat: o.lat, lng: o.lng, label: o.label });

/** Total minutes of a route of {p, stay}: home → stops → home (or ending at the last stop). Also the driving minutes. */
export function routeCost(origin, route, loop = true) {
  const H = asHome(origin), leg = legger(H);
  let prev = H, drive = 0, stay = 0;
  for (const s of route) { drive += leg(prev, s.p); stay += s.stay; prev = s.p; }
  if (loop && prev !== H) drive += leg(prev, H);
  return { total: drive + stay, drive };
}

/** Where a new place fits best in an existing route, and how many minutes it adds. For "Add a stop": it goes where it costs least, not at the end. */
export function bestInsertion(origin, route, cand, stay = 60, loop = true) {
  const H = asHome(origin), leg = legger(H), n = route.length;
  let best = null;
  for (let i = 0; i <= n; i++) {
    const prev = i === 0 ? H : route[i - 1].p, next = i < n ? route[i].p : (loop ? H : null);
    const delta = leg(prev, cand) + (next ? leg(cand, next) - leg(prev, next) : 0) + stay;
    if (!best || delta < best.delta) best = { index: i, delta };
  }
  return best;
}

// ---------- time of day ----------
/** The best window (minutes of the day) to be at a kind of place. */
export function windowFor(p, c) {
  const rise = c.sunrise, set = c.sunset;
  switch (p.primary) {
    case 'hills': return [rise - 25, rise + 150];          // be on top for sunrise, off the rock before the heat
    case 'wildlife': return [rise, rise + 200];            // animals move early
    case 'water': return /fall|cascade/i.test(p.name) ? [10 * 60, 15 * 60] : [8 * 60, set - 60];
    case 'spiritual': return [6 * 60, 11 * 60];            // early puja
    case 'history': return [8 * 60, 12 * 60 + 30];         // before the heat and the crowds
    case 'adventure': return [8 * 60, 13 * 60];
    case 'farms': return [8 * 60, 12 * 60];
    case 'crafts': return [10 * 60, 17 * 60];
    case 'night-sky': return [set + 45, set + 240];
    case 'drives': return [6 * 60, 10 * 60];
    default: return [9 * 60, 17 * 60];
  }
}
const OUTDOOR = new Set(['hills', 'water', 'wildlife', 'adventure', 'farms', 'drives']);

/** How badly a stop sits in the day, 0 (perfect) upwards. Out of its window, closed on arrival, or reached in the dark. */
function slotPenalty(p, arrive, leave, c) {
  const [a, b] = windowFor(p, c);
  let pen = Math.min(2, (arrive < a ? a - arrive : arrive > b ? arrive - b : 0) / 60 * 0.45);
  if (c.date && p.openingHours) { const d = new Date(`${c.date}T00:00:00`); d.setMinutes(Math.round(arrive)); if (openNow(p.openingHours, d, p).open === false) pen += 3; }
  if (p.primary !== 'night-sky' && OUTDOOR.has(p.primary) && leave > c.sunset + 15) pen += 1.5;
  return pen;
}

/** Nothing in daylight comes after the stars: going on from a night-sky stop to any other kind costs as much as arriving in the dark. */
const afterDark = (from, to) => (from.primary === 'night-sky' && to.primary !== 'night-sky' ? 1.5 : 0);

/** Walk a route through the day and score it: driving time plus how badly stops sit in the day. */
function evalOrder(order, H, leg, c, loop, start) {
  let clock = start, prev = H, minutes = 0, pen = 0;
  for (const s of order) {
    const m = leg(prev, s.p); clock += m; minutes += m;
    pen += slotPenalty(s.p, clock, clock + s.stay, c) + afterDark(prev, s.p);
    clock += s.stay; minutes += s.stay; prev = s.p;
  }
  if (loop && prev !== H) { const m = leg(prev, H); minutes += m; clock += m; }
  return { j: minutes / 60 * 0.35 + pen, end: clock, minutes, pen };
}

/** Re-order stops for the time of day (swaps and reversals until nothing improves). Small routes only, so it is quick. */
export function orderRoute(origin, route, c, loop = true, start = 450) {
  const H = asHome(origin), leg = legger(H);
  let best = [...route], bestJ = evalOrder(best, H, leg, c, loop, start).j;
  for (let pass = 0; pass < 12; pass++) {
    let improved = false;
    for (let i = 0; i < best.length; i++) for (let j = i + 1; j < best.length; j++) {
      for (const cand of [swap(best, i, j), reverse(best, i, j)]) {
        const e = evalOrder(cand, H, leg, c, loop, start).j;
        if (e < bestJ - 1e-9) { best = cand; bestJ = e; improved = true; }
      }
    }
    if (!improved) break;
  }
  return best;
}

/**
 * The order that gets through the day best: least driving, every stop at a good hour, nothing closed on arrival, nothing after dark.
 * This is the routing-with-time-windows problem that ride and delivery apps solve (a travelling salesman with opening hours).
 * Up to 7 stops the answer is exact: a depth-first search over every order, cut off as soon as a partial route is already worse
 * than the best complete one. Beyond that it is the usual heuristic stack: several starting routes (as given, nearest neighbour,
 * cheapest insertion), then 2-opt (reverse a stretch), Or-opt (move 1 to 3 stops elsewhere, either way round) and swaps until nothing improves.
 * The route as given is kept unless the new one is clearly better, so a tidy trip does not shuffle for nothing.
 */
export function optimizeRoute(origin, route, c, { loop = true, start = 450 } = {}) {
  const H = asHome(origin), leg = legger(H), n = route.length;
  const score = o => evalOrder(o, H, leg, c, loop, start);
  const base = score(route);
  const out = (order, e) => {
    const same = order.every((x, i) => x === route[i]);
    return { order, changed: !same, minutesBefore: Math.round(base.minutes), minutesAfter: Math.round(e.minutes), saved: Math.round(base.minutes - e.minutes), exact: n <= 7, j: e.j };
  };
  if (n < 2) return out([...route], base);
  let best = [...route], bestJ = base.j - 0.012;          // must beat the given order by about 2 minutes of driving
  const consider = o => { const e = score(o); if (e.j < bestJ) { best = o; bestJ = e.j; } };

  if (n <= 7) {
    const used = new Array(n).fill(false), cur = [];
    const dfs = (clock, prev, minutes, pen) => {
      if (minutes / 60 * 0.35 + pen >= bestJ) return;
      if (cur.length === n) {
        let m = minutes; if (loop) m += leg(prev, H);
        const j = m / 60 * 0.35 + pen; if (j < bestJ) { bestJ = j; best = cur.map(i => route[i]); } return;
      }
      for (let i = 0; i < n; i++) {
        if (used[i]) continue;
        const s = route[i], m = leg(prev, s.p), arr = clock + m;
        used[i] = true; cur.push(i);
        dfs(arr + s.stay, s.p, minutes + m + s.stay, pen + slotPenalty(s.p, arr, arr + s.stay, c) + afterDark(prev, s.p));
        cur.pop(); used[i] = false;
      }
    };
    dfs(start, H, 0, 0);
  } else {
    const nn = [], left = [...route]; let at = H;                       // nearest neighbour from home
    while (left.length) { let k = 0; for (let i = 1; i < left.length; i++) if (leg(at, left[i].p) < leg(at, left[k].p)) k = i; at = left[k].p; nn.push(left.splice(k, 1)[0]); }
    let ins = [];                                                        // cheapest insertion
    for (const s of route) ins.splice(bestInsertion(origin, ins, s.p, s.stay, loop).index, 0, s);
    for (const seed of [[...route], nn, ins]) {
      let cur = seed, curJ = score(cur).j;
      for (let pass = 0; pass < 30; pass++) {
        let improved = false;
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
          for (const cand of [reverse(cur, i, j), swap(cur, i, j)]) { const e = score(cand).j; if (e < curJ - 1e-9) { cur = cand; curJ = e; improved = true; } }
        }
        for (let len = 1; len <= 3; len++) for (let i = 0; i + len <= n; i++) {            // Or-opt
          const seg = cur.slice(i, i + len), rest = [...cur.slice(0, i), ...cur.slice(i + len)];
          for (let k = 0; k <= rest.length; k++) {
            if (k === i) continue;
            for (const sg of len > 1 ? [seg, [...seg].reverse()] : [seg]) {
              const cand = [...rest.slice(0, k), ...sg, ...rest.slice(k)], e = score(cand).j;
              if (e < curJ - 1e-9) { cur = cand; curJ = e; improved = true; }
            }
          }
        }
        if (!improved) break;
      }
      consider(cur);
    }
  }
  return out(best, score(best));
}
const swap = (r, i, j) => { const x = [...r]; [x[i], x[j]] = [x[j], x[i]]; return x; };
const reverse = (r, i, j) => [...r.slice(0, i), ...r.slice(i, j + 1).reverse(), ...r.slice(j + 1)];

/** Cut a trip into days: stops go into a day until it holds its share of the time, then the night is spent near the last stop. */
export function splitDays(origin, route, nDays, loop = true) {
  const H = asHome(origin), leg = legger(H), { total } = routeCost(origin, route, loop), per = total / nDays, days = [];
  let cur = [], m = 0, prev = H;
  for (const s of route) {
    const lm = leg(prev, s.p);
    if (days.length < nDays - 1 && cur.length && m + lm + s.stay > per) { days.push(cur); cur = []; m = 0; prev = days[days.length - 1].at(-1).p; }
    const l2 = leg(prev, s.p); cur.push(s); m += l2 + s.stay; prev = s.p;
  }
  days.push(cur);
  return days.map((stops, i) => {
    let from = i === 0 ? H : days[i - 1].at(-1).p, drive = 0, stay = 0;
    for (const s of stops) { drive += leg(from, s.p); stay += s.stay; from = s.p; }
    if (loop && i === days.length - 1) drive += leg(from, H);
    return { stops, drive, stay, minutes: drive + stay };
  });
}

// ---------- explanations ----------
const monthName = m => new Date(2026, m, 1).toLocaleString('en', { month: 'long' });
/** Up to three plain reasons a trip was picked, from facts about its stops. Each is a line a person can check. */
export function explain(t, c) {
  const ps = t.stops.map(s => s.place), n = ps.length, out = [];
  const inner = [];
  for (let i = 1; i < n; i++) inner.push(haversineKm(ps[i - 1], ps[i]));
  const near = ps.filter(p => haversineKm(p, t.anchor) <= 12).length;
  if (n >= 3 && near >= Math.ceil(n * 0.6)) out.push({ k: 'close', score: 3, text: `${near} of ${n} stops are within 12 km of ${t.anchor.name}, so most of the day is spent there, not driving.` });
  const share = Math.round(t.drive / Math.max(1, t.total) * 100);
  if (n >= 2 && share <= 30) out.push({ k: 'drive', score: 2.5, text: `Only ${share}% of the time is driving (${fmtH(t.drive)} of ${fmtH(t.total)}).` });
  if (n >= 2 && share >= 45) out.push({ k: 'drive', score: 2.4, warn: true, text: `A lot of driving: ${fmtH(t.drive)} of ${fmtH(t.total)}. It pays off in what you see, but start early.` });
  const seasonal = ps.filter(p => p.inSeason).length;
  if (seasonal >= Math.ceil(n / 2) && n > 1) out.push({ k: 'season', score: 2.8, text: `${seasonal} of ${n} are at their best around ${monthName(c.month)}.` });
  const dry = ps.filter(p => p.verdict?.ok).length;
  if (c.hasWeather && dry >= Math.ceil(n * 0.6)) out.push({ k: 'wx', score: 2.6, text: `The forecast looks good at ${dry} of ${n} stops on the day you chose.` });
  const gems = ps.filter(p => gem(p) && p.trust !== 'unconfirmed').length;
  if (gems) out.push({ k: 'gems', score: t.profile === 'gems' ? 3.2 : 1.6, text: `${gems} lesser-known ${gems === 1 ? 'place' : 'places'}, each backed by more than one source.` });
  const saved = ps.filter(p => c.saved[p.id]).length;
  if (saved) out.push({ k: 'saved', score: 3.4, text: `Includes ${saved} ${saved === 1 ? 'place' : 'places'} you saved.` });
  if (t.profile === 'you' && c.taste?.ready) { const like = Object.entries(c.taste.cat).filter(([, v]) => v > 0.3).sort((a, b) => b[1] - a[1])[0]; if (like) out.push({ k: 'taste', score: 3, text: `You save and visit ${like[0].replace('-', ' ')} places most, so this leans that way.` }); }
  const kinds = new Set(ps.map(p => p.primary)).size;
  if (kinds >= 3) out.push({ k: 'mix', score: 1.8, text: `${kinds} different kinds of place, so the day does not repeat itself.` });
  const timed = t.stops.find(s => s.place.primary === 'hills' && s.arrive != null && Math.abs(s.arrive - (c.sunrise - 25)) < 45);
  if (timed) out.push({ k: 'sunrise', score: 2.9, text: `${timed.place.name} comes first so you are on top near sunrise (${clk(c.sunrise)}).` });
  const lateSky = t.stops.at(-1)?.place.primary === 'night-sky' ? t.stops.at(-1).place : null;
  if (lateSky) out.push({ k: 'sky', score: 2.9, text: `${lateSky.name} is last, for the dark after sunset (${clk(c.sunset)}).` });
  const known = t.stops.filter(s => s.place.openingHours && c.date);
  if (known.length && !known.some(s => s.closed)) out.push({ k: 'hours', score: 2.2, text: `${known.length === 1 ? 'Its' : 'Their'} opening hours (from OpenStreetMap) cover when you get there.` });
  return out.sort((a, b) => b.score - a.score).slice(0, 3).map(x => ({ text: x.text, warn: !!x.warn }));
}
const fmtH = m => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);
const clk = m => { const h = Math.floor(m / 60) % 24, mm = Math.round(m % 60); return `${h % 12 || 12}:${String(mm).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; };

// ---------- the search ----------
/**
 * Trips for a time budget. opts: { done, idx (pockets index), kinds:Set|null, oneWay, when:Date|null, anchor, taste, skipped, saved:{id:true}, month,
 * sunrise, sunset (minutes), hasWeather }.
 * Anchors are the best places per profile; each trip grows from one anchor, and trips never share more than one stop.
 */
export function buildTrips(origin, places, len, opts = {}) {
  const done = opts.done || {}, want = opts.kinds?.size ? opts.kinds : null, loop = !opts.oneWay;
  const H = asHome(origin), leg = legger(H);
  const date = opts.when ? opts.when.toLocaleDateString('en-CA') : null;
  const c = { taste: opts.taste?.ready ? opts.taste : null, saved: opts.saved || {}, month: opts.month ?? new Date().getMonth(), date,
    sunrise: opts.sunrise ?? 6 * 60 + 15, sunset: opts.sunset ?? 18 * 60 + 10, hasWeather: !!opts.hasWeather };
  const skip = opts.skipped || {};
  // shut all day is out; a temple that opens at 5 pm is not, the hour of arrival decides later
  const openOk = p => !opts.when || !p.openingHours || dayHours(p.openingHours, opts.when, p).state !== 'closed';
  const ok = places.filter(p => usable(p) && !p.far && !skip[p.id] && (!want || want.has(p.primary)) && openOk(p));
  const okIds = new Set(ok.map(p => p.id));
  // one base value per place for the whole run (smartScore is the app's own judgement of "how good a pick is this now, for you")
  const base = new Map(); for (const p of ok) base.set(p.id, Math.max(0.02, smartScore(p, c.taste, c.month) + 0.5));
  const reachMemo = new Map(), reach = p => { let v = reachMemo.get(p.id); if (v === undefined) { v = homeLeg(haversineKm(H, p), p); reachMemo.set(p.id, v); } return v; }, back = loop ? 2 : 1;
  const out = [], taken = new Set();

  for (const prof of Object.values(PROFILES)) {
    if (prof.needs && !prof.needs(c)) continue;
    const val = p => prof.value(p, base.get(p.id) ?? 0.3, c);
    const cap = shareOf(len, prof) * len.total;
    const pick = away => ok.filter(p => !done[p.id] && reach(p) >= away && reach(p) * back <= cap && reach(p) * back + stayFor(p) <= len.total)
      .map(p => ({ p, s: val(p) + (opts.idx ? opts.idx.density(p) * 0.3 : 0) })).sort((a, b) => b.s - a.s).slice(0, 10).map(x => x.p);
    let anchors = opts.anchor ? [opts.anchor] : pick(Math.min(len.away || 0, cap / 2 * 0.6));
    if (!anchors.length) anchors = pick(0); // nothing far enough to be worth it: stay closer rather than offer nothing
    let best = null;
    for (const a of anchors) {
      if (!opts.anchor && taken.has(a.id)) continue;
      const pool = (opts.idx ? opts.idx.near(a, 40) : ok.filter(q => approxKm(a, q) <= 40))
        .filter(q => okIds.has(q.id) && !done[q.id] && (opts.anchor || !taken.has(q.id)))
        .map(q => ({ p: q, v: val(q) })).map(o => ({ ...o, r: o.v / (1 + approxKm(a, o.p) / 20) })).sort((x, y) => y.r - x.r).slice(0, 30);
      const t = grow(H, leg, a, pool, len, prof, loop, cap, val);
      if (t && t.route.length >= Math.min(2, len.stops) && (!best || t.value > best.value)) best = { ...t, anchor: a };
    }
    if (!best) continue;
    // order for the time of day, then cut into days
    const start = len.start;
    let route = len.days === 1 ? orderRoute(origin, best.route, { ...c, sunrise: c.sunrise, sunset: c.sunset }, loop, start) : best.route;
    const days = splitDays(origin, route, len.days, loop);
    route = days.flatMap(d => d.stops);
    const cost = routeCost(origin, route, loop);
    const sig = route.map(r => r.p.id).sort().join();
    if (opts.anchor && out.some(t => t.sig === sig)) continue;
    if (!opts.anchor) for (const r of route) taken.add(r.p.id);
    // schedule the first day for the explanations (arrival times, closed-on-arrival)
    let clock = start, prev = H;
    const stops = route.map(r => { clock += leg(prev, r.p); const arrive = clock; clock += r.stay; prev = r.p;
      let closed = false; if (date && r.p.openingHours) { const d = new Date(`${date}T00:00:00`); d.setMinutes(Math.round(arrive)); closed = openNow(r.p.openingHours, d, r.p).open === false; }
      return { id: r.p.id, stay: r.stay, place: r.p, arrive, closed }; });
    const trip = { start, end: start + cost.total, profile: prof.id, name: prof.name, why: prof.why, anchor: best.anchor, total: cost.total, drive: cost.drive, kinds: best.kinds, sig, loop, oneWay: !loop, nights: len.days - 1, stops,
      days: days.map(d => ({ drive: d.drive, minutes: d.minutes, stops: d.stops.map(r => ({ id: r.p.id, stay: r.stay, place: r.p })) })) };
    trip.reasons = explain(trip, c);
    out.push(trip);
  }
  return out;
}

/** Grow one trip from an anchor by cheapest insertion with O(1) cost changes. Returns { route, total, drive, value, kinds } or null if the anchor alone does not fit. */
function grow(H, leg, anchor, pool, len, prof, loop, cap, val) {
  const route = [{ p: anchor, stay: stayOf(anchor, anchor) }];
  let drive = leg(H, anchor) + (loop ? leg(anchor, H) : 0), total = drive + route[0].stay;
  if (total > len.total || drive > cap) return null;
  const used = new Set([anchor.id]), kinds = new Set([anchor.primary]);
  while (route.length < len.stops) {
    let best = null;
    const n = route.length;
    for (const { p: q, v } of pool) {
      if (used.has(q.id)) continue;
      const stay = stayOf(q, anchor), variety = kinds.has(q.primary) ? 0 : 0.12;
      for (let i = 0; i <= n; i++) {
        const prev = i === 0 ? H : route[i - 1].p, next = i < n ? route[i].p : (loop ? H : null);
        const dd = leg(prev, q) + (next ? leg(q, next) - leg(prev, next) : 0);
        const nd = drive + dd, nt = total + dd + stay;
        if (nt > len.total || nd > cap) continue;
        const ratio = (v + variety) / Math.max(10, dd + stay);
        if (!best || ratio > best.ratio) best = { ratio, i, q, stay, nd, nt };
      }
    }
    if (!best) break;
    route.splice(best.i, 0, { p: best.q, stay: best.stay }); drive = best.nd; total = best.nt; used.add(best.q.id); kinds.add(best.q.primary);
  }
  const value = route.reduce((s, r) => s + val(r.p), 0) + kinds.size * 0.15 - (drive / 60) * prof.penalty;
  return { route, total, drive, value, kinds: [...kinds] };
}
