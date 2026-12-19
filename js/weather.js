// Weather and season from Open-Meteo (free, no key, global).
//  forecast: next 10 days per cluster of places (places snapped to a ~0.5 degree grid, so ~20-40 points per area)
//  climate:  3 years of daily ERA5 reanalysis at 5 points (centre + 4 at ~110 km), averaged by month
// Season fit is a rule per category on top of the climate, e.g. waterfalls peak in and just after the wettest
// months, rock hills are best when it's cool and dry. It's a heuristic, and the app says so.

const FORECAST = 'https://api.open-meteo.com/v1/forecast';
const ARCHIVE = 'https://archive-api.open-meteo.com/v1/archive';
const asArr = j => (Array.isArray(j) ? j : [j]);

const cellOf = p => `${Math.round(p.lat * 2) / 2},${Math.round(p.lng * 2) / 2}`;

export async function fetchForecast(places) {
  const cells = [...new Set(places.map(cellOf))];
  const out = new Map(), tz = new Map();
  for (let i = 0; i < cells.length; i += 25) {
    const part = cells.slice(i, i + 25).map(c => c.split(',').map(Number));
    const url = `${FORECAST}?latitude=${part.map(c => c[0]).join(',')}&longitude=${part.map(c => c[1]).join(',')}` +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,sunrise,sunset&timezone=auto&forecast_days=10';
    const r = await fetch(url);
    if (!r.ok) throw new Error(`forecast ${r.status}`);
    asArr(await r.json()).forEach((j, k) => { out.set(cells[i + k], j.daily); if (Number.isFinite(j.utc_offset_seconds)) tz.set(cells[i + k], j.utc_offset_seconds); });
  }
  return { byCell: out, cellOf, tz };
}

/** Daily forecast for one place on a date (YYYY-MM-DD), or null. */
export function dayFor(fc, place, date) {
  const d = fc?.byCell.get(fc.cellOf(place));
  if (!d) return null;
  const i = d.time.indexOf(date);
  if (i < 0) return null;
  return {
    code: d.weather_code[i], tmax: Math.round(d.temperature_2m_max[i]), tmin: Math.round(d.temperature_2m_min[i]),
    rainProb: d.precipitation_probability_max?.[i] ?? null, rainMm: d.precipitation_sum[i], sunrise: d.sunrise[i]?.slice(11), sunset: d.sunset[i]?.slice(11),
  };
}

/** A day is good for an outing if rain is unlikely; heavy rain is a safety issue near water and on rock. */
export function dayVerdict(w, primary) {
  if (!w) return null;
  if (w.rainMm >= 25 || [95, 96, 99].includes(w.code)) return { ok: false, word: 'Heavy rain', level: 'bad' };
  if ((w.rainProb ?? 0) >= 60 || w.rainMm >= 6) return { ok: primary === 'water', word: 'Rain likely', level: 'warn' };
  if (w.tmax >= 37 && ['hills', 'adventure', 'history'].includes(primary)) return { ok: false, word: 'Very hot', level: 'warn' };
  return { ok: true, word: w.code <= 1 ? 'Clear' : w.code <= 3 ? 'Some cloud' : 'Mostly dry', level: 'good' };
}

const WMO = [
  [[0], 'Clear', 'sun'], [[1, 2], 'Partly cloudy', 'partsun'], [[3], 'Cloudy', 'cloud'], [[45, 48], 'Fog', 'fog'],
  [[51, 53, 55, 56, 57], 'Drizzle', 'rain'], [[61, 63, 65, 66, 67, 80, 81, 82], 'Rain', 'rain'], [[71, 73, 75, 77, 85, 86], 'Snow', 'snow'],
  [[95, 96, 99], 'Thunderstorms', 'storm'],
];
export const wmo = code => { const m = WMO.find(([cs]) => cs.includes(code)); return m ? { label: m[1], icon: m[2] } : { label: 'Weather', icon: 'cloud' }; };

/** The coming weekend as two dates: Saturday and Sunday (today counts if it is one of them). */
export function weekendDates(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dow = d.getDay(); // 0 Sun .. 6 Sat
  const sat = new Date(d); sat.setDate(d.getDate() + (dow === 0 ? -1 : 6 - dow));
  const sun = new Date(sat); sun.setDate(sat.getDate() + 1);
  const iso = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  const days = dow === 0 ? [{ date: iso(d), label: 'Today', long: 'Sunday' }] : [
    { date: iso(sat), label: dow === 6 ? 'Today' : 'Sat', long: 'Saturday' },
    { date: iso(sun), label: dow === 6 ? 'Tomorrow' : 'Sun', long: 'Sunday' },
  ];
  return days;
}

// ---------- climate ----------
export async function fetchClimate(origin, offsetFn) {
  const pts = [origin, offsetFn(origin, 150, 0), offsetFn(origin, 150, 90), offsetFn(origin, 150, 180), offsetFn(origin, 150, 270)];
  const y = new Date().getFullYear();
  const url = `${ARCHIVE}?latitude=${pts.map(p => p.lat.toFixed(2)).join(',')}&longitude=${pts.map(p => p.lng.toFixed(2)).join(',')}` +
    `&start_date=${y - 3}-01-01&end_date=${y - 1}-12-31&daily=temperature_2m_max,precipitation_sum&timezone=auto`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`climate ${r.status}`);
  return asArr(await r.json()).map((j, i) => ({ ...pts[i], ...monthly(j.daily) }));
}

function monthly(d) {
  const rain = Array(12).fill(0), tmax = Array(12).fill(0), n = Array(12).fill(0), years = new Set();
  d.time.forEach((t, i) => {
    const m = Number(t.slice(5, 7)) - 1; years.add(t.slice(0, 4));
    if (d.precipitation_sum[i] != null) rain[m] += d.precipitation_sum[i];
    if (d.temperature_2m_max[i] != null) { tmax[m] += d.temperature_2m_max[i]; n[m]++; }
  });
  return { rain: rain.map(v => v / years.size), tmax: tmax.map((v, m) => v / (n[m] || 1)) };
}

/** Season fit per month (0-1) for a place, from the nearest climate point and its category. */
export function seasonFit(place, climate) {
  if (!climate?.length) return null;
  let c = climate[0], best = Infinity;
  for (const k of climate) { const d = (k.lat - place.lat) ** 2 + (k.lng - place.lng) ** 2; if (d < best) { best = d; c = k; } }
  const maxRain = Math.max(...c.rain, 1);
  const w = c.rain.map(v => v / maxRain);                                   // 0 dry .. 1 wettest month
  const h = c.tmax.map(t => Math.max(0, Math.min(1, (t - 26) / 12)));        // 0 below 26 C .. 1 at 38 C
  const name = place.name.toLowerCase();
  const isFall = /fall|cascade|chilume|teertha/.test(name) || place.primary === 'water' && /waterfall/.test((place.types || []).join(' '));
  const fit = w.map((_, m) => {
    const prev = w[(m + 11) % 12];
    switch (place.primary) {
      case 'water': return isFall ? Math.max(w[m], 0.9 * prev) * (w[m] > 0.85 ? 0.85 : 1) : 0.55 + 0.45 * Math.max(w[m], prev);
      case 'hills': case 'adventure': case 'drives': return (1 - 0.75 * w[m]) * (1 - 0.6 * h[m]);
      case 'wildlife': return (1 - 0.8 * w[m]) * (1 - 0.3 * h[m]);
      case 'night-sky': return 1 - 0.9 * w[m];
      default: return (1 - 0.55 * w[m]) * (1 - 0.5 * h[m]);
    }
  });
  const max = Math.max(...fit);
  const norm = fit.map(f => f / (max || 1));
  return { fit: norm, best: norm.map((f, m) => (f >= 0.8 ? m + 1 : 0)).filter(Boolean), isFall, rain: c.rain, tmax: c.tmax };
}

/** Whether the forecast has told us this place's real UTC offset. */
export const placeClockKnown = (fc, place) => Number.isFinite(fc?.tz?.get(fc.cellOf(place)));
/**
 * The wall-clock time at a place, as a Date whose local getters read that time (so it works anywhere, not just where the
 * phone is). Without the real UTC offset it estimates from longitude, which beats using the phone's own clock for a far place.
 */
export function placeClock(fc, place, now = new Date()) {
  let off = fc?.tz?.get(fc.cellOf(place));
  if (!Number.isFinite(off)) {
    if (!Number.isFinite(place?.lng)) return now;
    off = Math.round(place.lng / 15) * 3600;
  }
  return new Date(now.getTime() + off * 1000 + now.getTimezoneOffset() * 60000);
}
