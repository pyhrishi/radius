// The dial: a contour map of your day-out area. You are the centre, rings are drive time,
// every place is a dot at its direction and estimated drive time. Rings double as the drive-time filter.

export const BANDS = [
  { id: '1', label: 'Under 1 h', min: 0, max: 60 },
  { id: '2', label: '1 to 2 h', min: 60, max: 120 },
  { id: '3', label: '2 to 3 h', min: 120, max: 180 },
  { id: '4', label: '3 to 4.5 h', min: 180, max: 271 },
];
export const bandOf = mins => BANDS.find(b => mins >= b.min && mins < b.max)?.id || '4';

const C = 180, R = 158, MAX = 270;
const rOf = mins => 26 + (Math.min(mins, MAX) / MAX) * (R - 26);

export function dialSvg({ places, band, cityName, doneIds, animate, scanning }) {
  const ring = (mins, cls) => `<circle class="${cls}" cx="${C}" cy="${C}" r="${rOf(mins).toFixed(1)}"/>`;
  const contours = [30, 90, 150, 210, 240].map(m => ring(m, 'contour')).join('');
  const sel = BANDS.find(b => b.id === band);
  const selArc = sel ? `<path class="band-sel" fill-rule="evenodd" d="${annulus(rOf(sel.min), rOf(Math.min(sel.max, MAX)))}"/>` : '';
  const dots = places.map((p, i) => {
    const a = ((p.bearing ?? 0) - 90) * Math.PI / 180, r = rOf(p.driveMins);
    const x = C + r * Math.cos(a), y = C + r * Math.sin(a);
    const dim = sel && (p.driveMins < sel.min || p.driveMins >= sel.max) ? ' dim' : '';
    const done = doneIds[p.id] ? ' done' : '';
    const delay = animate ? ` style="animation-delay:${(300 + r * 4 + (i % 7) * 15).toFixed(0)}ms"` : '';
    return `<circle class="dot c-${p.primary}${dim}${done}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${done ? 4 : 2.6}"${delay}/>`;
  }).join('');
  const labels = BANDS.map(b => {
    const r = rOf(Math.min(b.max, MAX));
    const y = b.max >= MAX ? C + r + 13 : C - r - 4; // outer label at the bottom, clear of the N mark
    return `<text class="ring-label" x="${C}" y="${y.toFixed(1)}" text-anchor="middle">${b.max >= MAX ? '4.5 h' : b.max / 60 + ' h'}</text>`;
  }).join('');
  return `<svg viewBox="0 -4 360 374" class="dial-svg${animate ? ' intro' : ''}" aria-hidden="true" focusable="false">
    <defs><radialGradient id="dialglow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="var(--glow)" stop-opacity=".22"/><stop offset="1" stop-color="var(--glow)" stop-opacity="0"/></radialGradient></defs>
    <circle cx="${C}" cy="${C}" r="${R}" fill="url(#dialglow)"/>
    ${contours}
    ${selArc}
    ${[60, 120, 180, MAX].map(m => ring(m, m === MAX ? 'ring edge' : 'ring')).join('')}
    <circle class="city" cx="${C}" cy="${C}" r="${rOf(40).toFixed(1)}"/>
    <path class="tick" d="M${C} ${C - R - 2}v-8"/><text class="north" x="${C}" y="${C - R - 14}" text-anchor="middle">N</text>
    ${labels}
    ${dots}
    ${scanning ? `<g class="sweep"><path d="M${C} ${C}L${C} ${C - R}A${R} ${R} 0 0 1 ${(C + R * Math.sin(Math.PI / 6)).toFixed(1)} ${(C - R * Math.cos(Math.PI / 6)).toFixed(1)}Z" class="sweep-fill"/><path d="M${C} ${C}L${C} ${C - R}" class="sweep-line"/></g>` : ''}
    <circle class="you-halo" cx="${C}" cy="${C}" r="9"/><circle class="you" cx="${C}" cy="${C}" r="4.5"/>
    ${cityName ? `<text class="city-label" x="${C}" y="${C + 22}" text-anchor="middle">${cityName}</text>` : ''}
  </svg>`;
}

function annulus(r1, r2) {
  const circ = r => `M${C - r} ${C}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
  return circ(r2) + circ(r1);
}

/** Which band a tap on the dial landed in (null outside the rings). */
export function bandAt(svg, clientX, clientY) {
  const b = svg.getBoundingClientRect();
  const x = ((clientX - b.left) / b.width) * 360 - C, y = ((clientY - b.top) / b.height) * 360 - C;
  const r = Math.hypot(x, y);
  if (r > R + 6 || r < 26) return null;
  const mins = ((r - 26) / (R - 26)) * MAX;
  return bandOf(mins);
}
