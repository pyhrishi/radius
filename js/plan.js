// The trip planner. A trip is an ordered list of stops, each with a time to spend there.
// Everything else (leave time, arrival times, lunch, drive home, warnings, what to carry) is worked out from that,
// so editing a stop just means changing the list and building the timeline again.
import { haversineKm, bearingDeg } from './engine/geo.js';
import { estimateMins } from './engine/drive.js';
import { notability } from './smart.js';

/** How long people usually spend, by kind of place (minutes). */
export const STAY = { hills: 180, water: 90, history: 90, spiritual: 60, wildlife: 150, crafts: 75, farms: 90, 'night-sky': 120, adventure: 180, drives: 60 };
export const STAY_STEPS = [30, 45, 60, 90, 120, 150, 180, 240];
const OUTDOOR = new Set(['hills', 'water', 'wildlife', 'adventure', 'farms', 'drives']);
const INDOOR_OK = new Set(['spiritual', 'history', 'crafts']);
export const stayFor = p => (p.primary === 'water' && /fall|cascade/i.test(p.name) ? 90 : STAY[p.primary] || 90);

/** A leg to or from home: the real road time already shown in the list when there is one, else the estimate. */
export const homeLeg = (km, p) => (p?.road && p.driveMins ? p.driveMins : estimateMins(km));
/** What OpenStreetMap says about being allowed in, when it is not simply open to everyone. */
export function accessNote(p) {
  const a = String(p?.access || '').toLowerCase();
  return a === 'permit' ? 'Permit needed' : a === 'customers' ? 'For customers or guests' : a === 'members' ? 'Members only' : /^(private|no|residents|military|restricted)$/.test(a) ? 'Access restricted' : null;
}
export const localLeg = km => Math.max(10, Math.round((km * 1.35) / 35 * 60 / 5) * 5); // small roads between stops
const toMin = hhmm => { if (!hhmm) return null; const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
export const clock = mins => { const m = ((Math.round(mins) % 1440) + 1440) % 1440; const h = Math.floor(m / 60); return `${(h % 12) || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; };
export const fmt = m => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);

/**
 * Places worth adding to a trip around `anchor`, best first, each with a short reason.
 * Good stops are close to the anchor, roughly on the way home, not done before, and fairly sure.
 */
export function suggestStops(origin, anchor, places, opt = {}) {
  const homeBearing = bearingDeg(anchor, origin), fromHomeA = haversineKm(origin, anchor);
  const taken = new Set(opt.exclude || []);
  return places.filter(p => p.id !== anchor.id && !taken.has(p.id) && !opt.done?.[p.id] && p.trust !== 'unconfirmed')
    .map(p => ({ p, d: haversineKm(anchor, p), fromHome: haversineKm(origin, p) }))
    .filter(x => x.d >= 1.5 && (x.d <= 35 || (opt.prefer?.has(x.p.id) && x.d <= 45)) && x.fromHome <= fromHomeA + 20)
    .map(x => {
      const off = Math.abs(((bearingDeg(anchor, x.p) - homeBearing + 540) % 360) - 180); // 0 = straight towards home
      const onWay = off < 60 && x.fromHome < fromHomeA;
      const varied = x.p.primary !== anchor.primary ? 0.1 : 0;
      const score = (1 - Math.min(x.d, 35) / 35) * 0.35 + (1 - off / 180) * 0.3 + (1 - (x.p.fame ?? 0.5)) * 0.1
        + (x.p.image ? 0.1 : 0) + (x.p.landmark ? 0.15 : 0) + varied + (opt.prefer?.has(x.p.id) ? 1 : 0);
      const mins = localLeg(x.d);
      const why = opt.prefer?.has(x.p.id) ? 'On your saved list'
        : `${fmt(mins)} from ${anchor.name}${onWay ? ', on the way home' : ''}`;
      return { ...x, score, mins, why };
    })
    .sort((a, b) => b.score - a.score);
}

/**
 * "Then where?": the best places to go after the last stop of a trip, nearest first, judged from THAT stop (not from home).
 * Each gets a plain tag: right beside it, keeps heading outward, on the way home, or sideways. As a trip gets longer
 * the way home counts for more, so a long chain bends back instead of wandering off.
 * opt: { exclude:[ids], done:{}, prefer:Set, density:(place)=>0..1, maxKm }
 */
export function nextStops(origin, chain, places, opt = {}) {
  const last = chain[chain.length - 1], prev = chain[chain.length - 2] || origin;
  if (!last) return [];
  const heading = bearingDeg(prev, last), homeB = bearingDeg(last, origin), fromHomeLast = haversineKm(origin, last);
  const taken = new Set([...chain.map(c => c.id), ...(opt.exclude || [])]), kinds = new Set(chain.map(c => c.primary));
  const maxKm = opt.maxKm ?? 40, diff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  return places.filter(p => !taken.has(p.id) && !opt.done?.[p.id] && p.trust !== 'unconfirmed' && Number.isFinite(p.lat))
    .map(p => ({ p, d: haversineKm(last, p), fromHome: haversineKm(origin, p) }))
    .filter(x => x.d >= 1 && (x.d <= maxKm || (opt.prefer?.has(x.p.id) && x.d <= maxKm + 15)))
    .map(x => {
      const dir = bearingDeg(last, x.p), rel = diff(dir, heading), toHome = diff(dir, homeB);
      const outward = rel <= 60 && x.fromHome > fromHomeLast, homeward = toHome <= 60 && x.fromHome < fromHomeLast;
      const tag = x.d <= 5 ? 'right beside it' : homeward ? 'on the way home' : outward ? 'keeps heading out' : 'a short detour';
      const long = Math.min(1, chain.length / 4);
      const score = (1 - Math.min(x.d, maxKm) / maxKm) * 0.4 + notability(x.p) * 0.25 + (x.p.landmark ? 0.15 : 0) + (x.p.image ? 0.05 : 0)
        + (kinds.has(x.p.primary) ? 0 : 0.1) + (opt.density ? opt.density(x.p) * 0.2 : 0)
        + (homeward ? 0.15 * long : 0) + (outward ? 0.1 * (1 - long) : 0) + (opt.prefer?.has(x.p.id) ? 1 : 0);
      const mins = localLeg(x.d);
      return { ...x, score, mins, tag, why: `${fmt(mins)} from ${last.name}, ${tag}` };
    })
    .sort((a, b) => b.score - a.score);
}

/** A first draft: the anchor plus up to two good stops that fit in daylight. */
export function draftTrip(origin, anchor, places, opt = {}) {
  const stops = [{ id: anchor.id, stay: stayFor(anchor) }];
  const there = anchor.driveMins ?? estimateMins(haversineKm(origin, anchor));
  const room = Math.max(0, 13 * 60 - there * 2 - stayFor(anchor) - 60); // a 13-hour day minus driving, the anchor and lunch
  let used = 0;
  for (const c of suggestStops(origin, anchor, places, opt)) {
    if (stops.length >= 3) break;
    const stay = Math.min(stayFor(c.p), 90);
    if (used + c.mins + stay > room) continue;
    if (stops.some(s => s.id === c.p.id) || (opt.near && stops.some(s => haversineKm(opt.near(s.id), c.p) < 2))) continue;
    stops.push({ id: c.p.id, stay }); used += c.mins + stay;
  }
  return stops;
}

/** When to arrive at the first stop. */
function firstArrival(p, sunrise, sunset, start, leg) {
  if (start === 'relaxed') return Math.max(8 * 60, 7 * 60 + leg) ; // leave around 7, or 8 am arrival when close
  if (p.primary === 'night-sky') return sunset - 45;
  if (p.primary === 'hills' && leg <= 180) return sunrise - 25;       // be on top for sunrise
  if (p.primary === 'wildlife') return sunrise + 15;                  // animals move early
  if (p.primary === 'water') return sunrise + 120;
  return Math.max(sunrise + 150, 9 * 60);                             // before the heat
}

/**
 * Build the timeline.
 * @param origin {lat,lng,label}
 * @param stops [{place, stay}] in visiting order
 * @param opt {sunrise:"06:24", sunset:"18:12", start:'early'|'relaxed', legs:[{mins,km}] | null (road route: start→1→…→start)}
 */
export function timeline(origin, stops, opt = {}) {
  const sunrise = toMin(opt.sunrise) ?? 375, sunset = toMin(opt.sunset) ?? 1110;
  const n = stops.length;
  const est = i => { // leg i: 0 = start→stop0, n = last stop→start
    const a = i === 0 ? origin : stops[i - 1].place, b = i === n ? origin : stops[i].place;
    const km = haversineKm(a, b);
    return i === 0 || i === n ? { mins: homeLeg(km, i === 0 ? b : a), km: Math.round(km * 1.3), est: true } : { mins: localLeg(km), km: Math.round(km * 1.35), est: true };
  };
  const legs = Array.from({ length: n + 1 }, (_, i) => (opt.legs?.[i] ? { ...opt.legs[i], est: false } : est(i)));
  const warnings = [];

  let arrive = Math.round(firstArrival(stops[0].place, sunrise, sunset, opt.start, legs[0].mins) / 5) * 5;   // nobody sets an alarm for 4:59
  let leave = arrive - legs[0].mins;
  if (leave < 4 * 60) { leave = 4 * 60; arrive = leave + legs[0].mins; }
  const steps = [{ t: leave, kind: 'leave', title: `Leave ${origin.label || 'your start point'}`, detail: `${fmt(legs[0].mins)} drive${legs[0].km ? `, ${legs[0].km} km` : ''}`, leg: legs[0] }];
  let t = arrive, lunched = false;
  const lunch = (near, at) => { steps.push({ t: at, kind: 'lunch', title: 'Lunch', detail: `Near ${near.name}`, near }); lunched = true; return at + 60; };

  stops.forEach((s, i) => {
    if (i > 0) {
      if (!lunched && t >= 12 * 60 + 15 && t <= 15 * 60) t = lunch(stops[i - 1].place, t);
      steps.push({ t, kind: 'drive', title: `${fmt(legs[i].mins)} drive`, detail: legs[i].km ? `${legs[i].km} km` : '', leg: legs[i] });
      t += legs[i].mins;
    }
    const p = s.place, acc = accessNote(p);
    if (acc) warnings.push(acc === 'Permit needed' ? `${p.name} needs a permit. Arrange it before you go.` : `${p.name}: ${acc.toLowerCase()} on OpenStreetMap. Check before you go.`);
    const note = i === 0 && opt.start !== 'relaxed' && p.primary === 'hills' && Math.abs(t - (sunrise - 25)) < 5 ? `Sunrise at ${clock(sunrise)}: be on top before it`
      : p.primary === 'night-sky' && t >= sunset - 60 ? `Sunset at ${clock(sunset)}, stars after`
      : '';
    steps.push({ t, kind: 'stop', title: p.name, detail: note, place: p, stay: s.stay, index: i });
    if (OUTDOOR.has(p.primary) && t + s.stay > 11 * 60 + 30 && t < 15 * 60 && p.primary === 'hills') warnings.push(`${p.name} in the midday heat: rock gets very hot after 11. Go earlier or swap the order.`);
    if (OUTDOOR.has(p.primary) && t > sunset - 30 && p.primary !== 'night-sky') warnings.push(`You reach ${p.name} close to dark (sunset ${clock(sunset)}). Drop a stop or start earlier.`);
    t += s.stay;
  });
  if (!lunched && t >= 12 * 60 && t <= 15 * 60 + 30 && stops[n - 1].place.primary !== 'night-sky') t = lunch(stops[n - 1].place, t);
  steps.push({ t, kind: 'leave', title: 'Head back', detail: `${fmt(legs[n].mins)} drive${legs[n].km ? `, ${legs[n].km} km` : ''}`, leg: legs[n] });
  const back = t + legs[n].mins;
  steps.push({ t: back, kind: 'home', title: 'Home', detail: back > sunset + 20 ? `${fmt(Math.min(legs[n].mins, back - sunset))} of the drive after dark` : 'Back before dark' });

  const driveMins = legs.reduce((a, l) => a + l.mins, 0), km = legs.reduce((a, l) => a + (l.km || 0), 0);
  if (leave < 4 * 60 + 30) warnings.unshift(`Leaves at ${clock(leave)}. Choose Relaxed start for a later departure.`);
  if (driveMins > 8 * 60) warnings.push(`${fmt(driveMins)} of driving in one day. This works better with a night near ${stops[0].place.name}.`);
  if (back > sunset + 90 && stops[n - 1].place.primary !== 'night-sky') warnings.push(`Back at ${clock(back)}, well after dark. Drop a stop or start earlier.`);
  return { steps, leave, back, driveMins, km, sunrise, sunset, legs, estimated: legs.some(l => l.est), warnings };
}

/** Outdoor stops that meet likely rain, and an indoor or sheltered swap for each (temple, fort, museum, crafts). */
export function rainPlan(tl, places, rainAt) {
  const swaps = [];
  for (const s of tl.steps.filter(x => x.kind === 'stop')) {
    if (!OUTDOOR.has(s.place.primary)) continue;
    const rp = rainAt(s.place, s.t, s.t + s.stay);
    if (rp == null || rp < 50) continue;
    const alt = places.filter(p => INDOOR_OK.has(p.primary) && p.trust !== 'unconfirmed' && !tl.steps.some(x => x.place?.id === p.id))
      .map(p => ({ p, d: haversineKm(s.place, p) })).filter(x => x.d < 25).sort((a, b) => (a.d - b.d) - ((b.p.fame ?? 0) - (a.p.fame ?? 0)) * 10)[0];
    swaps.push({ index: s.index, place: s.place, rain: rp, alt: alt?.p || null, d: alt ? Math.round(alt.d) : null });
  }
  return swaps;
}

/** What to carry, from the stops, the hours and the weather. */
export function carryList(tl, hours) {
  const kinds = new Set(tl.steps.filter(s => s.place).map(s => s.place.primary));
  const rain = hours?.some(h => h.rp >= 40), hot = hours?.some(h => h.t >= 32), cold = hours?.some(h => h.t <= 16);
  const out = ['Water, 2 litres each', 'Cash for entry, parking and small eateries'];
  if (tl.leave < tl.sunrise || tl.back > tl.sunset) out.push('A torch or headlamp');
  if (kinds.has('hills') || kinds.has('adventure')) out.push('Shoes with grip, a cap and sunscreen');
  if (kinds.has('hills') && tl.leave < tl.sunrise) out.push('A warm layer: summits are cold and windy at dawn');
  if (kinds.has('spiritual')) out.push('Clothes that cover shoulders and knees; you will leave shoes outside');
  if (kinds.has('wildlife')) out.push('Binoculars, muted colours, and quiet');
  if (kinds.has('water')) out.push(rain ? 'Stay out of the water and away from wet rock: currents rise fast after rain' : 'A change of clothes if you plan to get wet');
  if (rain) out.push('A rain jacket and a plastic cover for your phone');
  if (hot) out.push('Electrolytes or nimbu pani: it gets hot');
  if (cold) out.push('A jacket for the evening');
  return out;
}

export function mapsRoute(origin, stops) {
  const p = s => `${s.lat.toFixed(5)},${s.lng.toFixed(5)}`;
  return `https://www.google.com/maps/dir/?api=1&origin=${p(origin)}&destination=${p(origin)}&waypoints=${stops.map(p).join('%7C')}&travelmode=driving`;
}

export function planText(tl, dayLabel) {
  return [`Day out with Radius${dayLabel ? `, ${dayLabel}` : ''}:`,
    ...tl.steps.filter(s => s.kind !== 'drive').map(s => `${clock(s.t)}  ${s.title}${s.stay ? ` (${fmt(s.stay)})` : s.detail ? ` (${s.detail})` : ''}`),
    `Driving: ${fmt(tl.driveMins)}${tl.km ? `, about ${tl.km} km` : ''}`].join('\n');
}

/** Old one-call planner, kept for callers that just want a plan: draft + timeline. */
export function planDay(origin, anchor, places, opt = {}) {
  const byId = id => places.find(p => p.id === id) || anchor;
  const stops = draftTrip(origin, anchor, places, { ...opt, near: byId }).map(s => ({ place: byId(s.id), stay: s.stay }));
  const tl = timeline(origin, stops, opt);
  return { ...tl, stops: stops.map(s => s.place) };
}

/** The best part of the day for a kind of place, in plain words. */
export function bestHour(p) {
  return {
    hills: 'Sunrise: start the climb in the dark, be on top by dawn',
    wildlife: '6 to 9 am, or the last two hours before dark',
    water: p.primary === 'water' && /fall|cascade/i.test(p.name) ? 'Late morning, when the sun lights the falls' : 'Early morning or sunset, when the water is calm',
    spiritual: 'Early morning puja, or evening aarti',
    history: 'Before 11, ahead of the heat and the crowds',
    'night-sky': 'After dark, on a night near the new moon',
    adventure: 'Morning, when it is cool and operators are fresh',
    farms: 'Morning, when work is going on',
    crafts: 'Weekday mornings, when workshops are busy',
    drives: 'Early, before traffic',
  }[p.primary] || 'Morning';
}
