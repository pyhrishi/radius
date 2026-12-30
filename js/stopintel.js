// What the app knows about one stop in one trip: is it open when you get there, will it rain, is it the right time of day,
// what does it cost the day, is it in season. Pure functions over place data, so any place added later gets the same chips.
import { openNow } from './hours.js';
import { windowFor } from './autotrip.js';
import { bestHour } from './plan.js';
import { rainBetween } from './near.js';

const OUTDOOR = new Set(['hills', 'water', 'wildlife', 'adventure', 'farms', 'drives']);
const t12 = m => { const h = Math.floor(m / 60) % 24, mm = Math.round(m % 60); return `${h % 12 || 12}${mm ? ':' + String(mm).padStart(2, '0') : ''} ${h < 12 ? 'am' : 'pm'}`; };

/**
 * Chips for the stop at `arrive` (minutes of the day) staying `stay`. Returns [{ tone: 'good'|'warn'|'info', text }], worst first, at most 4.
 *   date     'YYYY-MM-DD' of the day (for opening hours)       wx   one forecast day with hours[{h, rp}] (or null)
 *   sunrise, sunset  minutes                                    detour  minutes the stop adds to the day (or null)
 *   month    0-11 for season fit
 */
export function stopIntel(p, { arrive, stay = 60, date, wx, sunrise = 375, sunset = 1110, detour = null, month } = {}) {
  const out = [];
  if (p.openingHours && date) {
    const d = new Date(`${date}T00:00:00`); d.setMinutes(Math.round(arrive));
    const o = openNow(p.openingHours, d, p);
    if (o.open === false) out.push({ tone: 'warn', k: 'hours', text: `Closed when you arrive (${t12(arrive)}). ${o.label.replace(/^Closed now, /, '').replace(/^Closed now$/, '')}`.trim() });
    else if (o.open === true) out.push({ tone: 'good', k: 'hours', text: `Open at ${t12(arrive)}` });
    else if (o.label) out.push({ tone: 'warn', k: 'hours', text: o.label });
  }
  const rain = wx ? rainBetween(wx, arrive, arrive + stay) : null;
  if (rain != null && rain >= 40) out.push({ tone: 'warn', k: 'rain', text: `${rain}% chance of rain while you are there` });
  if (OUTDOOR.has(p.primary) && p.primary !== 'night-sky' && arrive + stay > sunset + 10) out.push({ tone: 'warn', k: 'dark', text: `Finishes after dark (sunset ${t12(sunset)})` });
  else if (OUTDOOR.has(p.primary) && arrive > sunset - 45) out.push({ tone: 'warn', k: 'dark', text: `Light is fading (sunset ${t12(sunset)})` });
  const [a, b] = windowFor(p, { sunrise, sunset });
  if (arrive >= a - 20 && arrive <= b) out.push({ tone: 'good', k: 'time', text: 'Good time of day for it' });
  else out.push({ tone: 'info', k: 'time', text: `Best: ${bestHour(p).replace(/\.$/, '')}` });
  if (month != null && p.fits?.[month] != null) {
    if (p.fits[month] < 0.3) out.push({ tone: 'warn', k: 'season', text: 'Not at its best this month' });
    else if (p.fits[month] > 0.75) out.push({ tone: 'good', k: 'season', text: 'In season now' });
  }
  if (detour != null && detour >= 5) out.push({ tone: detour > 90 ? 'warn' : 'info', k: 'detour', text: `Adds ${detour < 60 ? `${Math.round(detour)} min` : `${Math.floor(detour / 60)} h ${Math.round(detour % 60)} min`} of driving` });
  const rank = { warn: 0, info: 1, good: 2 };
  return out.sort((x, y) => rank[x.tone] - rank[y.tone]).slice(0, 4);
}

/** Minutes of driving the stop at `i` adds: the legs to and from it, minus the leg that would replace them. Its stay is not counted: that is time you chose. */
export function detourOf(stops, i, origin, legMins) {
  const prev = i === 0 ? origin : stops[i - 1], next = i === stops.length - 1 ? origin : stops[i + 1], p = stops[i];
  return legMins(prev, p) + legMins(p, next) - legMins(prev, next);
}

/**
 * Where a candidate goes, what it costs, and whether the day still works. `route` = [{p}], loop = back home at the end.
 * `bestInsertion` is passed in (it lives with the planner), as is `budget`: minutes left before the day should end.
 */
export function addVerdict(ins, { endNow, sunset, loop = true }) {
  const end = endNow + ins.delta;
  if (loop && end > sunset + 90) return { fits: false, tone: 'warn', text: `Gets you home at ${t12(end)}, well after dark` };
  if (end > sunset + 20) return { fits: false, tone: 'warn', text: `Home at ${t12(end)}, after sunset` };
  return { fits: true, tone: 'good', text: `Home at ${t12(end)}` };
}
