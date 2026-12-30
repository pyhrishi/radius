import * as W from '../js/weather.js';
import * as N from '../js/near.js';
import * as A from '../js/ahead.js';
const t = async (n, f) => { const s = Date.now(); try { console.log(n, `${Date.now() - s} ms`, JSON.stringify(await f())); } catch (e) { console.log(n, 'FAILED', e.message); } };
const P = [{ name: 'Bengaluru', lat: 12.97, lng: 77.59 }, { name: 'Mysore Palace', lat: 12.305, lng: 76.655 }, { name: 'Paris', lat: 48.8566, lng: 2.3522 }];
let f; await t('forecast', async () => { f = await W.fetchForecast(P); return P.map(p => { const d = f.byCell.get(f.cellOf(p)); return [p.name, d.time.length, d.time[0], d.time.at(-1), d.temperature_2m_max[0], f.zone.get(f.cellOf(p)), f.tz.get(f.cellOf(p))]; }); });
console.log('exports', Object.keys(W).join(' '), '|', Object.keys(N).join(' '), '|', Object.keys(A).join(' '));
const hr = Object.entries(N).find(([k]) => /hour|week|near.*weather|forecast/i.test(k)); if (hr) await t(hr[0], async () => { const r = await hr[1](P[1]); return r && [r.days.length, r.days[0].date, r.days.at(-1).date, r.days.at(-1).hours.length]; });
const cl = Object.entries(W).find(([k]) => /climate/i.test(k) && /fetch|load|get/i.test(k)); if (cl) await t(cl[0], async () => { const r = await cl[1](P[0].lat !== undefined && cl[1].length === 1 ? P[0] : P[0]); const c = Array.isArray(r) ? r[0] : r; return c && [Object.keys(c), A.usually(c, '2027-01-26')]; });
