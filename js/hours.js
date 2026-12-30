// When is a place open? Reads OpenStreetMap's opening_hours: weekdays, seasons and dates, "sunrise-sunset", public holidays,
// "first Sunday of the month", ranges past midnight, and the loose English people really type ("6 AM to 6 PM", "Mon-Sat").
// Text it does not understand gives "unknown" rather than a wrong answer. Pure: the app tells it about time zones and holidays once.
import { sunMinutes, roughOffset } from './sun.js';

const WD = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'], MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LEN = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

// what the app knows about the world: minutes east of UTC at a place on a day, and the holiday there on a day ({ name } or null)
let world = { offset: null, holiday: null };
export const setHoursWorld = w => { world = { ...world, ...w }; };

// ---------- from loose text to tokens ----------
const DAY_WORDS = [[/\b(?:sundays?|sun)\b/gi, 'Su'], [/\b(?:mondays?|mon)\b/gi, 'Mo'], [/\b(?:tuesdays?|tues?)\b/gi, 'Tu'], [/\b(?:wednesdays?|weds?)\b/gi, 'We'], [/\b(?:thursdays?|thurs?|thu)\b/gi, 'Th'], [/\b(?:fridays?|fri)\b/gi, 'Fr'], [/\b(?:saturdays?|sat)\b/gi, 'Sa']];
const p2 = n => String(n).padStart(2, '0');
function tidy(text) {
  const notes = [];
  let t = String(text || '').replace(/"([^"]*)"/g, (_, c) => { notes.push(c.trim()); return ` #${notes.length - 1}# `; });
  t = t.replace(/[\u2010-\u2015\u2212]/g, '-').replace(/[\s\u00a0]+/g, ' ').trim();
  t = t.replace(/\b(\d)?(\d)([AP])\.?M\.?\b/gi, (m, a, b, c) => `${a || ''}${b} ${c.toLowerCase()}m`).replace(/\b([ap])\.\s?m\b\.?/gi, '$1m');
  t = t.replace(/\b(\d{1,2})\.(\d{2})\b/g, '$1:$2');
  t = t.replace(/\b(24\s*[x*\/]\s*7|24 ?(?:hours|hrs|h)|all hours|always open|open 24 hours)\b/gi, '24/7').replace(/\b(daily|every ?day|all days)\b/gi, 'Mo-Su');
  for (const [rx, d] of DAY_WORDS) t = t.replace(rx, d);
  t = t.replace(/\b(january|february|march|april|june|july|august|september|october|november|december|sept)\b/gi, m => m[0].toUpperCase() + m.slice(1, 3).toLowerCase());
  t = t.replace(/\s+(?:to|till|until|through)\s+/gi, '-').replace(/\s+and\s+/gi, ', ').replace(/\s*-\s*/g, '-');
  // "7-9pm": the first hour borrows the second one's half of the day; then every am/pm becomes a 24-hour time
  t = t.replace(/(^|[^\d:])(\d{1,2})(:\d{2})?-(\d{1,2})(:\d{2})? ?([ap])m\b/gi, (m, z, a, am, b, bm, h) => `${z}${a}${am || ''}${h.toLowerCase() === 'p' && Number(a) % 12 >= Number(b) % 12 ? 'am' : h + 'm'}-${b}${bm || ''}${h}m`);
  t = t.replace(/\b(\d{1,2})(?::(\d{2}))? ?([ap])m\b/gi, (m, h, mm, x) => { const n = Number(h); return `${p2(n > 12 ? n : n % 12 + (x.toLowerCase() === 'p' ? 12 : 0))}:${mm || '00'}`; });
  return { t: t.replace(/\b(?:hrs|hours|IST)\b/gi, ' ').trim(), notes };
}
const TOKEN = /\s*(?:(\d{1,2}):(\d{2})|(#\d+#)|(\|\|)|(24\/7)|(sunrise|sunset|dawn|dusk)|(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)|(Su|Mo|Tu|We|Th|Fr|Sa)(?![a-z])|(PH|SH)(?![a-z])|(week|easter|days?|off|closed|open|unknown)(?![a-z])|(\d+)|([-,;:+()[\]]))/iy;
function tokens(t) {
  const out = []; TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < t.length) {
    const at = TOKEN.lastIndex, m = TOKEN.exec(t); if (!m) return /^\s*$/.test(t.slice(at)) ? out : null;
    const cap = s => s[0].toUpperCase() + s.slice(1).toLowerCase();
    if (m[1] != null) { const v = Number(m[1]) * 60 + Number(m[2]); if (Number(m[2]) > 59 || v > 48 * 60) return null; out.push({ k: 'time', v }); }
    else if (m[3]) out.push({ k: 'note', v: Number(m[3].slice(1, -1)) });
    else if (m[4]) out.push({ k: '||' }); else if (m[5]) out.push({ k: 'always' });
    else if (m[6]) out.push({ k: 'sun', v: m[6].toLowerCase() });
    else if (m[7]) out.push({ k: 'month', v: MO.indexOf(cap(m[7])) });
    else if (m[8]) out.push({ k: 'day', v: WD.indexOf(cap(m[8])) });
    else if (m[9]) out.push({ k: m[9].toUpperCase() });
    else if (m[10]) { const w = m[10].toLowerCase(); out.push({ k: w === 'closed' ? 'off' : w === 'day' || w === 'days' ? 'days' : w }); }
    else if (m[11]) out.push({ k: 'num', v: Number(m[11]) }); else out.push({ k: m[12] });
  }
  return out;
}

// ---------- from tokens to rules ----------
const BOOKED = /appoint|reserv|r[eé]serv|rendez|rdv|request|booking|anmeld/i;
/**
 * Rules in order, or null when the text is not understood. A rule: { sel, kind: 'open'|'off'|'unknown', times: [{ a, b, more }] | null, add, fallback, note }.
 * a and b are minutes of the day, or { sun, plus } for sunrise and its friends.
 */
export function parseHours(text) {
  const { t, notes } = tidy(text); if (!t) return null;
  const T = tokens(t); if (!T || !T.length) return null;
  let i = 0; const rules = [], is = (k, n = 0) => T[i + n]?.k === k, fail = Symbol('fail');
  const nth = () => { const out = []; i++; for (;;) { let neg = 1; if (is('-')) { neg = -1; i++; } if (!is('num')) throw fail; let a = neg * T[i++].v; if (is('-') && is('num', 1)) { i++; const b = T[i++].v; for (; a <= b; a++) out.push(a); } else out.push(a); if (is(',')) { i++; continue; } break; } if (!is(']')) throw fail; i++; return out; };
  /** A day inside a month: a number, or "Su[-1]". Null when there is none here. */
  const dayIn = weekdayToo => { if (is('num') && T[i].v >= 1 && T[i].v <= 31) return { d: T[i++].v }; if (weekdayToo && is('day') && is('[', 1)) { const w = T[i++].v; return { w, n: nth()[0] }; } return null; };
  const easter = () => { i++; let n = 0; if (is('+') || is('-')) { const s = is('-') ? -1 : 1; if (is('num', 1)) { i++; n = s * T[i++].v; if (is('days')) i++; } } return { easter: n }; };
  const dates = () => {
    const out = [];
    for (;;) {
      if (is('easter')) { const a = easter(); let b = a; if (is('-') && (is('easter', 1) || is('month', 1))) { i++; if (is('easter')) b = easter(); else { const m = T[i++].v, d = dayIn(true); b = { m, ...(d || { last: true }) }; } } out.push([a, b]); }
      else {
        const m = T[i++].v, j = i; let d = dayIn(true);
        // "Mar Su[-1] 10:00" is the last Sunday of March either way; "Apr Sa 10:00" is every Saturday, which dayIn leaves alone
        if (d?.w != null && !(is('-') && (is('month', 1) || is('num', 1))) && !is(',')) { i = j; d = null; }
        let a = { m, ...(d || { first: true }) }, b = d ? a : { m, last: true };
        if (is('-')) {
          if (is('month', 1)) { i++; const m2 = T[i++].v, e = dayIn(!!d); b = { m: m2, ...(e || { last: true }) }; }
          else if (is('num', 1) && d) { i++; b = { m, d: T[i++].v }; }
          else if (is('easter', 1)) { i++; b = easter(); }
        }
        out.push([a, b]);
        // "Nov 01,15": more days of the same month
        while (d?.d && is(',') && is('num', 1) && !is(':', 2)) { i++; const x = { m, d: T[i++].v }; let y = x; if (is('-') && is('num', 1)) { i++; y = { m, d: T[i++].v }; } out.push([x, y]); }
      }
      if (is(',') && (is('month', 1) || is('easter', 1))) { i++; continue; }
      return out;
    }
  };
  const weekdays = sel => {
    for (;;) {
      if (is('PH')) { sel.ph = true; i++; } else if (is('SH')) { sel.sh = true; i++; }
      else if (is('day')) {
        const a = T[i++].v;
        if (is('[')) { const n = nth(); (sel.nth ||= []).push({ w: a, n }); }
        else if (is('-') && is('day', 1)) { i++; const b = T[i++].v; sel.days ||= new Set(); for (let x = a; ; x = (x + 1) % 7) { sel.days.add(x); if (x === b) break; } }
        else (sel.days ||= new Set()).add(a);
      } else throw fail;
      if (is(',') && ['PH', 'SH', 'day'].includes(T[i + 1]?.k)) { i++; continue; }
      if (sel.ph && !sel.days && is('day')) { const only = {}; weekdays(only); sel.phOn = only.days || null; if (!only.days) throw fail; }   // "PH Mo": holidays that fall on a Monday
      return;
    }
  };
  const moment = () => {
    if (is('time')) return T[i++].v;
    if (is('sun')) return { sun: T[i++].v, plus: 0 };
    if (is('(') && is('sun', 1)) { i++; const s = T[i++].v; let plus = 0; if (is('+') || is('-')) { const g = is('-') ? -1 : 1; i++; if (!is('time')) throw fail; plus = g * T[i++].v; } if (!is(')')) throw fail; i++; return { sun: s, plus }; }
    throw fail;
  };
  const timeAhead = () => is('time') || is('sun') || is('(');
  const times = () => { const out = []; for (;;) { const a = moment(); let b = null, more = false; if (is('-')) { i++; b = moment(); } if (is('+')) { i++; more = true; } if (b == null && !more) throw fail; out.push({ a, b, more }); if (is(',') && ['time', 'sun', '('].includes(T[i + 1]?.k)) { i++; continue; } if (timeAhead()) continue; return out; } };
  try {
    let add = false, fallback = false;
    while (i < T.length) {
      if (is(';')) { i++; add = false; fallback = false; continue; }
      if (is('||')) { i++; add = false; fallback = true; continue; }
      if (is(',')) { i++; add = true; continue; }
      const start = i, sel = {}, rule = { sel, kind: 'open', times: null, add, fallback, note: '' };
      if (is('open') && T[i + 1] && !['note', ';', ',', '||'].includes(T[i + 1].k)) i++;      // "Open daily 9 to 5"
      if (is('always')) { i++; rule.times = [{ a: 0, b: 1440, more: false }]; }
      for (;;) {
        if (is('num') && T[i].v >= 1900 && T[i].v <= 2100) { const a = T[i++].v; let b = a; if (is('-') && is('num', 1) && T[i + 1].v >= 1900) { i++; b = T[i++].v; } else if (is('+')) { i++; b = 9999; } (sel.years ||= []).push([a, b]); if (is(',') && is('num', 1)) i++; }
        else if (is('month') || is('easter')) { if (sel.dates) throw fail; sel.dates = dates(); }
        else if (is('week')) { i++; sel.weeks = []; for (;;) { if (!is('num')) throw fail; const a = T[i++].v; let b = a; if (is('-') && is('num', 1)) { i++; b = T[i++].v; } sel.weeks.push([a, b]); if (is(',') && is('num', 1)) { i++; continue; } break; } }
        else if (is('day') || is('PH') || is('SH')) { if (sel.days || sel.ph || sel.sh || sel.nth) throw fail; weekdays(sel); }
        else if (is(':') && i > start) i++;
        else break;
      }
      if (timeAhead()) rule.times = times();
      const said = [];
      for (;;) { if (is('off') || is('unknown')) { rule.kind = T[i++].k; said.push('k'); } else if (is('open')) { i++; said.push('o'); } else if (is('note')) { rule.note = notes[T[i++].v] || ''; said.push('n'); } else if (timeAhead() && !rule.times) rule.times = times(); else break; }
      if (i === start) throw fail;
      if (rule.note && rule.kind === 'open' && (!rule.times && !said.includes('o') || BOOKED.test(rule.note))) rule.kind = 'unknown';
      if (!rule.times && rule.kind === 'open') { if (said.includes('o') && !rule.note) rule.times = [{ a: 0, b: 1440, more: false }]; else rule.kind = 'unknown'; }   // days or months with no hours at all
      if (i < T.length && !is(';') && !is(',') && !is('||')) { if (rule.times && (is('day') || is('month') || is('PH'))) { add = true; rules.push(rule); continue; } throw fail; }
      // bare hours after another rule ("Mo-Su sunrise-sunset; sunset-21:00") are meant as more hours, not as a replacement
      if (rules.length && rule.kind === 'open' && !Object.keys(sel).length && rule.times) rule.add = true;
      rules.push(rule);
    }
  } catch (e) { if (e === fail) return null; throw e; }
  return rules.length ? rules : null;
}

// ---------- one day ----------
const easterOf = y => { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451); return new Date(y, Math.floor((h + l - 7 * m + 114) / 31) - 1, (h + l - 7 * m + 114) % 31 + 1); };
const md = (m, d) => m * 100 + d;
/** A date of a rule as month*100+day in a given year. */
function dateIn(x, y) {
  if (x.easter != null) { const d = easterOf(y); d.setDate(d.getDate() + x.easter); return md(d.getMonth(), d.getDate()); }
  if (x.first) return md(x.m, 1); if (x.last) return md(x.m, LEN[x.m]);
  if (x.d) return md(x.m, x.d);
  const last = new Date(y, x.m + 1, 0).getDate();
  if (x.n > 0) return md(x.m, 1 + (x.w - new Date(y, x.m, 1).getDay() + 7) % 7 + (x.n - 1) * 7);
  return md(x.m, last - (new Date(y, x.m, last).getDay() - x.w + 7) % 7 + (x.n + 1) * 7);
}
const isoWeek = d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + 3 - (x.getDay() + 6) % 7); const w1 = new Date(x.getFullYear(), 0, 4); return 1 + Math.round(((x - w1) / 864e5 - 3 + (w1.getDay() + 6) % 7) / 7); };
const isoOf = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;

/** Does a rule speak about this day? 'ph' when only because the day is a holiday. */
function speaks(sel, d, holiday) {
  const y = d.getFullYear(), t = md(d.getMonth(), d.getDate());
  if (sel.years && !sel.years.some(([a, b]) => y >= a && y <= b)) return false;
  if (sel.dates && !sel.dates.some(([a, b]) => { const x = dateIn(a, y), z = dateIn(b, y); return x <= z ? t >= x && t <= z : t >= x || t <= z; })) return false;
  if (sel.weeks) { const w = isoWeek(d); if (!sel.weeks.some(([a, b]) => (a <= b ? w >= a && w <= b : w >= a || w <= b))) return false; }
  if (!sel.days && !sel.nth && !sel.ph && !sel.sh) return true;
  if (sel.days?.has(d.getDay())) return true;
  if (sel.nth?.some(({ w, n }) => { if (w !== d.getDay()) return false; const k = Math.ceil(d.getDate() / 7), last = new Date(y, d.getMonth() + 1, 0).getDate(), b = -Math.ceil((last - d.getDate() + 1) / 7); return n.includes(k) || n.includes(b); })) return true;
  return sel.ph && holiday && (!sel.phOn || sel.phOn.has(d.getDay())) ? 'ph' : false;
}
const cut = (ranges, [x, y]) => ranges.flatMap(([a, b, m]) => { const e = b < a ? b + 1440 : b, out = []; if (y <= a || x >= e) return [[a, b, m]]; if (x > a) out.push([a, x, false]); if (y < e) out.push([y, b, m]); return out; });

const parsed = new Map();
const rulesOf = text => { let r = parsed.get(text); if (r === undefined) { r = parseHours(text); if (parsed.size > 3000) parsed.clear(); parsed.set(text, r); } return r; };

/**
 * The hours on one day: { state: 'open'|'closed'|'unknown', ranges: [[from, to, openEnded]], note }. A range whose end is before its start runs past midnight.
 * `place` ({ lat, lng }) is needed for sunrise and holidays; without it an ordinary day is assumed.
 */
export function dayHours(text, date, place = null) {
  const rules = text ? rulesOf(text) : null; if (!rules) return { state: 'unknown', ranges: [], note: '' };
  const iso = isoOf(date), holiday = place && world.holiday ? world.holiday(place, iso) : null;
  let sun; const at = v => {
    if (typeof v === 'number') return v;
    if (sun === undefined) sun = place?.lat != null ? sunMinutes(place.lat, place.lng, iso, world.offset?.(place, iso) ?? roughOffset(place.lat, place.lng)) : { sunrise: 375, sunset: 1100 };
    if (!sun) return null;
    const base = v.sun === 'sunrise' ? sun.sunrise : v.sun === 'sunset' ? sun.sunset : v.sun === 'dawn' ? sun.sunrise - 23 : sun.sunset + 23;
    return Math.max(0, Math.min(1440, Math.round(base + v.plus)));
  };
  const spans = r => { const out = []; for (const x of r.times) { const a = at(x.a), b = x.b == null ? null : at(x.b); if (a == null || x.b != null && b == null) return null; out.push(b == null ? [a, Math.min(1440, Math.max(a + 180, 1080)), true] : a % 1440 === b % 1440 ? [0, 1440, false] : [a % 1440, b > 1440 ? b - 1440 : b, x.more]); } return out; };
  let cur = null;
  for (const r of rules) {
    const s = speaks(r.sel, date, holiday); if (!s) continue;
    if (r.fallback && cur?.state === 'open' && r.kind !== 'open') continue;      // "|| by appointment" only speaks for the hours it is shut
    if (r.kind === 'off') {
      // our list of holidays is wider than the days most sights close for, so a holiday closure is a "may be", never a certainty
      if (r.times) { const x = spans(r); if (cur?.ranges.length && x) cur = { ...cur, ranges: x.reduce((acc, [a, b]) => (b < a ? cut(cut(acc, [a, 1440 + b]), [a - 1440, b]) : cut(acc, [a, b])), cur.ranges) }; }
      else cur = s === 'ph' ? { state: 'unknown', ranges: [], note: `May be closed for ${holiday.name}` } : { state: 'closed', ranges: [], note: r.note };
      continue;
    }
    if (r.kind === 'unknown') { if (!r.add || !cur) cur = { state: 'unknown', ranges: [], note: r.note }; continue; }
    const x = spans(r); if (!x) return { state: 'unknown', ranges: [], note: '' };
    cur = (r.add || r.fallback) && cur?.state === 'open' ? { state: 'open', ranges: [...cur.ranges, ...x], note: cur.note || r.note } : { state: 'open', ranges: x, note: r.note };
  }
  if (!cur) return rules.some(r => r.kind === 'open') ? { state: 'closed', ranges: [], note: '' } : { state: 'unknown', ranges: [], note: '' };
  if (cur.state === 'open' && !cur.ranges.length) return { state: 'closed', ranges: [], note: cur.note };
  // pieces that touch become one: "08:00-17:45, 17:45-19:00"
  const rs = [...cur.ranges].sort((p, q) => p[0] - q[0]), out = [];
  for (const r of rs) { const l = out.at(-1); if (l && l[1] >= l[0] && r[0] <= l[1]) { if (r[1] < r[0] || r[1] > l[1]) { l[1] = r[1]; l[2] = r[2]; } } else out.push([...r]); }
  return { ...cur, ranges: out };
}

// ---------- what the app asks ----------
const fmt = m => { const x = ((Math.round(m) % 1440) + 1440) % 1440, h = Math.floor(x / 60), mm = x % 60; return `${h % 12 || 12}${mm ? ':' + p2(mm) : ''} ${h < 12 ? 'am' : 'pm'}`; };
const allDay = r => r.length === 1 && r[0][0] === 0 && r[0][1] >= 1440;

/** { open: true|false|null, label } for a moment. The date's own clock is read as the time at the place. */
export function openNow(text, date = new Date(), place = null) {
  const today = dayHours(text, date, place), now = date.getHours() * 60 + date.getMinutes();
  const y = new Date(date); y.setDate(y.getDate() - 1);
  for (const [a, b] of dayHours(text, y, place).ranges) if (b < a && now < b) return { open: true, label: `Open until ${fmt(b)}` };
  if (today.state === 'unknown') return { open: null, label: today.note.startsWith('May be closed') ? today.note : '' };
  if (today.state === 'closed') return { open: false, label: 'Closed today' };
  if (allDay(today.ranges)) return { open: true, label: 'Open all day' };
  for (const [a, b, more] of today.ranges) {
    if (b >= a ? now >= a && now < b : now >= a) return { open: true, label: more ? `Open from ${fmt(a)}` : `Open until ${fmt(b)}` };
    if (more && now >= a) return { open: null, label: '' };       // "from 8 am" says nothing about the evening
  }
  const later = today.ranges.map(r => r[0]).filter(a => a > now).sort((p, q) => p - q)[0];
  return { open: false, label: later != null ? `Closed now, opens ${fmt(later)}` : 'Closed now' };
}

/** The same for a whole day, in words: { state, ranges, text, note }. */
export function hoursOn(text, date, place = null) {
  const d = dayHours(text, date, place);
  if (d.state !== 'open') return { ...d, text: d.state === 'closed' ? 'Closed' : d.note.startsWith('May be closed') ? d.note : '' };
  return { ...d, text: allDay(d.ranges) ? 'Open all day' : d.ranges.map(([a, b, more]) => (more && b >= 1080 && b - a >= 180 ? `From ${fmt(a)}` : `${fmt(a)} to ${fmt(b)}`)).join(', ') };
}
