// OpenStreetMap through the Overpass API. Free, global, strong on rural peaks, falls, forts and reserves.
// One query per ring sector keeps each request small enough not to time out.

const DEFAULT_URL = 'https://overpass-api.de/api/interpreter';
// Browsers refuse a custom User-Agent (and it would force a CORS preflight), so it is sent only from Node.
const hdr = opt => ({ 'Content-Type': 'application/x-www-form-urlencoded', ...(opt.userAgent ? { 'User-Agent': opt.userAgent } : {}) });

export function overpassQuery(cell) {
  const a = `around:${Math.round(cell.radiusKm * 1000)},${cell.center.lat.toFixed(5)},${cell.center.lng.toFixed(5)}`;
  return `[out:json][timeout:90];
(
  nwr(${a})["tourism"~"^(attraction|viewpoint|museum|zoo|picnic_site|camp_site)$"]["name"];
  nwr(${a})["natural"~"^(peak|waterfall|cave_entrance|spring|cliff|rock|beach|hot_spring|gorge)$"]["name"];
  nwr(${a})["waterway"="waterfall"]["name"];
  nwr(${a})["historic"~"^(castle|fort|ruins|monument|archaeological_site|city_gate|tower)$"]["name"];
  nwr(${a})["leisure"="nature_reserve"]["name"];
  nwr(${a})["boundary"="protected_area"]["name"];
  nwr(${a})["amenity"="place_of_worship"]["name"]["wikidata"];
  nwr(${a})["natural"="water"]["name"]["wikidata"];
);
out center tags;`;
}

/** Closed to visitors. Kept only for places that also have a Wikidata record, so a famous one can carry the warning. */
export const SHUT = /^(private|no)$/;

export function toCandidate(el) {
  const t = el.tags || {};
  const lat = el.lat ?? el.center?.lat, lng = el.lon ?? el.center?.lon;
  const kinds = ['tourism', 'natural', 'waterway', 'historic', 'leisure', 'boundary', 'amenity'].filter(k => t[k]).map(k => `${k}=${t[k]}`);
  return {
    src: 'osm', srcId: `${el.type}/${el.id}`, name: t['name:en'] || t.name || '', lat, lng, types: kinds,
    desc: t.description || '', wikidata: t.wikidata || null, wikipedia: t.wikipedia || null,
    ele: t.ele ? Number(t.ele) || null : null, access: t.foot || t.access || null,   // what counts is whether you may walk in
    fee: t.fee || null,
    openingHours: t.opening_hours || null, url: `https://www.openstreetmap.org/${el.type}/${el.id}`,
  };
}

export async function searchOsm(cells, opt = {}) {
  const f = opt.fetchImpl || fetch, url = opt.url || DEFAULT_URL, out = [];
  for (const cell of cells) {
    const res = await f(url, { method: 'POST', headers: hdr(opt), body: 'data=' + encodeURIComponent(overpassQuery(cell)) });
    if (!res.ok) { opt.onError?.(`Overpass ${res.status} for ring ${cell.ring} sector ${cell.sector}`); continue; }
    const j = await res.json();
    for (const el of j.elements || []) {
      const c = toCandidate(el);
      if (c.name && c.lat != null && (!SHUT.test(c.access || '') || c.wikidata)) out.push(c);
    }
    if (opt.pauseMs) await new Promise(r => setTimeout(r, opt.pauseMs));
  }
  return out;
}

/** Cities with a population near the user, to find the city they are in (see band.js). */
export async function fetchCities(origin, opt = {}) {
  const f = opt.fetchImpl || fetch, url = opt.url || DEFAULT_URL;
  const q = `[out:json][timeout:30];nwr(around:60000,${origin.lat.toFixed(4)},${origin.lng.toFixed(4)})["place"~"^(city|town)$"]["population"];out center tags;`;
  const res = await f(url, { method: 'POST', headers: hdr(opt), body: 'data=' + encodeURIComponent(q) });
  if (!res.ok) { opt.onError?.(`Overpass cities ${res.status}`); return []; }
  const j = await res.json();
  return (j.elements || []).map(el => ({
    name: el.tags['name:en'] || el.tags.name, lat: el.lat ?? el.center?.lat, lng: el.lon ?? el.center?.lon,
    population: parseInt(String(el.tags.population).replace(/[^0-9]/g, ''), 10) || 0,
    wikipedia: el.tags.wikipedia || '', wikidata: el.tags.wikidata || '',
  })).filter(c => c.lat != null && c.population);
}
