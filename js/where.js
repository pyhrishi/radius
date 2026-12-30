// Which country a point is in, and for two Indian states which state, worked out on the device from light outlines (data/borders.json).
// Nothing is sent anywhere. Good to about 1 km at a border; a point just off the coast takes the nearest country within about 50 km.

const Q = 100;   // outlines are kept to 0.01 of a degree
/** A ring of [lng, lat] as short text: differences between neighbours, in the style of Google's encoded polylines. */
export function encodeRing(ring) {
  let px = 0, py = 0, out = '';
  const put = v => { v = v < 0 ? ~(v << 1) : v << 1; while (v >= 32) { out += String.fromCharCode((32 | (v & 31)) + 63); v >>= 5; } out += String.fromCharCode(v + 63); };
  for (const [lng, lat] of ring) { const x = Math.round(lng * Q), y = Math.round(lat * Q); if (out && x === px && y === py) continue; put(x - px); put(y - py); px = x; py = y; }
  return out;
}
export function decodeRing(t) {
  const out = []; let i = 0, x = 0, y = 0;
  const get = () => { let s = 0, v = 0, b; do { b = t.charCodeAt(i++) - 63; v |= (b & 31) << s; s += 5; } while (b >= 32); return v & 1 ? ~(v >> 1) : v >> 1; };
  while (i < t.length) { x += get(); y += get(); out.push(x / Q, y / Q); }
  return out;                                       // flat: lng, lat, lng, lat, ...
}
const inside = (x, y, r) => { let a = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const xi = r[i], yi = r[i + 1], xj = r[j], yj = r[j + 1]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) a = !a; } return a; };
const shape = ([code, ...rings]) => { const r = rings.map(decodeRing), o = r[0]; let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (let i = 0; i < o.length; i += 2) { a = Math.min(a, o[i]); c = Math.max(c, o[i]); b = Math.min(b, o[i + 1]); d = Math.max(d, o[i + 1]); } return { code, r, b: [a, b, c, d] }; };

export function makeWhere(data) {
  // smallest first, so San Marino and Lesotho are found before the country around them
  const size = q => (q.b[2] - q.b[0]) * (q.b[3] - q.b[1]), lands = data.c.map(shape).sort((p, q) => size(p) - size(q)), states = data.s.map(shape), memo = new Map();
  const hit = (list, x, y) => list.find(q => x >= q.b[0] && x <= q.b[2] && y >= q.b[1] && y <= q.b[3] && inside(x, y, q.r[0]) && !q.r.slice(1).some(h => inside(x, y, h)));
  /** The nearest outline within half a degree: a lighthouse or an islet too small to be drawn. */
  const nearest = (x, y) => {
    const k = Math.cos(y * Math.PI / 180); let best = null, bd = 0.25;
    for (const q of lands) {
      if (x < q.b[0] - 1.5 || x > q.b[2] + 1.5 || y < q.b[1] - 0.6 || y > q.b[3] + 0.6) continue;
      const r = q.r[0]; if (r.length === 2) { const d = ((r[0] - x) * k) ** 2 + (r[1] - y) ** 2; if (d < bd) { bd = d; best = q; } }   // an atoll drawn as one point
      for (let i = 2; i < r.length; i += 2) {
        const ax = (r[i - 2] - x) * k, ay = r[i - 1] - y, dx = (r[i] - r[i - 2]) * k, dy = r[i + 1] - r[i - 1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0, d = (ax + t * dx) ** 2 + (ay + t * dy) ** 2;
        if (d < bd) { bd = d; best = q; }
      }
    }
    return best;
  };
  // the Vatican and Monaco are smaller than the outlines are exact, so being next to one counts as being in it
  const tiny = lands.filter(q => q.code === 'va' || q.code === 'mc'), beside = (x, y) => tiny.find(q => x > q.b[0] - 0.007 && x < q.b[2] + 0.007 && y > q.b[1] - 0.007 && y < q.b[3] + 0.007);
  const both = (f, x, y) => f(x, y) || (x < 0 ? f(x + 360, y) : null);   // outlines that cross the date line run past 180
  return {
    /** Two letters, lower case ("in"), or null out at sea. */
    countryAt(lat, lng) {
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      const m = `${lat.toFixed(3)},${lng.toFixed(3)}`; if (memo.has(m)) return memo.get(m);
      const q = beside(lng, lat) || both((x, y) => hit(lands, x, y), lng, lat) || both(nearest, lng, lat), v = q?.code || (lat < -60 ? 'aq' : null);
      if (memo.size > 5000) memo.clear(); memo.set(m, v); return v;
    },
    /** "ka", "mh" or null. */
    stateAt: (lat, lng) => (Number.isFinite(lat) && Number.isFinite(lng) ? hit(states, lng, lat)?.code || null : null),
  };
}

let ready = null, W = null;
/** Load the outlines once. Resolves to true when they are there; the app works without them until then. */
export function loadWhere(fetchImpl = fetch) {
  return ready ||= (async () => { try { const r = await fetchImpl('data/borders.json'); if (!r.ok) throw 0; W = makeWhere(await r.json()); return true; } catch { ready = null; return false; } })();
}
export const countryAt = (lat, lng) => W?.countryAt(lat, lng) ?? null;
export const stateAt = (lat, lng) => W?.stateAt(lat, lng) ?? null;
export const whereReady = () => !!W;
