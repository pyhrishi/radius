// What the app can say about one place, from data it already has: no network, so it can run the moment a place sheet opens.
// Sixteen pieces in all. Two lead the sheet (the verdict for the chosen day and when to leave); the rest are cards, ordered by what
// matters for that KIND of place and hidden when there is nothing true to say. A cafe-sized fact is never invented for a hill.
import { windowFor } from './autotrip.js';
import { bestHour, stayFor, localLeg, accessNote } from './plan.js';
import { parseHours, openNow } from './hours.js';
import { approxKm } from './engine/geo.js';
import { fuelCost } from './share.js';
import { notability } from './smart.js';
import { rainBetween } from './near.js';
import { groundTrouble } from './weather.js';

const OUTDOOR = new Set(['hills', 'water', 'wildlife', 'adventure', 'farms', 'drives']);
const INDOOR = new Set(['history', 'crafts', 'spiritual']);
export const NOUN = {
  hills: 'hills and treks', water: 'waterfalls and lakes', history: 'forts and heritage sites', spiritual: 'temples and shrines', wildlife: 'wildlife spots',
  crafts: 'craft and culture stops', farms: 'farms, gardens and villages', adventure: 'adventure spots', 'night-sky': 'night-sky spots', drives: 'scenic drives',
};
const SINGULAR = { hills: 'hill or trek', water: 'water spot', history: 'fort or heritage site', spiritual: 'temple', wildlife: 'wildlife spot', crafts: 'craft stop', farms: 'farm or garden', adventure: 'adventure spot', 'night-sky': 'night-sky spot', drives: 'scenic drive' };

// Per kind of place: usual effort (1 easy to 4 hard) with minutes on foot, the crowd curve, a meal per person (rupees),
// the cards to drop altogether, and the order the rest should come in (most useful first).
const PROFILE = {
  hills: { eff: [3, 150], crowd: 'dawn', food: 300, drop: ['access'], order: ['dry', 'effort', 'season', 'bring', 'crowd', 'cost', 'backup', 'suits', 'drive', 'rank', 'festival', 'novelty'] },
  water: { eff: [2, 45], crowd: 'late', food: 300, drop: ['access'], order: ['dry', 'season', 'effort', 'crowd', 'bring', 'cost', 'backup', 'suits', 'drive', 'rank', 'festival', 'novelty'] },
  wildlife: { eff: [1, 90], crowd: 'dawn', food: 350, drop: ['crowd'], order: ['season', 'access', 'dry', 'cost', 'bring', 'suits', 'backup', 'drive', 'rank', 'effort', 'festival', 'novelty'] },
  history: { eff: [2, 60], crowd: 'mid', food: 300, drop: ['season'], order: ['access', 'crowd', 'dry', 'rank', 'cost', 'suits', 'backup', 'bring', 'effort', 'drive', 'festival', 'novelty'] },
  spiritual: { eff: [1, 20], crowd: 'temple', food: 250, drop: ['season', 'dry'], order: ['crowd', 'access', 'festival', 'bring', 'rank', 'cost', 'suits', 'backup', 'effort', 'drive', 'novelty'] },
  crafts: { eff: [1, 30], crowd: 'mid', food: 300, drop: ['season', 'dry'], order: ['access', 'crowd', 'cost', 'rank', 'suits', 'backup', 'bring', 'drive', 'festival', 'novelty', 'effort'] },
  farms: { eff: [1, 45], crowd: 'mid', food: 350, drop: ['crowd'], order: ['season', 'access', 'dry', 'cost', 'bring', 'suits', 'backup', 'rank', 'drive', 'festival', 'novelty', 'effort'] },
  adventure: { eff: [3, 120], crowd: 'mid', food: 350, drop: ['season'], order: ['access', 'dry', 'effort', 'cost', 'bring', 'crowd', 'suits', 'backup', 'drive', 'rank', 'festival', 'novelty'] },
  'night-sky': { eff: [1, 20], crowd: 'flat', food: 300, drop: ['crowd', 'season'], order: ['dry', 'access', 'bring', 'cost', 'suits', 'backup', 'drive', 'rank', 'festival', 'novelty', 'effort'] },
  drives: { eff: [1, 10], crowd: 'dawn', food: 300, drop: ['crowd', 'access', 'effort'], order: ['dry', 'season', 'drive', 'bring', 'cost', 'backup', 'suits', 'rank', 'festival', 'novelty'] },
};
const FALLBACK = PROFILE.farms;
const CURVES = { // relative crowd, 6 am to 8 pm (15 hours)
  dawn: [.2, .35, .5, .65, .75, .8, .8, .7, .6, .5, .4, .3, .2, .1, .05],
  mid: [.05, .15, .3, .5, .75, .9, 1, .95, .85, .7, .5, .35, .2, .1, .05],
  late: [.05, .1, .25, .45, .6, .75, .85, .9, .85, .8, .7, .6, .45, .3, .15],
  temple: [.6, .75, .65, .5, .4, .35, .4, .4, .35, .4, .55, .75, .85, .6, .35],
  flat: [.1, .1, .15, .2, .25, .3, .3, .3, .3, .3, .3, .3, .3, .25, .2],
};
const ORD = n => { const v = n % 100; return n + (['th', 'st', 'nd', 'rd'][(v - 20) % 10] || ['th', 'st', 'nd', 'rd'][v] || 'th'); };
const r5 = m => Math.round(m / 5) * 5;
const t12 = m => { const x = ((Math.round(m) % 1440) + 1440) % 1440, h = Math.floor(x / 60), mm = x % 60; return `${h % 12 || 12}${mm ? ':' + String(mm).padStart(2, '0') : ''} ${h < 12 ? 'am' : 'pm'}`; };
const hr = h => `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`;
export const profileOf = p => PROFILE[p.primary] || FALLBACK;

/** When a place opens on a day, from the OpenStreetMap text: { state: 'open'|'closed'|'unknown', ranges, text }. */
export function hoursOn(text, date) {
  const rules = text ? parseHours(text) : null;
  if (!rules) return { state: 'unknown', ranges: [], text: '' };
  const d = date.getDay();
  let r = null; for (const x of rules) if (x.days.has(d)) r = x.off ? [] : x.ranges;
  if (r == null || !r.length) return { state: 'closed', ranges: [], text: 'Closed' };
  const all = r.length === 1 && r[0][0] === 0 && r[0][1] >= 1440;
  return { state: 'open', ranges: r, text: all ? 'Open all day' : r.map(([a, b]) => `${t12(a)} to ${t12(b)}`).join(', ') };
}

// ---------- the day: verdict and when to leave ----------
function rainDuring(wx, from, to) { return wx ? rainBetween(wx, from, to) : null; }

/** Plan the day: arrive at the best time for this kind of place, then work back to when to leave. */
export function planFor(p, c) {
  if (p.far || !p.driveMins) return null;
  const sunrise = c.sunrise ?? 375, sunset = c.sunset ?? 1110;
  const stay = stayFor(p), drive = Math.round(p.driveMins), buffer = 10;
  let [a, b] = windowFor(p, { sunrise, sunset });
  let arrive = a;
  const note = [];
  // not before opening
  if (p.openingHours && c.date) {
    const h = hoursOn(p.openingHours, new Date(`${c.date}T12:00:00`));
    if (h.state === 'open') { const o = Math.min(...h.ranges.map(x => x[0])); if (o > arrive) { arrive = o; note.push(`Opens ${t12(o)}`); } }
  }
  // nobody is told to leave before 4:30: when the best time is out of reach, arrive later and say so
  const earliestLeave = 270;
  if (arrive - drive - buffer < earliestLeave && p.primary !== 'night-sky') {
    arrive = earliestLeave + drive + buffer;
    note.push(arrive <= b ? 'Leaves at a civilised hour' : 'Too far for the best time of day. Start early, or stay nearby the night before');
  }
  arrive = r5(arrive);
  const leave = r5(arrive - drive - buffer), back = r5(arrive + stay + drive);
  return { leave, arrive, stay, back, drive, sunrise, sunset, why: bestHour(p), note: note[0] || '', overnight: back >= 1440, inWindow: arrive >= a - 20 && arrive <= b, windowEnd: b };
}

const levelRank = { poor: 2, warn: 1, good: 0 };
/** Is this day a good day for this place? Reasons first, then a headline. */
function judge(p, c, plan, wx) {
  const reasons = [];
  const month = c.month;
  const arrive = plan?.arrive ?? 9 * 60, stay = plan?.stay ?? stayFor(p);
  if (p.fits && month != null) {
    const f = p.fits[month];
    if (f < 0.3) reasons.push({ tone: 'warn', text: 'Not at its best this month' });
    else if (f >= 0.75 && !PROFILE[p.primary]?.drop.includes('season')) reasons.push({ tone: 'good', text: 'In season' });
  }
  if (p.openingHours && c.date) {
    const d = new Date(`${c.date}T00:00:00`); d.setMinutes(Math.round(arrive));
    const o = openNow(p.openingHours, d);
    if (o.open === false) reasons.push({ tone: 'poor', text: `Closed at ${t12(arrive)}` });
    else if (o.open === true) reasons.push({ tone: 'good', text: `Open at ${t12(arrive)}` });
  }
  const lim = accessNote(p); if (lim) reasons.push({ tone: 'warn', text: lim });
  if (plan && !plan.inWindow && OUTDOOR.has(p.primary) && plan.arrive - plan.windowEnd > 90) reasons.push({ tone: 'warn', text: 'Arrives after the best time of day' });
  if (wx) {
    const rain = rainDuring(wx, arrive, arrive + stay);
    const heavy = [95, 96, 99].includes(wx.code);
    // snow, ice or fog: judged on the hours you would be there when they are known, else on the whole day
    const during = (wx.hours || []).filter(x => x.code != null && x.h * 60 + 59 >= arrive && x.h * 60 <= arrive + stay).map(x => groundTrouble(x.code, p.primary)).filter(Boolean);
    const g = during.find(x => x.bad) || during.find(x => !x.ok) || during[0] || (wx.hours?.some(x => x.code != null) ? null : groundTrouble(wx.code, p.primary));
    if (g) reasons.push({ tone: g.bad ? 'poor' : 'warn', text: { 'Icy rain': 'Icy rain, roads can freeze', 'Heavy snow': 'Heavy snow forecast', Snow: 'Snow forecast', Foggy: g.ok ? 'Foggy while you are there' : 'Fog could hide the view' }[g.word] });
    const snowy = g && g.word !== 'Foggy';
    if (heavy || rain >= 70 && !snowy) reasons.push({ tone: 'poor', text: heavy ? 'Thunderstorms forecast' : `${rain}% chance of rain` });
    else if (rain >= 40 && !snowy) reasons.push({ tone: 'warn', text: `${rain}% chance of rain` });
    else if (rain != null && !snowy) reasons.push({ tone: 'good', text: rain < 20 ? 'Dry while you are there' : 'Mostly dry' });
    if (wx.tmax >= 37 && OUTDOOR.has(p.primary)) reasons.push({ tone: 'warn', text: `Hot, up to ${wx.tmax}°` });
    if (wx.tmax <= 0 && OUTDOOR.has(p.primary)) reasons.push({ tone: 'warn', text: `Freezing all day, ${wx.tmax}° at most` });
  }
  const worst = reasons.reduce((m, r) => Math.max(m, levelRank[r.tone] ?? 0), 0);
  const level = worst >= 2 ? 'poor' : worst === 1 ? 'warn' : 'good';
  const order = { poor: 0, warn: 1, good: 2 };
  reasons.sort((x, y) => order[x.tone] - order[y.tone]);
  return { level, reasons: reasons.slice(0, 3), known: reasons.length > 0 };
}

export function verdictFor(p, c, plan) {
  const wx = c.wx || null;
  const v = judge(p, c, plan, wx);
  let headline;
  if (!v.known) headline = { good: 'Worth the trip', warn: 'Check before you go', poor: 'Not ideal' }[v.level];
  else headline = v.level === 'good' ? `Good for ${c.dayLabel || 'the day'}` : v.level === 'warn' ? `Okay for ${c.dayLabel || 'the day'}` : `Not ideal for ${c.dayLabel || 'the day'}`;
  // is another day in the forecast clearly better?
  let better = null;
  if (v.level !== 'good' && c.days?.length) {
    for (const d of c.days) {
      if (d.date === c.date) continue;
      const w = d, ap = planFor(p, { ...c, date: d.date, sunrise: toMin(d.sunrise) ?? c.sunrise, sunset: toMin(d.sunset) ?? c.sunset });
      const j = judge(p, { ...c, date: d.date }, ap, w);
      if (j.level === 'good' && (!better || d.date < better.date)) better = { date: d.date, reasons: j.reasons };
    }
  }
  return { level: v.level, headline, reasons: v.reasons, pending: !wx && !!c.weatherPending, better };
}

// ---------- cards ----------
function dryWindow(p, c) {
  const wx = c.wx; if (!wx?.hours?.length) return null;
  const hs = wx.hours.filter(x => x.h >= 6 && x.h <= 20);
  if (!hs.length) return null;
  const dry = x => x.rp < 30;
  let best = null, cur = null;
  for (const x of hs) {
    if (dry(x)) { cur = cur && cur.to === x.h - 1 ? { ...cur, to: x.h } : { from: x.h, to: x.h }; if (!best || cur.to - cur.from > best.to - best.from) best = { ...cur }; } else cur = null;
  }
  const temps = hs.map(x => x.t);
  const lo = Math.min(...temps), hi = Math.max(...temps);
  if (!best) return { kind: 'wet', title: 'Rain on and off', sub: 'No long dry spell today', lo, hi, bars: hs };
  const all = best.from <= hs[0].h && best.to >= hs[hs.length - 1].h;
  return { kind: all ? 'all' : 'part', title: all ? 'Dry all day' : `Dry ${hr(best.from)} to ${hr(best.to + 1)}`, sub: all ? 'Rain unlikely at any hour' : hs.find(x => x.h > best.to && x.rp >= 50) ? `Rain likely from ${hr(hs.find(x => x.h > best.to && x.rp >= 50).h)}` : 'Showers possible outside it', lo, hi, from: best.from, to: best.to + 1, bars: hs };
}

function crowd(p, c) {
  const prof = profileOf(p);
  if (prof.drop.includes('crowd')) return null;
  const base = CURVES[prof.crowd] || CURVES.mid;
  const when = new Date(`${c.date || new Date().toLocaleDateString('en-CA')}T12:00:00`);
  const dow = when.getDay(), weekend = dow === 0 || dow === 6;
  const hol = c.festival && (c.festival.kind === 'holiday' || c.festival.kind === 'long') ? 1.35 : 1;
  const k = (weekend ? 1.45 : 1) * hol;
  let vals = base.map(v => Math.min(1, v * k * 0.78));
  // closed hours are not busy
  if (p.openingHours && c.date) {
    const h = hoursOn(p.openingHours, when);
    if (h.state === 'open') vals = vals.map((v, i) => { const m = (6 + i) * 60 + 30; return h.ranges.some(([a, b]) => (b >= a ? m >= a && m < b : m >= a)) ? v : 0; });
  }
  const open = vals.map((v, i) => ({ h: 6 + i, v })).filter(x => x.v > 0 || !p.openingHours);
  if (open.length < 3) return null;
  let q = null, busy = null;
  for (let i = 0; i + 1 < open.length; i++) {
    const s = open[i].v + open[i + 1].v;
    if (!q || s < q.s) q = { s, from: open[i].h, to: open[i + 1].h + 1 };
    if (!busy || s > busy.s) busy = { s, from: open[i].h, to: open[i + 1].h + 1 };
  }
  const peak = Math.max(...vals);
  const level = peak > 0.7 ? 'busy' : peak > 0.45 ? 'moderate' : 'quiet';
  return { bars: vals.map((v, i) => ({ h: 6 + i, v })), quiet: q, busy, weekend, level, title: level === 'busy' ? 'Gets busy' : level === 'moderate' ? 'Fairly busy at peak' : 'Stays quiet', sub: `Quietest ${hr(q.from)} to ${hr(q.to)}` };
}

function season(p, c) {
  if (!p.fits || profileOf(p).drop.includes('season')) return null;
  const m = c.month ?? new Date().getMonth();
  const best = p.best || [];
  return { fits: p.fits, now: m, nowFit: p.fits[m], best, title: p.fits[m] >= 0.75 ? 'In season now' : p.fits[m] >= 0.5 ? 'Fine this month' : 'Off season', range: best.length ? best : null, isFall: p.isFall };
}

function access(p, c) {
  const limit = accessNote(p);
  if (profileOf(p).drop.includes('access') && !p.openingHours && !limit) return null;
  const items = [];
  let state = 'unknown';
  if (p.openingHours && c.date) {
    const h = hoursOn(p.openingHours, new Date(`${c.date}T12:00:00`));
    if (h.state !== 'unknown') { state = h.state; items.push({ icon: 'clock', text: h.text, tone: h.state === 'open' ? 'good' : 'warn' }); }
  }
  if (p.fee) { const f = String(p.fee).toLowerCase(); items.push({ icon: 'ticket', text: f === 'no' ? 'Free entry' : f === 'yes' ? 'Paid entry' : `Entry ${String(p.fee).slice(0, 24)}`, tone: 'info' }); }
  if (limit) items.unshift({ icon: 'lock', text: limit, tone: 'warn' });
  if (!items.length) return null;
  return { state, items, limit, title: limit && state !== 'closed' ? 'Before you go' : state === 'open' ? 'Open that day' : state === 'closed' ? 'Closed that day' : 'Entry' };
}

function rank(p, c) {
  if (p.far || !c.places?.length) return null;
  const pool = c.places.filter(q => !q.far && q.primary === p.primary && (p.primary !== 'water' || !!q.isFall === !!p.isFall) && (q.crowKm ?? 999) <= 150);
  if (pool.length < 6 || (p.crowKm ?? 999) > 150) return null;
  const sc = q => notability(q) + (q.trust === 'verified' ? 0.12 : q.trust === 'likely' ? 0.05 : 0) + (q.image ? 0.04 : 0) + ((q.sitelinks || 0) === 0 ? 0 : 0.02);
  const mine = sc(p);
  const rk = 1 + pool.reduce((n, q) => n + (q.id !== p.id && sc(q) > mine ? 1 : 0), 0);
  const noun = p.primary === 'water' ? (p.isFall ? 'waterfalls' : 'lakes and rivers') : NOUN[p.primary] || 'places';
  return { rank: rk, total: pool.length, pct: Math.round((1 - (rk - 1) / pool.length) * 100), noun, title: `${ORD(rk)} of ${pool.length}`, top: rk <= Math.max(3, Math.round(pool.length * 0.1)) };
}

function effort(p) {
  const prof = profileOf(p);
  let [lvl, mins] = prof.eff;
  const n = p.name || '';
  if (p.primary === 'hills') {
    if (/view ?point|temple|devasthan|viewpoint/i.test(n) && !/trek|trail/i.test(n)) { lvl = 2; mins = 40; }
    else if (/trek|trail|hike/i.test(n)) { lvl = 3; mins = 210; }
    else if (/durga|betta|giri|malai|konda|peak|summit/i.test(n)) { lvl = 3; mins = 150; }
    if (p.ele >= 1500) { lvl = Math.min(4, lvl + 1); mins += 60; }
  }
  if (p.primary === 'water' && p.isFall && (/trek|trail/i.test(n))) { lvl = 3; mins = 120; }
  if (p.primary === 'history' && /durga|fort|betta/i.test(n)) { lvl = Math.max(lvl, 2); mins = Math.max(mins, 75); }
  const label = ['Easy', 'Easy to moderate', 'Moderate', 'Hard'][lvl - 1] || 'Easy';
  return { level: lvl, label: lvl === 1 && mins <= 20 ? 'Short, flat walk' : label, mins, ele: p.ele ? Math.round(p.ele) : null, title: lvl === 1 && mins <= 20 ? 'Short, flat walk' : label, sub: mins >= 60 ? `About ${Math.round(mins / 30) / 2} h on foot` : `About ${mins} min on foot` };
}

function cost(p, c) {
  if (!c.india || p.far || !(p.crowKm > 3)) return null;
  const people = Math.max(1, Math.min(8, c.people || 2));
  const fuel = fuelCost(p.crowKm * 1.3).cost;
  const prof = profileOf(p);
  const meal = Math.round(prof.food * (stayFor(p) >= 180 ? 1.3 : 1) / 10) * 10;
  const fee = p.fee ? String(p.fee).toLowerCase() : '';
  const total = fuel + meal * people;
  const each = Math.round(total / people / 10) * 10;
  return { people, fuel, meal, total: Math.round(total / 10) * 10, each, entry: fee === 'no' ? 'free' : fee === 'yes' || /\d/.test(fee) ? 'paid' : 'unknown', title: `About ₹${(Math.round(total / 50) * 50).toLocaleString('en-IN')}`, sub: people > 1 ? `₹${each.toLocaleString('en-IN')} each` : 'for one' };
}

function bring(p, c, plan) {
  const out = [], wx = c.wx;
  const hrs = wx?.hours || [];
  const rain = hrs.some(h => h.rp >= 40), hot = (wx?.tmax ?? 0) >= 32 || hrs.some(h => h.t >= 32), cold = hrs.length && hrs.some(h => h.t <= 16);
  const t = p.primary;
  out.push({ icon: 'drop', text: t === 'hills' || t === 'adventure' ? 'Water, 2 litres each' : 'Water' });
  if (t === 'hills' || t === 'adventure' || (t === 'water' && effort(p).level >= 3)) out.push({ icon: 'shoe', text: 'Shoes with grip' });
  else if (t === 'water') out.push({ icon: 'shoe', text: 'Slip-proof sandals or shoes' });
  if (t === 'spiritual') { out.push({ icon: 'shirt', text: 'Covered shoulders and knees' }); out.push({ icon: 'coin', text: 'Small change for shoes and offerings' }); }
  if (t === 'wildlife') out.push({ icon: 'eye', text: 'Binoculars and muted colours' });
  if (t === 'night-sky') out.push({ icon: 'torch', text: 'Red torch and a warm layer' });
  if (plan && (plan.leave < plan.sunrise - 15 || plan.back > plan.sunset + 20) && t !== 'night-sky') out.push({ icon: 'torch', text: 'Torch or headlamp' });
  if (t === 'hills' && plan && plan.arrive < plan.sunrise + 30) out.push({ icon: 'jacket', text: 'Warm layer for the summit' });
  if (rain) out.push({ icon: 'umbrella', text: 'Rain jacket, phone cover' });
  if (hot && OUTDOOR.has(t)) out.push({ icon: 'sun', text: 'Cap, sunscreen, electrolytes' });
  if (cold) out.push({ icon: 'jacket', text: 'A jacket' });
  if (t === 'history' || t === 'crafts' || t === 'farms') out.push({ icon: 'coin', text: 'Cash for tickets and parking' });
  const seen = new Set();
  return { items: out.filter(x => !seen.has(x.text) && seen.add(x.text)).slice(0, 5), title: 'Bring' };
}

function suits(p) {
  const e = effort(p), t = p.primary, ok = [], no = [];
  if (e.level <= 2 && !['adventure', 'night-sky'].includes(t)) ok.push('Families');
  if (e.level <= 1) ok.push('Elders');
  if (['hills', 'water', 'wildlife', 'history', 'spiritual', 'night-sky', 'drives', 'farms'].includes(t)) ok.push('Photographers');
  if (['adventure', 'hills', 'drives', 'water'].includes(t) && e.level >= 2) ok.push('Friends');
  if (t === 'night-sky' || t === 'drives') ok.push('Couples');
  if (e.level >= 3) { no.push('Small children'); no.push('Sore knees'); }
  else if (t === 'water' && p.isFall) no.push('Anyone unsteady on wet rock');
  if (t === 'wildlife') no.push('Small children on long safaris');
  if (!ok.length && !no.length) return null;
  return { ok: ok.slice(0, 3), no: no.slice(0, 2), title: ok.length ? ok.slice(0, 2).join(', ').replace(/, ([^,]*)$/, ' and $1') : 'Check first' };
}

/** A plan B nearby: something indoors when the day is wet or the place is closed, else another good one close by. */
function backup(p, c, v) {
  if (p.far || !c.places?.length) return null;
  const wet = v?.level !== 'good' || (c.wx && rainBetween(c.wx, 540, 1020) >= 40);
  const wantIndoor = OUTDOOR.has(p.primary);
  let best = null;
  for (const q of c.places) {
    if (q.id === p.id || q.far) continue;
    const km = approxKm(p, q); if (km > 22) continue;
    if (wantIndoor && !INDOOR.has(q.primary)) continue;
    if (!wantIndoor && q.primary === p.primary && km < 1) continue;
    const s = notability(q) + (q.trust === 'verified' ? 0.1 : 0) - km / 80;
    if (!best || s > best.s) best = { q, km, s };
  }
  if (!best) return null;
  const mins = localLeg(best.km);
  return { p: best.q, km: Math.round(best.km), mins, rain: wantIndoor, title: wantIndoor ? 'If it rains' : 'Plan B nearby', sub: `${best.q.name}, ${Math.round(best.km)} km away`, urgent: !!wet };
}

function drive(p, c) {
  if (p.far || !(p.driveMins >= 60) || !c.origin) return null;
  const mid = { lat: (c.origin.lat + p.lat) / 2, lng: (c.origin.lng + p.lng) / 2 };
  let best = null;
  for (const q of c.places || []) {
    if (q.id === p.id || q.far) continue;
    const d = approxKm(mid, q); if (d > 14) continue;
    if (!best || d < best.d) best = { q, d };
  }
  const long = p.driveMins >= 150, km = Math.round(p.crowKm * 1.3), tips = [];
  const r = c.route; // { fuel: [{name, at}], food: [...] } from OpenStreetMap, or null when it did not answer
  if (r) {
    const pumps = r.fuel.filter(x => x.at <= km + 3);
    const last = pumps.at(-1), first = pumps[0];
    if (last) tips.push({ icon: 'pump', text: pumps.length > 1 ? `Last petrol pump: ${last.name}, ${last.at} km from you` : `Petrol pump: ${last.name}, ${last.at} km from you`, good: true });
    else tips.push({ icon: 'pump', text: 'No petrol pump mapped on the way. Fill up before you leave', warn: true });
    const meals = r.food.filter(x => x.at >= km * 0.25 && x.at <= km * 0.9);
    const meal = meals.find(x => x.at >= km * 0.4) || meals[0];
    if (meal) tips.push({ icon: 'fork', text: `Food on the way: ${meal.name}, ${meal.at} km in`, good: true });
    else tips.push({ icon: 'fork', text: 'Few places to eat mapped on the way. Carry snacks', warn: true });
  } else tips.push({ icon: 'pump', text: long ? 'Fill the tank before you go' : 'Start with a full tank' });
  tips.push({ icon: 'pin', text: best ? `Stretch your legs near ${best.q.name}` : 'Take a break at the halfway point' });
  tips.push({ icon: 'signal', text: 'Download offline maps: signal can drop on the way' });
  const h = Math.floor(p.driveMins / 60), m = Math.round(p.driveMins % 60);
  return { mins: Math.round(p.driveMins), km, halfway: best?.q || null, long, loading: c.routeState === 'loading', title: `${h ? `${h} h` : ''}${m ? ` ${m} min` : ''} each way`.trim(), tips };
}

/** The next days side by side: which is best for this place. [{date, level, score, rain, tmax}] */
export function weekFor(p, c) {
  if (!c.days?.length || c.days.length < 2) return null;
  const rows = c.days.slice(0, 7).map(d => {
    const ap = planFor(p, { ...c, date: d.date, sunrise: toMin(d.sunrise) ?? c.sunrise, sunset: toMin(d.sunset) ?? c.sunset });
    const j = judge(p, { ...c, date: d.date }, ap, d);
    const stay = ap?.stay ?? stayFor(p), arrive = ap?.arrive ?? 540;
    const rain = rainBetween(d, arrive, arrive + stay) ?? 0;
    const wd = new Date(d.date + 'T12:00:00');
    const score = (j.level === 'good' ? 3 : j.level === 'warn' ? 2 : 1) - rain / 400 + (wd.getDay() === 0 || wd.getDay() === 6 ? 0.01 : 0);
    return { date: d.date, level: j.level, score, rain, tmax: d.tmax, dow: wd.toLocaleDateString('en-IN', { weekday: 'short' }), weekend: wd.getDay() === 0 || wd.getDay() === 6 };
  });
  const best = rows.reduce((a, b) => (b.score > a.score ? b : a), rows[0]);
  if (rows.every(x => x.level === best.level && Math.abs(x.rain - best.rain) < 15)) return { rows, best: null, same: true };
  return { rows, best: best.date, same: false };
}

/** What a holiday means for a trip on `date`. c.holiday(date) gives that day's holiday at the place, { name, moon }, or null (see holidays.js). */
export function festivalFor(date, c = {}) {
  if (!date || !c.holiday) return null;
  const d = new Date(`${date}T12:00:00`), iso = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  const at = n => { const x = new Date(d); x.setDate(x.getDate() + n); return c.holiday(iso(x)); };
  const moon = h => (h.moon ? ' The date follows the moon and can shift by a day.' : '');
  const on = at(0), dow = d.getDay();
  if (on) return { kind: 'holiday', name: on.name, title: on.name, sub: `Expect crowds at popular places and heavy traffic on the way back.${moon(on)}` };
  // a holiday on the Friday or Monday next to this weekend day makes it a long weekend
  const h = (dow === 6 ? [at(-1), at(2)] : dow === 0 ? [at(1), at(-2)] : []).find(Boolean);
  if (h) return { kind: 'long', name: h.name, title: 'Long weekend', sub: `${h.name} makes it a long weekend. Go early and expect traffic.${moon(h)}` };
  const eve = at(1);
  if (eve && dow !== 5 && dow !== 0) return { kind: 'eve', name: eve.name, title: `${eve.name} tomorrow`, sub: `Roads get busier the day before.${moon(eve)}` };
  return null;
}

function novelty(p, c) {
  const done = c.done || {};
  const ids = Object.keys(done).filter(id => id !== p.id);
  if (!ids.length && !c.places) return null;
  const same = ids.map(id => done[id]?.place).filter(q => q && q.primary === p.primary);
  const kind = SINGULAR[p.primary] || 'place';
  const total = ids.length;
  if (done[p.id]) return { tone: 'done', title: 'You have been here', sub: done[p.id].on ? `Marked ${new Date(done[p.id].on + 'T12:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}` : 'Marked as been', same: same.length };
  if (!total) return null;
  let nearest = null;
  for (const q of same) { if (q.lat == null) continue; const km = approxKm(p, q); if (!nearest || km < nearest.km) nearest = { name: q.name, km: Math.round(km) }; }
  if (!same.length) return { tone: 'new', title: `A first for you`, sub: `You have not been to a ${kind} yet.`, same: 0 };
  return { tone: 'seen', title: `${same.length} ${same.length === 1 ? kind : kind.replace(/ or .*/, '') + 's'} so far`, sub: nearest && nearest.km < 40 ? `Closest you have been: ${nearest.name}, ${nearest.km} km away.` : 'This one would be new.', same: same.length };
}

/**
 * Everything for one place. ctx:
 *   origin, places, date (YYYY-MM-DD), dayLabel, wx (hourly day at the place or null), days (all hourly days), weatherPending,
 *   month, people, done, india (show rupee costs), holiday (date -> { name, moon } or null)
 * Returns { cat, plan, verdict, festival, cards: [{id, ...}] } with cards in the order this kind of place cares about.
 */
export function placeIntel(p, ctx) {
  const prof = profileOf(p);
  const c = { ...ctx };
  if (c.wx) { c.sunrise = c.sunrise ?? toMin(c.wx.sunrise); c.sunset = c.sunset ?? toMin(c.wx.sunset); }
  const plan = planFor(p, c);
  const festival = festivalFor(c.date, c);
  c.festival = festival;
  const verdict = verdictFor(p, c, plan);
  const all = {
    dry: dryWindow(p, c), crowd: crowd(p, c), season: season(p, c), access: access(p, c), rank: rank(p, c), effort: effort(p),
    cost: cost(p, c), bring: bring(p, c, plan), suits: suits(p), backup: backup(p, c, verdict), drive: drive(p, c),
    festival: festival ? { ...festival } : null, novelty: novelty(p, c),
  };
  const week = weekFor(p, c);
  const cards = prof.order.filter(id => !prof.drop.includes(id) && all[id]).map(id => ({ id, ...all[id] }));
  // a permit is worth knowing for any kind of place, and first
  if (all.access?.limit) { const i = cards.findIndex(x => x.id === 'access'); cards.unshift(...(i >= 0 ? cards.splice(i, 1) : [{ id: 'access', ...all.access }])); }
  // a backup matters more on a bad day
  if (verdict.level !== 'good') { const i = cards.findIndex(x => x.id === 'backup'); if (i > 0) cards.unshift(...cards.splice(i, 1)); }
  // a festival or holiday is always worth seeing
  if (festival) { const i = cards.findIndex(x => x.id === 'festival'); if (i > 0) cards.unshift(...cards.splice(i, 1)); }
  return { plan, verdict, festival, cards, week, date: c.date, kind: SINGULAR[p.primary] };
}
const toMin = x => { if (!x) return undefined; const [h, m] = String(x).split(':').map(Number); return h * 60 + (m || 0); };
