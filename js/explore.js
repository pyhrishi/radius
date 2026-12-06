// Explore: every country and territory, and its most famous places. The data is built ahead of time
// (tools/build-explore.mjs) into explore/index.json and explore/<ISO2>.json, so this screen is just fast files.

import { flag, fold } from './worldcities.js';
import { haversineKm } from './engine/geo.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const REGION_LIST = ['Africa', 'Asia', 'Europe', 'North America', 'South America', 'Oceania'];
export const PAGE = 40;

let indexPromise; const countries = new Map();
export function loadIndex(fetchT) {
  indexPromise ||= fetchT('explore/index.json', {}, 15000).then(r => (r.ok ? r.json() : null)).catch(() => null).then(j => { if (!j?.countries?.length) indexPromise = null; return j?.countries?.length ? j : null; });
  return indexPromise;
}
export function loadCountry(iso, fetchT) {
  if (!countries.has(iso)) countries.set(iso, fetchT(`explore/${iso}.json`, {}, 15000).then(r => (r.ok ? r.json() : null)).catch(() => null).then(j => { if (!j) countries.delete(iso); return j; }));
  return countries.get(iso);
}

export const thumb = (file, w = 160) => (file ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=${w}` : '');
const num = n => Math.round(n).toLocaleString('en-US');

// ---------- the country list ----------

export function filterCountries(idx, { region = 'All', q = '' } = {}) {
  const f = fold(q);
  return idx.countries.filter(c => (region === 'All' || c.r === region) && (!f || fold(c.n).includes(f) || c.c.toLowerCase() === f));
}

export function countryRowsHtml(list) {
  if (!list.length) return '<p class="lede nores">No country or territory matches that. Check the spelling.</p>';
  return `<ul class="country-list" role="list">${list.map(c => `<li><button class="country" data-excountry="${esc(c.c)}">
    <span class="country-flag" aria-hidden="true">${flag(c.c)}</span>
    <span class="country-txt"><b>${esc(c.n)}</b><small>${esc(c.r)}${c.t ? ' · territory' : ''} · ${c.k} places</small></span>
    <svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button></li>`).join('')}</ul>`;
}

export function exploreHtml(idx, st, progress = null) {
  const list = filterCountries(idx, st), total = idx.countries.reduce((n, c) => n + c.k, 0);
  const regions = ['All', ...REGION_LIST.filter(r => idx.countries.some(c => c.r === r))];
  return `<h1 class="title">Explore</h1>
    <p class="lede">The most famous places in every country and territory, ranked by how many languages Wikipedia covers them in.</p>
    ${progress ? `<div class="xprog" role="group" aria-label="Your progress"><div class="xprog-bar" role="img" aria-label="${progress.n} of ${progress.total} countries explored"><i style="width:${Math.max(progress.n ? 3 : 0, progress.pct)}%"></i></div><p class="small"><b>${progress.n}</b> of ${progress.total} countries explored<span class="muted"> · save or mark a place to count a country</span></p></div>` : ''}
    <div class="seg exview" role="group" aria-label="View"><button data-exview="list" aria-pressed="${st.view !== 'map'}">List</button><button data-exview="map" aria-pressed="${st.view === 'map'}">World map</button></div>
    <div class="searchbox exbox"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>
      <input id="exq" type="search" value="${esc(st.q)}" placeholder="Search a country or territory" autocomplete="off" spellcheck="false" aria-label="Search countries and territories"></div>
    <div class="region-row" role="group" aria-label="Region">${regions.map(r => `<button class="chip" data-exregion="${esc(r)}" aria-pressed="${r === st.region}">${esc(r)}</button>`).join('')}</div>
    <p class="small muted" id="ex-count" role="status">${list.length} countries and territories · ${num(total)} places in all</p>
    ${st.view === 'map' ? '<div class="exmap" id="ex-map" role="application" aria-label="Map of countries. Tap a circle to open a country."></div>' : `<div id="ex-list">${countryRowsHtml(list)}</div>`}`;
}

// ---------- one country ----------

export function matchingRows(data, kinds, { group = 'all', q = '', inside = false, origin = null, radius = 300 } = {}) {
  const f = fold(q);
  return data.p.map((r, i) => ({ r, rank: i + 1 })).filter(({ r }) => (group === 'all' || kinds[r[5]]?.[1] === group) && (!f || fold(r[1]).includes(f) || fold(kinds[r[5]]?.[0]).includes(f))
    && (!inside || !origin || haversineKm(origin, { lat: r[2], lng: r[3] }) <= radius));
}

export function placeRowsHtml(rows, kinds, origin, shown) {
  if (!rows.length) return '<p class="lede nores">Nothing here matches. Try another kind or clear the search.</p>';
  const part = rows.slice(0, shown);
  return `<ul class="xp-list" role="list">${part.map(({ r, rank }) => {
    const km = origin ? haversineKm(origin, { lat: r[2], lng: r[3] }) : null;
    return `<li><button class="xp" data-explace="${esc(r[0])}">
      <span class="xp-rank" aria-hidden="true">${rank}</span>
      <span class="xp-img">${r[6] ? `<img class="xp-thumb" loading="lazy" decoding="async" alt="" src="${esc(thumb(r[6]))}">` : ''}</span>
      <span class="xp-txt"><b>${esc(r[1])}</b><small>${esc(kinds[r[5]]?.[0] || 'Place')} · ${r[4]} languages${km != null ? ` · ${km < 5 ? 'right here' : km < 1000 ? `${num(km)} km from you` : `${num(km)} km away`}` : ''}</small></span>
      <svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button></li>`;
  }).join('')}</ul>${rows.length > shown ? `<button class="btn quiet wide" data-exmore="1">Show ${Math.min(PAGE, rows.length - shown)} more of ${rows.length - shown} left</button>` : ''}`;
}

export function topTenHtml(data, kinds) {
  const top = data.p.slice(0, 10);
  return `<section class="xtop" aria-labelledby="xtop-h"><h2 class="sec" id="xtop-h">Top ${top.length}</h2><div class="shelf">${top.map((r, i) => `<button class="xcard" data-explace="${esc(r[0])}" aria-label="${esc(`${i + 1}. ${r[1]}, ${kinds[r[5]]?.[0] || 'Place'}`)}">
    ${r[6] ? `<img class="xp-thumb" loading="lazy" decoding="async" alt="" src="${esc(thumb(r[6], 320))}">` : ''}<span class="xcard-shade"></span><span class="xcard-n" aria-hidden="true">${i + 1}</span><span class="xcard-t" aria-hidden="true"><b>${esc(r[1])}</b><small>${esc(kinds[r[5]]?.[0] || 'Place')}</small></span></button>`).join('')}</div></section>`;
}

/** The n countries whose middles are closest to c, with the distance in km. */
export function nearbyCountries(idx, c, n = 5) {
  const d = (a, b) => { const r = x => x * Math.PI / 180, dl = r(b.lat - a.lat), dg = r(b.lng - a.lng), h = Math.sin(dl / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dg / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
  return idx.countries.filter(x => x.c !== c.c && !x.t && x.lat != null).map(x => ({ c: x, km: Math.round(d(c, x)) })).sort((a, b) => a.km - b.km).slice(0, n);
}

export function countryHtml(idx, c, data, st, origin) {
  const kinds = idx.kinds, rows = data ? matchingRows(data, kinds, { ...st, origin }) : [];
  const counts = { all: data?.p.length || 0 };
  for (const [g] of idx.groups) counts[g] = data ? data.p.filter(r => kinds[r[5]]?.[1] === g).length : 0;
  return `<button class="back" data-act="exback"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>All countries</button>
    <div class="country-head"><span class="country-flag big" aria-hidden="true">${flag(c.c)}</span>
      <div><h1 class="title" id="ex-title" tabindex="-1">${esc(c.n)}</h1><p class="small muted">${esc(c.r)}${c.t ? ' · territory' : ''} · ${c.k} famous places</p></div></div>
    ${data ? `<div class="searchbox exbox"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>
      <input id="exq2" type="search" value="${esc(st.q2)}" placeholder="Search ${esc(c.n)}" autocomplete="off" spellcheck="false" aria-label="Search places in ${esc(c.n)}"></div>
      ${data.p.length > 5 && st.group === 'all' && !st.q2 && !st.inside ? topTenHtml(data, kinds) : ''}
      <div class="region-row" role="group" aria-label="Kind of place">${origin ? `<button class="chip" data-exinside="1" aria-pressed="${!!st.inside}">Within 300 km of me</button>` : ''}<button class="chip" data-exgroup="all" aria-pressed="${st.group === 'all'}">All <span class="n">${counts.all}</span></button>${idx.groups.filter(([g]) => counts[g]).map(([g, label]) => `<button class="chip" data-exgroup="${g}" aria-pressed="${st.group === g}">${esc(label)} <span class="n">${counts[g]}</span></button>`).join('')}</div>
      <div id="ex-places">${placeRowsHtml(rows, kinds, origin, st.shown)}</div>
      ${nearbyBlock(idx, c)}
      <p class="small muted xp-foot">Ranked by how many Wikipedia languages cover each place. Data from Wikidata.</p>`
    : '<div class="xp-skel" aria-busy="true" role="status"><span class="sr">Loading places</span>' + '<i class="skel"></i>'.repeat(8) + '</div>'}`;
}

/** An Explore row as the same kind of record the scan produces, so the normal place page can open it. */
export function rowToCandidate(row, kinds) {
  const [qid, name, lat, lng, links, ki, img, enwiki] = row, kind = kinds[ki] || [];
  return { src: 'wikidata', srcId: qid, name, lat, lng, types: kind[2] ? [`wd:${kind[2]}`] : [], desc: kind[0] || '', wikidata: qid, sitelinks: links,
    url: `https://www.wikidata.org/wiki/${qid}`, enwiki: enwiki || null, image: img ? `http://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(img)}` : null };
}

function nearbyBlock(idx, c) {
  const near = nearbyCountries(idx, c);
  if (!near.length || c.lat == null) return '';
  return `<div class="block nearby"><h3>Nearby countries</h3><div class="scroller" role="group" aria-label="Nearby countries">${near.map(({ c: x, km }) =>
    `<button class="chip" data-excountry="${esc(x.c)}"><span aria-hidden="true">${flag(x.c)}</span> ${esc(x.n)} <span class="n">${km.toLocaleString('en-IN')} km</span></button>`).join('')}</div></div>`;
}
