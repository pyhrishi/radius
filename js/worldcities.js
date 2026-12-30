// A short list of well-loved starting points, so the picker works instantly and offline. [name, country, code, lat, lng, region, popular]
export const REGIONS = ['Popular', 'India', 'Europe', 'Asia', 'Americas', 'Africa & Oceania'];

const RAW = [
  ['Bengaluru', 'Karnataka, India', 'in', 12.9716, 77.5946, 'India', 1], ['Mumbai', 'Maharashtra, India', 'in', 19.076, 72.8777, 'India', 0],
  ['Delhi', 'India', 'in', 28.6139, 77.209, 'India', 0], ['Goa', 'India', 'in', 15.4989, 73.8278, 'India', 1],
  ['Jaipur', 'Rajasthan, India', 'in', 26.9124, 75.7873, 'India', 0], ['Chennai', 'Tamil Nadu, India', 'in', 13.0827, 80.2707, 'India', 0],
  ['Hyderabad', 'Telangana, India', 'in', 17.385, 78.4867, 'India', 0], ['Kolkata', 'West Bengal, India', 'in', 22.5726, 88.3639, 'India', 0],
  ['Pune', 'Maharashtra, India', 'in', 18.5204, 73.8567, 'India', 0], ['Kochi', 'Kerala, India', 'in', 9.9312, 76.2673, 'India', 0],
  ['Manali', 'Himachal Pradesh, India', 'in', 32.2432, 77.1892, 'India', 0], ['Rishikesh', 'Uttarakhand, India', 'in', 30.0869, 78.2676, 'India', 0],
  ['Udaipur', 'Rajasthan, India', 'in', 24.5854, 73.7125, 'India', 0], ['Leh', 'Ladakh, India', 'in', 34.1526, 77.577, 'India', 0],
  ['Darjeeling', 'West Bengal, India', 'in', 27.041, 88.2663, 'India', 0], ['Mysuru', 'Karnataka, India', 'in', 12.2958, 76.6394, 'India', 0],
  ['Paris', 'France', 'fr', 48.8566, 2.3522, 'Europe', 1], ['London', 'United Kingdom', 'gb', 51.5074, -0.1278, 'Europe', 1],
  ['Rome', 'Italy', 'it', 41.9028, 12.4964, 'Europe', 1], ['Barcelona', 'Spain', 'es', 41.3874, 2.1686, 'Europe', 0],
  ['Amsterdam', 'Netherlands', 'nl', 52.3676, 4.9041, 'Europe', 0], ['Berlin', 'Germany', 'de', 52.52, 13.405, 'Europe', 0],
  ['Vienna', 'Austria', 'at', 48.2082, 16.3738, 'Europe', 0], ['Prague', 'Czechia', 'cz', 50.0755, 14.4378, 'Europe', 0],
  ['Lisbon', 'Portugal', 'pt', 38.7223, -9.1393, 'Europe', 0], ['Madrid', 'Spain', 'es', 40.4168, -3.7038, 'Europe', 0],
  ['Zurich', 'Switzerland', 'ch', 47.3769, 8.5417, 'Europe', 0], ['Istanbul', 'Türkiye', 'tr', 41.0082, 28.9784, 'Europe', 0],
  ['Athens', 'Greece', 'gr', 37.9838, 23.7275, 'Europe', 0], ['Edinburgh', 'Scotland, United Kingdom', 'gb', 55.9533, -3.1883, 'Europe', 0],
  ['Munich', 'Germany', 'de', 48.1351, 11.582, 'Europe', 0], ['Florence', 'Italy', 'it', 43.7696, 11.2558, 'Europe', 0],
  ['Budapest', 'Hungary', 'hu', 47.4979, 19.0402, 'Europe', 0], ['Copenhagen', 'Denmark', 'dk', 55.6761, 12.5683, 'Europe', 0],
  ['Dublin', 'Ireland', 'ie', 53.3498, -6.2603, 'Europe', 0], ['Reykjavik', 'Iceland', 'is', 64.1466, -21.9426, 'Europe', 0],
  ['Tokyo', 'Japan', 'jp', 35.6762, 139.6503, 'Asia', 1], ['Kyoto', 'Japan', 'jp', 35.0116, 135.7681, 'Asia', 0],
  ['Singapore', 'Singapore', 'sg', 1.3521, 103.8198, 'Asia', 1], ['Bangkok', 'Thailand', 'th', 13.7563, 100.5018, 'Asia', 0],
  ['Ubud, Bali', 'Indonesia', 'id', -8.5069, 115.2625, 'Asia', 1], ['Dubai', 'United Arab Emirates', 'ae', 25.2048, 55.2708, 'Asia', 1],
  ['Hong Kong', 'China', 'hk', 22.3193, 114.1694, 'Asia', 0], ['Seoul', 'South Korea', 'kr', 37.5665, 126.978, 'Asia', 0],
  ['Kathmandu', 'Nepal', 'np', 27.7172, 85.324, 'Asia', 0], ['Colombo', 'Sri Lanka', 'lk', 6.9271, 79.8612, 'Asia', 0],
  ['Kuala Lumpur', 'Malaysia', 'my', 3.139, 101.6869, 'Asia', 0], ['Hanoi', 'Vietnam', 'vn', 21.0285, 105.8542, 'Asia', 0],
  ['Ho Chi Minh City', 'Vietnam', 'vn', 10.8231, 106.6297, 'Asia', 0], ['Malé', 'Maldives', 'mv', 4.1755, 73.5093, 'Asia', 0],
  ['New York', 'United States', 'us', 40.7128, -74.006, 'Americas', 1], ['San Francisco', 'California, United States', 'us', 37.7749, -122.4194, 'Americas', 0],
  ['Los Angeles', 'California, United States', 'us', 34.0522, -118.2437, 'Americas', 0], ['Mexico City', 'Mexico', 'mx', 19.4326, -99.1332, 'Americas', 0],
  ['Vancouver', 'Canada', 'ca', 49.2827, -123.1207, 'Americas', 0], ['Toronto', 'Canada', 'ca', 43.6532, -79.3832, 'Americas', 0],
  ['Chicago', 'Illinois, United States', 'us', 41.8781, -87.6298, 'Americas', 0], ['Miami', 'Florida, United States', 'us', 25.7617, -80.1918, 'Americas', 0],
  ['Rio de Janeiro', 'Brazil', 'br', -22.9068, -43.1729, 'Americas', 0], ['Buenos Aires', 'Argentina', 'ar', -34.6037, -58.3816, 'Americas', 0],
  ['Cusco', 'Peru', 'pe', -13.5319, -71.9675, 'Americas', 0], ['Lima', 'Peru', 'pe', -12.0464, -77.0428, 'Americas', 0],
  ['Cape Town', 'South Africa', 'za', -33.9249, 18.4241, 'Africa & Oceania', 1], ['Marrakech', 'Morocco', 'ma', 31.6295, -7.9811, 'Africa & Oceania', 0],
  ['Cairo', 'Egypt', 'eg', 30.0444, 31.2357, 'Africa & Oceania', 0], ['Nairobi', 'Kenya', 'ke', -1.2921, 36.8219, 'Africa & Oceania', 0],
  ['Sydney', 'Australia', 'au', -33.8688, 151.2093, 'Africa & Oceania', 1], ['Melbourne', 'Australia', 'au', -37.8136, 144.9631, 'Africa & Oceania', 0],
  ['Auckland', 'New Zealand', 'nz', -36.8485, 174.7633, 'Africa & Oceania', 0], ['Queenstown', 'New Zealand', 'nz', -45.0312, 168.6626, 'Africa & Oceania', 0],
];

export const WORLD = RAW.map(([name, sub, cc, lat, lng, region, top]) => ({ name, sub, cc, lat, lng, region, top: !!top, kind: 'City' }));

/** A country code as a flag emoji. */
export const flag = cc => cc && /^[a-z]{2}$/i.test(cc) ? String.fromCodePoint(...[...cc.toUpperCase()].map(c => 127397 + c.charCodeAt(0))) : '';

/** Lower case, no accents: "Zürich" matches "zurich". */
export const fold = s => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** Instant matches from the list above and recent places: names that start with the text first, then those that contain it. */
export function localMatches(text, recent = [], limit = 6) {
  const q = fold(text); if (!q) return [];
  const pool = [...recent.map(r => ({ ...r, recent: true })), ...WORLD];
  const seen = new Set(), out = [];
  for (const rank of [0, 1]) for (const c of pool) {
    const n = fold(c.name), hit = rank === 0 ? n.startsWith(q) || n.split(/[\s,-]+/).some(w => w.startsWith(q)) : n.includes(q) || fold(c.sub).includes(q);
    const key = n + '|' + Math.round(c.lat) + '|' + Math.round(c.lng);
    if (hit && !seen.has(key)) { seen.add(key); out.push(c); }
  }
  return out.slice(0, limit);
}

const KINDS = { country: 'Country', state: 'Region', region: 'Region', province: 'Region', county: 'County', city: 'City', town: 'Town', village: 'Village', hamlet: 'Village', suburb: 'Area', neighbourhood: 'Area', quarter: 'Area', city_district: 'Area', island: 'Island', peak: 'Peak', attraction: 'Attraction', hotel: 'Hotel', airport: 'Airport', station: 'Station', lake: 'Lake', national_park: 'Park', park: 'Park', museum: 'Museum', locality: 'Place' };

/** Turn one Nominatim result into a row: short title, "Region, Country" under it, a kind label and a flag. */
export function fromNominatim(x) {
  const a = x.address || {}, title = x.name || (x.display_name || '').split(',')[0];
  const area = a.state || a.region || a.state_district || a.county || '';
  const place = a.city || a.town || a.village || a.municipality || '';
  const parts = [place && place !== title ? place : '', area !== title ? area : '', a.country].filter(Boolean);
  const kind = KINDS[x.addresstype] || KINDS[x.type] || (x.category === 'tourism' ? 'Attraction' : x.category === 'natural' ? 'Nature' : '');
  return { name: title, sub: [...new Set(parts)].join(', ') || (x.display_name || ''), cc: a.country_code || '', lat: Number(x.lat), lng: Number(x.lon), kind, importance: x.importance || 0, cls: x.category || x.class || '' };
}

/**
 * Turn one Photon result into the same kind of row. Photon (komoot) is made for searching while someone types, which
 * OpenStreetMap's own Nominatim forbids.
 */
export function fromPhoton(f) {
  const p = f?.properties || {}, [lng, lat] = f?.geometry?.coordinates || [], v = p.osm_value, key = p.osm_key;
  const near = p.city || p.district || p.county || '', parts = [near !== p.name ? near : '', p.state !== p.name ? p.state : '', p.country !== p.name ? p.country : ''].filter(Boolean);
  const kind = key === 'place' || key === 'boundary' ? KINDS[v] || KINDS[p.type] || (p.type === 'district' ? 'Area' : '') : KINDS[v] || (key === 'tourism' ? 'Attraction' : key === 'natural' ? 'Nature' : '');
  return { name: p.name || '', sub: [...new Set(parts)].join(', '), cc: String(p.countrycode || '').toLowerCase(), lat: Number(lat), lng: Number(lng), kind: p.type === 'country' ? 'Country' : kind, importance: 0, cls: key || '' };
}

const JUNK = new Set(['highway', 'railway', 'office', 'shop', 'craft', 'man_made', 'landuse', 'waterway', 'building', 'amenity-bus']);
export const usable = r => r.name && Number.isFinite(r.lat) && Number.isFinite(r.lng) && !JUNK.has(r.cls) && r.kind !== 'Postcode';
