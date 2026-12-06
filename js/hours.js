// Is a place open now? Reads the common subset of the OpenStreetMap opening_hours format; anything it does not understand
// (school holidays, week numbers, sunrise-based times) gives "unknown" rather than a wrong answer.

const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const mins = t => { const m = /^(\d{1,2}):(\d{2})$/.exec(t); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };

function expandDays(spec) {
  const out = new Set();
  for (const part of spec.split(',')) {
    const r = /^([A-Z][a-z])(?:-([A-Z][a-z]))?$/.exec(part.trim());
    if (!r) return null;
    const a = DAYS.indexOf(r[1]), b = r[2] ? DAYS.indexOf(r[2]) : a;
    if (a < 0 || b < 0) return null;
    for (let i = a; ; i = (i + 1) % 7) { out.add(i); if (i === b) break; }
  }
  return out;
}

/** Rules in order: [{days:Set, ranges:[[from,to]], off:boolean}] or null when the text is not understood. */
export function parseHours(text) {
  const t = String(text || '').trim();
  if (!t) return null;
  if (/^24\s*\/\s*7$/i.test(t)) return [{ days: new Set([0, 1, 2, 3, 4, 5, 6]), ranges: [[0, 1440]], off: false }];
  const rules = [];
  for (const seg of t.split(';').map(x => x.trim()).filter(Boolean)) {
    if (/\b(PH|SH|week|sunrise|sunset|dawn|dusk|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b|\[|\bopen\b/i.test(seg) && !/^PH\s+off$/i.test(seg)) return null;
    if (/^PH\s+off$/i.test(seg)) continue;
    const m = /^((?:[A-Z][a-z](?:-[A-Z][a-z])?)(?:\s*,\s*[A-Z][a-z](?:-[A-Z][a-z])?)*)?\s*(off|closed|\d{1,2}:\d{2}-\d{1,2}:\d{2}(?:\s*,\s*\d{1,2}:\d{2}-\d{1,2}:\d{2})*)$/i.exec(seg);
    if (!m) return null;
    const days = m[1] ? expandDays(m[1]) : new Set([0, 1, 2, 3, 4, 5, 6]);
    if (!days) return null;
    if (/^(off|closed)$/i.test(m[2])) { rules.push({ days, ranges: [], off: true }); continue; }
    const ranges = m[2].split(',').map(r => r.trim().split('-').map(mins));
    if (ranges.some(r => r.includes(null))) return null;
    rules.push({ days, ranges, off: false });
  }
  return rules.length ? rules : null;
}

/**
 * { open: true|false|null, label } for a moment. A later rule for the same day replaces an earlier one, as in the format itself.
 * Ranges that run past midnight (22:00-02:00) count for the early hours of the next day too.
 */
const memo = new Map();
export function openNow(text, date = new Date()) {
  let rules = memo.get(text); if (rules === undefined) { rules = parseHours(text); if (memo.size > 2000) memo.clear(); memo.set(text, rules); }
  if (!rules) return { open: null, label: '' };
  const day = date.getDay(), now = date.getHours() * 60 + date.getMinutes();
  const rangesFor = d => { let r = null; for (const x of rules) if (x.days.has(d)) r = x.off ? [] : x.ranges; return r; };
  const today = rangesFor(day);
  const prev = rangesFor((day + 6) % 7) || [];
  for (const [a, b] of prev) if (b < a && now < b) return { open: true, label: `Open until ${fmt(b)}` };
  if (today === null) return { open: false, label: 'Closed today' };
  for (const [a, b] of today) {
    if (b >= a ? now >= a && now < b : now >= a) return { open: true, label: `Open until ${fmt(b >= a ? b : b)}` };
  }
  const later = today.map(r => r[0]).filter(a => a > now).sort((x, y) => x - y)[0];
  return { open: false, label: later != null ? `Closed now, opens ${fmt(later)}` : 'Closed now' };
}
const fmt = m => { const h = Math.floor(m / 60) % 24, mm = m % 60; return `${h % 12 || 12}${mm ? ':' + String(mm).padStart(2, '0') : ''} ${h < 12 ? 'am' : 'pm'}`; };
