// Drive times from the user to every place. Three providers, best first:
//  google:   Routes API computeRouteMatrix (real roads; traffic for a chosen departure time)
//  osrm:     an OSRM server's /table endpoint (real roads, no traffic; self-host for production)
//  estimate: road km ~= crow km x 1.3, slow out of town and faster after. Used when no router is configured,
//            and always labelled as an estimate in the app.

import { haversineKm } from './geo.js';

// Each stretch of road has its own speed and the minutes add up, so a farther place never shows a shorter drive. [up to road km, km/h]
const STRETCHES = [[10, 24], [40, 45], [100, 55], [Infinity, 58]]; // leaving the city is the slow part
export function estimateMins(crowKm) {
  const km = crowKm * 1.3; let mins = 0, from = 0;
  for (const [to, kmh] of STRETCHES) { if (km <= from) break; mins += (Math.min(km, to) - from) / kmh * 60; from = to; }
  return Math.round(mins / 5) * 5;
}
/** Road routers assume empty roads. The list, the place page and the plan all add this much for traffic, so they show the same time. */
export const TRAFFIC = 1.3;
export const withTraffic = mins => Math.max(5, Math.round(mins * TRAFFIC / 5) * 5);

async function googleMatrix(origin, dests, opt) {
  const f = opt.fetchImpl || fetch, out = new Array(dests.length).fill(null);
  const CHUNK = 100; // traffic-aware matrices allow 100 elements per request
  for (let i = 0; i < dests.length; i += CHUNK) {
    const part = dests.slice(i, i + CHUNK);
    const body = {
      origins: [{ waypoint: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } } }],
      destinations: part.map(d => ({ waypoint: { location: { latLng: { latitude: d.lat, longitude: d.lng } } } })),
      travelMode: 'DRIVE', routingPreference: opt.departureTime ? 'TRAFFIC_AWARE_OPTIMAL' : 'TRAFFIC_UNAWARE',
      ...(opt.departureTime ? { departureTime: opt.departureTime } : {}),
    };
    const res = await f('https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': opt.apiKey, 'X-Goog-FieldMask': 'destinationIndex,duration,distanceMeters,condition' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`Routes ${res.status}: ${(await res.text()).slice(0, 300)}`);
    for (const el of await res.json()) {
      if (el.condition === 'ROUTE_EXISTS' && el.duration) out[i + el.destinationIndex] = Math.round(parseInt(el.duration, 10) / 60);
    }
  }
  return out;
}

async function osrmTable(origin, dests, opt) {
  const f = opt.fetchImpl || fetch, out = new Array(dests.length).fill(null), CHUNK = 99;
  for (let i = 0; i < dests.length; i += CHUNK) {
    const part = dests.slice(i, i + CHUNK);
    const coords = [origin, ...part].map(p => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`).join(';');
    const res = await f(`${opt.osrmUrl.replace(/\/$/, '')}/table/v1/driving/${coords}?sources=0&annotations=duration`);
    if (!res.ok) throw new Error(`OSRM ${res.status}`);
    const j = await res.json();
    j.durations[0].slice(1).forEach((s, k) => { out[i + k] = s == null ? null : Math.round(s / 60); });
  }
  return out;
}

/** Returns [{mins, method}] aligned with dests. */
export async function driveTimes(origin, dests, opt = {}) {
  let real = null, method = 'estimate';
  try {
    if (opt.provider === 'google' && opt.apiKey) { real = await googleMatrix(origin, dests, opt); method = 'google'; }
    else if (opt.provider === 'osrm' && opt.osrmUrl) { real = await osrmTable(origin, dests, opt); method = 'osrm'; }
  } catch (e) { opt.onError?.(String(e)); real = null; method = 'estimate'; }
  return dests.map((d, i) => real?.[i] != null ? { mins: real[i], method } : { mins: estimateMins(haversineKm(origin, d)), method: 'estimate' });
}
