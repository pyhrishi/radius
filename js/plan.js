// Plan a day: a loop from where you are to one anchor place, one or two nearby stops, and home before dark.
import { haversineKm, bearingDeg } from './engine/geo.js';
import { estimateMins } from './engine/drive.js';

const STAY = { hills: 180, water: 120, history: 120, spiritual: 75, wildlife: 180, crafts: 90, farms: 120, 'night-sky': 150, adventure: 180, drives: 120 };
const localLeg = km => Math.max(10, Math.round((km * 1.3) / 35 * 60 / 5) * 5); // small roads between stops
const toMin = hhmm => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
export const clock = mins => { const m = ((Math.round(mins) % 1440) + 1440) % 1440; const h = Math.floor(m / 60); return `${(h % 12) || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; };

/**
 * @param origin {lat,lng,label}  anchor place  all places in the area  opt {sunrise:"06:24", sunset:"18:12", done:{}}
 * @returns {steps:[{t, kind, title, detail, place?}], stops:[places], leave, back}
 */
export function planDay(origin, anchor, places, opt = {}) {
  const sunrise = opt.sunrise ? toMin(opt.sunrise) : 375, sunset = opt.sunset ? toMin(opt.sunset) : 1110;
  const toAnchor = anchor.driveMins ?? estimateMins(haversineKm(origin, anchor));
  const sunriseSpot = anchor.primary === 'hills' && toAnchor <= 180;
  let arrive = anchor.primary === 'night-sky' ? sunset - 30 : sunriseSpot ? sunrise - 20 : Math.max(sunrise + 120, 540);
  let leave = arrive - toAnchor;
  if (leave < 240) { leave = 240; arrive = leave + toAnchor; } // never before 4 am

  // nearby stops: within 30 km of the anchor, not further from home than the anchor (+15 km), reasonably sure
  const homeBearing = bearingDeg(anchor, origin);
  const cand = places.filter(p => p.id !== anchor.id && !opt.done?.[p.id] && p.trust !== 'unconfirmed')
    .map(p => ({ p, d: haversineKm(anchor, p), fromHome: haversineKm(origin, p) }))
    .filter(x => (x.d <= 30 || (opt.prefer?.has(x.p.id) && x.d <= 40)) && x.fromHome <= haversineKm(origin, anchor) + 15)
    .map(x => {
      const off = Math.abs(((bearingDeg(anchor, x.p) - homeBearing + 540) % 360) - 180); // 0 = straight towards home
      return { ...x, score: (1 - Math.min(x.d, 30) / 30) * 0.4 + (1 - off / 180) * 0.35 + (1 - (x.p.fame ?? 0.5)) * 0.15 + (x.p.image ? 0.1 : 0) + (opt.prefer?.has(x.p.id) ? 1 : 0) };
    })
    .sort((a, b) => b.score - a.score);

  const steps = [{ t: leave, kind: 'leave', title: `Leave ${origin.label || 'your start point'}`, detail: `${fmt(toAnchor)} drive` }];
  let t = arrive;
  steps.push({ t, kind: 'stop', title: anchor.name, detail: sunriseSpot ? 'Arrive before sunrise' : anchor.primary === 'night-sky' ? 'Arrive before dark' : `About ${fmt(STAY[anchor.primary] || 120)} here`, place: anchor });
  t += STAY[anchor.primary] || 120;
  const stops = [anchor];
  let last = anchor, lunchDone = false;
  for (const c of cand) {
    if (stops.length >= 3) break;
    if (stops.some(s => haversineKm(s, c.p) < 2)) continue;
    const leg = localLeg(haversineKm(last, c.p)), stay = Math.min(STAY[c.p.primary] || 90, 90);
    const back = estimateMins(haversineKm(origin, c.p));
    if (!lunchDone && t + leg > 750) { steps.push({ t: Math.max(t, 750), kind: 'lunch', title: 'Lunch break', detail: `Near ${last.name}` }); t = Math.max(t, 750) + 60; lunchDone = true; }
    if (t + leg + stay + back > Math.max(sunset + 90, 1170)) continue; // keep the drive home mostly in daylight
    t += leg;
    steps.push({ t, kind: 'stop', title: c.p.name, detail: `${fmt(leg)} from ${last.name} · about ${fmt(stay)}`, place: c.p });
    t += stay; stops.push(c.p); last = c.p;
  }
  if (!lunchDone && anchor.primary !== 'night-sky' && t < 900) { steps.push({ t: Math.max(t, 750), kind: 'lunch', title: 'Lunch break', detail: `Near ${last.name}` }); t = Math.max(t, 750) + 60; }
  const home = estimateMins(haversineKm(origin, last));
  steps.push({ t, kind: 'leave', title: 'Head back', detail: `${fmt(home)} drive` });
  steps.push({ t: t + home, kind: 'home', title: 'Home', detail: t + home > sunset + 30 ? 'Last part after dark: drive carefully' : 'Back before dark' });
  return { steps, stops, leave, back: t + home };
}

const fmt = m => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);

export function mapsRoute(origin, stops) {
  const p = s => `${s.lat.toFixed(5)},${s.lng.toFixed(5)}`;
  return `https://www.google.com/maps/dir/?api=1&origin=${p(origin)}&destination=${p(origin)}&waypoints=${stops.map(p).join('%7C')}&travelmode=driving`;
}

export function planText(plan, dayLabel) {
  return [`Day out with Radius${dayLabel ? `, ${dayLabel}` : ''}:`, ...plan.steps.map(s => `${clock(s.t)}  ${s.title}${s.detail ? ` (${s.detail})` : ''}`)].join('\n');
}
