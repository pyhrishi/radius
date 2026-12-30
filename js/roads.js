// Real road times for the places you are most likely to open, from the free OSRM demo server (no key), with the same allowance for
// traffic as the trip planner, so the list and the plan agree.
// The straight-line estimate stays for everything else and for when the server does not answer; a place that got a real
// time is marked road: true so the app can say so.

import { withTraffic } from './engine/drive.js';

const BASE = 'https://router.project-osrm.org';

export function tableUrl(origin, places) {
  const pts = [origin, ...places].map(p => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`).join(';');
  return `${BASE}/table/v1/driving/${pts}?sources=0&annotations=duration`;
}

/** Fill driveMins from road routing for up to `limit` places. Returns how many were updated. Never throws. */
export async function refineDriveTimes(origin, places, { limit = 40, fetchImpl = fetch, signal } = {}) {
  const todo = places.filter(p => !p.road && p.lat != null).slice(0, Math.min(limit, 90));
  if (!todo.length || !origin) return 0;
  try {
    const res = await fetchImpl(tableUrl(origin, todo), { signal });
    if (!res.ok) return 0;
    const j = await res.json();
    const row = j?.durations?.[0];
    if (j?.code !== 'Ok' || !Array.isArray(row)) return 0;
    let n = 0;
    todo.forEach((p, i) => {
      const s = row[i + 1];
      if (typeof s !== 'number' || !Number.isFinite(s)) return;
      const mins = withTraffic(s / 60);   // to the nearest 5 minutes: false precision helps nobody
      p.driveMins = mins; p.road = true; n++;
    });
    return n;
  } catch { return 0; }
}
