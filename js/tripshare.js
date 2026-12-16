// Trip links: a plan packed into the address itself, so a friend can open it with no account and no server.
const b64 = s => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));
const r5 = x => +Number(x).toFixed(5);

/**
 * trip: { from: {lat,lng,label}, date, days: [[{name,lat,lng,primary,stay,wikidata?,t?}]], leave?, back? }
 * Keeps up to 3 days and 10 stops a day; names are cut to 60 characters.
 */
export function tripLink(trip, base = 'https://pyhrishi.github.io/radius/') {
  const days = trip.days.slice(0, 3).map(d => d.slice(0, 10).map(s => [String(s.name).slice(0, 60), r5(s.lat), r5(s.lng), s.primary || '', Math.round(s.stay || 60), /^Q\d+$/.test(s.wikidata || '') ? s.wikidata : '', s.t != null ? Math.round(s.t) : 0]));
  const f = trip.from || {};
  return `${base}#t=${b64(JSON.stringify([1, r5(f.lat), r5(f.lng), String(f.label || '').slice(0, 40), trip.date || '', days, Math.round(trip.leave || 0), Math.round(trip.back || 0)]))}`;
}
export function parseTripLink(hash) {
  const m = /^#t=([\w-]+)$/.exec(hash || ''); if (!m) return null;
  try {
    const [v, lat, lng, label, date, days, leave, back] = JSON.parse(unb64(m[1]));
    if (v !== 1 || !Array.isArray(days) || !days.length || days.length > 3) return null;
    const ok = (a, b) => Math.abs(a) <= 90 && Math.abs(b) <= 180;
    const out = days.map(d => (Array.isArray(d) ? d : []).slice(0, 10).map(([name, la, lo, primary, stay, wikidata, t]) => ({
      name: String(name).slice(0, 60), lat: +la, lng: +lo, primary: String(primary || '').slice(0, 20), stay: Math.max(15, Math.min(600, +stay || 60)), wikidata: /^Q\d+$/.test(wikidata) ? wikidata : '', t: +t || 0,
    })).filter(s => s.name && ok(s.lat, s.lng)));
    if (!out.some(d => d.length)) return null;
    return { from: ok(lat, lng) ? { lat: +lat, lng: +lng, label: String(label || '') } : null, date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '', days: out, leave: +leave || 0, back: +back || 0 };
  } catch { return null; }
}
