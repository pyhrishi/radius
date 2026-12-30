// Markup for Go now, the weekend planner, saved-place alerts and the seasonal calendar. Pure strings; `e` carries the app's helpers.
import { FREE } from './ideas.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const ico = (d, s = 18) => `<svg class="ix-i" viewBox="0 0 24 24" width="${s}" height="${s}" aria-hidden="true">${d}</svg>`;
const ICON = {
  bolt: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>', cal: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M8 3v4M16 3v4M4 10h16"/>',
  bell: '<path d="M6 16V11a6 6 0 0112 0v5l1.5 2h-15zM10 21h4"/>', leaf: '<path d="M5 19C5 10 10 5 20 4c0 10-5 15-14 15zM5 19l8-8"/>',
  pin: '<path d="M12 21s-6-5.5-6-10.5a6 6 0 1112 0C18 15.5 12 21 12 21z"/><circle cx="12" cy="10" r="2.2"/>', go: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>',
};
export const ixIcon = (n, s) => ico(ICON[n] || '', s);

/** The "Go now" button on Discover. */
export function goNowBar(where = '', quiet = false) {
  return `<button class="ix-go${quiet ? ' alt' : ''}" data-gonow="1" aria-label="Go now: what to do with the next few free hours">
    <span class="ix-go-i">${ico(ICON.bolt, 22)}</span>
    <span class="ix-go-t"><b>Free for a few hours?</b><small>Go now: what is worth leaving for${where ? ` around ${where}` : ''}, this minute</small></span>${ico(ICON.go, 20)}</button>`;
}

const dirsUrl = p => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;

/** The Go now sheet. res comes from goNow(); hours is the chosen window. */
export function goNowSheet(res, hours, e, { nowLabel = '' } = {}) {
  const chips = FREE.map(f => `<button class="chip" data-gohours="${f.h}" aria-pressed="${f.h === hours}">${e.esc(f.label)}</button>`).join('');
  const body = res.none
    ? `<div class="ix-none">${ico(ICON.sun, 28)}<h3>Nothing fits that window right now</h3><p class="muted small">With ${e.esc(FREE.find(f => f.h === hours)?.label.toLowerCase() || 'that long')}, nothing open and reachable is worth the drive in this light and weather. Try a longer window, or plan tomorrow.</p></div>`
    : res.picks.map((c, i) => goCard(c, i, e)).join('');
  return `<div class="pad"><h2 class="sheet-title" id="gn-t">Go now</h2>
    <p class="sec-note">${e.esc(nowLabel)}Three places you can reach, enjoy and get back from in your window, open and in daylight.</p>
    <div class="scroller ix-chips" role="group" aria-label="How long are you free">${chips}</div>
    <div id="gn-out" class="ix-list">${body}</div></div>`;
}
function goCard(c, i, e) {
  const p = c.p, ph = e.photo(p, 360);
  return `<article class="ix-card${i === 0 ? ' top' : ''}">
    <button class="ix-card-open" data-open="${e.esc(p.id)}" aria-label="Open ${e.esc(p.name)}">
      <span class="ix-th">${e.media(p, ph, 160)}</span>
      <span class="ix-tx"><small>${i === 0 ? 'Best right now' : e.esc(e.CAT_NAME[p.primary] || '')}</small><b>${e.esc(p.name)}</b>
        <span class="ix-chain"><i><em>Leave</em>${e.clock(c.leave)}</i><u></u><i><em>There</em>${e.clock(c.arrive)}</i><u></u><i><em>Back</em>${e.clock(c.back)}</i></span></span></button>
    <ul class="ix-why">${c.reasons.map(r => `<li>${e.esc(r)}</li>`).join('')}${c.warns.map(r => `<li class="w">${e.esc(r)}</li>`).join('')}</ul>
    <div class="ix-act"><a class="btn" href="${dirsUrl(p)}" target="_blank" rel="noopener">${ico(ICON.go, 18)}Directions</a>
      <button class="btn quiet" data-open="${e.esc(p.id)}">${e.fmt(c.stay)} there</button></div></article>`;
}

/** A compact card on Discover for the weekend. days: [{label, w, v, mode}] */
export function weekendCard(days, e) {
  if (!days.length) return '';
  return `<button class="ix-wk" data-weekend="1" aria-label="Plan my weekend">
    <span class="ix-wk-h">${ico(ICON.cal, 20)}<span><b>Plan my weekend</b><small>${e.esc(days.length > 1 ? 'Both days, matched to the forecast' : 'Today, matched to the forecast')}</small></span>${ico(ICON.go, 18)}</span>
    <span class="ix-wk-d">${days.map(d => `<span class="ix-wk-day ${d.mode}"><b>${e.esc(d.label)}</b>${d.w ? `${e.wxIcon(d.w.code)}<em>${d.w.tmax}°</em>` : ''}<small>${d.mode === 'indoor' ? 'Indoor-friendly' : d.mode === 'outdoor' ? 'Best for outdoors' : 'Easy day'}</small></span>`).join('')}</span></button>`;
}

/** The weekend sheet, one block per day. */
export function weekendSheet(plan, e) {
  return `<div class="pad"><h2 class="sheet-title" id="wk-t">Your weekend</h2>
    <p class="sec-note">Each day is planned for its forecast. Rain moves the outdoor plan to the dry day, and no place appears twice.</p>
    <div class="ix-list">${plan.map((d, i) => weekendDay(d, i, e)).join('')}</div></div>`;
}
function weekendDay(d, i, e) {
  const t = d.trip, mode = { indoor: 'Indoor-friendly day', outdoor: 'Best day for outdoors', easy: 'An easy day' }[d.mode];
  if (!d.ready) return `<article class="ix-day"><header><b>${e.esc(d.long || d.label)}</b></header><div class="ix-skel"><span class="skel skel-line w70"></span><span class="skel skel-line w40"></span></div></article>`;
  if (!t) return `<article class="ix-day"><header><b>${e.esc(d.long || d.label)}</b><span>${e.esc(mode)}</span></header><p class="muted small">Nothing fits this day from here. Try another start point.</p></article>`;
  const stops = t.days.flatMap(x => x.stops);
  return `<article class="ix-day ${d.mode}">
    <header><span><b>${e.esc(d.long || d.label)}</b>${d.w ? `<em>${e.wxIcon(d.w.code)}${d.w.tmax}°, ${e.esc(d.word || '')}</em>` : ''}</span><span class="ix-mode">${e.esc(mode)}</span></header>
    <h3>${e.esc(t.name)}</h3><p class="muted small">${e.esc(t.why)}</p>
    <ol class="ix-stops">${stops.map(s => `<li><button data-open="${e.esc(s.place.id)}"><span class="ix-dot" style="background:var(--c-${s.place.primary}, var(--amber))"></span><b>${e.esc(s.place.name)}</b><small>${e.fmt(s.stay)}</small></button></li>`).join('')}</ol>
    <div class="ix-foot"><span class="muted small">${e.fmt(t.total)} door to door, ${e.fmt(t.drive)} driving</span>
      <button class="btn" data-wkopen="${i}">Open this plan</button></div></article>`;
}

/** Good news about saved places. max = how many to show. */
export function alertsCard(alerts, e, max = 2) {
  if (!alerts.length) return '';
  return `<section class="ix-alerts" aria-label="Good news about your saved places"><h2 class="sec">${ico(ICON.bell, 20)}Good news for your saved places</h2>
    <ul>${alerts.slice(0, max).map(a => `<li><button data-open="${e.esc(a.p.id)}"><span class="ix-th s">${e.media(a.p, e.photo(a.p, 160), 80)}</span>
      <span class="ix-tx"><b>${e.esc(a.text)}</b><small>${a.best.quiet ? 'Quiet, ' : ''}${a.best.w ? `${a.best.w.tmax}°, ` : ''}${e.fmtMins(a.p.driveMins ?? 0)} away${a.rare ? ', a rare window' : ''}</small></span>${ico(ICON.go, 18)}</button></li>`).join('')}</ul></section>`;
}

/** What peaks when: twelve month pills and a shelf for the chosen month. */
export function seasonSection(cal, sel, e) {
  const m = cal.months[sel], now = cal.now;
  const topName = m.top ? e.NOUN[m.top] : '';
  return `<section class="col ix-season" id="ix-season" aria-labelledby="ix-s-h">
    <div class="rowhead"><div><h2 class="sec" id="ix-s-h">${ico(ICON.leaf, 20)}What peaks when</h2>
      <p class="sec-note">${m.peaks ? `${m.peaks} places peak in ${FULL[sel]}${topName ? `, mostly ${e.esc(topName)}` : ''}.` : `Nothing here is at its peak in ${FULL[sel]}; the shelf shows what is still good.`}</p></div></div>
    <div class="ix-months" role="group" aria-label="Month">${cal.months.map(x => `<button data-smonth="${x.m}" aria-pressed="${x.m === sel}" class="${x.m === now ? 'now' : ''}" style="--h:${Math.min(100, Math.round(x.peaks / Math.max(1, ...cal.months.map(y => y.peaks)) * 100))}%"><i></i><span>${MONTHS[x.m]}</span></button>`).join('')}</div>
    <div class="shelf">${m.items.map(p => e.card(p)).join('')}</div></section>`;
}

/* ---------- offline packs ---------- */
/** The row in a place or trip sheet. st: { state: 'none'|'busy'|'saved', est, done, total, at } */
export function offlineRow(st, e, scope = 'place') {
  const icon = '<path d="M12 3v12M7 10l5 5 5-5M5 20h14"/>';
  if (st.state === 'busy') return `<div class="ix-off busy" role="status"><span class="ix-off-i">${ico(icon, 20)}</span><span class="ix-off-t"><b>Saving for offline</b><small>${st.done} of ${st.total} pieces of map</small></span><i class="ix-off-bar"><u style="width:${Math.round(st.done / Math.max(1, st.total) * 100)}%"></u></i></div>`;
  if (st.state === 'saved') return `<div class="ix-off saved"><span class="ix-off-i">${ico('<path d="M5 12l5 5 9-10"/>', 20)}</span><span class="ix-off-t"><b>Available offline</b><small>Map and photo kept on this device, ${e.esc(st.size)}</small></span><button class="chip small" data-offdel="${e.esc(st.id)}">Remove</button></div>`;
  if (st.state === 'old') return `<button class="ix-off" data-offsave="${scope}"><span class="ix-off-i">${ico(icon, 20)}</span><span class="ix-off-t"><b>Save again for offline</b><small>The offline map has changed. The one you have works until then. About ${e.esc(st.size)}</small></span></button>`;
  return `<button class="ix-off" data-offsave="${scope}"><span class="ix-off-i">${ico(icon, 20)}</span><span class="ix-off-t"><b>Save for offline</b><small>Map and photo for patchy signal, about ${e.esc(st.size)}</small></span></button>`;
}
export function offlineSettings(packs, e, old = [], busy = null) {
  const row = (p, small, extra = '') => `<li><span><b>${e.esc(p.name)}</b><small>${small}</small></span><span class="ix-pack-b">${extra}<button class="chip small" data-offdel="${e.esc(p.id)}" aria-label="Remove ${e.esc(p.name)} from offline">Remove</button></span></li>`;
  if (!packs.length && !old.length) return `<div class="block"><h3>Offline maps</h3><p class="muted small">Save a place or a trip for offline from its page. Its map and photo stay on this device for drives without a signal.</p></div>`;
  return `<div class="block" id="ix-offline"><h3>Offline maps</h3><p class="muted small">Kept on this device only.</p><ul class="ix-packs">${packs.map(p => row(p, `${p.kind === 'trip' ? 'Trip' : 'Place'}, ${e.esc(e.fmtBytes(p.bytes))}`)).join('')}${old.map(p => row(p, busy?.id === p.id ? `Saving, ${busy.done} of ${busy.total}` : 'Older map. Save it again to get the new one', `<button class="chip small" data-offagain="${e.esc(p.id)}"${busy ? ' disabled' : ''}>Save again</button>`)).join('')}</ul></div>`;
}

/* ---------- live trip ---------- */
const m2 = m => (m >= 0 ? `${m}` : `${-m}`);
export function liveScreen(ls, plan, run, e) {
  const total = plan.stops.length, sk = new Set(run.skipped || []);
  const dots = plan.stops.map((s, i) => `<i class="${sk.has(s.id) ? 'skip' : i < run.idx ? 'done' : i === run.idx ? 'now' : ''}" title="${e.esc(s.name)}"></i>`).join('');
  const head = `<header class="lv-h"><div><small>Live trip</small><b>${Math.min(run.idx + 1, total)} of ${total} stops</b></div><button class="chip small" data-live="end">End trip</button></header><div class="lv-dots" aria-hidden="true">${dots}</div>`;
  let main = '';
  const pill = b => (Math.abs(b) <= 5 ? '<span class="lv-pill ok">On time</span>' : b > 0 ? `<span class="lv-pill late">${b} min behind</span>` : `<span class="lv-pill early">${m2(b)} min ahead</span>`);
  if (ls.phase === 'headhome' || ls.phase === 'home') {
    main = `<div class="lv-card"><small>${ls.phase === 'home' ? 'You are home' : 'All stops done'}</small><h2>${ls.phase === 'home' ? 'Welcome back' : 'Head home'}</h2>
      ${ls.distKm != null && ls.phase !== 'home' ? `<p class="lv-big">${Math.round(ls.distKm * 1.3)} km<span>${e.fmt(ls.etaMin)}</span></p>` : ''}</div>`;
  } else if (ls.phase === 'there') {
    const stayLeft = ls.toLeave;
    main = `<div class="lv-card there"><small>You are at</small><h2>${e.esc(ls.next.name)}</h2>
      <p class="lv-big">${stayLeft > 0 ? `${e.fmt(stayLeft)}<span>left, leave by ${e.clock(ls.leaveBy)}</span>` : `Time to go<span>planned leave was ${e.clock(ls.leaveBy)}</span>`}</p>${pill(ls.behind)}</div>`;
  } else {
    main = `<div class="lv-card"><small>Next stop</small><h2>${e.esc(ls.next.name)}</h2>
      ${ls.distKm != null ? `<p class="lv-big">${Math.round(ls.distKm * 1.3 * 10) / 10} km<span>${e.fmt(ls.etaMin)} at this pace</span></p>` : '<p class="lv-big">Finding you<span>allow location to see the distance</span></p>'}
      <p class="muted small">Planned arrival ${e.clock(ls.next.arrive)}</p>${ls.distKm != null ? pill(ls.behind) : ''}</div>`;
  }
  const off = plan.date && e.today && plan.date !== e.today ? `<p class="lv-tip">${ico('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', 18)}This plan is for ${e.esc(e.dayName(plan.date))}, so the timings will look off today.</p>` : '';
  const tip = off || (ls.tip ? `<p class="lv-tip">${ico('<path d="M12 8v5M12 16.5v.5"/><circle cx="12" cy="12" r="9"/>', 18)}${e.esc(ls.tip)}</p>` : '');
  const home = ls.homeEta != null && plan.homeBy != null ? `<p class="lv-home">Home by about <b>${e.clock(ls.homeEta)}</b> <span>(plan ${e.clock(plan.homeBy)})</span></p>` : '';
  const acts = ls.next
    ? `<div class="lv-acts"><a class="btn" href="https://www.google.com/maps/dir/?api=1&destination=${ls.next.lat},${ls.next.lng}" target="_blank" rel="noopener">${ico(ICON.go, 18)}Directions</a>
       ${ls.phase === 'there' ? '<button class="btn quiet" data-live="next">Done here, next stop</button>' : '<button class="btn quiet" data-live="here">I am here</button>'}
       <button class="btn quiet" data-live="skip">Skip this stop</button></div>`
    : `<div class="lv-acts"><a class="btn" href="https://www.google.com/maps/dir/?api=1&destination=${plan.home.lat},${plan.home.lng}" target="_blank" rel="noopener">${ico(ICON.go, 18)}Directions home</a><button class="btn quiet" data-live="end">Finish trip</button></div>`;
  return `${head}${main}${tip}${home}${acts}`;
}

/* ---------- a trip someone sent you ---------- */
export function sharedTripSheet(t, e) {
  return `<div class="pad"><h2 class="sheet-title" id="st-t">A trip shared with you</h2>
    <p class="sec-note">${t.from?.label ? `Planned from ${e.esc(t.from.label)}` : 'A planned trip'}${t.date ? ` for ${e.esc(e.dayName(t.date))}` : ''}. Open it in your own start point and Radius re-times it for you.</p>
    ${t.days.map((d, i) => `<article class="ix-day"><header><b>${t.days.length > 1 ? `Day ${i + 1}` : 'The plan'}</b><span class="ix-mode">${d.length} ${d.length === 1 ? 'stop' : 'stops'}</span></header>
      <ol class="ix-stops">${d.map(s => `<li><div class="ix-stopline"><span class="ix-dot" style="background:var(--c-${e.esc(s.primary)}, var(--amber))"></span><b>${e.esc(s.name)}</b><small>${s.t ? `${e.clock(s.t)} · ` : ''}${e.fmt(s.stay)}</small></div></li>`).join('')}</ol></article>`).join('')}
    <div class="ix-act"><button class="btn" data-sharedmake="1">Make it my plan</button></div></div>`;
}

/** The one decision for today, on top of Discover. */
export function todayCard(plan, e, { dayWord = 'Today' } = {}) {
  const c = plan.pick, p = c.p, ph = e.photo(p, 480), w = plan.weather;
  const wx = w ? ` · ${w.tmax}°` : '';
  return `<section class="todaycard" aria-labelledby="td-h">
    <p class="td-kick"><b>${e.esc(dayWord)}</b> · ${e.esc(plan.kind)}${e.esc(wx)}</p>
    <button class="td-open" data-open="${e.esc(p.id)}" aria-label="Open ${e.esc(p.name)}">
      <span class="td-th">${e.media(p, ph, 220)}</span>
      <span class="td-tx"><small>${e.esc(e.CAT_NAME[p.primary] || '')}</small><b id="td-h">${e.esc(p.name)}</b></span></button>
    <span class="ix-chain td-chain"><i><em>Leave</em>${e.clock(c.leave)}</i><u></u><i><em>There</em>${e.clock(c.arrive)}</i><u></u><i><em>Back by</em>${e.clock(c.back)}</i></span>
    <ul class="ix-why">${c.reasons.slice(0, 3).map(r => `<li>${e.esc(r)}</li>`).join('')}${c.warns.map(r => `<li class="w">${e.esc(r)}</li>`).join('')}</ul>
    <div class="ix-act"><a class="btn" href="${dirsUrl(p)}" target="_blank" rel="noopener" data-todaygo="${e.esc(p.id)}">${ico(ICON.go, 18)}Let's go</a>
      <button class="btn textlink" data-todayskip="${e.esc(p.id)}">Not today</button></div></section>`;
}

/** After a Let's go, a day later: was it good? */
export function todayAsk(p, e) {
  return `<section class="todayask" aria-label="How was ${e.esc(p.name)}">
    <p><b>How was ${e.esc(p.name)}?</b><small>It sharpens tomorrow's pick.</small></p>
    <div class="ix-act"><button class="btn outline" data-todayrate="up" data-id="${e.esc(p.id)}">Loved it</button>
      <button class="btn quiet" data-todayrate="down" data-id="${e.esc(p.id)}">Not for me</button>
      <button class="btn textlink" data-todayrate="x" data-id="${e.esc(p.id)}">Didn't go</button></div></section>`;
}
