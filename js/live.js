// Live trip mode: where you are against the plan. Pure; the screen feeds it positions.
import { haversineKm } from './engine/geo.js';

const ROAD = 1.3, FAST = 45, SLOW = 28;           // road km per straight km; typical km/h on long legs and local legs
const AT = 0.22;                                  // within this many km counts as having arrived
/** Minutes to drive `crowKm` of straight line, blending the current speed when the car is clearly moving. */
export function etaMins(crowKm, speedKmh = null) {
  const km = crowKm * ROAD, typical = km > 25 ? FAST : SLOW;
  const v = speedKmh != null && speedKmh >= 15 ? (typical + Math.min(speedKmh, 90)) / 2 : typical;
  return Math.max(1, Math.round(km / v * 60));
}
/** Minutes since midnight of the day the trip began, so half past midnight on a night-sky trip is 1470, not 30. */
export const tripMinute = (day, now = new Date()) => (now - new Date(`${day}T00:00:00`)) / 60000;
/** Whether a trip that was left open can still be resumed: all of its own day, and until 8 hours after it should have ended. */
export function tripAlive(saved, now = new Date()) {
  if (!saved?.day || !saved.plan?.stops?.length) return false;
  const m = tripMinute(saved.day, now);
  return m >= 0 && m <= Math.max(1440, (saved.plan.homeBy || 0) + 480);
}
/** The day a trip started now belongs to: yesterday's, when yesterday's plan is still running after midnight. */
export function tripDay(plan, now = new Date()) {
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const y = new Date(now); y.setDate(y.getDate() - 1);
  return plan.date === iso(y) && tripMinute(plan.date, now) <= (plan.homeBy || 0) ? plan.date : iso(now);
}

/**
 * plan: { stops: [{id,name,lat,lng,arrive,stay}], home: {lat,lng}, homeBy }   (minutes since midnight)
 * run:  { idx, arrivedAt (minutes) | null, skipped: [ids] }
 * pos:  { lat, lng, speed (m/s) | null } or null; now in minutes.
 */
export function liveState(plan, run, pos, now) {
  const skipped = new Set(run.skipped || []);
  const left = plan.stops.map((s, i) => ({ ...s, i })).filter(s => s.i >= run.idx && !skipped.has(s.id));
  const speedKmh = pos?.speed != null ? pos.speed * 3.6 : null;
  if (!left.length) {
    const d = pos ? haversineKm(pos, plan.home) : null;
    return { phase: d != null && d < AT ? 'home' : 'headhome', next: null, distKm: d, etaMin: d != null ? etaMins(d, speedKmh) : null, left, behind: 0, tip: '' };
  }
  const next = left[0];
  const distKm = pos ? haversineKm(pos, next) : null;
  const here = run.arrivedAt != null || (distKm != null && distKm < AT);
  const arrivedAt = run.arrivedAt ?? (here ? now : null);
  let phase, etaMin = null, behind = 0, leaveBy = null;
  if (here) {
    phase = 'there'; leaveBy = arrivedAt + next.stay;
    behind = Math.round(arrivedAt - next.arrive);
  } else {
    phase = pos ? 'driving' : 'waiting';
    etaMin = distKm != null ? etaMins(distKm, speedKmh) : null;
    behind = etaMin != null ? Math.round(now + etaMin - next.arrive) : 0;
  }
  // when would you get home if you do every remaining stop from now?
  let t = here ? Math.max(leaveBy, now) : now + (etaMin ?? 0) + next.stay, at = next;
  for (const s of left.slice(1)) { t += etaMins(haversineKm(at, s)) + s.stay; at = s; }
  const homeEta = Math.round(t + etaMins(haversineKm(at, plan.home)));
  const homeBehind = plan.homeBy != null ? homeEta - plan.homeBy : 0;
  let tip = '';
  if (homeBehind > 25 && left.length > (here ? 1 : 1)) {
    const last = left[left.length - 1];
    tip = `You would be home about ${homeBehind} min late. Skipping ${last.name} brings you back on time.`;
  } else if (behind > 20) tip = `${behind} min behind the plan. Shorten the time at ${next.name} to catch up.`;
  else if (behind < -25 && phase !== 'there') tip = `${-behind} min ahead of the plan, so there is time to linger.`;
  return { phase, next, distKm, etaMin, behind, leaveBy, arrivedAt, homeEta, homeBehind, left, tip, toLeave: phase === 'there' ? leaveBy - now : null };
}
