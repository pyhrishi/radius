// Radius's own icon set: soft, filled, two-tone, drawn for this app.
// Each icon uses its category colour (--c-*) for the main shape, a lighter tint of it, and white details.

const T = (c, o) => `fill="var(--c-${c})" fill-opacity="${o}"`;

const CUTE = {
  water: c => `
    <path d="M5 9.5c0-2 1.2-3.5 3-3.5h8c1.8 0 3 1.5 3 3.5V15H5z" ${T(c, .35)}/>
    <path d="M9.2 6h5.6v10.5c0 1-.9 1.8-2.8 1.8s-2.8-.8-2.8-1.8z" fill="var(--c-${c})"/>
    <path d="M10.6 8v6M13.4 8.5v5" stroke="#fff" stroke-width="1.1" stroke-linecap="round" opacity=".85"/>
    <ellipse cx="12" cy="19.2" rx="6.5" ry="2" ${T(c, .45)}/>
    <circle cx="7.2" cy="17.6" r="1" fill="var(--c-${c})"/><circle cx="16.9" cy="17.4" r="1.2" fill="var(--c-${c})"/>`,
  hills: c => `
    <circle cx="17" cy="6.5" r="2.4" fill="var(--amber)"/>
    <path d="M2.5 19.5c1.5-4.5 4-8 6.5-8s5 3.5 6.5 8z" fill="var(--c-${c})"/>
    <path d="M9 19.5c1.3-3.4 3.4-6 5.8-6s4.6 2.6 6 6z" ${T(c, .55)}/>
    <path d="M7.3 13.4c.6-.8 1.1-1.2 1.7-1.2s1.2.4 1.8 1.3l-1 .8-.8-.6-.9.6z" fill="#fff" opacity=".9"/>`,
  history: c => `
    <path d="M4.5 20V10h2V8.2h1.8V10h1.4V8.2h1.8V10h1.4V8.2h1.8V10h1.4V8.2h1.8V10h2v10z" fill="var(--c-${c})"/>
    <path d="M10 20v-4.2a2 2 0 0 1 4 0V20z" fill="#fff" opacity=".9"/>
    <path d="M12 8V3.5" stroke="var(--c-${c})" stroke-width="1.3" stroke-linecap="round"/>
    <path d="M12.3 3.6l3.4 1.2-3.4 1.2z" fill="var(--amber)"/>
    <rect x="6.5" y="12.5" width="1.6" height="2" rx=".5" fill="#fff" opacity=".8"/><rect x="15.9" y="12.5" width="1.6" height="2" rx=".5" fill="#fff" opacity=".8"/>`,
  spiritual: c => `
    <path d="M9.5 6.8h5l.7 2.6H8.8z" fill="var(--c-${c})"/>
    <path d="M8.3 9.4h7.4l.9 3.2H7.4z" ${T(c, .75)}/>
    <path d="M6.8 12.6h10.4l1.2 7.4H5.6z" fill="var(--c-${c})"/>
    <path d="M10.3 20v-3.4a1.7 1.7 0 0 1 3.4 0V20z" fill="#fff" opacity=".9"/>
    <circle cx="12" cy="5.4" r="1.4" fill="var(--amber)"/>
    <path d="M9 11h.01M12 11h.01M15 11h.01" stroke="#fff" stroke-width="1.2" stroke-linecap="round"/>`,
  wildlife: c => `
    <path d="M4 13.5c0-4 3.3-7 7.5-7 3.2 0 5.5 1.8 6.3 4.4l2.7.9-2.4 1.5c-.4 4-3.6 6.7-7.6 6.7C6.8 20 4 17.3 4 13.5z" fill="var(--c-${c})"/>
    <path d="M6.5 14.5c1.8 1.9 5 2.2 7.6.3-1.5 2.6-5.6 3.1-7.6-.3z" fill="#fff" opacity=".55"/>
    <circle cx="14.6" cy="10.6" r="1.25" fill="#fff"/><circle cx="14.9" cy="10.7" r=".6" fill="#1b2024"/>
    <path d="M18.3 11.1l2.6.6-2.3 1.1z" fill="var(--amber)"/>
    <path d="M9 20.2v1.6M11.6 20.2v1.6" stroke="var(--c-${c})" stroke-width="1.3" stroke-linecap="round"/>`,
  crafts: c => `
    <path d="M8.5 5h7l-1 2.2c3 1.2 4.5 3.6 4.5 6.5 0 3.7-3 6.3-7 6.3s-7-2.6-7-6.3c0-2.9 1.5-5.3 4.5-6.5z" fill="var(--c-${c})"/>
    <path d="M6.2 12h11.6M6.6 15.3h10.8" stroke="#fff" stroke-width="1.2" stroke-linecap="round" opacity=".85"/>
    <path d="M9.4 13.6l1.3-1.1 1.3 1.1 1.3-1.1 1.3 1.1" fill="none" stroke="var(--amber)" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/>`,
  farms: c => `
    <ellipse cx="12" cy="19" rx="7.5" ry="2.6" ${T(c, .45)}/>
    <path d="M12 18.5V11" stroke="var(--c-${c})" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M12 12.2c0-3.4 2.3-5.7 6-5.7 0 3.5-2.4 5.7-6 5.7z" fill="var(--c-${c})"/>
    <path d="M12 13.8c0-2.8-1.9-4.7-5-4.7 0 2.9 2 4.7 5 4.7z" ${T(c, .7)}/>
    <path d="M13.3 10.6l2.6-2.3" stroke="#fff" stroke-width=".9" stroke-linecap="round" opacity=".8"/>`,
  adventure: c => `
    <path d="M3.5 19.5L12 5l8.5 14.5z" fill="var(--c-${c})"/>
    <path d="M12 9.6l-3.2 9.9h6.4z" fill="#fff" opacity=".9"/>
    <path d="M12 5V2.6" stroke="var(--c-${c})" stroke-width="1.3" stroke-linecap="round"/>
    <path d="M12.3 2.7l3 1-3 1z" fill="var(--amber)"/>
    <path d="M2.5 19.6h19" stroke="var(--c-${c})" stroke-width="1.4" stroke-linecap="round" opacity=".6"/>`,
  'night-sky': c => `
    <path d="M15.5 18.8A7.6 7.6 0 0 1 9 4.6a7 7 0 1 0 9.9 9.6 7.6 7.6 0 0 1-3.4 4.6z" fill="var(--c-${c})"/>
    <path d="M18 4.2l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z" fill="var(--amber)"/>
    <path d="M20.2 10.3l.4.9.9.4-.9.4-.4.9-.4-.9-.9-.4.9-.4z" fill="var(--amber)"/>
    <circle cx="9.3" cy="13.2" r="1" fill="#fff" opacity=".7"/><circle cx="11.6" cy="16" r=".7" fill="#fff" opacity=".6"/>`,
  drives: c => `
    <path d="M5 15.5l1.4-4.6c.3-1 1.2-1.6 2.2-1.6h6.8c1 0 1.9.6 2.2 1.6l1.4 4.6v2.3c0 .6-.5 1-1 1H6c-.6 0-1-.4-1-1z" fill="var(--c-${c})"/>
    <path d="M8 11.1h8l.9 3H7.1z" fill="#fff" opacity=".85"/>
    <circle cx="8.3" cy="18.8" r="1.9" fill="#1b2024"/><circle cx="15.7" cy="18.8" r="1.9" fill="#1b2024"/>
    <circle cx="8.3" cy="18.8" r=".7" fill="#fff"/><circle cx="15.7" cy="18.8" r=".7" fill="#fff"/>
    <circle cx="6.6" cy="15.9" r=".8" fill="var(--amber)"/><circle cx="17.4" cy="15.9" r=".8" fill="var(--amber)"/>`,
};

/** A cute category icon. `badge` puts it on a soft tinted round tile. */
export function cuteIcon(cat, size = 20, badge = false) {
  const draw = CUTE[cat] || CUTE.hills;
  const svg = `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" class="cute">${draw(cat)}</svg>`;
  const pad = Math.round(size * 0.24), rad = Math.round(size * 0.42);
  return badge ? `<span class="cute-badge" style="--cb:var(--c-${cat});padding:${pad}px;border-radius:${rad}px">${svg}</span>` : svg;
}

// Weather, in the same soft filled style.
const WX = {
  sun: '<circle cx="12" cy="12" r="5" fill="var(--amber)"/><g stroke="var(--amber)" stroke-width="1.8" stroke-linecap="round"><path d="M12 2.8v1.8M12 19.4v1.8M2.8 12h1.8M19.4 12h1.8M5.5 5.5l1.3 1.3M17.2 17.2l1.3 1.3M5.5 18.5l1.3-1.3M17.2 6.8l1.3-1.3"/></g><circle cx="10.3" cy="11.3" r=".7" fill="#4a2c06"/><circle cx="13.7" cy="11.3" r=".7" fill="#4a2c06"/><path d="M10.4 13.4c.9.8 2.3.8 3.2 0" stroke="#4a2c06" stroke-width=".9" fill="none" stroke-linecap="round"/>',
  partsun: '<circle cx="9" cy="9" r="4" fill="var(--amber)"/><path d="M7.5 19h9.5a3.6 3.6 0 0 0 .3-7.2 5 5 0 0 0-9.5 1.3A3 3 0 0 0 7.5 19z" fill="#e8edf0"/>',
  cloud: '<path d="M7 18.5h10.5a4 4 0 0 0 .4-8 5.6 5.6 0 0 0-10.7 1.6A3.3 3.3 0 0 0 7 18.5z" fill="#cfd8de"/>',
  fog: '<path d="M7 13h10.5a4 4 0 0 0 .4-8 5.6 5.6 0 0 0-10.7 1.6A3.3 3.3 0 0 0 7 13z" fill="#cfd8de"/><path d="M4 16.5h16M6 19.5h12" stroke="#a9b6be" stroke-width="1.6" stroke-linecap="round"/>',
  rain: '<path d="M7 13.5h10.5a4 4 0 0 0 .4-8 5.6 5.6 0 0 0-10.7 1.6A3.3 3.3 0 0 0 7 13.5z" fill="#cfd8de"/><g fill="#5fb7e6"><path d="M8.5 16.2c.6 1 1 1.6 1 2.1a1 1 0 0 1-2 0c0-.5.4-1.1 1-2.1z"/><path d="M12.5 16.2c.6 1 1 1.6 1 2.1a1 1 0 0 1-2 0c0-.5.4-1.1 1-2.1z"/><path d="M16.5 16.2c.6 1 1 1.6 1 2.1a1 1 0 0 1-2 0c0-.5.4-1.1 1-2.1z"/></g>',
  storm: '<path d="M7 13h10.5a4 4 0 0 0 .4-8 5.6 5.6 0 0 0-10.7 1.6A3.3 3.3 0 0 0 7 13z" fill="#a9b6be"/><path d="M12.6 13.5l-2.4 4.2h2.6l-1.6 3.8 4.2-5.2h-2.6l1.6-2.8z" fill="var(--amber)"/>',
  snow: '<path d="M7 13h10.5a4 4 0 0 0 .4-8 5.6 5.6 0 0 0-10.7 1.6A3.3 3.3 0 0 0 7 13z" fill="#cfd8de"/><g fill="#9fd3f0"><circle cx="9" cy="17" r="1.2"/><circle cx="13" cy="19" r="1.2"/><circle cx="16" cy="16.5" r="1.2"/></g>',
};
export const cuteWeather = kind => `<svg class="wx cute" viewBox="0 0 24 24" aria-hidden="true">${WX[kind] || WX.cloud}</svg>`;
