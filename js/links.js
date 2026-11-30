// Links out to Google Maps and Google Earth. Both search for the place by name *at* its coordinates,
// so Google finds the real listing (reviews, photos, hours) instead of dropping an unnamed pin,
// and a common name ("Shiva temple") still lands on the right one.

const valid = p => {
  const lat = Number(p?.lat), lng = Number(p?.lng);
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lat, lng] : null;
};
const q = p => encodeURIComponent(String(p?.name || '').trim().slice(0, 120));

/** Google Maps: name searched around the coordinates; coordinates alone if there is no name. */
export function googleMapsUrl(p) {
  const ll = valid(p), name = q(p);
  if (ll && name) return `https://www.google.com/maps/search/${name}/@${ll[0]},${ll[1]},14z`;
  if (ll) return `https://www.google.com/maps/search/?api=1&query=${ll[0]},${ll[1]}`;
  return `https://www.google.com/maps/search/?api=1&query=${name || 'places'}`;
}

/** Google Earth: name searched, camera already over the coordinates, tilted for 3D. */
export function googleEarthUrl(p) {
  const ll = valid(p), name = q(p);
  if (!ll) return `https://earth.google.com/web/search/${name || 'Explore'}`;
  const alt = Math.round(Math.max(1800, (Number(p.ele) || 0) + 1400)); // stay above summits
  const cam = `@${ll[0]},${ll[1]},${alt}a,2500d,35y,0h,60t,0r`;
  return name ? `https://earth.google.com/web/search/${name}/${cam}` : `https://earth.google.com/web/${cam}`;
}
