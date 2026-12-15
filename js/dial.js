// The dial: a contour map of everything within 300 km. You are the centre, rings are distance,
// every place is a dot at its direction and distance. Rings double as the distance filter.

export const BANDS = [
  { id: '1', label: 'Under 50 km', short: '50 km', min: 0, max: 50 },
  { id: '2', label: '50 to 100 km', short: '100 km', min: 50, max: 100 },
  { id: '3', label: '100 to 200 km', short: '200 km', min: 100, max: 200 },
  { id: '4', label: '200 to 300 km', short: '300 km', min: 200, max: 301 },
];
export const bandOf = km => BANDS.find(b => km >= b.min && km < b.max)?.id || '4';

// square-root scale: the near rings get more room, where places are densest and trips most frequent
const C = 180, R = 158, MAX = 300, R0 = 10;
const rOf = km => R0 + Math.sqrt(Math.min(km, MAX) / MAX) * (R - R0);

let dialMemo = { k: '', v: '' };
export function dialSvg(o) {
  const k = `${o.places.length}|${o.places[0]?.id}|${o.places.at(-1)?.id}|${o.band}|${o.cityName}|${Object.keys(o.doneIds || {}).length}|${!!o.animate}|${!!o.scanning}`;
  if (dialMemo.k === k) return dialMemo.v;
  const v = dialSvg0(o); dialMemo = { k, v }; return v;
}
function dialSvg0({ places, band, cityName, doneIds, animate, scanning }) {
  const ring = (mins, cls) => `<circle class="${cls}" cx="${C}" cy="${C}" r="${rOf(mins).toFixed(1)}"/>`;
  const contours = [10, 25, 75, 150, 250].map(m => ring(m, 'contour')).join('');
  const sel = BANDS.find(b => b.id === band);
  const selArc = sel ? `<path class="band-sel" fill-rule="evenodd" d="${annulus(rOf(sel.min), rOf(Math.min(sel.max, MAX)))}"/>` : '';
  const dots = places.map((p, i) => {
    const a = ((p.bearing ?? 0) - 90) * Math.PI / 180, r = rOf(p.crowKm);
    const x = C + r * Math.cos(a), y = C + r * Math.sin(a);
    const dim = sel && (p.crowKm < sel.min || p.crowKm >= sel.max) ? ' dim' : '';
    const done = doneIds[p.id] ? ' done' : '';
    const delay = animate ? ` style="animation-delay:${(300 + r * 4 + (i % 7) * 15).toFixed(0)}ms"` : '';
    return `<circle class="dot c-${p.primary}${dim}${done}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${done ? 4 : 2.6}"${delay}/>`;
  }).join('');
  const labels = BANDS.map(b => {
    const r = rOf(Math.min(b.max, MAX));
    const y = b.max >= MAX ? C + r + 13 : C - r - 4; // outer label at the bottom, clear of the N mark
    return `<text class="ring-label" x="${C}" y="${y.toFixed(1)}" text-anchor="middle">${b.short}</text>`;
  }).join('');
  return `<svg viewBox="0 -4 360 374" class="dial-svg${animate ? ' intro' : ''}" aria-hidden="true" focusable="false">
    <defs><radialGradient id="dialglow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="var(--glow)" stop-opacity=".22"/><stop offset="1" stop-color="var(--glow)" stop-opacity="0"/></radialGradient></defs>
    <circle cx="${C}" cy="${C}" r="${R}" fill="url(#dialglow)"/>
    ${contours}
    ${selArc}
    ${[50, 100, 200, MAX].map(m => ring(m, m === MAX ? 'ring edge' : 'ring')).join('')}
    <path class="tick" d="M${C} ${C - R - 2}v-8"/><text class="north" x="${C}" y="${C - R - 14}" text-anchor="middle">N</text>
    ${labels}
    ${dots}
    ${scanning ? `<g class="sweep"><path d="M${C} ${C}L${C} ${C - R}A${R} ${R} 0 0 1 ${(C + R * Math.sin(Math.PI / 6)).toFixed(1)} ${(C - R * Math.cos(Math.PI / 6)).toFixed(1)}Z" class="sweep-fill"/><path d="M${C} ${C}L${C} ${C - R}" class="sweep-line"/></g>` : ''}
    <circle class="you-halo" cx="${C}" cy="${C}" r="9"/><circle class="you" cx="${C}" cy="${C}" r="4.5"/>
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
  if (r > R + 6) return null;
  const km = Math.pow(Math.max(0, r - R0) / (R - R0), 2) * MAX;
  return bandOf(km);
}
