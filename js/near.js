// What's around one place: hour-by-hour weather (Open-Meteo) and places to eat (OpenStreetMap). Free, no key.
import { fetchT } from './area.js';
import { haversineKm } from './engine/geo.js';
import { wmo } from './weather.js';

const hourlyMem = new Map(), foodMem = new Map();
const cell = p => `${p.lat.toFixed(2)},${p.lng.toFixed(2)}`;

/** The next 7 days, hour by hour, at a place. Resolves to {days:[{date, sunrise, sunset, hours:[{h, t, rp, code}]}]} or null. */
export async function hourlyAt(p) {
  const k = cell(p);
  const hit = hourlyMem.get(k);
  if (hit && Date.now() - hit.at < 3600e3) return hit.v;
  try {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${p.lat.toFixed(3)}&longitude=${p.lng.toFixed(3)}` +
      '&hourly=temperature_2m,precipitation_probability,weather_code&daily=sunrise,sunset,weather_code,temperature_2m_max,precipitation_probability_max&timezone=auto&forecast_days=7';
    const j = await (await fetchT(u, {}, 12000)).json();
    const today = new Date().toLocaleDateString('en-CA');
    const days = j.daily.time.map((date, i) => ({
      date, sunrise: j.daily.sunrise[i]?.slice(11), sunset: j.daily.sunset[i]?.slice(11),
      code: j.daily.weather_code[i], tmax: Math.round(j.daily.temperature_2m_max[i]), rp: j.daily.precipitation_probability_max?.[i] ?? null,
      hours: [],
    }));
    while (days.length > 1 && days[0].date < today) days.shift();
    j.hourly.time.forEach((ts, i) => {
      const d = days.find(x => x.date === ts.slice(0, 10)); if (!d) return;
      d.hours.push({ h: Number(ts.slice(11, 13)), t: Math.round(j.hourly.temperature_2m[i]), rp: j.hourly.precipitation_probability[i] ?? 0, code: j.hourly.weather_code[i] });
    });
    const v = { days };
    hourlyMem.set(k, { at: Date.now(), v });
    return v;
  } catch { return null; }
}

/** Rain chance (max) between two times of day (minutes) on a day. */
export const rainBetween = (day, from, to) => {
  const hs = day?.hours.filter(x => x.h * 60 + 59 >= from && x.h * 60 <= to) || [];
  return hs.length ? Math.max(...hs.map(x => x.rp)) : null;
};

/** One honest line about a day: "Clear all day", "Go before 11: rain likely from 2 pm", … */
export function dayLine(day) {
  if (!day) return '';
  const hs = day.hours.filter(x => x.h >= 6 && x.h <= 19);
  const wet = hs.filter(x => x.rp >= 50);
  const hot = hs.filter(x => x.t >= 33);
  const hr = h => `${(h % 12) || 12} ${h < 12 ? 'am' : 'pm'}`;
  let line;
  if (!wet.length) line = hs.some(x => x.rp >= 25) ? 'Mostly dry, a small chance of a shower' : `${wmo(day.code).label}, dry all day`;
  else if (wet.length >= hs.length * 0.7) line = 'Rain likely most of the day';
  else if (wet[0].h >= 11) line = `Dry till about ${hr(wet[0].h)}: go early. Rain likely from ${hr(wet[0].h)}`;
  else if (wet[wet.length - 1].h <= 14) line = `Wet morning, drier after ${hr(wet[wet.length - 1].h + 1)}`;
  else line = `Showers on and off, wettest around ${hr(wet.reduce((a, b) => (b.rp > a.rp ? b : a)).h)}`;
  if (hot.length) line += `. Hot from ${hr(hot[0].h)} (${Math.max(...hot.map(x => x.t))}°)`;
  return line;
}

/** Named food places around a destination. Public Overpass endpoints can be slow, so use a generous timeout and independent mirrors. */
export async function foodNear(p) {
  const lat = Number(p?.lat), lng = Number(p?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return [];
  const k = cell({ lat, lng }), hit = foodMem.get(k);
  if (hit && Date.now() - hit.at < 5 * 60e3) return hit.v;
  const around = 'around:10000,' + lat.toFixed(5) + ',' + lng.toFixed(5);
  const q = '[out:json][timeout:25];(nwr(' + around + ')["amenity"~"^(restaurant|cafe|fast_food|food_court|ice_cream|biergarten)$"]["name"];);out center tags;';
  const bases = ['https://overpass.kumi.systems/api/interpreter','https://overpass-api.de/api/interpreter','https://overpass.private.coffee/api/interpreter'];
  const failures = [];
  for (const base of bases) {
    try {
      const url = base + '?data=' + encodeURIComponent(q);
      const r = await fetchT(url, { method: 'GET', headers: { 'Accept': 'application/json' }, mode: 'cors', cache: 'no-store' }, 32000);
      if (!r.ok) { failures.push(base + ': HTTP ' + r.status); continue; }
      const payload = await r.json();
      if (!Array.isArray(payload.elements)) { failures.push(base + ': invalid response'); continue; }
      const seen = new Set();
      const out = payload.elements.map(e => {
        const t = e.tags || {}, elLat = Number(e.lat ?? e.center?.lat), elLng = Number(e.lon ?? e.center?.lon);
        if (!Number.isFinite(elLat) || !Number.isFinite(elLng) || !t.name) return null;
        const id = e.type + '/' + e.id; if (seen.has(id)) return null; seen.add(id);
        const km = haversineKm({ lat, lng }, { lat: elLat, lng: elLng });
        const chain = /domino|mcdonald|kfc|subway|pizza hut|burger king|starbucks|cafe coffee day|ccd/i.test(t.name);
        const score = (t.cuisine ? .3 : 0) + (t.opening_hours ? .2 : 0) + (t.wikidata ? .3 : 0) + (chain ? -.4 : 0) + (1 - km / 10) * .4 + (t.amenity === 'restaurant' ? .1 : 0);
        return { name: t['name:en'] || t.name, cuisine: (t.cuisine || '').split(';').slice(0, 2).join(', ').replace(/_/g, ' '), km: Math.round(km * 10) / 10, lat: elLat, lng: elLng, veg: t['diet:vegetarian'] === 'only' || t['diet:vegetarian'] === 'yes', score };
      }).filter(Boolean).sort((a, b) => b.score - a.score || a.km - b.km).slice(0, 20);
      foodMem.set(k, { at: Date.now(), v: out }); return out;
    } catch (e) { failures.push(base + ': ' + (e?.name || 'request failed')); }
  }
  console.warn('Radius food lookup: all Overpass providers failed', failures);
  const unavailable = []; unavailable.error = true; unavailable.providers = failures; return unavailable;
}
