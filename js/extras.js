// Small pure helpers behind the search, list and map improvements. No DOM, no network: all of it is tested.

import { fold } from './worldcities.js';

const num = '(-?\\d{1,3}(?:\\.\\d+)?)';
const ok = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

/**
 * A pinned spot from pasted text: "12.97, 77.59", a Google Maps link with @lat,lng or !3dlat!4dlng or q=lat,lng, or a geo: link.
 * Short links (maps.app.goo.gl) hide their coordinates behind a redirect that a web page cannot follow, so they return { short: true }.
 */
export function parsePasted(text) {
  const t = String(text || '').trim(); if (!t) return null;
  if (/^https?:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps)\//i.test(t)) return { short: true };
  const tries = [
    new RegExp(`^${num}\\s*[,;\\s]\\s*${num}$`),
    new RegExp(`!3d${num}!4d${num}`),
    new RegExp(`@${num},${num}`),
    new RegExp(`[?&](?:q|ll|query|center|destination)=${num}(?:,|%2C)${num}`, 'i'),
    new RegExp(`^geo:${num},${num}`, 'i'),
  ];
  for (const rx of tries) {
    const m = rx.exec(t); if (!m) continue;
    const lat = Number(m[1]), lng = Number(m[2]);
    if (ok(lat, lng)) return { lat, lng, name: `${lat.toFixed(3)}, ${lng.toFixed(3)}` };
  }
  return null;
}

/** Edit distance with swaps counted as one change ("pairs" -> "paris"). */
export function editDistance(a, b) {
  if (a === b) return 0;
  const al = a.length, bl = b.length; if (!al) return bl; if (!bl) return al;
  const d = Array.from({ length: al + 1 }, (_, i) => [i, ...Array(bl).fill(0)]);
  for (let j = 1; j <= bl; j++) d[0][j] = j;
  for (let i = 1; i <= al; i++) for (let j = 1; j <= bl; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[al][bl];
}

/** Names within a typo or two of the text: compared with the start of the name and each word, so "bangalor" and "pairs" both work. */
export function fuzzyMatches(text, pool, limit = 6) {
  const q = fold(text); if (q.length < 3) return [];
  const slack = q.length >= 7 ? 2 : 1, out = [];
  for (const c of pool) {
    const n = fold(c.name); let best = 99;
    for (const w of [n, ...n.split(/[\s,-]+/)]) {
      best = Math.min(best, editDistance(q, w), w.length > q.length ? editDistance(q, w.slice(0, q.length)) : 99);
    }
    if (best <= slack) out.push({ c, best });
  }
  return out.sort((a, b) => a.best - b.best).slice(0, limit).map(x => x.c);
}

/**
 * Group map points into one marker per screen cell so a crowded map stays readable. `cellPx` is the marker spacing in pixels;
 * at zoom z one pixel is 360 / (256 x 2^z) degrees. Groups of one stay as they are. Order of the input is kept (best first),
 * so a cluster sits where its best place is.
 */
export function clusterPoints(items, zoom, cellPx = 46) {
  const cell = cellPx * 360 / (256 * 2 ** zoom), cells = new Map();
  for (const it of items) {
    const k = `${Math.floor(it.lng / cell)}:${Math.floor(it.lat / cell)}`;
    (cells.get(k) || cells.set(k, []).get(k)).push(it);
  }
  return [...cells.values()].map(g => ({ lat: g[0].lat, lng: g[0].lng, count: g.length, items: g }));
}

/** How long the drive is, in hours each way. */
export const DRIVE_BANDS = [{ label: 'Under 1 hour', max: 60 }, { label: '1 to 2 hours', max: 120 }, { label: '2 to 3 hours', max: 180 }, { label: '3 to 4 hours', max: 240 }, { label: '4 to 6 hours', max: 360 }, { label: 'Over 6 hours', max: Infinity }];
/** A list cut into those drive times. `all` is the full list the shown one was taken from: the counts are for all of it. */
export function groupByDrive(list, all = list) {
  const of = p => DRIVE_BANDS.find(b => (p.driveMins ?? 0) < b.max);
  return DRIVE_BANDS.map(b => ({ band: b, items: list.filter(p => of(p) === b), total: all.filter(p => of(p) === b).length })).filter(g => g.items.length);
}

/** Distance in the unit the person chose. */
export const fmtDistance = (km, unit = 'km') => {
  if (km == null || !Number.isFinite(km)) return '';
  const v = unit === 'mi' ? km * 0.621371 : km;
  return `${v < 10 ? Math.round(v * 10) / 10 : Math.round(v).toLocaleString('en-US')} ${unit}`;
};

/** A short buzz on supported phones, off when the person asked for reduced motion. */
export function haptic(ms = 12) { try { if (!document.documentElement.dataset.motion && !document.documentElement.dataset.nohaptic && navigator.vibrate) navigator.vibrate(ms); } catch { /* not supported */ } }

/** The countries a person has been to, as a share of all of them. `ccOf` tells which country a place is in. */
export function countryProgress(places, total, ccOf = p => p.cc) {
  const set = new Set(places.map(ccOf).filter(Boolean));
  return { n: set.size, total, pct: total ? Math.round(set.size / total * 100) : 0 };
}

/** A year of trips in numbers, from the places marked as been: counts, the farthest, the favourite kind, the busiest month. Null when there are none. */
export function yearSummary(trips, year = new Date().getFullYear()) {
  const ys = trips.filter(t => new Date(t.at).getFullYear() === year);
  if (!ys.length) return null;
  const tally = (f) => { const m = {}; for (const t of ys) { const k = f(t); if (k != null) m[k] = (m[k] || 0) + 1; } return Object.entries(m).sort((a, b) => b[1] - a[1])[0]; };
  const farthest = ys.reduce((a, b) => ((b.crowKm || 0) > (a.crowKm || 0) ? b : a));
  const [kind, kindN] = tally(t => t.primary) || [];
  const [month, monthN] = tally(t => new Date(t.at).getMonth()) || [];
  return { year, count: ys.length, kinds: new Set(ys.map(t => t.primary)).size, farthest, kind, kindN, month: Number(month), monthN, km: Math.round(ys.reduce((s, t) => s + (t.crowKm || 0) * 2, 0)) };
}
