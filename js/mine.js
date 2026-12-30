// Places you add yourself: a viewpoint off a farm road, a friend's estate, a spot from a reel. Pure logic; the form is in findui.js.
import { categorise, trust } from './engine/score.js';
import { haversineKm, bearingDeg } from './engine/geo.js';
import { estimateMins } from './engine/drive.js';
import { CATEGORIES } from './engine/config.js';

const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const newId = (now = Date.now(), rnd = Math.random()) => `my:${now.toString(36)}${Math.floor(rnd * 1296).toString(36).padStart(2, '0')}`;
export const isMine = p => String(p?.id || '').startsWith('my:');
/** The kind a name suggests, to start the form with. */
export const guessKind = name => (name?.trim() ? categorise({ name, types: [] }).primary : null);

/** Check and tidy what the form holds. Returns { place } or { error } in words a person can act on. */
export function cleanPlace({ id, name, lat, lng, primary }) {
  const n = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!n) return { error: 'Give the place a name', field: 'name' };
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return { error: 'Choose where it is on the map', field: 'where' };
  const kind = CATEGORIES.some(c => c.id === primary) ? primary : guessKind(n) || 'hills';
  const p = { id: id || newId(), name: n, lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, primary: kind, cats: [kind], types: [], sources: ['user'], sitelinks: 0, fame: 0.5, gemLabel: '', mine: true, desc: '' };
  const t = trust(p);
  return { place: { ...p, trust: t.trust, trustWhy: t.why } };
}

/** The scanned places plus your own that lie in range of the start point, measured from it. Your own copy wins over an older one. */
export function withMine(places, mine, origin, maxKm = 300) {
  const own = Object.values(mine || {}).map(m => m.place).filter(Boolean), rest = places.filter(p => !isMine(p));
  if (!origin || !own.length) return rest.length === places.length ? places : rest;
  const near = own.map(p => { const crowKm = Math.round(haversineKm(origin, p) * 10) / 10, bearing = Math.round(bearingDeg(origin, p)); return { ...p, crowKm, driveMins: estimateMins(crowKm), bearing, dir: DIRS[Math.round(bearing / 45) % 8] }; }).filter(p => p.crowKm <= maxKm);
  return [...rest, ...near].sort((a, b) => a.crowKm - b.crowKm);
}

/** Where a photo was taken, from the GPS tags a phone writes into a JPEG: { lat, lng } or null. */
export function gpsFromJpeg(buf) {
  try {
    const v = new DataView(buf); if (v.getUint16(0) !== 0xFFD8) return null;
    let o = 2;
    while (o + 4 < v.byteLength) {
      const mark = v.getUint16(o), len = v.getUint16(o + 2);
      if (mark === 0xFFE1 && v.getUint32(o + 4) === 0x45786966) return readGps(v, o + 10);
      if ((mark & 0xFF00) !== 0xFF00 || mark === 0xFFDA) return null;
      o += 2 + len;
    }
  } catch { /* not a photo we can read */ }
  return null;
}
function readGps(v, t) {
  const le = v.getUint16(t) === 0x4949, u16 = o => v.getUint16(t + o, le), u32 = o => v.getUint32(t + o, le);
  const dir = o => { const m = new Map(); for (let i = 0, n = u16(o); i < n; i++) { const e = o + 2 + i * 12; m.set(u16(e), e); } return m; };
  const gps = dir(u32(4)).get(0x8825); if (gps === undefined) return null;
  const g = dir(u32(gps + 8));
  const deg = tag => { const e = g.get(tag); if (e === undefined) return NaN; const o = u32(e + 8), r = i => u32(o + i * 8) / (u32(o + i * 8 + 4) || 1); return r(0) + r(1) / 60 + r(2) / 3600; };
  const ref = tag => { const e = g.get(tag); return e === undefined ? '' : String.fromCharCode(v.getUint8(t + e + 8)); };
  const lat = deg(2) * (ref(1) === 'S' ? -1 : 1), lng = deg(4) * (ref(3) === 'W' ? -1 : 1);
  return Number.isFinite(lat) && Number.isFinite(lng) && (lat || lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}
