// Explore: every country and territory, and up to 200 of its major cities. Pick a city and Radius scans 0 to 300 km around it.
// The data is built ahead of time (tools/build-cities.mjs) into explore/index.json and explore/<ISO2>.json, so this screen is just fast files.

import { flag, fold } from './worldcities.js';
import { haversineKm } from './engine/geo.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const REGION_LIST = ['Africa', 'Asia', 'Europe', 'North America', 'South America', 'Oceania', 'Antarctica'];
export const PAGE = 50;

let indexPromise; const countries = new Map();
export function loadIndex(fetchT) {
  indexPromise ||= fetchT('explore/index.json', {}, 15000).then(r => (r.ok ? r.json() : null)).catch(() => null).then(j => { if (!j?.countries?.length) indexPromise = null; return j?.countries?.length ? j : null; });
  return indexPromise;
}
export function loadCountry(iso, fetchT) {
  if (!countries.has(iso)) countries.set(iso, fetchT(`explore/${iso}.json`, {}, 15000).then(r => (r.ok ? r.json() : null)).catch(() => null).then(j => { if (!j) countries.delete(iso); return j; }));
  return countries.get(iso);
}

const num = n => Math.round(n).toLocaleString('en-US');
/** 12,691,836 -> "12.7 million", 48,200 -> "48,200", 0 -> "" */
export function people(n) {
  if (!n) return '';
  if (n >= 1e6) return `${(Math.round(n / 1e5) / 10).toLocaleString('en-US')} million`;
  return num(n);
}

// ---------- the country list ----------

export function filterCountries(idx, { region = 'All', q = '' } = {}) {
  const f = fold(q);
  return idx.countries.filter(c => (region === 'All' || c.r === region) && (!f || fold(c.n).includes(f) || c.c.toLowerCase() === f));
}

export function countryRowsHtml(list) {
  if (!list.length) return '<p class="lede nores">No country or territory matches that. Check the spelling.</p>';
  return `<ul class="country-list" role="list">${list.map(c => `<li><button class="country" data-excountry="${esc(c.c)}">
    <span class="country-flag" aria-hidden="true">${flag(c.c)}</span>
    <span class="country-txt"><b>${esc(c.n)}</b><small>${esc(c.r)}${c.t ? ' · territory' : ''} · ${c.k} ${c.k === 1 ? 'city' : 'cities'}</small></span>
    <svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button></li>`).join('')}</ul>`;
}

export function exploreHtml(idx, st, progress = null) {
  const list = filterCountries(idx, st), total = idx.countries.reduce((n, c) => n + c.k, 0);
  const regions = ['All', ...REGION_LIST.filter(r => idx.countries.some(c => c.r === r))];
  return `<h1 class="title">Explore</h1>
    <p class="lede">Pick a country, then one of its major cities. Radius shows everything worth doing within 300 km of it.</p>
    ${progress ? `<div class="xprog" role="group" aria-label="Your progress"><div class="xprog-bar" role="img" aria-label="${progress.n} of ${progress.total} countries explored"><i style="width:${Math.max(progress.n ? 3 : 0, progress.pct)}%"></i></div><p class="small"><b>${progress.n}</b> of ${progress.total} countries explored<span class="muted"> · save or mark a place to count a country</span></p></div>` : ''}
    <div class="seg exview" role="group" aria-label="View"><button data-exview="list" aria-pressed="${st.view !== 'map'}">List</button><button data-exview="map" aria-pressed="${st.view === 'map'}">World map</button></div>
    <div class="searchbox exbox"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>
      <input id="exq" type="search" value="${esc(st.q)}" placeholder="Search a country or territory" autocomplete="off" spellcheck="false" aria-label="Search countries and territories"></div>
    <div class="region-row" role="group" aria-label="Region">${regions.map(r => `<button class="chip" data-exregion="${esc(r)}" aria-pressed="${r === st.region}">${esc(r)}</button>`).join('')}</div>
    <p class="small muted" id="ex-count" role="status">${list.length} countries and territories · ${num(total)} cities in all</p>
    ${st.view === 'map' ? '<div class="exmap" id="ex-map" role="application" aria-label="Map of countries. Tap a circle to open a country."></div>' : `<div id="ex-list">${countryRowsHtml(list)}</div>`}`;
}

// ---------- one country ----------

/** The country's cities, biggest first, with their rank; filtered by the search box. */
export function matchingRows(data, { q = '' } = {}) {
  const f = fold(q);
  return data.p.map((r, i) => ({ r, rank: i + 1 })).filter(({ r }) => !f || fold(r[0]).includes(f));
}

export function cityRowsHtml(rows, origin, shown) {
  if (!rows.length) return '<p class="lede nores">No city matches that. Check the spelling.</p>';
  const part = rows.slice(0, shown);
  return `<ul class="xp-list" role="list">${part.map(({ r, rank }) => {
    const km = origin ? haversineKm(origin, { lat: r[1], lng: r[2] }) : null;
    const meta = [r[4] ? 'Capital' : '', people(r[3]), km != null && km >= 5 ? `${num(km)} km from you` : km != null ? 'right here' : ''].filter(Boolean).join(' · ');
    return `<li><button class="xp" data-excity="${rank - 1}">
      <span class="xp-rank" aria-hidden="true">${rank}</span>
      <span class="xp-txt"><b>${esc(r[0])}</b><small>${esc(meta)}</small></span>
      <span class="xp-go" aria-hidden="true">Explore</span>
      <svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button></li>`;
  }).join('')}</ul>${rows.length > shown ? `<button class="btn quiet wide" data-exmore="1">Show ${Math.min(PAGE, rows.length - shown)} more of ${rows.length - shown} left</button>` : ''}`;
}

/** The n countries whose middles are closest to c, with the distance in km. */
export function nearbyCountries(idx, c, n = 5) {
  const d = (a, b) => { const r = x => x * Math.PI / 180, dl = r(b.lat - a.lat), dg = r(b.lng - a.lng), h = Math.sin(dl / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dg / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
  return idx.countries.filter(x => x.c !== c.c && !x.t && x.lat != null).map(x => ({ c: x, km: Math.round(d(c, x)) })).sort((a, b) => a.km - b.km).slice(0, n);
}

function nearbyBlock(idx, c) {
  const near = nearbyCountries(idx, c);
  if (!near.length || c.lat == null) return '';
  return `<div class="block nearby"><h3>Nearby countries</h3><div class="scroller" role="group" aria-label="Nearby countries">${near.map(({ c: x, km }) =>
    `<button class="chip" data-excountry="${esc(x.c)}"><span aria-hidden="true">${flag(x.c)}</span> ${esc(x.n)} <span class="n">${km.toLocaleString('en-IN')} km</span></button>`).join('')}</div></div>`;
}

export function countryHtml(idx, c, data, st, origin) {
  const rows = data ? matchingRows(data, { q: st.q2 }) : [];
  return `<button class="back" data-act="exback"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>All countries</button>
    <div class="country-head"><span class="country-flag big" aria-hidden="true">${flag(c.c)}</span>
      <div><h1 class="title" id="ex-title" tabindex="-1">${esc(c.n)}</h1><p class="small muted">${esc(c.r)}${c.t ? ' · territory' : ''} · ${c.k} major ${c.k === 1 ? 'city' : 'cities'}</p></div></div>
    ${data ? `${data.p.length > 8 ? `<div class="searchbox exbox"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>
      <input id="exq2" type="search" value="${esc(st.q2)}" placeholder="Search cities in ${esc(c.n)}" autocomplete="off" spellcheck="false" aria-label="Search cities in ${esc(c.n)}"></div>` : ''}
      <p class="small muted">Tap a city and Radius scans 0 to 300 km around it.</p>
      <div id="ex-places">${cityRowsHtml(rows, origin, st.shown)}</div>
      ${nearbyBlock(idx, c)}
      <p class="small muted xp-foot">Largest cities first. Data from GeoNames.</p>`
    : '<div class="xp-skel" aria-busy="true" role="status"><span class="sr">Loading cities</span>' + '<i class="skel"></i>'.repeat(8) + '</div>'}`;
}
