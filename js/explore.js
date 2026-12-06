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

export const SORTS = [['az', 'A–Z'], ['big', 'Biggest'], ['cities', 'Cities']];
/** The list in the order asked for. A to Z is the default; the others put the largest first. */
export function sortCountries(list, sort = 'az') {
  const by = { az: (a, b) => a.n.localeCompare(b.n), big: (a, b) => (b.pop || 0) - (a.pop || 0) || a.n.localeCompare(b.n), cities: (a, b) => b.k - a.k || a.n.localeCompare(b.n) }[sort] || (() => 0);
  return [...list].sort(by);
}
/** [[south, west], [north, east]] around some countries, for the map to fly to. */
export function boundsOf(list) {
  const pts = list.filter(c => c.lat != null);
  if (!pts.length) return null;
  return [[Math.min(...pts.map(c => c.lat)), Math.min(...pts.map(c => c.lng))], [Math.max(...pts.map(c => c.lat)), Math.max(...pts.map(c => c.lng))]];
}

export function countryRowsHtml(list, { sort = 'az', letters = false } = {}) {
  if (!list.length) return '<p class="lede nores">No country or territory matches that. Check the spelling.</p>';
  let last = '';
  return `<ul class="country-list" role="list">${sortCountries(list, sort).map(c => {
    const L = letters && sort === 'az' ? fold(c.n)[0]?.toUpperCase() : '';
    const head = L && L !== last ? `<li class="letter" role="presentation" aria-hidden="true">${L}</li>` : ''; if (L) last = L;
    const sub = [c.r, c.t ? 'territory' : '', c.pop ? people(c.pop) : '', `${c.k} ${c.k === 1 ? 'city' : 'cities'}`].filter(Boolean).join(' · ');
    return `${head}<li><button class="country" data-excountry="${esc(c.c)}">
    <span class="country-flag" aria-hidden="true">${flag(c.c)}</span>
    <span class="country-txt"><b>${esc(c.n)}</b><small>${esc(sub)}</small></span>
    <svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button></li>`;
  }).join('')}</ul>`;
}

/** The little row of countries you opened last, newest first. */
export function recentHtml(idx, recent) {
  const rows = (recent || []).map(iso => idx.countries.find(c => c.c === iso)).filter(Boolean).slice(0, 8);
  if (!rows.length) return '';
  return `<div class="recent-row" role="group" aria-label="Opened recently"><span class="small muted">Recent</span>${rows.map(c => `<button class="chip small" data-excountry="${esc(c.c)}"><span aria-hidden="true">${flag(c.c)}</span> ${esc(c.n)}</button>`).join('')}</div>`;
}

const viewSeg = (st, key, a, b) => `<div class="seg exview" role="group" aria-label="View">${[a, b].map(([v, n, icon]) => `<button data-${key}="${v}" aria-pressed="${(st[key === 'exview' ? 'view' : 'cview'] || 'list') === v}">${icon}${n}</button>`).join('')}</div>`;
const ICON_LIST = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/></svg>';
const ICON_MAP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14"/></svg>';

export function exploreHtml(idx, st, progress = null) {
  const list = filterCountries(idx, st), total = idx.countries.reduce((n, c) => n + c.k, 0);
  const regions = ['All', ...REGION_LIST.filter(r => idx.countries.some(c => c.r === r))];
  const regionN = r => (r === 'All' ? idx.countries.length : idx.countries.filter(c => c.r === r).length);
  const mapView = st.view === 'map';
  return `<div class="ex-top"><div><h1 class="title">Explore</h1>
      <p class="lede">Pick a country, then one of its cities. Radius shows what is worth doing within 300 km of it.</p></div></div>
    <div class="ex-stats" aria-label="What is here"><span><b>${idx.countries.length}</b> countries and territories</span><span><b>${num(total)}</b> cities</span>${progress ? `<span class="done"><b>${progress.n}</b> visited</span>` : ''}</div>
    ${progress ? `<div class="xprog-bar" role="img" aria-label="${progress.n} of ${progress.total} countries explored"><i style="width:${Math.max(progress.n ? 3 : 0, progress.pct)}%"></i></div>` : ''}
    <div class="ex-controls">${viewSeg(st, 'exview', ['list', 'List', ICON_LIST], ['map', 'Map', ICON_MAP])}
      <button class="btn quiet surprise-c" data-act="exsurprise"><svg viewBox="0 0 24 24" aria-hidden="true" width="18" height="18"><rect x="4" y="4" width="16" height="16" rx="4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="9" cy="9" r="1.3" fill="currentColor"/><circle cx="15" cy="15" r="1.3" fill="currentColor"/></svg>Surprise me</button></div>
    <div class="searchbox exbox"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>
      <input id="exq" type="search" value="${esc(st.q)}" placeholder="Search a country or territory" autocomplete="off" spellcheck="false" aria-label="Search countries and territories"></div>
    <div class="region-row" role="group" aria-label="Region">${regions.map(r => `<button class="chip" data-exregion="${esc(r)}" aria-pressed="${r === st.region}">${esc(r)} <span class="n">${regionN(r)}</span></button>`).join('')}</div>
    ${mapView ? '' : recentHtml(idx, st.recent)}
    ${mapView ? '' : `<div class="ex-sortrow"><p class="small muted" id="ex-count" role="status">${list.length} shown</p><div class="seg sortseg" role="group" aria-label="Sort">${SORTS.map(([v, n]) => `<button data-exsort="${v}" aria-pressed="${(st.sort || 'az') === v}">${n}</button>`).join('')}</div></div>`}
    ${mapView ? `<div class="exmap-wrap"><div class="exmap" id="ex-map" role="application" aria-label="Map of countries. Tap a circle to preview a country."></div><div class="exmap-card" id="ex-card" hidden></div></div><p class="small muted" id="ex-count" role="status">${list.length} shown. Zoom in to see names.</p>`
      : `<div id="ex-list">${countryRowsHtml(list, { sort: st.sort || 'az', letters: !st.q })}</div>`}`;
}

/** The card under the map for the country just tapped; cities fill in once they have loaded. */
export function countryCardHtml(c, cities) {
  const top = (cities || []).slice(0, 3).map(r => esc(r[0])).join(', ');
  return `<div class="exc-head"><span class="country-flag" aria-hidden="true">${flag(c.c)}</span><div class="country-txt"><b>${esc(c.n)}</b><small>${esc(c.r)}${c.t ? ' · territory' : ''} · ${c.k} ${c.k === 1 ? 'city' : 'cities'}${c.pop ? ` · ${people(c.pop)}` : ''}</small></div>
    <button class="btn" data-excountry="${esc(c.c)}">Open</button></div>${top ? `<p class="small muted">Biggest: ${top}</p>` : ''}`;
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
  const cap = data?.p.find(r => r[4]), pop = data ? data.p.reduce((n, r) => n + (r[3] || 0), 0) : 0;
  const mapView = st.cview === 'map';
  const top3 = data && !st.q2 && !mapView && data.p.length >= 6 ? data.p.slice(0, 3).map((r, i) => `<button class="topcity" data-excity="${i}"><span class="tc-rank" aria-hidden="true">${i + 1}</span><b>${esc(r[0])}</b><small>${r[4] ? 'Capital · ' : ''}${esc(people(r[3]) || 'Major city')}</small></button>`).join('') : '';
  return `<button class="back" data-act="exback"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>All countries</button>
    <div class="country-head"><span class="country-flag big" aria-hidden="true">${flag(c.c)}</span>
      <div><h1 class="title" id="ex-title" tabindex="-1">${esc(c.n)}</h1><p class="small muted">${esc(c.r)}${c.t ? ' · territory' : ''}</p></div></div>
    <div class="ex-stats" aria-label="${esc(c.n)} at a glance"><span><b>${c.k}</b> major ${c.k === 1 ? 'city' : 'cities'}</span>${pop ? `<span><b>${esc(people(pop))}</b> in them</span>` : ''}${cap ? `<span>Capital <b>${esc(cap[0])}</b></span>` : ''}</div>
    ${data ? `${viewSeg(st, 'excview', ['list', 'List', ICON_LIST], ['map', 'Map', ICON_MAP])}
      ${data.p.length > 8 ? `<div class="searchbox exbox"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>
      <input id="exq2" type="search" value="${esc(st.q2)}" placeholder="Search cities in ${esc(c.n)}" autocomplete="off" spellcheck="false" aria-label="Search cities in ${esc(c.n)}"></div>` : ''}
      ${mapView ? `<div class="exmap-wrap"><div class="exmap" id="ex-cmap" role="application" aria-label="Map of the cities of ${esc(c.n)}. Tap a number to preview a city."></div><div class="exmap-card" id="ex-ccard" hidden></div></div>`
      : `${top3 ? `<div class="topcities" role="group" aria-label="Biggest cities">${top3}</div>` : ''}
      <p class="small muted">Tap a city and Radius scans 0 to 300 km around it.</p>
      <div id="ex-places">${cityRowsHtml(rows, origin, st.shown)}</div>`}
      ${nearbyBlock(idx, c)}
      <p class="small muted xp-foot">Largest cities first. Data from GeoNames.</p>`
    : '<div class="xp-skel" aria-busy="true" role="status"><span class="sr">Loading cities</span>' + '<i class="skel"></i>'.repeat(8) + '</div>'}`;
}

/** The card under a country's map for the city just tapped. */
export function cityCardHtml(r, rank, origin) {
  const km = origin ? haversineKm(origin, { lat: r[1], lng: r[2] }) : null;
  return `<div class="exc-head"><span class="tc-rank big" aria-hidden="true">${rank}</span><div class="country-txt"><b>${esc(r[0])}</b><small>${[r[4] ? 'Capital' : '', people(r[3]), km != null && km >= 5 ? `${num(km)} km from you` : ''].filter(Boolean).join(' · ')}</small></div>
    <button class="btn" data-excity="${rank - 1}">Explore</button></div>`;
}
