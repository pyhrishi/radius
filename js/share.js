// Links that open a place straight away, calendar files, and a rough fuel cost. No server involved.

/** A link carrying the place itself, so the person who opens it sees it even if their own scan never found it. */
export function placeLink(p, base = 'https://pyhrishi.github.io/radius/') {
  const d = [p.name, +p.lat.toFixed(5), +p.lng.toFixed(5), p.primary || '', p.wikidata || ''];
  return `${base}#p=${encodeURIComponent(btoa(unescape(encodeURIComponent(JSON.stringify(d)))))}`;
}
/** ?around=lat,lng,name : another app (The Great Atlas) opens Radius centred on a place. */
export function parseAround(search) {
  const v = new URLSearchParams(search || '').get('around'); if (!v) return null;
  const [a, b, ...n] = v.split(','), lat = parseFloat(a), lng = parseFloat(b), name = n.join(',').replace(/[<>]/g, '').trim().slice(0, 80);
  if (!(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) return null;
  return { lat, lng, name: name || 'this place' };
}
export function parsePlaceLink(hash) {
  const m = /^#p=(.+)$/.exec(hash || ''); if (!m) return null;
  try {
    const [name, lat, lng, primary, wikidata] = JSON.parse(decodeURIComponent(escape(atob(decodeURIComponent(m[1])))));
    if (typeof name !== 'string' || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) return null;
    return { name: name.slice(0, 120), lat, lng, primary: String(primary || '').slice(0, 20), wikidata: /^Q\d+$/.test(wikidata) ? wikidata : '' };
  } catch { return null; }
}

const icsEsc = t => String(t).replace(/\\/g, '\\\\').replace(/[,;]/g, m => '\\' + m).replace(/\r?\n/g, '\\n');
const icsTime = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
/** An .ics event for a visit: leaves at `start`, `hours` long, with the map pin as the location. */
export function icsEvent(p, start, hours = 4, url = '') {
  const end = new Date(start.getTime() + hours * 3600000);
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Radius//EN', 'BEGIN:VEVENT', `UID:${p.id || p.name}-${start.getTime()}@radius`, `DTSTAMP:${icsTime(new Date())}`,
    `DTSTART:${icsTime(start)}`, `DTEND:${icsTime(end)}`, `SUMMARY:${icsEsc(p.name)}`, `GEO:${p.lat};${p.lng}`, `LOCATION:${icsEsc(p.name)}`, url ? `URL:${url}` : '', 'END:VEVENT', 'END:VCALENDAR']
    .filter(Boolean).join('\r\n');
}

/** Petrol for a return trip, from road km and a typical 14 km per litre, with a cost in rupees (shown in India only). A guide, not a quote. */
export function fuelCost(oneWayKm, perLitre = 100, kmPerLitre = 14) {
  const km = oneWayKm * 2, litres = km / kmPerLitre;
  return { km: Math.round(km), litres: Math.round(litres * 10) / 10, cost: Math.round(litres * perLitre / 10) * 10 };
}
