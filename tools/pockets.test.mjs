// Run: node tools/pockets.test.mjs
import assert from 'node:assert/strict';
import { buildIndex, potentialLine } from '../js/pockets.js';
import { nextStops } from '../js/plan.js';
import { offset, haversineKm } from '../js/engine/geo.js';

const home = { lat: 12.97, lng: 77.59 };
let n = 0;
const mk = (o, name, primary, extra = {}) => ({ id: 'p' + n++, name, primary, trust: 'verified', sitelinks: 10, ...o, ...extra });
// Two places 15 km from home in OPPOSITE directions: 30 km apart, so never one pocket.
const north = mk(offset(home, 15, 0), 'North Fort', 'history');
const south = mk(offset(home, 15, 180), 'South Falls', 'water');
// A real pocket 120 km east: four places within 6 km of each other, three kinds.
const hub = offset(home, 120, 90);
const pocket = [mk(hub, 'East Hill', 'hills', { sitelinks: 30 }), mk(offset(hub, 3, 10), 'East Temple', 'spiritual'), mk(offset(hub, 5, 200), 'East Lake', 'water'), mk(offset(hub, 6, 120), 'East Fort', 'history')];
const lonely = mk(offset(home, 250, 300), 'Lonely Peak', 'hills');
const places = [north, south, ...pocket, lonely];

const idx = buildIndex(places);
assert.equal(idx.pocketOf(north.id) === idx.pocketOf(south.id), false, 'opposite directions are not one pocket');
assert.equal(idx.pocketOf(pocket[0].id).count, 4, 'the east places form one pocket of four');
assert.equal(new Set(pocket.map(p => idx.pocketOf(p.id))).size, 1);
assert.equal(idx.pocketOf(lonely.id).count, 1);
assert.equal(idx.pockets[0].count, 4, 'the pocket with most good places ranks first');
assert.match(potentialLine(idx, pocket[0]), /3 more places within 12 km, 4 kinds/);
assert.match(potentialLine(idx, lonely), /Nothing else mapped/);
assert.equal(idx.density(pocket[0]), 3 / 8);

// Next stops are judged from the LAST stop, so they can lie away from home.
const next = nextStops(home, [pocket[0]], places, {});
assert.deepEqual(next.map(x => x.p.name).sort(), ['East Fort', 'East Lake', 'East Temple']);
assert.ok(next.every(x => x.d <= 40));
assert.ok(next.every(x => x.fromHome > 100), 'outward places are allowed, unlike the old pair-it-with');
// Already-chosen places are never suggested again, and neither are places already visited.
const chain = nextStops(home, [pocket[0], pocket[1]], places, { done: { [pocket[2].id]: true } });
assert.deepEqual(chain.map(x => x.p.name), ['East Fort']);
// Late in a long chain, the way home counts for more.
const west = mk(offset(hub, 8, 270), 'West Gate', 'crafts'), east = mk(offset(hub, 8, 90), 'Far East', 'farms');
const long = nextStops(home, [pocket[0], pocket[1], pocket[2], pocket[3]], [west, east], {});
assert.equal(long[0].p.name, 'West Gate');
assert.match(long[0].tag, /way home/);
console.log('pockets and next stops: ok');
