// Your own photos on every device. The pictures live in this phone's storage; when you are signed in each one also goes to your
// account, and another device fetches it the first time it has to show it. Nothing is downloaded in advance.
// Photo ids: the place's id for a journal photo, "<id>#own" for the picture of a place you added.
import * as store from './store.js';

const cloud = () => (typeof window !== 'undefined' ? window.CloudSync : null);
export const ownKey = id => id + '#own';
/** The version of a photo that should be shown, from the synced lists; 0 when there is no photo. */
export function wantedVersion(key, journal = store.journal(), mine = store.mine()) {
  return key.endsWith('#own') ? +(mine[key.slice(0, -4)]?.pv || 0) : journal[key]?.photo ? +(journal[key].pv || 1) : 0;
}
const have = () => store.getLocal('photov', {});
const setHave = (key, v) => { const h = have(); if (v) h[key] = v; else delete h[key]; store.setLocal('photov', h); };
const queue = () => store.getLocal('photoq', {});
const setQueue = (key, job) => { const q = queue(); if (job) q[key] = job; else delete q[key]; store.setLocal('photoq', q); };

/** Keep a new photo here and send it when there is a connection. Returns its version, to be saved with the entry. */
export async function savePhoto(key, blob) {
  if (await store.putPhoto(key, blob) == null) throw new Error('storage');
  const v = Date.now(); setHave(key, v); setQueue(key, 'put'); flush(); return v;
}
export async function removePhoto(key) { await store.delPhoto(key); setHave(key, 0); setQueue(key, 'del'); flush(); }

/** The photo for a key: this phone's copy when it is current, else the account's, else whatever is here. */
export async function loadPhoto(key) {
  const want = wantedVersion(key), local = await store.getPhoto(key);
  if (local instanceof Blob && (have()[key] || 1) >= want) return local;
  const f = cloud()?.file(key);
  if (f?.ready) try {
    const b = await f.get();
    if (b instanceof Blob) { await store.putPhoto(key, b); setHave(key, want || 1); return b; }
  } catch { /* shown when the connection is back */ }
  return local instanceof Blob ? local : null;
}

let busy = false;
/** Send what is waiting. Safe to call at any time: it does nothing without a connection or a sign-in. */
export async function flush() {
  const c = cloud(); if (busy || !c?.file || !c.file('x').ready || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
  busy = true;
  try {
    for (const [key, job] of Object.entries(queue())) {
      const f = c.file(key);
      if (job === 'del') await f.remove();
      else { const b = await store.getPhoto(key); if (b instanceof Blob) await f.put(b); }
      if (queue()[key] === job) setQueue(key, null);
    }
  } catch { /* tried again next time */ } finally { busy = false; }
}
/** Photos added before they could sync: give each a version and send it, once. */
export async function adoptOldPhotos() {
  const j = store.journal(); let n = 0;
  for (const [id, e] of Object.entries(j)) {
    if (!e.photo || e.pv || !(await store.getPhoto(id) instanceof Blob)) continue;
    const v = Date.now(); store.setJournal(id, { ...store.journal()[id], pv: v }); setHave(id, v); setQueue(id, 'put'); n++;
  }
  await flush(); return n;
}
