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

/** The link that opens a hashtag directly in the Instagram app, from the web hashtag link. Null when it is not a hashtag link. */
export function instagramAppUrl(webUrl) {
  const m = /instagram\.com\/explore\/tags\/([^/?#]+)/.exec(webUrl || '');
  return m ? `instagram://tag?name=${m[1]}` : null;
}

const xml = t => String(t).replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
/** A GPX file (waypoints plus a route in order) that opens in Google Earth, Komoot, OsmAnd, Garmin and most navigation apps. */
export function gpx(title, points) {
  const pt = (tag, q, i) => `<${tag} lat="${q.lat.toFixed(5)}" lon="${q.lng.toFixed(5)}"><name>${xml(q.name || `Stop ${i + 1}`)}</name></${tag}>`;
  return ['<?xml version="1.0" encoding="UTF-8"?>', '<gpx version="1.1" creator="Radius" xmlns="http://www.topografix.com/GPX/1/1">',
    `<metadata><name>${xml(title)}</name></metadata>`, ...points.map((q, i) => pt('wpt', q, i)),
    `<rte><name>${xml(title)}</name>${points.map((q, i) => pt('rtept', q, i)).join('')}</rte>`, '</gpx>'].join('\n');
}
/** Google Maps directions through points in order (first is the start, last the destination). Works without a key. */
export function mapsThrough(points) {
  const f = q => `${q.lat.toFixed(5)},${q.lng.toFixed(5)}`;
  return `https://www.google.com/maps/dir/?api=1&origin=${f(points[0])}&destination=${f(points.at(-1))}${points.length > 2 ? `&waypoints=${points.slice(1, -1).map(f).join('%7C')}` : ''}&travelmode=driving`;
}
