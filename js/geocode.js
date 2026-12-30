// Asking where a place is, within what each free service allows.
//
// Photon (photon.komoot.io) is built for searching while you type and welcomes other projects if the number of requests stays reasonable:
// Radius waits until you pause, needs three letters, and never asks the same thing twice.
// Nominatim (OpenStreetMap) forbids search-as-you-type and allows one request a second: it is asked only when you tap or press Go,
// and `nominatim` spaces the requests out and keeps the answers.

export const PAUSE = 400, MIN_CHARS = 3;
const PHOTON = 'https://photon.komoot.io/api/', NOMINATIM = 'https://nominatim.openstreetmap.org/';
const flat = s => String(s).trim().replace(/\s+/g, ' ').toLowerCase();
const asked = new Map(), answers = new Map(), GAP = 1100;
let restUntil = 0, nextSlot = 0;
const keep = (m, k, v, max) => { m.set(k, v); if (m.size > max) m.delete(m.keys().next().value); return v; };

/** Places for text that is still being typed. Resolves to Photon's features. Throws when it cannot be asked just now. */
export async function suggest(text, send, { now = Date.now } = {}) {
  const q = flat(text); if (q.length < MIN_CHARS) return [];
  if (asked.has(q)) return asked.get(q);
  if (now() < restUntil) throw new Error('resting');
  const r = await send(`${PHOTON}?q=${encodeURIComponent(q)}&limit=10&lang=en`, {}, 8000);
  if (r.status === 429 || r.status === 403) restUntil = now() + 60000;   // asked to slow down: leave it alone for a minute
  if (!r.ok) throw new Error(`photon ${r.status}`);
  return keep(asked, q, (await r.json()).features || [], 80);
}

/** One request to Nominatim: never more than one a second, and never the same one twice. `what` is "search" or "reverse". */
export async function nominatim(what, params, send, { ms = 12000, now = Date.now, wait = t => new Promise(ok => setTimeout(ok, t)) } = {}) {
  const url = `${NOMINATIM}${what}?${new URLSearchParams({ format: 'jsonv2', 'accept-language': 'en', ...params })}`;
  if (answers.has(url)) return answers.get(url);
  const at = Math.max(now(), nextSlot); nextSlot = at + GAP;
  if (at > now()) await wait(at - now());
  if (answers.has(url)) return answers.get(url);
  const r = await send(url, {}, ms);
  if (!r.ok) throw new Error(`nominatim ${r.status}`);
  return keep(answers, url, await r.json(), 60);
}
export const forget = () => { asked.clear(); answers.clear(); restUntil = 0; nextSlot = 0; };
