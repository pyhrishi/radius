// Pure decision logic for "Go now", the weekend planner, saved-place alerts and the seasonal calendar. No network, no DOM.
import { stayFor, clock } from './plan.js';
import { smartScore, notability } from './smart.js';
import { dayVerdict } from './weather.js';
import { openNow } from './hours.js';
import { tasteBonus } from './autotrip.js';

const DAYLIGHT = new Set(['hills', 'water', 'wildlife', 'farms', 'adventure', 'drives']);
const INDOOR = new Set(['history', 'spiritual', 'crafts']);
const hhmm = x => { if (!x) return null; const [h, m] = String(x).split(':').map(Number); return h * 60 + (m || 0); };
const gemOf = p => p.gemLabel === 'hidden' || p.gemLabel === 'lesser-known';
const NAME = { hills: 'hills and treks', water: 'waterfalls and lakes', history: 'forts and heritage sites', spiritual: 'temples', wildlife: 'wildlife spots', crafts: 'craft stops', farms: 'farms and villages', adventure: 'adventure spots', 'night-sky': 'night-sky spots', drives: 'scenic drives' };
export const FREE = [{ h: 2, label: '2 hours' }, { h: 3, label: '3 hours' }, { h: 4, label: '4 hours' }, { h: 6, label: 'Half a day' }];

/**
 * What to do with the next few free hours, starting this minute.
 * Needs: now (Date), hours free, places with driveMins, and wxOf(place) for today's weather (or null).
 * A place qualifies if there and back plus a worthwhile stay fits, it is open and in daylight when you would be there, and the weather is not against it.
 */
export function goNow({ places, now = new Date(), hours = 3, wxOf = () => null, done = {}, skipped = {}, taste = null, minStay = 40, distBias = 0.5, nearPenalty = 0, fameW = 0.2, minDrive = 0 }) {
  const free = Math.round(hours * 60);
  const leave = Math.ceil((now.getHours() * 60 + now.getMinutes() + 5) / 5) * 5;
  const month = now.getMonth(), out = [];
  for (const p of places) {
    if (p.far || p.driveMins == null || p.driveMins < minDrive || skipped[p.id] || done[p.id]) continue;
    const d = p.driveMins, room = free - 2 * d;
    if (room < Math.min(minStay, stayFor(p))) continue;
    const stay = Math.min(stayFor(p), room), arrive = leave + d, back = leave + 2 * d + stay;
    const w = wxOf(p), sunset = hhmm(w?.sunset) ?? 18 * 60 + 10, sunrise = hhmm(w?.sunrise) ?? 6 * 60 + 15;
    const reasons = [], warns = [];
    if (p.primary === 'night-sky') { if (arrive < sunset + 25 || arrive > 23 * 60 + 30) continue; reasons.push('Dark by the time you arrive'); }
    else if (DAYLIGHT.has(p.primary)) { if (arrive < sunrise || arrive + Math.min(stay, 45) > sunset) continue; if (arrive + stay > sunset) warns.push(`Sunset at ${clock(sunset)}, so keep the stay short`); }
    // nothing is worth leaving for in the small hours or after dark, whatever the category (night-sky trips aside)
    if (p.primary !== 'night-sky' && (arrive < 7 * 60 || arrive > 19 * 60)) continue;
    let open = null;
    if (p.openingHours) { const at = new Date(now); at.setHours(0, 0, 0, 0); at.setMinutes(arrive + Math.min(stay, 30)); const o = openNow(p.openingHours, at, p); if (o.open === false) continue; if (o.open === true) open = true; }
    const v = w ? dayVerdict(w, p.primary) : null;
    if (v && v.ok === false) continue;
    let s = smartScore({ ...p, verdict: v || p.verdict }, taste, month) + notability(p) * fameW + (gemOf(p) ? 0.08 : 0)
      + (stay / free) * 0.6 - (d / free) * distBias - (d < 10 ? nearPenalty : 0) + tasteBonus(taste, p);
    if (v?.level === 'good') { s += 0.1; reasons.push(v.word === 'Clear' ? 'Clear skies' : 'Dry weather'); }
    else if (v?.level === 'warn') { s -= 0.15; warns.push(v.word); }
    reasons.push(d < 5 ? 'Right where you are' : d <= 30 ? `Only ${d} min away` : `${d} min away`);
    if (open) reasons.push('Open when you arrive');
    if (p.landmark) reasons.push(`Known for ${p.landmark}`);
    else if (gemOf(p)) reasons.push('Lesser known');
    if (taste?.ready && (taste.cat[p.primary] || 0) >= 0.5) reasons.push(`You like ${NAME[p.primary] || 'these'}`);
    out.push({ p, score: s, leave, arrive, back, stay, drive: d, reasons: reasons.slice(0, 4), warns, sunset });
  }
  out.sort((a, b) => b.score - a.score);
  // three picks that are not three of the same thing
  const picks = [], kinds = new Set();
  for (const c of out) { if (picks.length >= 3) break; if (kinds.has(c.p.primary) && out.some(o => !kinds.has(o.p.primary) && !picks.includes(o))) continue; picks.push(c); kinds.add(c.p.primary); }
  for (const c of out) { if (picks.length >= 3) break; if (!picks.includes(c)) picks.push(c); }
  return { free, leave, picks, none: !picks.length };
}

/** Which of the two weekend days suits which kind of outing, so rain on Saturday moves the outdoor plan to Sunday. */
export function weekendShape(days) {
  const ok = days.map(d => !d.v || d.v.ok !== false);
  const bad = days.map(d => d.v && d.v.level === 'bad');
  const sc = days.map(d => (d.v?.level === 'good' ? 2 : d.v?.level === 'warn' ? 1 : d.v ? 0 : 1.5));
  const outdoor = sc.indexOf(Math.max(...sc));
  return days.map((d, i) => ({ ...d, mode: !ok[i] || bad[i] ? 'indoor' : i === outdoor ? 'outdoor' : sc[i] >= 1.5 ? 'outdoor' : 'easy' }));
}
/** Pick the best trip for a day: outdoor days favour outdoor stops, wet days favour heritage and temples. Skips places already used on the other day. */
export function pickTripFor(trips, mode, used = new Set()) {
  const fresh = (trips || []).filter(t => !t.days.some(d => d.stops.some(s => used.has(s.id))));
  const pool = fresh.length ? fresh : trips || [];
  const share = t => { const st = t.days.flatMap(d => d.stops); return st.length ? st.filter(s => INDOOR.has(s.place.primary)).length / st.length : 0; };
  const fit = t => (mode === 'indoor' ? share(t) * 2 : mode === 'outdoor' ? (1 - share(t)) : 0) + (t.profile === 'you' ? 0.1 : 0);
  return pool.slice().sort((a, b) => fit(b) - fit(a))[0] || null;
}

/**
 * Good news about saved places: the coming days when each one is clear, and, where known, quiet.
 * wxOf(place, date) gives the day's forecast; crowd(place, date) gives 0 to 1 (optional).
 */
export function savedAlerts({ saved, dates, wxOf, crowd = null, done = {}, now = new Date() }) {
  const out = [];
  for (const s of Object.values(saved || {})) {
    const p = s.place; if (!p || done[p.id]) continue;
    const good = [];
    for (const d of dates) {
      const w = wxOf(p, d.date), v = w ? dayVerdict(w, p.primary) : null;
      if (!v || v.level !== 'good') continue;
      const c = crowd ? crowd(p, d.date) : null;
      good.push({ ...d, w, v, quiet: c != null && c <= 0.4, crowd: c });
    }
    if (!good.length) continue;
    const rare = good.length <= 2 && dates.length >= 5;
    const best = good.find(g => g.quiet) || good[0];
    const month = now.getMonth() + 1, inSeason = !p.best?.length || p.best.includes(month);   // `best` is 1 to 12
    const score = (rare ? 1 : 0) + (best.quiet ? 0.8 : 0) + (inSeason ? 0.5 : -0.5) + (best.weekend ? 0.4 : 0);
    out.push({ p, best, good, rare, inSeason, score, text: alertText(p, best, good, rare, inSeason) });
  }
  return out.sort((a, b) => b.score - a.score);
}
function alertText(p, best, good, rare, inSeason) {
  const day = best.label || best.date;
  if (rare) return `${p.name} is clear only on ${good.map(g => g.label).join(' and ')} this week.`;
  if (best.quiet) return `${p.name} is clear and quiet ${day}.`;
  if (!inSeason) return `${p.name} is clear ${day}, though it is out of season.`;
  return `${p.name} is clear ${day}.`;
}

/** The months of the year with what peaks in each, within the places you have. A place's `best` is the list of best months (0 to 11). */
export function seasonCalendar(places, month, { perMonth = 8, usable = p => !p.far } = {}) {
  const by = Array.from({ length: 12 }, () => []);
  for (const p of places) if (usable(p) && p.best?.length && p.best.length < 12) for (const m of p.best) if (by[m - 1]) by[m - 1].push(p);   // `best` is 1 to 12
  const rank = p => notability(p) * 0.6 + (gemOf(p) ? 0.15 : 0) + (p.image ? 0.1 : 0) - (p.driveMins ?? 0) / 600;
  const months = by.map((xs, m) => {
    const sorted = xs.sort((a, b) => rank(b) - rank(a));
    const cats = {}; for (const p of sorted) cats[p.primary] = (cats[p.primary] || 0) + 1;
    const top = Object.entries(cats).sort((a, b) => b[1] - a[1])[0];
    // peak: first or middle of its best run rather than just any best month
    const peaks = sorted.filter(p => peakMonth(p.best.map(x => x - 1)) === m);
    return { m, count: xs.length, peaks: peaks.length, items: (peaks.length >= 3 ? peaks : sorted).slice(0, perMonth), top: top ? top[0] : null, cats };
  });
  return { months, now: month };
}
/** The middle month of a best-months run (0 to 11, wrapping the year end), e.g. [10,11,0,1] peaks in Dec/Jan. */
export function peakMonth(best) {
  if (!best?.length) return null;
  const set = new Set(best); let start = best.find(m => !set.has((m + 11) % 12));
  if (start == null) return best[0];
  const run = []; for (let i = 0; i < 12 && set.has((start + i) % 12); i++) run.push((start + i) % 12);
  return run[Math.floor((run.length - 1) / 2)];
}

/** The next `n` days from today as { date, label, weekend }: Today, Tomorrow, then weekday names. */
export function nextDays(now = new Date(), n = 7) {
  const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const iso = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    return { date: iso(d), label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : WD[d.getDay()], weekend: [0, 6].includes(d.getDay()) };
  });
}

/**
 * Today's one decision. A weekend day gets a long outing from early morning, a weekday gets an after-work window.
 * Returns { kind, label, pick, backup, weather } or { none: true }. Uses goNow for the hard rules (daylight, open hours, weather, time fit).
 */
export function todayPlan({ places, now = new Date(), wxOf = () => null, done = {}, skipped = {}, taste = null }) {
  const dow = now.getDay(), weekend = dow === 0 || dow === 6, nowMin = now.getHours() * 60 + now.getMinutes();
  const options = weekend
    ? [{ start: 6 * 60 + 45, hours: 8 }, { start: 6 * 60 + 45, hours: 6 }, { start: 6 * 60 + 45, hours: 4 }, { start: 11 * 60, hours: 5 }]
    : [{ start: 16 * 60, hours: 2.5 }, { start: 16 * 60, hours: 2 }];
  for (const minDrive of [12, 0]) {          // something worth leaving for first; the park next door only if nothing else fits
    for (const o of options) {
      const start = Math.max(o.start, Math.ceil(nowMin / 5) * 5);
      if (start > (weekend ? 15 * 60 : 16 * 60 + 30)) continue;       // too late in the day to start an outing
      const base = new Date(now); base.setHours(0, 0, 0, 0); base.setMinutes(start - 5);
      const r = goNow({ places, now: base, hours: o.hours, wxOf, done, skipped, taste, minStay: weekend ? 60 : 40, distBias: 0.25, nearPenalty: 0.35, fameW: 0.6, minDrive });
      if (r.none) continue;
      const pick = r.picks[0];
      return { none: false, weekend, kind: weekend ? 'day out' : 'after work', pick, backup: r.picks[1] || null, weather: wxOf(pick.p) };
    }
  }
  return { none: true, weekend };
}
