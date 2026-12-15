// Road routes from the free public OSRM servers (OpenStreetMap roads, no key).
// Their times assume empty roads, so they are scaled up for real traffic. If both servers fail,
// the trip falls back to the straight-line estimate and says so.
const SERVERS = [
  'https://router.project-osrm.org/route/v1/driving/',
  'https://routing.openstreetmap.de/routed-car/route/v1/driving/',
];
const TRAFFIC = 1.3;
const mem = new Map();

/** Legs for a loop start → stops → start. Resolves to [{mins, km}] or null. */
export async function roadLegs(points, fetchT) {
  const key = points.map(p => `${p.lng.toFixed(4)},${p.lat.toFixed(4)}`).join(';');
  if (mem.has(key)) return mem.get(key);
  for (const base of SERVERS) {
    try {
      const r = await fetchT(`${base}${key}?overview=simplified&geometries=geojson&alternatives=false&steps=false`, {}, 12000);
      if (!r.ok) continue;
      const j = await r.json();
      if (j.code !== 'Ok' || !j.routes?.[0]) continue;
      const legs = j.routes[0].legs.map(l => ({ mins: Math.max(5, Math.round((l.duration / 60) * TRAFFIC / 5) * 5), km: Math.round(l.distance / 1000) }));
      legs.line = (j.routes[0].geometry?.coordinates || []).map(([x, y]) => [y, x]); // the drawn road, for the trip map
      mem.set(key, legs);
      return legs;
    } catch { /* try the next server */ }
  }
  return null;
}
