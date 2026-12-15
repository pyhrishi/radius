// Pockets: places that sit close enough to each other to make one outing.
// Radius measures distance from you, but a trip depends on the distance BETWEEN places (two spots 15 km from home in
// opposite directions are 30 km apart). This groups the scanned places by how near they are to each other, so the app
// can say "7 more things within 12 km of here" and offer whole pockets as trips. Plain maths on the phone, no network.
import { approxKm } from './engine/geo.js';
import { notability } from './smart.js';

export const POCKET_KM = 12;
const CELL = 0.12; // grid cell in degrees (about 13 km), so a neighbour search only looks at 9 cells

/** How good a place is as part of a trip, 0 to about 1.2. */
export const worth = p => notability(p) * 0.6 + (p.landmark ? 0.3 : 0) + (p.image ? 0.1 : 0)
  + ({ verified: 0.15, likely: 0.08 }[p.trust] || 0) + (1 - (p.fame ?? 0.5)) * 0.05;

const usable = p => p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && p.trust !== 'unconfirmed';

/**
 * Build the index once per set of places.
 * Returns { pockets, pocketOf(id), near(place, km), density(place) }.
 */
export function buildIndex(places, km = POCKET_KM) {
  const ps = places.filter(usable), grid = new Map();
  const key = (la, ln) => `${Math.floor(la / CELL)},${Math.floor(ln / CELL)}`;
  for (const p of ps) { const k = key(p.lat, p.lng); (grid.get(k) || grid.set(k, []).get(k)).push(p); }
  const span = Math.ceil(km / 111 / CELL) + 1;
  const nearMemo = new Map();
  const near = (p, within = km) => {
    const mk = p.id + ':' + within, hit = nearMemo.get(mk); if (hit) return hit;
    const out = [], ci = Math.floor(p.lat / CELL), cj = Math.floor(p.lng / CELL);
    const lngSpan = Math.min(span * 3, Math.ceil(span / Math.max(0.2, Math.cos((p.lat * Math.PI) / 180))));
    for (let i = ci - span; i <= ci + span; i++) for (let j = cj - lngSpan; j <= cj + lngSpan; j++) {
      for (const q of grid.get(`${i},${j}`) || []) if (q.id !== p.id && approxKm(p, q) <= within) out.push(q);
    }
    nearMemo.set(mk, out);
    return out;
  };

  // Greedy leaders: the best unassigned place becomes the centre and takes every unassigned place within `km` of it.
  const order = [...ps].sort((a, b) => worth(b) - worth(a)), taken = new Set(), pockets = [], of = new Map();
  for (const lead of order) {
    if (taken.has(lead.id)) continue;
    const members = [lead, ...near(lead).filter(q => !taken.has(q.id))].sort((a, b) => worth(b) - worth(a));
    for (const m of members) { taken.add(m.id); }
    const kinds = new Set(members.map(m => m.primary));
    const top = members.slice(0, 6).reduce((s, m) => s + worth(m), 0);
    const pocket = { id: lead.id, lead, members, count: members.length, kinds: [...kinds], score: top + kinds.size * 0.25, crowKm: lead.crowKm ?? null, driveMins: lead.driveMins ?? null };
    pockets.push(pocket);
    for (const m of members) of.set(m.id, pocket);
  }
  pockets.sort((a, b) => b.score - a.score);
  const dens = new Map();
  const density = p => { let v = dens.get(p.id); if (v === undefined) { v = Math.min(1, near(p, km).length / 8); dens.set(p.id, v); } return v; };
  return { pockets, pocketOf: id => of.get(id) || null, near, density };
}

/** One honest line about a place's trip potential: how much else is within reach of it. */
export function potentialLine(idx, p) {
  if (!idx || !usable(p)) return '';
  const around = idx.near(p, POCKET_KM);
  if (!around.length) return 'Nothing else mapped within 12 km. Best as a trip on its own.';
  const kinds = new Set([p.primary, ...around.map(q => q.primary)]).size;
  return `${around.length} more ${around.length === 1 ? 'place' : 'places'} within ${POCKET_KM} km, ${kinds} ${kinds === 1 ? 'kind' : 'kinds'} in all.`;
}
