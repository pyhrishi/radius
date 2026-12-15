// Geometry helpers. Plain ES2020, runs in Node 20+ and Cloudflare Workers.

const R = 6371;
const rad = d => (d * Math.PI) / 180;

export function haversineKm(a, b) {
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Fast straight-line distance for short ranges (a few hundred km): within 0.5% of haversine, several times cheaper. For filtering and ranking, not for display. */
export function approxKm(a, b) {
  const dy = (b.lat - a.lat) * 111.195, dx = (b.lng - a.lng) * 111.195 * Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180);
  return Math.sqrt(dx * dx + dy * dy);
}

export function bearingDeg(a, b) {
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** Point at a distance (km) and bearing (deg) from origin. */
export function offset(o, km, deg) {
  const d = km / R, b = rad(deg), la = rad(o.lat), lo = rad(o.lng);
  const la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(b));
  const lo2 = lo + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2));
  return { lat: (la2 * 180) / Math.PI, lng: ((((lo2 * 180) / Math.PI) + 540) % 360) - 180 };
}

/**
 * Search cells covering the annulus [innerKm, outerKm] around origin.
 * Returns circles {center, radiusKm, ring, sector} that overlap enough to leave no gaps.
 * Pass maxRadiusKm when a source caps the circle radius.
 */
export function annulusCells(origin, innerKm, outerKm, ringWidthKm = 45, maxRadiusKm = Infinity) {
  const cells = [];
  let ring = 0;
  for (let r0 = innerKm; r0 < outerKm; r0 += ringWidthKm, ring++) {
    const mid = Math.min(r0 + ringWidthKm / 2, outerKm);
    const circumference = 2 * Math.PI * mid;
    const sectors = Math.max(6, Math.ceil(circumference / (ringWidthKm * 1.1)));
    const radiusKm = Math.min(maxRadiusKm, Math.hypot(ringWidthKm / 2, circumference / sectors / 2) * 1.05);
    for (let s = 0; s < sectors; s++) {
      cells.push({ center: offset(origin, mid, (360 / sectors) * s), radiusKm, ring, sector: s });
    }
  }
  return cells;
}

/** Stable cache key for an area: origin snapped to a ~0.25 degree grid (about 28 km). */
export function areaKey(origin, step = 0.25) {
  const s = v => (Math.round(v / step) * step).toFixed(2);
  return `${s(origin.lat)},${s(origin.lng)}`;
}

export const roundCoord = v => Math.round(v * 1e5) / 1e5;
