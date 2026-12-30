// Two or more pretend devices running the real cloud-sync.js against one pretend account.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const CODE = readFileSync(new URL('../cloud-sync.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const CONFIG = JSON.parse(html.match(/window\.CLOUD_SYNC=(\{.*?\})<\/script>/)[1]);
const wait = ms => new Promise(r => setTimeout(r, ms));

function account() {
  const docs = new Map(), subs = new Set(); let lock = Promise.resolve();
  const snap = () => ({ metadata: { fromCache: false }, docs: [...docs].filter(([k]) => k.startsWith('kv/')).map(([, v]) => ({ data: () => ({ ...v }) })) });
  const push = () => subs.forEach(s => setTimeout(() => subs.has(s) && s.dev.online && s.cb(snap()), 2));
  return { docs, value: k => { const d = docs.get('kv/k_' + encodeURIComponent(k)); return d?.v == null ? d?.v : JSON.parse(d.v); },
    firebase(dev) {
      const ref = path => ({ path, set: async v => { await wait(3); if (!dev.online) await new Promise(() => {}); docs.set(path, v); push(); }, get: async () => { const v = docs.get(path); return { exists: !!v, data: () => v }; }, delete: async () => { docs.delete(path); } });
      const coll = name => ({ doc: id => ref(`${name}/${id}`), onSnapshot(cb) { const s = { cb, dev }; subs.add(s); dev.resub = () => cb(snap()); setTimeout(() => dev.online && cb(snap()), 2); return () => subs.delete(s); } });
      const fs = { collection: () => ({ doc: () => ({ collection: () => ({ doc: () => ({ collection: coll }) }) }) }),
        runTransaction: fn => { const p = lock.then(async () => { if (!dev.online) throw Object.assign(new Error('offline'), { code: 'unavailable' }); await wait(dev.slow || 2); let w = null;
          const out = await fn({ get: r => r.get(), set: (r, v) => { w = [r.path, v]; } }); if (w) { docs.set(...w); push(); } return out; }); lock = p.catch(() => {}); return p; } };
      const auth = { isSignInWithEmailLink: () => false, onAuthStateChanged: cb => setTimeout(() => cb(dev.signedIn === false ? null : { uid: 'u', email: 'a@b.c' }), 1) };
      return { apps: [1], app: () => ({ auth: () => auth, firestore: () => fs }), auth: true, firestore: true };
    } };
}
function device(acc, seed = {}, { signedIn = true } = {}) {
  class Storage { constructor() { this.m = new Map(); } getItem(k) { return this.m.has(k) ? this.m.get(k) : null; } setItem(k, v) { this.m.set(String(k), String(v)); } removeItem(k) { this.m.delete(k); } key(i) { return [...this.m.keys()][i] ?? null; } get length() { return this.m.size; } }
  const ls = new Storage(), dev = { online: true, signedIn, ls, changes: 0 }; for (const [k, v] of Object.entries(seed)) ls.setItem(k, JSON.stringify(v));
  dev.open = () => {   // like opening the page
    const on = {}, T = (f, ms) => { if (ms >= 1e5) return 0;   /* the button on the page: nothing to draw here */ const t = setTimeout(f, (ms || 0) / 40); t.unref?.(); return t; };
    const window = { CLOUD_SYNC: { ...CONFIG, uiDelay: 1e5, onRemoteChange: () => { dev.changes++; } }, localStorage: ls, firebase: acc.firebase(dev), addEventListener: (n, f) => { (on[n] ||= []).push(f); } };
    const ctx = vm.createContext({ window, Storage, localStorage: ls, sessionStorage: new Storage(), document: { readyState: 'complete', addEventListener() {}, visibilityState: 'visible', querySelector: () => null }, navigator: { get onLine() { return dev.online; } }, location: { href: 'x' }, setTimeout: T, clearTimeout, console, firebase: window.firebase, Blob, FileReader: class { readAsDataURL(b) { b.arrayBuffer().then(a => { this.result = 'data:;base64,' + Buffer.from(a).toString('base64'); this.onload(); }); } }, atob, encodeURIComponent, Date, Promise });
    vm.runInContext(CODE, ctx); dev.sync = window.CloudSync; dev.on = on; return dev;
  };
  dev.get = k => JSON.parse(ls.getItem('radius:' + k)); dev.set = (k, v) => ls.setItem('radius:' + k, JSON.stringify(v));
  dev.edit = (k, f) => { const v = dev.get(k) || {}; f(v); dev.set(k, v); };
  dev.offline = () => { dev.online = false; }; dev.back = () => { dev.online = true; dev.resub?.(); (dev.on.online || []).forEach(f => f()); };
  return dev.open();
}
const P = (name, at = 1) => ({ place: { name }, savedAt: at });
const settle = () => wait(260);

test('two devices that both saved something while apart keep both', async () => {
  const acc = account(), phone = device(acc, { 'radius:saved': { A: P('A') } }); await settle();
  const pad = device(acc); await settle();
  assert.deepEqual(Object.keys(pad.get('saved')), ['A']);
  phone.offline(); pad.offline();
  phone.edit('saved', s => { s.PHONE = P('Phone', 5); }); pad.edit('saved', s => { s.PAD = P('Pad', 6); }); await settle();
  pad.back(); await settle(); phone.back(); await settle(); await settle();
  for (const d of [phone, pad]) assert.deepEqual(Object.keys(d.get('saved')).sort(), ['A', 'PAD', 'PHONE']);
  assert.deepEqual(Object.keys(acc.value('radius:saved')).sort(), ['A', 'PAD', 'PHONE']);
});
test('saving on two devices in the same moment loses nothing', async () => {
  const acc = account(), a = device(acc), b = device(acc); await settle(); a.slow = 30; b.slow = 30;
  a.edit('saved', s => { s.X = P('X', 1); }); b.edit('saved', s => { s.Y = P('Y', 2); }); await settle();
  a.edit('saved', s => { s.X2 = P('X2', 3); }); await settle(); await settle();
  for (const d of [a, b]) assert.deepEqual(Object.keys(d.get('saved')).sort(), ['X', 'X2', 'Y']);
});
test('a deletion stays deleted, even when the other device was adding at the time', async () => {
  const acc = account(), a = device(acc, { 'radius:saved': { OLD: P('Old'), KEEP: P('Keep') } }); await settle(); const b = device(acc); await settle();
  a.offline(); b.offline(); a.edit('saved', s => { delete s.OLD; }); b.edit('saved', s => { s.NEW = P('New', 9); }); a.back(); await settle(); b.back(); await settle(); await settle();
  for (const d of [a, b]) assert.deepEqual(Object.keys(d.get('saved')).sort(), ['KEEP', 'NEW']);
});
test('the same entry changed on both: the later edit wins; deleted here but edited there: kept', async () => {
  const acc = account(), a = device(acc, { 'radius:journal': { P1: { line: 'old', at: 1, ed: 1 }, P2: { line: 'x', at: 1, ed: 1 } } }); await settle(); const b = device(acc); await settle();
  a.offline(); b.offline();
  a.edit('journal', j => { j.P1 = { line: 'phone', at: 1, ed: 50 }; delete j.P2; }); b.edit('journal', j => { j.P1 = { line: 'pad', at: 1, ed: 90 }; j.P2 = { line: 'x and more', at: 1, ed: 80 }; });
  a.back(); await settle(); b.back(); await settle(); await settle();
  for (const d of [a, b]) { assert.equal(d.get('journal').P1.line, 'pad'); assert.equal(d.get('journal').P2.line, 'x and more'); }
});
test('trips, a list, merge by their key and stay newest first', async () => {
  const acc = account(), a = device(acc, { 'radius:trips': [{ key: 't1', at: 1 }] }); await settle(); const b = device(acc); await settle();
  a.offline(); b.offline(); a.set('trips', [{ key: 't2', at: 5 }, { key: 't1', at: 1 }]); b.set('trips', [{ key: 't3', at: 9 }, { key: 't1', at: 1 }]); a.back(); await settle(); b.back(); await settle(); await settle();
  for (const d of [a, b]) assert.deepEqual(d.get('trips').map(t => t.key), ['t3', 't2', 't1']);
});
test('resetting one device leaves the account and the other device alone, until sync is switched on again', async () => {
  const acc = account(), a = device(acc, { 'radius:saved': { A: P('A') }, 'radius:done': { B: { place: {}, at: 1 } } }); await settle(); const b = device(acc); await settle();
  await a.sync.resetDevice(() => { for (const k of [...a.ls.m.keys()]) if (k.startsWith('radius:')) a.ls.removeItem(k); });
  await settle(); a.open(); await settle();                                   // the page starts again, still signed in
  assert.equal(a.get('saved'), null); assert.equal(a.sync.off, true);
  assert.deepEqual(Object.keys(acc.value('radius:saved')), ['A']); assert.deepEqual(Object.keys(b.get('saved')), ['A']); assert.deepEqual(Object.keys(b.get('done')), ['B']);
  a.edit('saved', s => { s.AFTER = P('After', 7); }); await settle();
  assert.deepEqual(Object.keys(acc.value('radius:saved')), ['A'], 'nothing leaves a device where sync is off');
});
test('an account copy wiped by an older version of the app is filled again, not copied', async () => {
  const acc = account(), a = device(acc, { 'radius:saved': { A: P('A') } }); await settle();
  acc.docs.set('kv/k_radius%3Asaved', { k: 'radius:saved', v: null, t: Date.now() + 1000 }); a.back(); await settle(); await settle();
  assert.deepEqual(Object.keys(a.get('saved')), ['A']); assert.deepEqual(Object.keys(acc.value('radius:saved')), ['A']);
});
test('moving from the old sync: lists already in step stay as they are', async () => {
  const acc = account(), v = JSON.stringify({ A: P('A') }); acc.docs.set('kv/k_radius%3Asaved', { k: 'radius:saved', v, t: 1000 });
  const a = device(acc, { 'radius:saved': { A: P('A') }, 'cs:radius:t': { 'radius:saved': 1000 } }); await settle();
  assert.equal(a.ls.getItem('radius:saved'), v); assert.equal(acc.docs.get('kv/k_radius%3Asaved').t, 1000, 'nothing was written');
});
test('a photo goes up once and comes down only when asked for', async () => {
  const acc = account(), a = device(acc), b = device(acc); await settle();
  await a.sync.file('Q1').put(new Blob(['picture'], { type: 'image/jpeg' })); assert.ok([...acc.docs.keys()].some(k => k.startsWith('idb/')));
  const got = await b.sync.file('Q1').get(); assert.equal(got.type, 'image/jpeg'); assert.equal(await got.text(), 'picture');
  await a.sync.file('Q1').remove(); assert.equal(await b.sync.file('Q1').get(), null);
});
