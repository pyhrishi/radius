// Planning further ahead than the forecast: the long weekends coming up, and what the weather is usually like then. Pure.

const DAY = 864e5, iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const at = s => new Date(`${s}T12:00:00`), plus = (s, n) => { const d = at(s); d.setDate(d.getDate() + n); return iso(d); };
export const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * Long weekends from `today`: runs of 3 days or more made of weekends and holidays, or 4 or more with one day of leave between them.
 * holiday(date) gives { name } or null. Returns [{ name, from, to, days, leave }] in date order; `leave` is the working day to take off, or null.
 */
export function longWeekends(today, holiday, { days = 200, max = 5 } = {}) {
  const all = Array.from({ length: days }, (_, i) => { const date = plus(today, i), wd = at(date).getDay(), h = holiday(date), eve = h && /\bEve$/.test(h.name); return { date, off: wd === 0 || wd === 6 || !!h && !eve, name: h && !eve && wd !== 0 && wd !== 6 ? h.name : '', any: h && !eve ? h.name : '' }; });
  const runs = []; let cur = null;
  for (const [i, d] of all.entries()) { if (d.off) { cur ||= { a: i, b: i }; cur.b = i; } else if (cur) { runs.push(cur); cur = null; } }
  if (cur) runs.push(cur);
  // a weekday holiday makes the weekend long; when a bigger festival falls inside it, that is what people call it
  const nameOf = (a, b) => { const xs = all.slice(a, b + 1); return xs.some(d => d.name) ? (xs.find(d => /^(Diwali|Dussehra|Holi|Christmas|Republic Day|Independence Day)/.test(d.any))?.any || xs.find(d => d.name).name) : ''; }, out = [];
  const add = (a, b, leave) => { const name = nameOf(a, b); if (name) out.push({ name, from: all[a].date, to: all[b].date, days: b - a + 1, leave: leave == null ? null : all[leave].date }); };
  for (const [i, r] of runs.entries()) {
    const next = runs[i + 1], len = r.b - r.a + 1;
    if (len >= 3) { add(r.a, r.b, null); continue; }
    // one working day between a holiday and a weekend: worth a day of leave
    if (next && next.a - r.b === 2 && next.b - next.a + 1 < 3 && next.b - r.a + 1 >= 4 && (nameOf(r.a, r.b) || nameOf(next.a, next.b))) { add(r.a, next.b, r.b + 1); }
  }
  return out.filter((w, i) => !i || w.from > out[i - 1].to).slice(0, max);
}

/** What a month is usually like, from the area's own climate ({ rain: mm by month, tmax: °C by month }). */
export function usually(climate, date) {
  const m = at(date).getMonth(), rain = climate?.rain?.[m], t = climate?.tmax?.[m];
  if (rain == null || t == null) return 'Too early for a forecast: it opens about 10 days before.';
  const word = rain < 15 ? 'dry' : rain < 60 ? 'mostly dry' : rain < 150 ? 'showery' : rain < 300 ? 'rainy' : 'very wet';
  return `Too early for a forecast. ${MONTH[m]} is usually ${word}, around ${Math.round(t)}° by day.`;
}

/** Days from one date to another. */
export const daysBetween = (a, b) => Math.round((at(b) - at(a)) / DAY);
