// Links out to Google Maps and Google Earth. Both search by the place's NAME plus the town and state it is in
// ("Anand Sagar, Shegaon, Maharashtra"), never by bare coordinates, so Google opens the real listing.
// The town comes from a reverse lookup on OpenStreetMap's Nominatim, done once per place and kept on the phone.

const KEY = 'radius:where';
let cache; try { cache = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { cache = {}; }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* storage full or blocked */ } };
const cell = p => `${Number(p.lat).toFixed(2)},${Number(p.lng).toFixed(2)}`;

/** "Shegaon, Maharashtra" for a place, if known yet. */
export const placeArea = p => cache[cell(p)] || '';

/** Look up the town and state around a place (about a 1 km cell). Resolves to the area text. */
export async function lookupArea(p, fetchT) {
  const k = cell(p);
  if (k in cache) return cache[k];
  try {
    const u = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=12&accept-language=en&lat=${p.lat}&lon=${p.lng}`;
    const a = (await (await fetchT(u, {}, 8000)).json()).address || {};
    const town = a.city || a.town || a.village || a.suburb || a.municipality || a.county || a.state_district || '';
    cache[k] = [town, a.state || a.country].filter(Boolean).filter((x, i, xs) => xs.indexOf(x) === i).join(', ');
    save();
  } catch { return ''; }
  return cache[k];
}

function query(p, area = placeArea(p)) {
  const name = String(p?.name || '').trim().slice(0, 120);
  // Leave the area out when the name already contains it ("Shegaon Lake" + "Shegaon").
  const extra = area && !area.split(',').some(x => name.toLowerCase().includes(x.trim().toLowerCase())) ? area : area.split(',').slice(1).join(',').trim();
  return [name, extra].filter(Boolean).join(', ');
}

export const googleMapsUrl = (p, area) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query(p, area))}`;
export const googleEarthUrl = (p, area) => `https://earth.google.com/web/search/${encodeURIComponent(query(p, area))}`;

/** True on any iPad, including iPadOS 13 and later, which reports itself as a Mac but has a touch screen. */
export const isIPad = (nav = navigator) => /iPad/.test(nav.userAgent || '') || (nav.platform === 'MacIntel' && (nav.maxTouchPoints || 0) > 1);

/**
 * Instagram's iPad app hides the summary at the top of a hashtag page the first time it opens one.
 * Searching any hashtag first and the real one a moment later makes the summary show. Only used on iPads.
 * Returns false when the pop-up was blocked, so the caller can open the real link normally.
 */
export function openInstagramTwice(url, { win = window, dummy = 'https://www.instagram.com/explore/tags/travel/', delay = 1400 } = {}) {
  const w = win.open(dummy, '_blank');
  if (!w) return false;
  setTimeout(() => { try { w.location.href = url; } catch { win.open(url, '_blank'); } }, delay);
  return true;
}
