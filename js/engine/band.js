// The Radius band: 0 to 300 km from you in a straight line (set in config.js). The older 20 km / city-core / 4.5 h
// rules are still here, switched off by config, in case the band changes again.

import { haversineKm } from './geo.js';
import { BAND, NON_OUTING_TYPES } from './config.js';

/**
 * Radius of a city's built-up core from its population. Calibrated so Bengaluru (~8.4 M) gives ~18 km,
 * which in Phase 0 was the edge that kept Electronic City and RR Nagar out; Mysuru (~0.9 M) gives ~7 km.
 */
export function cityCoreKm(population) {
  if (!population) return 0;
  return Math.min(30, 3 * Math.pow(population / 1e5, 0.4));
}

/** The city the user is in: the nearest place=city whose core contains them. */
export function homeCity(origin, cities = []) {
  let best = null;
  for (const c of cities) {
    const d = haversineKm(origin, c), core = cityCoreKm(c.population);
    if (d <= Math.max(core, 5) && (!best || d < best.d)) best = { ...c, d, coreKm: core };
  }
  return best;
}

export function isOuting(place) {
  const t = place.types || [];
  if (place.sources.length === 1 && place.sources[0] === 'google') {
    // Google-only results: drop shops, hotels and the like unless also tagged as an attraction.
    const outing = t.some(x => /tourist_attraction|park|natural_feature|hiking_area|historical|museum|place_of_worship|zoo|campground|church|hindu_temple|mosque|national_park|amusement_park|aquarium|beach|lake|waterfall/.test(x));
    if (!outing && t.some(x => NON_OUTING_TYPES.has(x))) return false;
  }
  if (place.status === 'CLOSED_PERMANENTLY') return false;
  return true;
}

export function inBand(place, origin, city, driveMins) {
  const crow = haversineKm(origin, place);
  if (crow < BAND.minKmFromUser) return { ok: false, why: `inside ${BAND.minKmFromUser} km` };
  if (BAND.skipHomeCity && city && haversineKm(city, place) < city.coreKm) return { ok: false, why: `inside ${city.name}` };
  if (driveMins != null && driveMins > BAND.maxDriveMins) return { ok: false, why: 'too long a drive' };
  if (crow > BAND.maxCrowKm) return { ok: false, why: 'too far' };
  return { ok: true, crow };
}
