import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openNow, parseHours } from '../js/hours.js';
import { tableUrl, refineDriveTimes } from '../js/roads.js';
import { qualityScore, seasonNotes, moodsOf, crowdLevel, todayPicks, isNonOutingName } from '../js/quality.js';

const at = (y, m, d, h, mi = 0) => new Date(y, m - 1, d, h, mi);   // 2026-12-07 is a Monday

test('opening hours: the common shapes', () => {
  assert.equal(openNow('24/7', at(2026, 12, 7, 3)).open, true);
  assert.deepEqual(openNow('Mo-Su 09:00-18:00', at(2026, 12, 7, 10)), { open: true, label: 'Open until 6 pm' });
  assert.equal(openNow('Mo-Su 09:00-18:00', at(2026, 12, 7, 19)).open, false);
  assert.equal(openNow('Mo-Su 09:00-18:00', at(2026, 12, 7, 7)).label, 'Closed now, opens 9 am');
  assert.equal(openNow('Mo-Fr 09:00-17:00; Sa,Su off', at(2026, 12, 6, 12)).open, false);   // Sunday
  assert.equal(openNow('Mo-Fr 09:00-12:00,14:00-18:00', at(2026, 12, 7, 13)).label, 'Closed now, opens 2 pm');
  assert.equal(openNow('Mo-Su 09:00-18:00; Tu off', at(2026, 12, 8, 12)).open, false);       // a later rule wins
  assert.equal(openNow('Fr 22:00-02:00', at(2026, 12, 12, 1)).open, true);                    // Friday night, seen on Saturday 1 am
});

test('opening hours: anything not understood is unknown, never wrong', () => {
  for (const t of ['sunrise-sunset', 'Mo-Fr 09:00-17:00 open "by appointment"', 'Jun-Aug 10:00-20:00', 'week 1-5 Mo 10:00-12:00', 'PH 10:00-12:00', '', null]) assert.equal(openNow(t, at(2026, 12, 7, 10)).open, null, String(t));
  assert.equal(parseHours('Mo-Su 09:00-18:00; PH off').length, 1);
});

test('roads: one table call, times with traffic rounded to 5 minutes, failures change nothing', async () => {
  const origin = { lat: 12.97, lng: 77.59 }, ps = [{ id: 'a', lat: 13, lng: 77.6, driveMins: 20 }, { id: 'b', lat: 13.1, lng: 77.7, driveMins: 40 }];
  assert.match(tableUrl(origin, ps), /77\.59000,12\.97000;77\.60000,13\.00000;77\.70000,13\.10000\?sources=0&annotations=duration/);
  const n = await refineDriveTimes(origin, ps, { fetchImpl: async () => ({ ok: true, json: async () => ({ code: 'Ok', durations: [[0, 1520, null]] }) }) });
  assert.equal(n, 1); assert.equal(ps[0].driveMins, 35); assert.equal(ps[0].road, true); assert.equal(ps[1].driveMins, 40);
  const bad = [{ id: 'c', lat: 1, lng: 1, driveMins: 10 }];
  assert.equal(await refineDriveTimes(origin, bad, { fetchImpl: async () => { throw new Error('offline'); } }), 0);
  assert.equal(await refineDriveTimes(origin, bad, { fetchImpl: async () => ({ ok: false }) }), 0); assert.equal(bad[0].driveMins, 10);
});

test('quality score: agreement and fame raise it, a closed flag and a report lower it', () => {
  const strong = qualityScore({ sources: ['osm', 'wikidata'], sitelinks: 40, image: 'x', enwiki: 'X', wikidata: 'Q1', openingHours: 'Mo-Su 9:00-18:00' });
  const weak = qualityScore({ sources: ['osm'], sitelinks: 0 });
  assert.ok(strong.score >= 90 && strong.level === 'high'); assert.ok(weak.score < 20 && weak.level === 'low');
  assert.ok(qualityScore({ sources: ['osm', 'wikidata'], sitelinks: 40, status: 'CLOSED_PERMANENTLY' }).score < strong.score - 30);
  assert.ok(strong.why.length >= 5 && strong.why[0][0] >= strong.why.at(-1)[0]);
});

test('season notes: heavy rain, heat and cold for outdoor places only', () => {
  const clim = { rain: [0, 0, 0, 0, 0, 0, 400, 300, 0, 0, 0, 0], tmax: [20, 20, 38, 20, 20, 20, 20, 20, 20, 20, 20, 5] };
  assert.equal(seasonNotes({ primary: 'water' }, clim, 6).length, 1);
  assert.match(seasonNotes({ primary: 'hills' }, clim, 2)[0], /hot/i);
  assert.match(seasonNotes({ primary: 'hills' }, clim, 11)[0], /cold/i);
  assert.deepEqual(seasonNotes({ primary: 'food' }, clim, 6), []); assert.deepEqual(seasonNotes({ primary: 'water' }, null, 6), []);
});

test('moods, crowds and non-outing names', () => {
  assert.ok(moodsOf({ name: 'Nandi Hills', primary: 'hills', desc: 'sunrise viewpoint', image: 'x', types: [] }).includes('photo'));
  assert.ok(moodsOf({ name: 'Quiet Falls', primary: 'water', gemLabel: 'hidden', types: [] }).includes('quiet'));
  const famous = { sitelinks: 50, primary: 'history' }, small = { sitelinks: 2, primary: 'hills' };
  assert.equal(crowdLevel(famous, at(2026, 12, 6, 12)).level, 'busy');
  assert.equal(crowdLevel(small, at(2026, 12, 7, 6)).level, 'quiet');
  assert.ok(isNonOutingName('HDFC Bank ATM') && isNonOutingName('Sunrise Apartments') && !isNonOutingName('Hogenakkal Falls'));
});

test('today: only what can be seen and got back from in the daylight that is left', () => {
  const P = (id, mins, o = {}) => ({ id, name: id, primary: 'hills', lat: 12 + mins / 100, lng: 77, driveMins: mins, trust: 'verified', sitelinks: 10, ...o });
  const ps = [P('near', 30), P('mid', 90), P('far', 200), P('rainy', 20, { verdict: { ok: false } }), P('shut', 25, { openNow: { open: false } })];
  const r = todayPicks(ps, { daylightMins: 330 });
  assert.equal(r.reachMins, 120); assert.deepEqual(r.picks.map(p => p.id).sort(), ['mid', 'near']);
  assert.equal(todayPicks(ps, { daylightMins: 100 }).picks.length, 0);
  assert.ok(todayPicks(ps, {}).reachMins === 150);
});

import { categorise } from '../js/engine/score.js';
test('theme parks are Adventure, not Farms, gardens & villages', () => {
  assert.equal(categorise({ name: 'Disneyland Paris', desc: 'resort with Disney Village and a market', types: [], queries: [] }).primary, 'adventure');
  assert.equal(categorise({ name: 'Parc Astérix', desc: 'theme park', types: [] }).primary, 'adventure');
  assert.notEqual(categorise({ name: 'Jardin des Plantes', desc: 'botanical garden', types: [] }).primary, 'adventure');
});
