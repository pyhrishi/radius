// The markup for the place sheet's "your day" section: one hero card (verdict, when to leave, the day on a bar), a one-tap day,
// and the cards that matter for this kind of place. Pure string building over placeintel.js output; main.js passes in its helpers.

const I = {
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  drop: '<path d="M12 3.5s6 6.2 6 10.5a6 6 0 0 1-12 0c0-4.3 6-10.5 6-10.5Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>',
  rain: '<path d="M7 15.5a4 4 0 0 1-.4-8 5.5 5.5 0 0 1 10.6 1.3A3.4 3.4 0 0 1 17 15.5"/><path d="M9 18l-1 2M13 18l-1 2M17 18l-1 2"/>',
  users: '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19c.5-3.4 2.7-5 5.5-5s5 1.6 5.5 5"/><path d="M16 6.2a3 3 0 0 1 0 5.6M18 14.4c1.5.6 2.4 2.2 2.6 4.6"/>',
  walk: '<path d="M3 19l6-10 3.5 5.5L15 11l6 8Z"/>',
  ticket: '<path d="M4 8.5a2 2 0 0 0 0 4v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3a2 2 0 0 1 0-4v-2a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1Z"/><path d="M14 5.5v13" stroke-dasharray="1.5 2.5"/>',
  lock: '<rect x="5" y="10.5" width="14" height="9" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
  trophy: '<path d="M8 4.5h8v5a4 4 0 0 1-8 0Z"/><path d="M8 6.5H5v1.5a3 3 0 0 0 3 3M16 6.5h3v1.5a3 3 0 0 1-3 3M12 13.5v3.5M8.5 19.5h7"/>',
  coin: '<circle cx="12" cy="12" r="8"/><path d="M14.5 9.2c-.6-.8-1.5-1.2-2.5-1.2-1.4 0-2.5.8-2.5 2 0 3 5 1.5 5 4 0 1.2-1.1 2-2.5 2-1 0-2-.4-2.5-1.2M12 6.5V8M12 16v1.5"/>',
  shoe: '<path d="M4 16.5V11l3.5-1 2 2.5 4 1.5 4 1.2a2.5 2.5 0 0 1 2.5 2.5v.3H4Z"/>',
  shirt: '<path d="M8.5 4.5 4 7l2 4 2-1v9.5h8V10l2 1 2-4-4.5-2.5a3.5 3.5 0 0 1-7 0Z"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.8"/>',
  torch: '<path d="M9 3.5h6v4.5l-1.5 2.5v8a1.5 1.5 0 0 1-3 0v-8L9 8Z"/><path d="M9 6.5h6"/>',
  jacket: '<path d="M9 4.5 4.5 7v12h4.5V9.5M15 4.5 19.5 7v12H15V9.5M9 4.5c.6 1.8 1.7 2.7 3 2.7s2.4-.9 3-2.7M12 7.2v12"/>',
  umbrella: '<path d="M3.5 12.5a8.5 8.5 0 0 1 17 0Z"/><path d="M12 12.5V18a2 2 0 0 0 4 0"/>',
  route: '<circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="6" r="2.2"/><path d="M8.2 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.8"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  spark: '<path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9Z"/><path d="M18.5 16.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7Z"/>',
  swap: '<path d="M4 8h14l-3-3M20 16H6l3 3"/>',
  car: '<path d="M5 16.5v-4l1.7-4.5a1.5 1.5 0 0 1 1.4-1h7.8a1.5 1.5 0 0 1 1.4 1L19 12.5v4M5 14.5h14M5 16.5v2h2.5v-2M16.5 16.5v2H19v-2"/><circle cx="8" cy="13.5" r=".6"/><circle cx="16" cy="13.5" r=".6"/>',
  check: '<path d="M5.5 12.5l4.2 4.2L18.5 7.5"/>',
  alert: '<path d="M12 7.5v5.5M12 16.5v.2"/><path d="M10.2 4.4 3.4 16.2A2 2 0 0 0 5.1 19.2h13.8a2 2 0 0 0 1.7-3L13.8 4.4a2 2 0 0 0-3.6 0Z"/>',
  x: '<path d="M7 7l10 10M17 7 7 17"/>',
  flag: '<path d="M6 20.5V4.5M6 5.5h11l-2.5 3.5L17 12.5H6"/>',
  bars: '<path d="M6 19.5V13M12 19.5V5M18 19.5v-9"/>',
  bag: '<path d="M8.5 8V6.5a3.5 3.5 0 0 1 7 0V8M6 8h12l1 12H5Z"/><path d="M9.5 13h5"/>',
  pump: '<path d="M5 20V5.5A1.5 1.5 0 0 1 6.5 4h6A1.5 1.5 0 0 1 14 5.5V20M4 20h11M14 9h2.5a1.5 1.5 0 0 1 1.5 1.5V16a1.5 1.5 0 0 0 3 0V9l-2-2M7.5 8h4"/>',
  fork: '<path d="M7 4v6a2 2 0 0 0 2 2v8M7 4v4M11 4v4M16 4c-1.7 1.6-2.5 3.6-2.5 6 0 1.4.8 2 2.5 2V20"/>',
  signal: '<path d="M5 19v-3M10 19v-7M15 19V8M20 19V4"/>',
  share: '<path d="M12 15V3M7 8l5-5 5 5M5 13v7h14v-7"/>',
  heart: '<path d="M12 19.5s-7.5-4.4-7.5-10a4 4 0 0 1 7.5-2 4 4 0 0 1 7.5 2c0 5.6-7.5 10-7.5 10Z"/>',
  pin: '<path d="M12 21s-6.5-5.4-6.5-11a6.5 6.5 0 0 1 13 0c0 5.6-6.5 11-6.5 11Z"/><circle cx="12" cy="10" r="2.3"/>',
  minus: '<path d="M6 12h12"/>', plus: '<path d="M12 6v12M6 12h12"/>', arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
};
export const piIcon = (n, s = 18) => `<svg class="pi-i" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n] || ''}</svg>`;

const timeParts = (m, clock) => { const s = clock(m); const mt = /^(.*) (am|pm)$/.exec(s); return mt ? `${mt[1]}<small>${mt[2]}</small>` : s; };

/** The hero: verdict, reasons, when to leave, the day on a bar. */
export function piHero(it, env, part = 'verdict') {
  const { esc, clock, fmt, dayName } = env;
  const v = it.verdict, pl = it.plan;
  const icon = v.level === 'good' ? 'check' : v.level === 'warn' ? 'alert' : 'x';
  const reasons = v.reasons.map(r => `<li class="${r.tone}"><i aria-hidden="true"></i>${esc(r.text)}</li>`).join('') + (v.pending ? '<li class="load"><i aria-hidden="true"></i>Checking the forecast</li>' : '');
  const better = v.better ? `<button class="pi-link" data-placeday="${esc(v.better.date)}">${piIcon('calendar', 16)}<span><b>${esc(dayName(v.better.date))} looks better</b><small>${esc(v.better.reasons.map(r => r.text).slice(0, 2).join(', '))}</small></span>${piIcon('arrow', 16)}</button>` : '';
  const bk = it.cards.find(c => c.id === 'backup');
  const instead = v.level !== 'good' && bk ? `<button class="pi-link" data-open="${esc(bk.p.id)}">${piIcon('swap', 16)}<span><b>${bk.rain ? 'Or go indoors' : 'Or try'}: ${esc(bk.p.name)}</b><small>${bk.km} km from here, about ${fmt(bk.mins)} more</small></span>${piIcon('arrow', 16)}</button>` : '';
  let plan = '';
  if (pl) {
    const lo = Math.max(150, Math.min(pl.leave, pl.sunrise) - 40), hi = Math.min(1700, Math.max(pl.back, pl.sunset) + 40), span = hi - lo;
    const pos = m => Math.max(0, Math.min(100, ((m - lo) / span) * 100)).toFixed(2), w = (a, b) => Math.max(0.8, (Math.min(hi, b) - Math.max(lo, a)) / span * 100).toFixed(2);
    const stayEnd = pl.arrive + pl.stay;
    plan = `<div class="pi-times" role="group" aria-label="Your day">
        <div><span>Leave</span><b>${timeParts(pl.leave, clock)}</b></div>
        <div><span>Arrive</span><b>${timeParts(pl.arrive, clock)}</b></div>
        <div><span>Home by</span><b>${timeParts(pl.back, clock)}</b>${pl.overnight ? '<em>next day</em>' : ''}</div></div>
      <div class="pi-bar" role="img" aria-label="${esc(`Leave ${clock(pl.leave)}, at the place from ${clock(pl.arrive)} to ${clock(stayEnd)}, home ${clock(pl.back)}. Daylight ${clock(pl.sunrise)} to ${clock(pl.sunset)}.`)}">
        <i class="day" style="left:${pos(pl.sunrise)}%;width:${w(pl.sunrise, pl.sunset)}%"></i>
        <i class="drv" style="left:${pos(pl.leave)}%;width:${w(pl.leave, pl.arrive)}%"></i>
        <i class="stay" style="left:${pos(pl.arrive)}%;width:${w(pl.arrive, stayEnd)}%"></i>
        <i class="drv" style="left:${pos(stayEnd)}%;width:${w(stayEnd, pl.back)}%"></i></div>
      <ul class="pi-key" aria-hidden="true"><li class="d">Drive</li><li class="s">At the place, ${fmt(pl.stay)}</li><li class="l">Daylight</li></ul>
      <p class="pi-why">${piIcon('sun', 16)}<span>${esc(pl.why.replace(/\.$/, ''))}${pl.note ? `. ${esc(pl.note)}` : ''}</span></p>`;
  }
  if (part === 'plan') return pl ? `<section class="pi-day pi-plan ${v.level}" aria-label="Your day, door to door">
    <div class="pi-head"><span class="pi-status">${piIcon('clock', 22)}</span><div><h3>Your day, door to door</h3></div></div>
    ${plan}<button class="pi-share" data-shareplan="${esc(env.id || '')}">${piIcon('share', 16)}Share this plan</button></section>` : '';
  return `<section class="pi-day ${v.level}" aria-label="Verdict for the day">
    <div class="pi-head"><span class="pi-status">${piIcon(icon, 22)}</span><div><h3>${esc(v.headline)}</h3></div></div>
    ${reasons ? `<ul class="pi-reasons">${reasons}</ul>` : ''}
    ${better}${instead}</section>`;
}

/** "A day here": this place and the nearest good company, as a trip you can open in one tap. */
export function piDayHere(t, env) {
  const { esc, fmt, media, photo, CAT_NAME } = env;
  if (!t) return '';
  const stops = t.stops.slice(0, 3);
  const total = Math.round(t.end - t.start);
  return `<section class="pi-here" aria-label="A day here">
    <div class="pi-hd">${piIcon('route')}<h4>A day here</h4><span>${t.stops.length} stops, ordered for the day</span></div>
    <ol class="pi-chain">${stops.map((s, i) => `<li><span class="th">${media(s.place, photo(s.place, 140), 90)}<em>${i + 1}</em></span><b>${esc(s.place.name)}</b></li>`).join('')}</ol>
    <div class="pi-foot"><p><b>${fmt(total)}</b> in all, <b>${fmt(Math.round(t.drive))}</b> of it driving</p>
    <button class="btn" data-dayhere="1">Open this day</button></div></section>`;
}
export const piDayHereLoading = () => '<section class="pi-here sk" aria-hidden="true"><span class="skel skel-line w70"></span><span class="skel skel-line w100"></span></section>';

const tag = (t = 'Estimate') => `<span class="pi-tag">${t}</span>`;
const head = (icon, label, est) => `<header>${piIcon(icon, 16)}<h4>${label}</h4>${est ? tag() : ''}</header>`;

const CARDS = {
  dry(c, e) {
    const bars = c.bars.map(x => `<i class="${x.rp >= 50 ? 'wet' : x.rp >= 30 ? 'mid' : 'dry'}${c.from != null && x.h >= c.from && x.h < c.to ? ' pick' : ''}"><span>${x.h % 3 === 0 ? `${x.h % 12 || 12}${x.h < 12 ? 'a' : 'p'}` : ''}</span></i>`).join('');
    return { cls: 'wide', html: `${head(c.kind === 'wet' ? 'rain' : 'sun', 'Weather')}<p class="pi-big">${e.esc(c.title)}</p><p class="pi-sub">${e.esc(c.sub)}${c.lo != null ? `, ${c.lo}° to ${c.hi}°` : ''}</p><div class="pi-rain" aria-hidden="true">${bars}</div>` };
  },
  crowd(c, e) {
    const bars = c.bars.map(x => `<i class="${x.v > .7 ? 'hi' : x.v > .45 ? 'md' : 'lo'}${x.h >= c.quiet.from && x.h < c.quiet.to ? ' pick' : ''}" style="height:${Math.max(8, Math.round(x.v * 100))}%"><span>${x.h % 3 === 0 ? `${x.h % 12 || 12}${x.h < 12 ? 'a' : 'p'}` : ''}</span></i>`).join('');
    return { cls: '', html: `${head('users', 'Crowds', true)}<p class="pi-big">${e.esc(c.title)}</p><p class="pi-sub">${e.esc(c.sub)}${c.weekend ? ', weekend' : ''}</p><div class="pi-crowd" aria-hidden="true">${bars}</div>` };
  },
  season(c, e) {
    const L = 'JFMAMJJASOND';
    const cols = c.fits.map((f, m) => `<i class="${c.best.includes(m + 1) ? 'best' : ''}${m === c.now ? ' now' : ''}" style="height:${Math.max(12, Math.round(f * 100))}%"></i>`).join('');
    return { cls: 'wide', html: `${head('calendar', c.isFall ? 'When the falls run' : 'Season')}<div class="pi-split"><p class="pi-big">${e.esc(c.title)}</p>${c.range ? `<p class="pi-sub">Best ${e.esc(e.monthRange(c.range))}</p>` : ''}</div>
      <div class="pi-months" role="img" aria-label="${e.esc(`How good each month is.${c.range ? ` Best: ${e.monthRange(c.range)}.` : ''}`)}">${cols}</div><div class="pi-mlab" aria-hidden="true">${[...L].map((l, m) => `<span class="${m === c.now ? 'now' : ''}">${l}</span>`).join('')}</div>` };
  },
  access(c, e) {
    return { cls: '', html: `${head('ticket', c.title)}<ul class="pi-lines">${c.items.map(x => `<li class="${x.tone}">${piIcon(x.icon, 16)}<span>${e.esc(x.text)}</span></li>`).join('')}</ul><p class="pi-sub">From OpenStreetMap${c.state === 'unknown' ? '' : ', check before a long drive'}.</p>` };
  },
  rank(c, e) {
    return { cls: '', html: `${head('trophy', 'Around here')}<p class="pi-big">${e.esc(c.title)}</p><p class="pi-sub">${e.esc(c.noun)} within 150 km</p><div class="pi-meter" aria-hidden="true"><i style="width:${Math.max(6, c.pct)}%"></i></div>` };
  },
  effort(c, e) {
    return { cls: '', html: `${head('walk', 'Effort', true)}<p class="pi-big">${e.esc(c.title)}</p><p class="pi-sub">${e.esc(c.sub)}${c.ele ? `, ${c.ele.toLocaleString('en-IN')} m up` : ''}</p><div class="pi-steps" aria-hidden="true">${[1, 2, 3, 4].map(n => `<i class="${n <= c.level ? 'on' : ''}"></i>`).join('')}</div>` };
  },
  cost(c, e) {
    const r = n => `₹${n.toLocaleString('en-IN')}`;
    return { cls: 'wide', html: `${head('coin', 'Cost of the day', true)}<div class="pi-cost"><div><p class="pi-big">${e.esc(c.title)}</p><p class="pi-sub">${e.esc(c.sub)}</p></div>
      <div class="pi-stepper" role="group" aria-label="People"><button data-ppl="-1" aria-label="One fewer person"${c.people <= 1 ? ' disabled' : ''}>${piIcon('minus', 16)}</button><span><b>${c.people}</b> ${c.people === 1 ? 'person' : 'people'}</span><button data-ppl="1" aria-label="One more person"${c.people >= 8 ? ' disabled' : ''}>${piIcon('plus', 16)}</button></div></div>
      <ul class="pi-split3"><li><small>Fuel, shared</small><b>${r(c.fuel)}</b></li><li><small>Food each</small><b>${r(c.meal)}</b></li><li><small>Entry</small><b>${c.entry === 'free' ? 'Free' : c.entry === 'paid' ? 'Paid' : 'Not known'}</b></li></ul>` };
  },
  bring(c, e) {
    return { cls: 'wide', html: `${head('bag', 'Bring')}<ul class="pi-chips">${c.items.map(x => `<li>${piIcon(x.icon, 16)}<span>${e.esc(x.text)}</span></li>`).join('')}</ul>` };
  },
  suits(c, e) {
    return { cls: '', html: `${head('heart', 'Suits', true)}<ul class="pi-tags">${c.ok.map(x => `<li>${e.esc(x)}</li>`).join('')}</ul>${c.no.length ? `<p class="pi-sub">Less good for ${e.esc(c.no.join(', ').toLowerCase())}</p>` : ''}` };
  },
  backup(c, e) {
    return { cls: 'wide', html: `${head('swap', c.title)}<button class="pi-pick" data-open="${e.esc(c.p.id)}"><span class="th">${e.media(c.p, e.photo(c.p, 120), 80)}</span><span class="tx"><b>${e.esc(c.p.name)}</b><small>${e.esc(e.CAT_NAME[c.p.primary])}, ${c.km} km away, about ${e.fmt(c.mins)} more</small></span>${piIcon('arrow', 18)}</button>` };
  },
  drive(c, e) {
    return { cls: 'wide', html: `${head('car', 'The drive')}<p class="pi-big">${e.esc(c.title)}</p><ul class="pi-lines">${c.tips.map(t => `<li class="${t.warn ? 'warn' : t.good ? 'good' : ''}">${piIcon(t.icon, 16)}<span>${e.esc(t.text)}</span></li>`).join('')}${c.loading ? '<li class="load">' + piIcon('pump', 16) + '<span>Looking for pumps and food on the way</span></li>' : ''}</ul>${c.tips.some(t => t.good) ? '<p class="pi-sub">Pumps and eateries are from OpenStreetMap, along a straight line to the place.</p>' : ''}` };
  },
  festival(c, e) {
    return { cls: 'wide warm', html: `${head('spark', c.kind === 'long' ? 'Long weekend' : 'On that day')}<p class="pi-big">${e.esc(c.kind === 'long' ? c.name : c.title)}</p><p class="pi-sub">${e.esc(c.sub)}</p>` };
  },
  novelty(c, e) {
    return { cls: '', html: `${head('flag', 'For you')}<p class="pi-big">${e.esc(c.title)}</p><p class="pi-sub">${e.esc(c.sub)}</p>` };
  },
};

/** The cards, the first few open and the rest under "More about this place". */
export function piCards(it, env, open = 6, ids = null) {
  const skip = ids ? '' : it.verdict.level !== 'good' ? 'backup' : '';
  const html = it.cards.map(c => { const f = CARDS[c.id]; if (!f || c.id === skip || (ids && !ids.includes(c.id))) return null; const r = f(c, env); return `<section class="pi-card ${r.cls} k-${c.id}" data-pi="${c.id}">${r.html}</section>`; }).filter(Boolean);
  if (!html.length) return '';
  const first = html.slice(0, open), rest = html.slice(open);
  return `<div class="pi-grid">${first.join('')}</div>${rest.length ? `<details class="pi-more"><summary><span>${env.more || 'More about this place'}</span><em>${rest.length}</em></summary><div class="pi-grid">${rest.join('')}</div></details>` : ''}`;
}

/** The days side by side: tap one to see the plan for it. */
export function piWeek(it, env) {
  const w = it.week; if (!w) return '';
  const { esc } = env;
  const bar = r => Math.round((r.level === 'good' ? 100 : r.level === 'warn' ? 62 : 30) - Math.min(20, r.rain / 5));
  return `<section class="pi-week" aria-label="Best day this week"><div class="pi-hd">${piIcon('calendar')}<h4>This week</h4><span>${w.same ? 'Much the same all week' : 'Tap a day to plan for it'}</span></div>
    <ul>${w.rows.map(r => `<li><button data-placeday="${esc(r.date)}" class="${r.level}${r.date === it.date ? ' sel' : ''}" aria-pressed="${r.date === it.date}" aria-label="${esc(`${r.dow}: ${r.level === 'good' ? 'good' : r.level === 'warn' ? 'okay' : 'not ideal'}, ${r.rain}% chance of rain`)}">
      <i class="bar"><b style="height:${bar(r)}%"></b></i><span class="d">${esc(r.dow)}</span><small>${r.rain}%</small>${r.date === w.best ? '<em>Best</em>' : ''}</button></li>`).join('')}</ul></section>`;
}
