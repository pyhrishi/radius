// Weather and season from Open-Meteo (free, no key, global).
//  forecast: next 10 days per cluster of places (places snapped to a ~0.5 degree grid, so ~20-40 points per area)
//  climate:  3 years of daily ERA5 reanalysis at 5 points (centre + 4 at ~110 km), averaged by month
// Season fit is a rule per category on top of the climate, e.g. waterfalls peak in and just after the wettest
// months, rock hills are best when it's cool and dry. It's a heuristic, and the app says so.

import { roughOffset } from './sun.js';

const FORECAST = 'https://api.open-meteo.com/v1/forecast';
const ARCHIVE = 'https://archive-api.open-meteo.com/v1/archive';
const asArr = j => (Array.isArray(j) ? j : [j]);

const cellOf = p => `${Math.round(p.lat * 2) / 2},${Math.round(p.lng * 2) / 2}`;

export async function fetchForecast(places) {
  const cells = [...new Set(places.map(cellOf))];
  const out = new Map(), tz = new Map(), zone = new Map();
  for (let i = 0; i < cells.length; i += 25) {
    const part = cells.slice(i, i + 25).map(c => c.split(',').map(Number));
    const url = `${FORECAST}?latitude=${part.map(c => c[0]).join(',')}&longitude=${part.map(c => c[1]).join(',')}` +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,sunrise,sunset&timezone=auto&forecast_days=10';
    const r = await fetch(url);
    if (!r.ok) throw new Error(`forecast ${r.status}`);
    asArr(await r.json()).forEach((j, k) => { out.set(cells[i + k], j.daily); if (Number.isFinite(j.utc_offset_seconds)) tz.set(cells[i + k], j.utc_offset_seconds); if (j.timezone) zone.set(cells[i + k], j.timezone); });
  }
  return { byCell: out, cellOf, tz, zone };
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

const SNOW = new Set([71, 73, 75, 77, 85, 86]), ICE = new Set([56, 57, 66, 67]), FOG = new Set([45, 48]);
/** Snow, ice or fog in a day's weather code: { word, bad }, or null. Fog matters most where the view or the road is the point. */
export function groundTrouble(code, primary) {
  if (ICE.has(code)) return { word: 'Icy rain', bad: true, ok: false };
  if (code === 75 || code === 86) return { word: 'Heavy snow', bad: true, ok: false };
  if (SNOW.has(code)) return { word: 'Snow', bad: false, ok: false };
  if (FOG.has(code)) return { word: 'Foggy', bad: false, ok: !['hills', 'drives', 'adventure', 'night-sky', 'wildlife'].includes(primary) };
  return null;
}
const SKI = p => /\bski\b|snow ?(board|park)|piste/i.test(`${p.name || ''} ${(p.types || []).join(' ')}`);

/** A day is good for an outing if rain, snow and fog are unlikely; heavy rain is a safety issue near water and on rock. */
export function dayVerdict(w, primary) {
  if (!w) return null;
  const g = groundTrouble(w.code, primary);
  if (g?.bad) return { ok: false, word: g.word, level: 'bad' };
  if (w.rainMm >= 25 && !SNOW.has(w.code) || [95, 96, 99].includes(w.code)) return { ok: false, word: 'Heavy rain', level: 'bad' };
  if (g && !FOG.has(w.code)) return { ok: false, word: g.word, level: 'warn' };
  if ((w.rainProb ?? 0) >= 60 || w.rainMm >= 6) return { ok: primary === 'water', word: 'Rain likely', level: 'warn' };
  if (w.tmax >= 37 && ['hills', 'adventure', 'history'].includes(primary)) return { ok: false, word: 'Very hot', level: 'warn' };
  if (g) return { ok: g.ok, word: g.word, level: 'warn' };
  if (w.tmax <= 0 && primary !== 'crafts') return { ok: !['hills', 'adventure', 'water'].includes(primary), word: 'Freezing', level: 'warn' };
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
  return asArr(await r.json()).map((j, i) => ({ ...pts[i], ...(Number.isFinite(j.elevation) ? { ele: j.elevation } : {}), ...monthly(j.daily) }));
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
  const wet = c.rain.map(v => v / maxRain);                                 // 0 dry .. 1 wettest month
  // Where it rains much the same all year (the Alps, Britain) the "wettest" month is no reason to stay away; a monsoon is.
  const swing = 1 - Math.min(...c.rain) / maxRain, w = wet.map(v => v * swing);
  // Higher is colder: about 6.5 degrees for every 1,000 m the place stands above the point the climate was measured at.
  const lift = place.ele && Number.isFinite(c.ele) ? Math.max(0, place.ele - c.ele) / 1000 * 6.5 : 0, temp = c.tmax.map(t => t - lift);
  const h = temp.map(t => Math.max(0, Math.min(1, (t - 26) / 12)));          // 0 below 26 C .. 1 at 38 C
  const k = temp.map(t => Math.max(0, Math.min(1, (14 - t) / 14)));          // 0 above 14 C .. 1 when it does not get above freezing
  const name = place.name.toLowerCase();
  const isFall = /fall|cascade|chilume|teertha/.test(name) || place.primary === 'water' && /waterfall/.test((place.types || []).join(' '));
  const ski = SKI(place);
  const fit = wet.map((_, m) => {
    const prev = wet[(m + 11) % 12];
    if (ski) return 0.1 + 0.9 * k[m];                                       // the one kind of day out that wants the cold
    switch (place.primary) {
      case 'water': return (isFall ? Math.max(wet[m], 0.9 * prev) * (wet[m] > 0.85 ? 0.85 : 1) : 0.55 + 0.45 * Math.max(wet[m], prev)) * (1 - 0.6 * k[m]);
      case 'hills': case 'adventure': case 'drives': return (1 - 0.75 * w[m]) * (1 - 0.6 * h[m]) * (1 - 0.8 * k[m]);
      case 'wildlife': return (1 - 0.8 * w[m]) * (1 - 0.3 * h[m]) * (1 - 0.6 * k[m]);
      case 'night-sky': return (1 - 0.9 * w[m]) * (1 - 0.3 * k[m]);
      case 'farms': return (1 - 0.55 * w[m]) * (1 - 0.5 * h[m]) * (1 - 0.6 * k[m]);
      case 'crafts': return (1 - 0.55 * w[m]) * (1 - 0.5 * h[m]);            // indoors: cold does not matter
      default: return (1 - 0.55 * w[m]) * (1 - 0.5 * h[m]) * (1 - 0.35 * k[m]);
    }
  });
  const max = Math.max(...fit);
  const norm = fit.map(f => f / (max || 1));
  return { fit: norm, best: norm.map((f, m) => (f >= 0.8 ? m + 1 : 0)).filter(Boolean), isFall, rain: c.rain, tmax: c.tmax };
}

const zones = new Map();
/** Minutes east of UTC in a named time zone on a day, summer time included. Null when the browser does not know the zone. */
export function zoneOffset(name, date) {
  const k = `${name}|${date}`; if (zones.has(k)) return zones.get(k);
  let v = null;
  try {
    const t = new Date(`${date}T12:00:00Z`), f = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: name, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(t).map(x => [x.type, Number(x.value)]));
    v = Math.round((Date.UTC(f.year, f.month - 1, f.day, f.hour, f.minute) - t) / 60000);
  } catch { /* an unknown zone */ }
  if (zones.size > 2000) zones.clear(); zones.set(k, v); return v;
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
    off = roughOffset(place.lat, place.lng) * 60;
  }
  return new Date(now.getTime() + off * 1000 + now.getTimezoneOffset() * 60000);
}
