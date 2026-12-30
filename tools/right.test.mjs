// Things that were plainly wrong once: drive times, local money and holidays, cold months, trips past midnight, permits, countries.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { estimateMins, withTraffic } from '../js/engine/drive.js';
import { refineDriveTimes } from '../js/roads.js';
import { roadLegs } from '../js/route.js';
import { timeline } from '../js/plan.js';
import { dayVerdict, seasonFit } from '../js/weather.js';
import { dayLine } from '../js/near.js';
import { makeWhere, encodeRing, decodeRing } from '../js/where.js';
import { loadHolidays, holidayOn } from '../js/holidays.js';
import { liveState, tripMinute, tripAlive, tripDay } from '../js/live.js';
import { mergeCandidates } from '../js/engine/merge.js';
import { toCandidate } from '../js/engine/sources/osm.js';
import { countryProgress } from '../js/extras.js';

const file = p => new URL('../' + p, import.meta.url), disk = async p => { try { const t = readFileSync(file(p), 'utf8'); return { ok: true, status: 200, json: async () => JSON.parse(t) }; } catch { return { ok: false, status: 404 }; } };
const where = makeWhere(JSON.parse(readFileSync(file('data/borders.json'), 'utf8')));

test('11: a farther place never shows a shorter drive', () => {
  let last = 0; for (let km = 0; km <= 400; km += 0.5) { const m = estimateMins(km); assert.ok(m >= last, `${km} km: ${m} after ${last}`); last = m; }
  assert.ok(estimateMins(62) >= estimateMins(61));
  assert.ok(estimateMins(41) >= 60 && estimateMins(41) <= 95);     // Bengaluru to Nandi Hills
  assert.ok(estimateMins(128) >= 165 && estimateMins(128) <= 215); // Bengaluru to Mysuru
});
test('12: the list and the plan show the same drive', async () => {
  const o = { lat: 12.97, lng: 77.59 }, p = { id: 'x', name: 'X', primary: 'hills', lat: 13.37, lng: 77.68, driveMins: 80 }, secs = 4500;
  await refineDriveTimes(o, [p], { fetchImpl: async () => ({ ok: true, json: async () => ({ code: 'Ok', durations: [[0, secs]] }) }) });
  const legs = await roadLegs([o, p, o], async () => ({ ok: true, json: async () => ({ code: 'Ok', routes: [{ legs: [{ duration: secs, distance: 6e4 }, { duration: secs, distance: 6e4 }] }] }) }));
  assert.equal(p.driveMins, legs[0].mins); assert.equal(p.driveMins, withTraffic(75));
  assert.equal(timeline(o, [{ place: p, stay: 90 }], {}).legs[0].mins, p.driveMins);   // also before the plan's own route has arrived
});
test('15 and 16: holidays belong to the country, moving festivals included', async () => {
  for (const c of ['in', 'fr', 'de']) await loadHolidays(c, disk);
  assert.equal(await loadHolidays('zz', disk), false);
  assert.equal(holidayOn('2027-01-26', 'fr'), null); assert.equal(holidayOn('2027-07-14', 'fr').name, 'National Day');
  assert.equal(holidayOn('2027-01-26', 'in').name, 'Republic Day'); assert.equal(holidayOn('2027-07-14', 'in'), null);
  // from the central government's published list for 2027
  for (const [d, n] of [['2027-03-23', 'Holi'], ['2027-09-04', 'Ganesh Chaturthi'], ['2027-10-09', 'Dussehra'], ['2027-10-29', 'Diwali'], ['2027-03-10', 'Eid al-Fitr'], ['2027-03-06', 'Maha Shivaratri']]) assert.equal(holidayOn(d, 'in')?.name, n, d);
  assert.equal(holidayOn('2027-03-10', 'in').moon, true); assert.equal(holidayOn('2027-10-29', 'in').moon, false);
  assert.equal(holidayOn('2027-11-01', 'in'), null); assert.equal(holidayOn('2027-11-01', 'in', ['ka']).name, 'Kannada Rajyotsava'); assert.equal(holidayOn('2027-02-19', 'in', ['mh']).name, 'Shivaji Jayanti');
  assert.equal(holidayOn('2050-01-26', 'in'), null);        // a year not in the file says nothing
});
test('every holiday file reads well', () => {
  const fs = readdirSync(file('data/holidays')); assert.ok(fs.length > 200);
  for (const f of fs) { const d = JSON.parse(readFileSync(file('data/holidays/' + f), 'utf8')); for (const [y, rows] of [...Object.entries(d.y), ...Object.values(d.s || {}).flatMap(s => Object.entries(s))]) for (const [md, name] of rows) { assert.ok(!Number.isNaN(Date.parse(`${y}-${md}`)) && /^\d\d-\d\d$/.test(md), f + md); assert.ok(name && name.length <= 80 && !/substituted|observed|estimated/i.test(name), `${f} ${md} ${name}`); } }
});
test('17: snow, ice and fog are never "Mostly dry"', () => {
  const w = (code, o = {}) => ({ code, rainMm: 1, rainProb: 20, tmax: 12, ...o });
  for (const code of [71, 73, 77, 85]) for (const k of ['hills', 'history']) assert.deepEqual([dayVerdict(w(code), k).word, dayVerdict(w(code), k).ok], ['Snow', false]);
  assert.equal(dayVerdict(w(75), 'history').level, 'bad'); assert.equal(dayVerdict(w(66), 'water').word, 'Icy rain');
  assert.deepEqual([dayVerdict(w(45), 'hills').ok, dayVerdict(w(45), 'spiritual').ok, dayVerdict(w(45), 'spiritual').level], [false, true, 'warn']);
  assert.equal(dayVerdict(w(1), 'hills').word, 'Clear'); assert.equal(dayVerdict(w(51), 'hills').word, 'Mostly dry'); assert.equal(dayVerdict(w(1, { tmax: -4 }), 'hills').word, 'Freezing');
  const hours = Array.from({ length: 24 }, (_, h) => ({ h, t: 0, rp: 70, code: 73 })); assert.match(dayLine({ code: 73, hours }), /^Snow likely/); assert.match(dayLine({ code: 73, hours: hours.map(x => ({ ...x, rp: 5 })) }), /snow/);
});
test('18: cold counts, and the monsoon rules stay as they were', () => {
  const alps = [{ lat: 46.6, lng: 8, ele: 1000, rain: [75, 70, 80, 90, 120, 145, 150, 140, 110, 85, 85, 80], tmax: [0, 2, 6, 11, 16, 20, 22, 22, 18, 13, 6, 1] }];
  const m = seasonFit({ name: 'Schilthorn', primary: 'hills', lat: 46.6, lng: 8 }, alps); for (const x of [12, 1, 2, 3]) assert.ok(!m.best.includes(x), `month ${x}`); for (const x of [6, 7, 8, 9]) assert.ok(m.best.includes(x), `month ${x}`);
  const high = seasonFit({ name: 'Schilthorn', primary: 'hills', ele: 2970, lat: 46.6, lng: 8 }, alps); assert.ok(!high.best.includes(4)); assert.ok(high.best.includes(7));
  assert.ok(seasonFit({ name: 'Ski Resort Mürren', primary: 'adventure', lat: 46.6, lng: 8 }, alps).best.includes(1));
  const blr = [{ lat: 13, lng: 77.6, rain: [2, 6, 12, 45, 110, 85, 105, 130, 190, 180, 60, 15], tmax: [28, 30, 33, 34, 33, 30, 28, 28, 28, 28, 27, 26] }], hill = seasonFit({ name: 'Nandi Hills', primary: 'hills', lat: 13, lng: 77.6 }, blr);
  assert.ok(hill.best.includes(12) && hill.best.includes(1)); assert.ok(!hill.best.includes(9));
  const fall = seasonFit({ name: 'Hogenakkal Falls', primary: 'water', lat: 13, lng: 77.6 }, blr); assert.ok(fall.best.includes(10)); assert.ok(!fall.best.includes(2));
});
test('23: a night-sky trip can be resumed after midnight, with its timings intact', () => {
  const plan = { date: '2026-12-12', homeBy: 1560, home: { lat: 13, lng: 77.6 }, stops: [{ id: 'a', name: 'Dark hill', lat: 13.4, lng: 77.7, arrive: 1140, stay: 300 }] }, saved = { plan, day: '2026-12-12', run: { idx: 0, arrivedAt: 1140, skipped: [] } };
  const half = new Date('2026-12-13T00:30:00'); assert.equal(tripMinute('2026-12-12', half), 1470); assert.ok(tripAlive(saved, half)); assert.ok(tripAlive(saved, new Date('2026-12-13T09:00:00')));
  assert.ok(!tripAlive(saved, new Date('2026-12-13T12:00:00'))); assert.ok(!tripAlive(null)); assert.ok(!tripAlive({ day: '2026-12-12' }, half));
  const s = liveState(plan, saved.run, { lat: 13.4, lng: 77.7 }, tripMinute('2026-12-12', half)); assert.equal(s.phase, 'there'); assert.equal(Math.round(s.toLeave), -30); assert.ok(s.homeEta > 1470 + 60);   // home is an hour away, counted from now and not from when you should have left
  assert.equal(tripDay(plan, half), '2026-12-12'); assert.equal(tripDay(plan, new Date('2026-12-12T18:00:00')), '2026-12-12'); assert.equal(tripDay({ ...plan, homeBy: 1100 }, half), '2026-12-13');
});
test('24: the access tag survives merging, and walking in is what counts', () => {
  const osm = tags => toCandidate({ type: 'node', id: 1, lat: 13, lon: 77, tags: { name: 'Kudremukh Peak', natural: 'peak', ...tags } }), wd = { src: 'wikidata', srcId: 'Q1', name: 'Kudremukh Peak', lat: 13, lng: 77, types: [], wikidata: 'Q1', sitelinks: 9 };
  assert.equal(mergeCandidates([wd, osm({ access: 'permit' })])[0].access, 'permit'); assert.equal(mergeCandidates([wd, osm({ access: 'yes' })])[0].access, null);
  assert.equal(mergeCandidates([wd, osm({ access: 'no', foot: 'yes' })])[0].access, null); assert.equal(mergeCandidates([wd])[0].access, null);
});
test('14 and 25: which country a place is in', () => {
  for (const [n, la, lo, c] of [['Bengaluru', 12.97, 77.59, 'in'], ['Paris', 48.86, 2.35, 'fr'], ['Lahore', 31.55, 74.34, 'pk'], ['Kathmandu', 27.71, 85.32, 'np'], ['Leh', 34.16, 77.58, 'in'], ['Tawang', 27.59, 91.87, 'in'], ['Reykjavik', 64.15, -21.94, 'is'], ['Suva', -18.14, 178.44, 'fj'], ['Vatican', 41.903, 12.453, 'va'], ['Malé', 4.175, 73.51, 'mv'], ['open sea', 30, -40, null]]) assert.equal(where.countryAt(la, lo), c, n);
  assert.equal(where.stateAt(18.52, 73.86), 'mh'); assert.equal(where.stateAt(15.85, 74.5), 'ka'); assert.equal(where.stateAt(15.49, 73.83), null);
  const been = [{ lat: 12.97, lng: 77.59 }, { lat: 18.52, lng: 73.86 }, { lat: 48.86, lng: 2.35 }]; assert.deepEqual(countryProgress(been, 250, p => where.countryAt(p.lat, p.lng)), { n: 2, total: 250, pct: 1 });
  const ring = [[77.12, 12.34], [-0.01, -5.5], [179.99, 80]]; assert.deepEqual(decodeRing(encodeRing(ring)), ring.flat());
});
