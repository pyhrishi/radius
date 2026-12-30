// Public holidays by date, moving festivals included, one small file per country (data/holidays/xx.json, built by tools/build-holidays.py).
// India also has extra days for Karnataka and Maharashtra. A country or a year that is not in the files says nothing rather than guessing.

const got = new Map();   // country -> data, null when it has no file, or a promise while loading
/** Load a country's holidays once. Resolves to true when something new arrived. */
export function loadHolidays(cc, fetchImpl = fetch) {
  if (!/^[a-z]{2}$/.test(cc || '')) return Promise.resolve(false);
  const had = got.get(cc); if (had !== undefined) return Promise.resolve(had instanceof Promise ? had : false);
  const p = (async () => {
    try { const r = await fetchImpl(`data/holidays/${cc}.json`); if (r.status === 404) { got.set(cc, null); return false; } if (!r.ok) throw 0; got.set(cc, await r.json()); return true; }
    catch { got.delete(cc); return false; }           // offline: asked again next time
  })();
  got.set(cc, p); return p;
}
/** The holiday on a day (YYYY-MM-DD) in a country, or null: { name, moon }. `states` adds the days of those Indian states, whose names win. */
export function holidayOn(date, cc, states = []) {
  const d = got.get(cc); if (!d || d instanceof Promise) return null;
  const y = date.slice(0, 4), md = date.slice(5), find = rows => rows?.find(r => r[0] === md);
  const row = states.map(s => find(d.s?.[s]?.[y])).find(Boolean) || find(d.y[y]);
  return row ? { name: row[1], moon: !!row[2] } : null;
}
export const holidaysKnown = cc => { const d = got.get(cc); return !!d && !(d instanceof Promise); };
