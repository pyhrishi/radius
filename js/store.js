// On-device storage. Saved and Been lists live in localStorage (small); scanned areas in IndexedDB (large).

const LS = 'radius:';
const get = (k, d) => { try { return JSON.parse(localStorage.getItem(LS + k)) ?? d; } catch { return d; } };
const set = (k, v) => { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch { /* storage full or blocked */ } };

export const saved = () => get('saved', {});
export const done = () => get('done', {});
export const getPref = k => get('pref:' + k, null);
export const setPref = (k, v) => set('pref:' + k, v);

export function toggleSaved(id, place) {
  const s = saved();
  if (s[id]) delete s[id]; else s[id] = { place, savedAt: Date.now() };
  set('saved', s);
}
export function toggleDone(id, place) {
  const d = done();
  if (d[id]) delete d[id]; else d[id] = { place, at: Date.now() };
  set('done', d);
}

/** The day someone went to a place (a yyyy-mm-dd string), kept with the Been entry. */
export function setDoneDate(id, on) {
  const d = done(); if (!d[id]) return;
  d[id].on = on || undefined; d[id].ed = Date.now(); set('done', d);
}
export const getNote = id => getPref('note:' + id) || '';
export const setNote = (id, text) => setPref('note:' + id, text.trim() ? text.slice(0, 2000) : null);

/** Places the person reported as wrong (closed, not a real outing, wrong spot, a duplicate): hidden everywhere, and kept so they can be brought back. */
export const reported = () => getPref('reported') || {};
export function report(id, reason, place) { const r = reported(); r[id] = { reason, at: Date.now(), name: place?.name || '', place }; setPref('reported', r); }
export function unreport(id) { const r = reported(); delete r[id]; setPref('reported', r); }

/** The been-there journal: a short line, stars and a mood per place (small, synced like the rest); photos go in IndexedDB and travel through photosync.js. */
export const journal = () => get('journal', {});
export function setJournal(id, entry) { const j = journal(); if (entry) j[id] = { ...entry, ed: Date.now() }; else delete j[id]; set('journal', j); }
export const ratings = () => { const o = {}; for (const [id, e] of Object.entries(journal())) if (e.rating) o[id] = e.rating; return o; };
/** Places the person added themselves: { id: { place, at, ed, pv } } (pv = version of its photo, if it has one). */
export const mine = () => get('mine', {});
export function putMine(place, extra = {}) { const m = mine(), old = m[place.id]; m[place.id] = { ...old, ...extra, place, at: old?.at || Date.now(), ed: Date.now() }; set('mine', m); return m[place.id]; }
export function deleteMine(id) { const m = mine(); delete m[id]; set('mine', m); }
/** After an edit: the copies kept in Saved and Been follow. A trip keeps the distances noted on the day. */
export function updateCopies(id, place) {
  const s = saved(); if (s[id]) { s[id] = { ...s[id], place, ed: Date.now() }; set('saved', s); }
  const d = done(); if (d[id]) { const { crowKm, driveMins, dir, bearing } = d[id].place || {}; d[id] = { ...d[id], place: { ...place, ...(crowKm != null ? { crowKm, driveMins, dir, bearing } : {}) }, ed: Date.now() }; set('done', d); }
}
/** Device-only bookkeeping (never synced): which photo versions are on this phone, and which still have to go up. */
export const getLocal = (k, d) => get('local:' + k, d);
export const setLocal = (k, v) => set('local:' + k, v);

/** "Forget my taste" sets this time; anything before it stops counting. */
export const tasteSince = () => getPref('tasteSince') || 0;
export const forgetTaste = () => setPref('tasteSince', Date.now());
export const restoreTaste = () => setPref('tasteSince', null);

let dbp;
function db() {
  if (!('indexedDB' in self)) return Promise.resolve(null);
  dbp ??= new Promise(res => {
    const r = indexedDB.open('radius', 2);
    r.onupgradeneeded = () => { for (const n of ['areas', 'photos']) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => res(null);
  });
  return dbp;
}
export async function getArea(key) {
  const d = await db(); if (!d) return null;
  return new Promise(res => { const q = d.transaction('areas').objectStore('areas').get(key); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); });
}
export async function putArea(key, value) {
  const d = await db(); if (!d) return;
  await new Promise(res => { const tx = d.transaction('areas', 'readwrite'); tx.objectStore('areas').put(value, key); tx.oncomplete = res; tx.onerror = res; });
  return trimAreas(d, MAX_AREAS);
}
const photoTx = async (mode, fn) => { const d = await db(); if (!d) return null; return new Promise(res => { const tx = d.transaction('photos', mode), q = fn(tx.objectStore('photos')); tx.oncomplete = () => res(q?.result ?? true); tx.onerror = tx.onabort = () => res(null); }); };
export const putPhoto = (id, blob) => photoTx('readwrite', st => st.put(blob, id));
export const getPhoto = id => photoTx('readonly', st => st.get(id));
export const delPhoto = id => photoTx('readwrite', st => st.delete(id));
export const MAX_AREAS = 24;
/** Keep the 24 most recently scanned areas; older ones are dropped so storage never grows without limit. */
async function trimAreas(d, max) {
  return new Promise(res => {
    const st = d.transaction('areas', 'readwrite').objectStore('areas'), rows = [];
    const c = st.openCursor();
    c.onsuccess = () => { const cur = c.result; if (cur) { rows.push([cur.key, cur.value?.savedAt || 0]); cur.continue(); } else { rows.sort((a, b) => b[1] - a[1]).slice(max).forEach(([k]) => st.delete(k)); res(); } };
    c.onerror = () => res();
  });
}
export async function clearAreas() {
  const d = await db(); if (!d) return;
  return new Promise(res => { const tx = d.transaction('areas', 'readwrite'); tx.objectStore('areas').clear(); tx.oncomplete = res; tx.onerror = res; });
}
export async function deleteArea(key) {
  const d = await db(); if (!d) return;
  return new Promise(res => { const tx = d.transaction('areas', 'readwrite'); tx.objectStore('areas').delete(key); tx.oncomplete = res; tx.onerror = res; });
}

// Trips you saved from the planner.
export const trips = () => get('trips', []);
export function saveTrip(t) { const xs = trips().filter(x => x.key !== t.key); xs.unshift(t); set('trips', xs.slice(0, 30)); }
export function deleteTrip(key) { set('trips', trips().filter(x => x.key !== key)); }
// Places you said "not for me" to.
export const skipped = () => get('skipped', {});
export function toggleSkipped(id, place) { const s = skipped(); if (s[id]) delete s[id]; else s[id] = { place, at: Date.now() }; set('skipped', s); return !!s[id]; }

// Remove every Radius-owned on-device record and its scanned-area database.
export async function resetAllData() {
  for (const key of Object.keys(localStorage)) if (key.startsWith(LS)) localStorage.removeItem(key);
  if (dbp) { try { (await dbp)?.close(); } catch {} dbp = null; }
  if (!('indexedDB' in self)) return;
  await new Promise(resolve => {
    const req = indexedDB.deleteDatabase('radius');
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  });
}
