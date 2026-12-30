// Markup for the been-there journal, goals, taste card and year recap. `e` carries the app's helpers (esc, cat names).
import { MOODS, RATING_WORD } from './journal.js';

const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const M3 = FULL.map(m => m.slice(0, 3));
const star = on => `<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M12 3.5l2.6 5.5 6 .8-4.4 4.2 1.1 6L12 17l-5.3 3 1.1-6L3.4 9.8l6-.8z" fill="${on ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>`;

/** The memory block in the place sheet: stars, mood, one line and a photo. Shown once the place is marked as been. */
export function journalBlock(id, j, e) {
  j = j || {};
  return `<div class="block ix-jr" id="pl-jr"><h3>Your memory</h3>
    <div class="jr-stars" role="radiogroup" aria-label="How was it">${[1, 2, 3, 4, 5].map(n => `<button class="${n <= (j.rating || 0) ? 'on' : ''}" role="radio" aria-checked="${n === j.rating}" aria-label="${n} of 5, ${RATING_WORD[n]}" data-jrate="${n}" data-jid="${e.esc(id)}">${star(n <= (j.rating || 0))}</button>`).join('')}</div>
    <p class="jr-word muted small">${j.rating ? RATING_WORD[j.rating] : 'Tap a star. Radius uses it to learn what you love.'}</p>
    <div class="jr-moods" role="group" aria-label="How it felt">${MOODS.map(([v, n]) => `<button data-jmood="${v}" data-jid="${e.esc(id)}" aria-pressed="${j.mood === v}">${n}</button>`).join('')}</div>
    <label class="jr-line"><span class="sr">One line to remember it by</span><input id="jr-line" data-jid="${e.esc(id)}" maxlength="200" value="${e.esc(j.line || '')}" placeholder="One line to remember it by"></label>
    <div class="jr-photo">${j.photo ? `<img data-jph="${e.esc(id)}" alt="Your photo" width="96" height="96">` : ''}
      <label class="btn quiet jr-add"><input type="file" accept="image/*" id="jr-file" data-jid="${e.esc(id)}" hidden>${j.photo ? 'Change photo' : 'Add a photo'}</label>
      ${j.photo ? `<button class="btn quiet" data-jphotodel="${e.esc(id)}">Remove</button>` : ''}</div>
    <p class="muted small">${e.synced ? 'Synced to your other devices.' : 'Kept on this phone. Sign in to sync (the cloud at the top) to have it on your other devices.'}</p></div>`;
}

/** Goals and streaks, from the trips already marked as been. */
export function goalsSection(g, e) {
  const chips = [g.monthStreak ? `${g.monthStreak}-month run` : '', g.weekStreak ? `${g.weekStreak} ${g.weekStreak === 1 ? 'weekend' : 'weekends'} running` : ''].filter(Boolean);
  return `<section class="ix-goals"><h2 class="sec">Your goals</h2>${chips.length ? `<p class="ix-chips">${chips.map(c => `<span class="ix-chip hot">${e.esc(c)}</span>`).join('')}</p>` : '<p class="sec-note">Measured from the trips you mark as been.</p>'}
    <ul class="ix-goallist">${g.goals.map(x => `<li class="${x.done ? 'done' : ''}"><div><b>${e.esc(x.name)}</b><span>${e.esc(x.note)}</span></div>
      <em>${x.have}<small>/${x.want}</small></em><i style="--w:${Math.round(x.have / x.want * 100)}%" aria-hidden="true"></i></li>`).join('')}</ul></section>`;
}

/** Entries with a photo, a line or a rating, newest first. */
export function memoriesSection(items, e) {
  if (!items.length) return '';
  return `<section class="ix-mem"><h2 class="sec">Memories</h2><ul class="ix-memlist">${items.map(({ p, j, when }) => `<li><button data-open="${e.esc(p.id)}">
    <span class="mm-ph">${j.photo ? `<img data-jph="${e.esc(p.id)}" alt="" width="84" height="84">` : `<span class="mm-none">${e.esc((p.name || '?').slice(0, 1))}</span>`}</span>
    <span class="mm-tx"><b>${e.esc(p.name)}</b><small>${e.esc(when)}${j.rating ? ` · ${'★'.repeat(j.rating)}` : ''}</small>${j.line ? `<q>${e.esc(j.line)}</q>` : ''}</span></button></li>`).join('')}</ul></section>`;
}

/** Your taste: what it leans to, what you loved, what you skip, and a way to start over. */
export function tasteCard(t, loved, forgotAt, e) {
  const name = id => e.catName(id);
  const pos = Object.entries(t.cat).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const neg = Object.entries(t.cat).filter(([, v]) => v < 0).sort((a, b) => a[1] - b[1]).slice(0, 2);
  const reset = forgotAt ? `<button class="btn quiet" data-tasterestore>Bring it back</button>` : t.ready ? `<button class="btn quiet" data-tasteforget>Forget my taste</button>` : '';
  if (!t.ready) return `<div class="block"><h3>Your taste</h3><p class="muted small">${forgotAt ? 'Forgotten. Radius is learning again from now.' : 'Save or mark a few places as been and Radius starts learning what you like.'}</p>${reset}</div>`;
  return `<div class="block"><h3>Your taste</h3><ul class="taste">${pos.map(([id, v]) => `<li><span>${e.esc(name(id))}</span><i style="--w:${Math.round(v * 100)}%"></i></li>`).join('')}</ul>
    ${loved.length ? `<p class="small"><b>You loved</b> ${loved.slice(0, 3).map(e.esc).join(', ')}</p>` : ''}
    ${neg.length ? `<p class="small"><b>Showing fewer</b> ${neg.map(([id]) => e.esc(name(id).toLowerCase())).join(', ')}</p>` : ''}
    <p class="muted small">${t.gemShare > 0.5 ? 'You lean towards lesser-known places.' : 'You lean towards well-known places.'} Based on ${t.n} places you saved, visited, rated or skipped. Worked out on this device, from your own lists.</p>${reset}</div>`;
}

/** The year in review sheet. */
export function yearSheet(r, e) {
  const bars = r.months.map((n, i) => `<li><i style="--h:${Math.round(n / Math.max(1, ...r.months) * 100)}%" ${n ? '' : 'class="z"'}></i><span>${M3[i][0]}</span></li>`).join('');
  return `<div class="pad ix-year"><h2 class="sheet-title" id="yr-title">Your ${r.year}</h2>
    ${e.years?.length > 1 ? `<div class="scroller yr-pick" role="group" aria-label="Year">${e.years.map(y => `<button class="chip small" data-yearopen="${y}" aria-pressed="${y === r.year}">${y}</button>`).join('')}</div>` : ''}
    <div class="yr-big"><b>${r.count}</b><span>${r.count === 1 ? 'place' : 'places'}</span></div>
    <div class="yr-grid"><div><b>${r.kinds}</b><span>kinds</span></div><div><b>${r.km.toLocaleString('en-IN')}</b><span>km there and back</span></div>${r.avg ? `<div><b>${r.avg}</b><span>average stars</span></div>` : `<div><b>${M3[r.busy]}</b><span>busiest month</span></div>`}</div>
    <ol class="yr-months" aria-label="Trips by month">${bars}</ol>
    ${r.photoIds.length ? `<div class="yr-mosaic">${r.photoIds.slice(0, 9).map(id => `<img data-jph="${e.esc(id)}" alt="" width="100" height="100">`).join('')}</div>` : ''}
    <p>Mostly ${e.esc(e.catName(r.topKind).toLowerCase())} (${r.topN}). Farthest: <b>${e.esc(r.farthest?.name || '')}</b>, ${Math.round(r.farthest?.crowKm || 0)} km away.</p>
    ${r.best ? `<p class="small">Best of the year: <b>${e.esc(r.best.place.name)}</b> ${'★'.repeat(r.best.rating)}${r.best.line ? ` <q>${e.esc(r.best.line)}</q>` : ''}</p>` : ''}
    <div class="btnrow"><button class="btn" data-yrimg>Share as a picture</button><button class="btn quiet" data-sheetclose>Done</button></div></div>`;
}

/** Draw the recap as a 1080x1350 picture. `imgs` are decoded bitmaps (up to 9). Resolves to a PNG Blob. */
export async function recapBlob(r, imgs, catName) {
  const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#15191d'); g.addColorStop(1, '#0d1013'); x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.strokeStyle = 'rgba(244,162,64,.10)'; x.lineWidth = 2;
  for (let i = 1; i < 8; i++) { x.beginPath(); x.ellipse(W * 0.78, H * 0.18, i * 90, i * 70, -0.3, 0, 7); x.stroke(); }
  const T = (s, px, py, size, w = 700, col = '#f2f0ea', al = 'left') => { x.font = `${w} ${size}px system-ui, sans-serif`; x.fillStyle = col; x.textAlign = al; x.fillText(s, px, py); };
  T('RADIUS', 80, 120, 34, 800, '#f4a240'); T(`My ${r.year}`, 80, 230, 120, 800);
  T(String(r.count), 80, 470, 280, 800, '#f4a240'); T(r.count === 1 ? 'place' : 'places', 80 + x.measureText(String(r.count)).width + 30, 470, 64, 600, '#a9aaa3');
  T(`${r.kinds} kinds · ${r.km.toLocaleString('en-IN')} km · mostly ${catName(r.topKind).toLowerCase()}`, 80, 550, 40, 500, '#cfcfc8');
  if (imgs.length) {
    const n = imgs.length, cols = n > 4 ? 3 : 2, rows = Math.ceil(Math.min(n, 9) / cols), cell = Math.floor((W - 160 - (cols - 1) * 16) / cols);
    imgs.slice(0, 9).forEach((b, i) => {
      const cx = 80 + (i % cols) * (cell + 16), cy = 610 + Math.floor(i / cols) * (cell + 16);
      if (cy + cell > H - 130) return;
      x.save(); x.beginPath(); x.roundRect(cx, cy, cell, cell, 24); x.clip();
      const s = Math.max(cell / b.width, cell / b.height); x.drawImage(b, cx + (cell - b.width * s) / 2, cy + (cell - b.height * s) / 2, b.width * s, b.height * s); x.restore();
    });
  } else T(`Farthest: ${r.farthest?.name || ''}`.slice(0, 40), 80, 680, 46, 600);
  T('Found with Radius', 80, H - 70, 32, 600, '#a9aaa3'); T('pyhrishi.github.io/radius', W - 80, H - 70, 32, 600, '#a9aaa3', 'right');
  return new Promise(res => c.toBlob(res, 'image/png'));
}
