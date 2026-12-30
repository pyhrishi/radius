// What's around one place: hour-by-hour weather (Open-Meteo) and places to eat (OpenStreetMap). Free, no key.
import { fetchT } from './area.js';
import { haversineKm } from './engine/geo.js';
import { wmo, groundTrouble } from './weather.js';

const hourlyMem = new Map(), foodMem = new Map();
const cell = p => `${p.lat.toFixed(2)},${p.lng.toFixed(2)}`;

/** The next 10 days, hour by hour, at a place. Resolves to {days:[{date, sunrise, sunset, hours:[{h, t, rp, code}]}]} or null. */
export async function hourlyAt(p) {
  const k = cell(p);
  const hit = hourlyMem.get(k);
  if (hit && Date.now() - hit.at < 3600e3) return hit.v;
  try {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${p.lat.toFixed(3)}&longitude=${p.lng.toFixed(3)}` +
      '&hourly=temperature_2m,precipitation_probability,weather_code&daily=sunrise,sunset,weather_code,temperature_2m_max,precipitation_probability_max&timezone=auto&forecast_days=10';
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
  const snow = /snow|ic/i.test(groundTrouble(day.code)?.word || ''), what = snow ? 'Snow' : 'Rain';
  if (!wet.length && snow) line = 'Some snow possible';
  else if (!wet.length) line = hs.some(x => x.rp >= 25) ? 'Mostly dry, a small chance of a shower' : `${wmo(day.code).label}, dry all day`;
  else if (wet.length >= hs.length * 0.7) line = `${what} likely most of the day`;
  else if (wet[0].h >= 11) line = `Dry till about ${hr(wet[0].h)}: go early. ${what} likely from ${hr(wet[0].h)}`;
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
  const around = 'around:5000,' + lat.toFixed(5) + ',' + lng.toFixed(5);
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
        const score = (t.cuisine ? .3 : 0) + (t.opening_hours ? .2 : 0) + (t.wikidata ? .3 : 0) + (chain ? -.4 : 0) + (1 - km / 5) * .4 + (t.amenity === 'restaurant' ? .1 : 0);
        return { name: t['name:en'] || t.name, cuisine: (t.cuisine || '').split(';').slice(0, 2).join(', ').replace(/_/g, ' '), km: Math.round(km * 10) / 10, lat: elLat, lng: elLng, veg: t['diet:vegetarian'] === 'only' || t['diet:vegetarian'] === 'yes', score };
      }).filter(Boolean).sort((a, b) => b.score - a.score || a.km - b.km).slice(0, 20);
      foodMem.set(k, { at: Date.now(), v: out }); return out;
    } catch (e) { failures.push(base + ': ' + (e?.name || 'request failed')); }
  }
  console.warn('Radius food lookup: all Overpass providers failed', failures);
  const unavailable = []; unavailable.error = true; unavailable.providers = failures; return unavailable;
}

const stayMem = new Map();
const STAY_KINDS = { hotel: 'Hotel', guest_house: 'Guest house', hostel: 'Hostel', resort: 'Resort', motel: 'Motel', apartment: 'Apartments', chalet: 'Chalet', camp_site: 'Campsite' };

/** Turn Overpass elements into places to sleep (best first) and the nearest town. Pure, so it can be tested. */
export function parseStays(elements, c) {
  const seen = new Set(), out = []; let town = null;
  for (const e of elements || []) {
    const t = e.tags || {}, lat = Number(e.lat ?? e.center?.lat), lng = Number(e.lon ?? e.center?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !t.name) continue;
    const km = haversineKm(c, { lat, lng });
    if (/^(city|town)$/.test(t.place || '')) { if (!town || km < town.km) town = { name: t['name:en'] || t.name, km: Math.round(km), lat, lng }; continue; }
    const kind = STAY_KINDS[t.tourism]; if (!kind) continue;
    const id = e.type + '/' + e.id; if (seen.has(id)) continue; seen.add(id);
    const score = (t.stars ? Number(t.stars) * 0.15 : 0) + (t.website || t['contact:website'] ? 0.2 : 0) + (t.phone || t['contact:phone'] ? 0.1 : 0)
      + (1 - Math.min(km, 12) / 12) * 0.5 + (t.tourism === 'hotel' || t.tourism === 'resort' ? 0.1 : 0);
    out.push({ name: t['name:en'] || t.name, kind, km: Math.round(km * 10) / 10, lat, lng, stars: t.stars || '', score });
  }
  out.sort((a, b) => b.score - a.score || a.km - b.km);
  return { stays: out.slice(0, 5), town };
}

/** Places to sleep within 12 km of a stop, and the nearest town within 25 km. Free (OpenStreetMap), cached. */
export async function staysNear(p) {
  const lat = Number(p?.lat), lng = Number(p?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return { stays: [], town: null };
  const k = cell({ lat, lng }), hit = stayMem.get(k);
  if (hit && Date.now() - hit.at < 10 * 60e3) return hit.v;
  const q = '[out:json][timeout:25];(nwr(around:12000,' + lat.toFixed(5) + ',' + lng.toFixed(5) + ')["tourism"~"^(hotel|guest_house|hostel|resort|motel|apartment|chalet|camp_site)$"]["name"];'
    + 'node(around:25000,' + lat.toFixed(5) + ',' + lng.toFixed(5) + ')["place"~"^(city|town)$"]["name"];);out center tags;';
  const bases = ['https://overpass.kumi.systems/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
  for (const base of bases) {
    try {
      const r = await fetchT(base + '?data=' + encodeURIComponent(q), { method: 'GET', headers: { Accept: 'application/json' }, mode: 'cors', cache: 'no-store' }, 32000);
      if (!r.ok) continue;
      const j = await r.json(); if (!Array.isArray(j.elements)) continue;
      const v = parseStays(j.elements, { lat, lng }); stayMem.set(k, { at: Date.now(), v }); return v;
    } catch { /* try the next mirror */ }
  }
  return { stays: [], town: null, error: true };
}

const routeMem = new Map();
/**
 * Petrol pumps and places to eat along the drive from `from` to `to`, one Overpass query along the straight line (about the shape of the road).
 * Resolves to { fuel: [{name, at}], food: [{name, at}] } with `at` = km from the start, or null when no server answers in time.
 * Runs after the sheet has painted and is remembered for an hour, so it never slows the sheet down.
 */
export async function routeStops(from, to) {
  const total = haversineKm(from, to);
  if (!(total >= 30)) return null;
  const k = `${cell(from)}>${cell(to)}`, hit = routeMem.get(k);
  if (hit && Date.now() - hit.at < 3600e3) return hit.v;
  const n = Math.min(9, Math.max(3, Math.round(total / 20)));
  const pts = Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return `${(from.lat + (to.lat - from.lat) * t).toFixed(4)},${(from.lng + (to.lng - from.lng) * t).toFixed(4)}`; }).join(',');
  const q = `[out:json][timeout:14];(nwr(around:3500,${pts})["amenity"="fuel"];nwr(around:2500,${pts})["amenity"~"^(restaurant|cafe|fast_food)$"]["name"];);out center tags 160;`;
  const bases = ['https://overpass.kumi.systems/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
  const dx = to.lng - from.lng, dy = to.lat - from.lat, len2 = dx * dx + dy * dy || 1;
  for (const base of bases) {
    try {
      const r = await fetchT(base + '?data=' + encodeURIComponent(q), { headers: { Accept: 'application/json' }, cache: 'no-store' }, 12000);
      if (!r.ok) continue;
      const j = await r.json(); if (!Array.isArray(j.elements)) continue;
      const out = { fuel: [], food: [] };
      for (const e of j.elements) {
        const t = e.tags || {}, la = Number(e.lat ?? e.center?.lat), lo = Number(e.lon ?? e.center?.lon);
        if (!Number.isFinite(la) || !Number.isFinite(lo)) continue;
        const frac = Math.max(0, Math.min(1, ((lo - from.lng) * dx + (la - from.lat) * dy) / len2));
        const item = { name: t['name:en'] || t.name || t.brand || (t.amenity === 'fuel' ? 'Petrol pump' : ''), at: Math.round(frac * total * 1.25) };
        if (!item.name) continue;
        (t.amenity === 'fuel' ? out.fuel : out.food).push(item);
      }
      out.fuel.sort((a, b) => a.at - b.at); out.food.sort((a, b) => a.at - b.at);
      routeMem.set(k, { at: Date.now(), v: out }); return out;
    } catch { /* try the next mirror */ }
  }
  return null;
}
