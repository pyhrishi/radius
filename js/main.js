// Radius: things worth a day out, 20 km to 4.5 hours from wherever you are.
import { buildAreaLive, CAT_NAME } from './area.js';
import { areaKey, haversineKm } from './engine/geo.js';
import { estimateMins } from './engine/drive.js';
import { CATEGORIES } from './engine/config.js';
import * as store from './store.js';

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtMins = m => (m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${m % 60 ? ' ' + String(m % 60).padStart(2, '0') : ''}`);
const BANDS = [['all', 'Any time'], ['2', 'Under 2 h'], ['3', '2 to 3 h'], ['4', '3 to 4.5 h']];
const inBandFilter = (p, b) => b === 'all' || (b === '2' ? p.driveMins < 120 : b === '3' ? p.driveMins >= 120 && p.driveMins < 180 : p.driveMins >= 180);
const SORTS = [['near', 'Nearest'], ['gems', 'Least known'], ['famous', 'Best known']];

const ICON = {
  water: '<path d="M12 3c3 4 6 7.5 6 11a6 6 0 0 1-12 0c0-3.5 3-7 6-11z"/>',
  hills: '<path d="M3 19l6-10 4 6 2-3 6 7z"/>',
  history: '<path d="M4 20V9l3-2 3 2V6l2-2 2 2v3l3-2 3 2v11zM10 20v-4h4v4"/>',
  spiritual: '<path d="M12 3l2 4h-4zM7 21V11l5-4 5 4v10zM10 21v-5h4v5"/>',
  wildlife: '<path d="M5 13c0-4 3-7 7-7s7 3 7 7-3 6-7 6-7-2-7-6zM9 11h.01M15 11h.01M10 15c1 1 3 1 4 0"/>',
  crafts: '<path d="M14 4l6 6-9 9H5v-6zM12 6l6 6"/>',
  farms: '<path d="M12 21V9M12 9c0-3 2-5 5-5 0 3-2 5-5 5zM12 13c0-3-2-5-5-5 0 3 2 5 5 5z"/>',
  adventure: '<path d="M4 20l8-16 8 16zM12 4v6"/>',
  'night-sky': '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  drives: '<path d="M5 17h14l-1.5-6h-11zM7 17v2M17 17v2M8 11l1.5-4h5L16 11"/>',
};
const icon = (cat, color) => `<svg viewBox="0 0 24 24" style="stroke:${color}">${ICON[cat] || ICON.hills}</svg>`;
const catColor = c => `var(--c-${c})`;
const photo = (p, w = 500) => p.image ? p.image.replace(/^http:/, 'https:') + `?width=${w}` : null;

const S = {
  origin: null, label: '', sub: '', mode: 'gps', places: [], city: null, building: false, phase: '', key: null,
  view: 'discover', cat: 'all', band: 'all', hiddenOnly: false, sort: 'near', shown: 40, abort: null, map: null,
};

// ---------- location ----------
async function locate() {
  setWhere('Finding you…', 'Allow location to see what is around you');
  if (!('geolocation' in navigator)) return askPlace();
  navigator.geolocation.getCurrentPosition(async pos => {
    const o = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    S.mode = 'gps';
    setOrigin(o, 'Near you', '');
    reverseName(o).then(n => { if (n && S.mode === 'gps') { S.label = `Near you · ${n}`; renderWhere(); } });
  }, () => askPlace('Location is off. Pick a place instead.'), { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 });
}

async function reverseName(o) {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&lat=${o.lat}&lon=${o.lng}&accept-language=en`);
    const j = await r.json();
    const a = j.address || {};
    return a.city || a.town || a.county || a.state_district || a.state || j.name || '';
  } catch { return ''; }
}

function setWhere(label, sub) { S.label = label; S.sub = sub; renderWhere(); }
function renderWhere() {
  $('#whereLabel').textContent = S.label;
  $('#whereSub').textContent = S.sub || (S.city ? `Skipping ${S.city.name} · 20 km to 4.5 h away` : '20 km to 4.5 h away');
}

async function setOrigin(o, label, sub) {
  S.origin = o; S.label = label; S.sub = sub; renderWhere();
  S.abort?.abort();
  S.key = areaKey(o);
  store.setPref('last', { origin: o, label, mode: S.mode });
  const cached = await store.getArea(S.key);
  if (cached && Date.now() - cached.savedAt < 30 * 864e5) {
    applyArea(cached);
    renderAll();
    if (cached.partial) build(o);
    return;
  }
  S.places = []; S.city = null;
  build(o);
}

function applyArea(a) {
  // drive times are from the cached origin; recompute from where you actually are
  S.places = a.places.map(p => ({ ...p, crowKm: Math.round(haversineKm(S.origin, p) * 10) / 10 }))
    .map(p => ({ ...p, driveMins: estimateMins(p.crowKm) })).sort((x, y) => x.driveMins - y.driveMins);
  S.city = a.city;
}

async function build(o) {
  S.building = true; S.abort = new AbortController();
  const signal = S.abort.signal;
  showProgress(0, 'Asking Wikidata…');
  renderAll();
  let lastRender = 0;
  try {
    await buildAreaLive(o, {
      signal,
      onUpdate: st => {
        if (signal.aborted) return;
        S.places = st.places; S.city = st.city;
        const pct = Math.round((st.done / st.total) * 100);
        showProgress(pct, st.phase === 'done' ? '' : `Scanning OpenStreetMap · ${pct}%`);
        renderWhere();
        const now = Date.now();
        if (st.phase !== 'osm' || now - lastRender > 1500) { lastRender = now; renderAll(); }
        store.putArea(S.key, { places: slim(st.places), city: st.city, origin: o, savedAt: Date.now(), partial: st.phase !== 'done' });
      },
    });
  } catch (e) { console.error(e); }
  if (!signal.aborted) { S.building = false; hideProgress(); renderAll(); }
}

const slim = ps => ps.map(p => ({
  id: p.id, name: p.name, aliases: p.aliases, lat: p.lat, lng: p.lng, dir: p.dir, crowKm: p.crowKm, driveMins: p.driveMins,
  primary: p.primary, cats: p.cats, fame: p.fame, gemLabel: p.gemLabel, trust: p.trust, trustWhy: p.trustWhy, sitelinks: p.sitelinks,
  wikidata: p.wikidata, enwiki: p.enwiki, image: p.image, desc: p.desc, ele: p.ele, fee: p.fee, openingHours: p.openingHours,
  osmUrl: p.osmUrl, sources: p.sources,
}));

function showProgress(pct, text) { $('#progress').hidden = false; $('#bar').style.setProperty('--p', pct + '%'); $('#progressText').textContent = text; }
function hideProgress() { $('#progress').hidden = true; }

// ---------- views ----------
function renderAll() {
  if (S.view === 'discover') renderDiscover();
  if (S.view === 'map') renderMap();
  if (S.view === 'saved') renderSaved();
  if (S.view === 'been') renderBeen();
}

function filtered() {
  let ps = S.places.filter(p => (S.cat === 'all' || p.cats.includes(S.cat)) && inBandFilter(p, S.band) && (!S.hiddenOnly || p.gemLabel === 'hidden' || p.gemLabel === 'lesser-known'));
  if (S.sort === 'gems') ps = [...ps].sort((a, b) => a.fame - b.fame || trustRank(b) - trustRank(a) || a.driveMins - b.driveMins);
  if (S.sort === 'famous') ps = [...ps].sort((a, b) => b.fame - a.fame || (b.sitelinks || 0) - (a.sitelinks || 0));
  return ps;
}
const trustRank = p => ({ verified: 2, likely: 1 }[p.trust] || 0);

/** Weekend picks: varied categories and directions, reasonably sure, not done, changes each week. */
function picks() {
  const done = store.done();
  const week = Math.floor(Date.now() / (7 * 864e5));
  const pool = S.places.filter(p => p.trust !== 'unconfirmed' && !done[p.id] && (p.image || p.sitelinks > 0) && p.gemLabel !== 'classic');
  const score = p => { let h = 0; for (const c of p.id + week) h = (h * 31 + c.charCodeAt(0)) >>> 0; return (h % 1000) / 1000 + (p.image ? 0.4 : 0) + (1 - p.fame) * 0.3; };
  const sorted = [...pool].sort((a, b) => score(b) - score(a));
  const out = [], cats = {}, dirs = {};
  for (const p of sorted) {
    if (out.length >= 8) break;
    if ((cats[p.primary] || 0) >= 2 || (dirs[p.dir] || 0) >= 2) continue;
    out.push(p); cats[p.primary] = (cats[p.primary] || 0) + 1; dirs[p.dir] = (dirs[p.dir] || 0) + 1;
  }
  return out;
}

function renderDiscover() {
  const v = $('#view-discover');
  if (!S.origin) { v.innerHTML = emptyHtml('Where are you?', 'Radius needs a starting point: your location, or any place you\'re about to visit.', true); return; }
  if (!S.places.length) {
    v.innerHTML = emptyHtml(S.building ? 'Looking around…' : 'Nothing found yet', S.building ? 'Reading Wikidata and OpenStreetMap for everything within a day\'s drive. The first places show up in a few seconds; the full scan takes a minute or two.' : 'No places came back for this area. Check your connection and pull to refresh, or pick another place.', !S.building);
    return;
  }
  const counts = {}; for (const p of S.places) for (const c of p.cats) counts[c] = (counts[c] || 0) + 1;
  const list = filtered();
  const pk = picks();
  const saved = store.saved(), done = store.done();
  const hidden = S.places.filter(p => p.gemLabel === 'hidden' || p.gemLabel === 'lesser-known').length;
  v.innerHTML = `
    <h1 class="big">${S.places.length} places within a day's drive</h1>
    <p class="lede">${hidden} of them have little or no Wikipedia presence. Drive times are estimates from where you are.</p>
    ${pk.length ? `<h2 class="sec">Picks for this weekend <small>new every week</small></h2>
    <div class="picks">${pk.map(p => `
      <button class="pick" data-open="${esc(p.id)}">
        <div class="ph" style="${photo(p, 700) ? `background-image:url('${esc(photo(p, 700))}')` : `background:radial-gradient(circle at 70% 30%, ${catColor(p.primary)}, #1c1d20 70%)`}"></div>
        <div class="shade"></div>
        <div class="meta"><div class="t">${esc(p.name)}</div>
          <div class="s"><span>${esc(CAT_NAME[p.primary])}</span><span class="mono">${fmtMins(p.driveMins)} ${esc(p.dir)}</span></div></div>
      </button>`).join('')}</div>` : ''}
    <h2 class="sec">Everything <small>${list.length} shown</small></h2>
    <div class="filters">
      <div class="chips">${[['all', 'All', S.places.length], ...CATEGORIES.filter(c => counts[c.id]).map(c => [c.id, c.name, counts[c.id]])].map(([id, n, k]) =>
        `<button class="chip ${S.cat === id ? 'on' : ''}" data-cat="${id}">${id !== 'all' ? `<span class="dot" style="background:${catColor(id)}"></span>` : ''}${esc(n)} <span class="n">${k}</span></button>`).join('')}</div>
      <div class="chips">${BANDS.map(([id, n]) => `<button class="chip ${S.band === id ? 'on' : ''}" data-band="${id}">${n}</button>`).join('')}
        <button class="chip ${S.hiddenOnly ? 'on' : ''}" data-hidden="1">Lesser known only</button></div>
      <div class="chips">${SORTS.map(([id, n]) => `<button class="chip ${S.sort === id ? 'on' : ''}" data-sort="${id}">${n}</button>`).join('')}</div>
    </div>
    <div class="list" style="margin-top:12px">${list.slice(0, S.shown).map(p => cardHtml(p, saved, done)).join('') || '<p class="empty">Nothing matches these filters.</p>'}</div>
    ${list.length > S.shown ? `<button class="more" data-more="1">Show ${Math.min(40, list.length - S.shown)} more</button>` : ''}
    <p class="note">Places come from OpenStreetMap and Wikidata. Green dot: in both, or widely documented. Yellow: likely. Grey: only one source, so check it before you go. Google ratings and AI notes arrive in a later version.</p>`;
}

function cardHtml(p, saved, done) {
  const ph = photo(p, 160);
  const fame = p.gemLabel === 'hidden' ? '<span class="badge hidden-gem">Hidden</span>' : p.gemLabel === 'lesser-known' ? '<span class="badge hidden-gem">Lesser known</span>' : p.gemLabel === 'classic' ? '<span class="badge">Classic</span>' : '';
  return `<div class="card" data-open="${esc(p.id)}" role="button" tabindex="0">
    <div class="thumb" style="${ph ? `background-image:url('${esc(ph)}')` : ''}">${ph ? '' : icon(p.primary, catColor(p.primary))}</div>
    <div class="body"><div class="name">${esc(p.name)}</div>
      <div class="info"><span class="tdot t-${p.trust}" title="${esc(p.trust)}"></span><span>${esc(CAT_NAME[p.primary])}</span><span class="mono">· ${fmtMins(p.driveMins)} ${esc(p.dir)}</span>${done[p.id] ? '<span class="badge">Been</span>' : fame}</div></div>
    <button class="mark ${saved[p.id] ? 'on' : ''}" data-save="${esc(p.id)}" aria-label="${saved[p.id] ? 'Remove from saved' : 'Save'}"><svg viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4-6 4z"/></svg></button>
  </div>`;
}

function emptyHtml(title, text, withActions) {
  return `<div class="empty"><div class="big-ico">${icon('hills', 'var(--accent)')}</div><h1 class="big" style="font-size:22px">${esc(title)}</h1><p>${esc(text)}</p>
    ${withActions ? `<p style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap"><button class="btn" data-act="locate">Use my location</button><button class="btn ghost" data-act="search">Pick a place</button></p>` : ''}</div>`;
}

function renderSaved() {
  const saved = Object.values(store.saved()).sort((a, b) => b.savedAt - a.savedAt);
  const done = store.done();
  $('#view-saved').innerHTML = `<h1 class="big">Saved</h1><p class="lede">Places you want to go, from every area you've looked at.</p>
    ${saved.length ? `<div class="list">${saved.map(s => cardHtml(withDrive(s.place), store.saved(), done)).join('')}</div>` : emptyHtml('Nothing saved yet', 'Tap the bookmark on any place to keep it here.', false)}`;
}
function renderBeen() {
  const done = Object.values(store.done()).sort((a, b) => b.at - a.at);
  $('#view-been').innerHTML = `<h1 class="big">Been there</h1><p class="lede">${done.length ? `${done.length} place${done.length > 1 ? 's' : ''} so far.` : 'Mark a place as Been after a trip and it lands here.'}</p>
    ${done.length ? `<div class="list">${done.map(d => cardHtml(withDrive(d.place), store.saved(), store.done()).replace('</div></div>', `</div><div class="info">${new Date(d.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</div></div>`)).join('')}</div>` : ''}`;
}
const withDrive = p => (S.origin ? { ...p, driveMins: estimateMins(haversineKm(S.origin, p)), dir: p.dir } : p);

// ---------- map ----------
function invertMins(target) { let lo = 0, hi = 400; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (estimateMins(m) < target) lo = m; else hi = m; } return lo; }

function renderMap() {
  if (!window.L || !S.origin) return;
  if (!S.map) {
    S.map = L.map('map', { zoomControl: false, attributionControl: true }).setView([S.origin.lat, S.origin.lng], 8);
    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      subdomains: 'abcd', maxZoom: 18, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> © <a href="https://carto.com/attributions">CARTO</a>',
    }).addTo(S.map);
    S.layer = L.layerGroup().addTo(S.map);
  }
  setTimeout(() => S.map.invalidateSize(), 50);
  S.layer.clearLayers();
  const o = [S.origin.lat, S.origin.lng];
  for (const [mins, label] of [[60, '1 h'], [120, '2 h'], [180, '3 h'], [270, '4.5 h']]) {
    const km = invertMins(mins);
    L.circle(o, { radius: km * 1000, color: mins === 270 ? '#ff8a3d' : '#5a5b62', weight: 1, dashArray: mins === 270 ? null : '4 6', fill: false, interactive: false }).addTo(S.layer);
    L.marker([S.origin.lat + km / 111, S.origin.lng], { icon: L.divIcon({ className: 'ring-label', html: label + ' (est.)', iconSize: [70, 14], iconAnchor: [35, 7] }), interactive: false }).addTo(S.layer);
  }
  L.circle(o, { radius: 20000, color: '#3a3b40', weight: 1, fillColor: '#000', fillOpacity: .25, interactive: false }).addTo(S.layer);
  L.circleMarker(o, { radius: 7, color: '#ff8a3d', weight: 3, fillColor: '#141416', fillOpacity: 1 }).addTo(S.layer);
  const done = store.done();
  const css = getComputedStyle(document.documentElement);
  for (const p of S.places.filter(p => S.cat === 'all' || p.cats.includes(S.cat))) {
    const col = css.getPropertyValue(`--c-${p.primary}`).trim() || '#999';
    L.circleMarker([p.lat, p.lng], { radius: done[p.id] ? 6 : 4.5, color: done[p.id] ? '#ff8a3d' : col, weight: done[p.id] ? 2 : 1, fillColor: col, fillOpacity: p.trust === 'unconfirmed' ? .35 : .9 })
      .on('click', () => openPlace(p.id)).addTo(S.layer);
  }
  if (!S.mapFitted) { S.map.fitBounds(L.latLng(o).toBounds(invertMins(270) * 2000)); S.mapFitted = true; }
  const counts = {}; for (const p of S.places) counts[p.primary] = (counts[p.primary] || 0) + 1;
  $('#legend').innerHTML = [['all', 'All'], ...CATEGORIES.filter(c => counts[c.id]).map(c => [c.id, c.name])].map(([id, n]) =>
    `<button class="chip ${S.cat === id ? 'on' : ''}" data-cat="${id}">${id !== 'all' ? `<span class="dot" style="background:${catColor(id)}"></span>` : ''}${esc(n)}</button>`).join('');
}

// ---------- place sheet ----------
function findPlace(id) {
  return S.places.find(p => p.id === id) || store.saved()[id]?.place || store.done()[id]?.place;
}

async function openPlace(id) {
  const p0 = findPlace(id); if (!p0) return;
  const p = withDriveIfNeeded(p0);
  const saved = !!store.saved()[id], done = !!store.done()[id];
  const q = encodeURIComponent(p.name);
  const ph = photo(p, 900);
  const tag = p.name.toLowerCase().replace(/[^a-z0-9]/g, '');
  openSheet(`<div class="grab"></div>
    ${ph ? `<div class="hero" style="background-image:url('${esc(ph)}')"><a class="credit" href="https://commons.wikimedia.org/wiki/File:${esc(decodeURIComponent(p.image.split('/').pop()))}" target="_blank" rel="noopener">Wikimedia Commons</a></div>` : ''}
    <div class="pad">
      <div class="cat"><span class="dot" style="width:9px;height:9px;border-radius:50%;background:${catColor(p.primary)}"></span>${esc(CAT_NAME[p.primary])}${p.cats.length > 1 ? ' · ' + p.cats.slice(1, 3).map(c => esc(CAT_NAME[c])).join(', ') : ''}</div>
      <h3>${esc(p.name)}</h3>
      ${p.aliases?.length ? `<div class="facts">Also called ${p.aliases.slice(0, 3).map(esc).join(', ')}</div>` : ''}
      <div class="stats">
        <div class="stat"><b class="mono">${fmtMins(p.driveMins)}</b><span>drive (est.)</span></div>
        <div class="stat"><b class="mono">${Math.round(p.crowKm)} km</b><span>${esc(p.dir)} as the crow flies</span></div>
        <div class="stat"><b>${p.gemLabel === 'hidden' ? 'Hidden' : p.gemLabel === 'lesser-known' ? 'Lesser known' : p.gemLabel === 'known' ? 'Known' : 'Classic'}</b><span>${p.sitelinks ? `Wikipedia in ${p.sitelinks} language${p.sitelinks > 1 ? 's' : ''}` : 'no Wikipedia article'}</span></div>
      </div>
      <p class="extract" id="extract">${p.enwiki ? 'Loading the Wikipedia summary…' : ''}</p>
      ${p.desc ? `<div class="facts">${esc(p.desc)}</div>` : ''}
      ${p.ele || p.fee || p.openingHours ? `<div class="facts">${[p.ele ? `Elevation ${Math.round(p.ele)} m` : '', p.fee ? `Fee: ${esc(p.fee)}` : '', p.openingHours ? `Hours (OpenStreetMap): ${esc(p.openingHours)}` : ''].filter(Boolean).join(' · ')}</div>` : ''}
      <div class="trustline"><span class="tdot t-${p.trust}"></span>${esc(p.trustWhy || '')}</div>
      <div class="actions">
        <button class="btn ${saved ? '' : 'ghost'}" data-save="${esc(p.id)}" data-insheet="1">${saved ? 'Saved' : 'Save'}</button>
        <button class="btn ${done ? '' : 'ghost'}" data-done="${esc(p.id)}">${done ? 'Been ✓' : 'Mark as been'}</button>
      </div>
      <a class="btn" style="width:100%;text-decoration:none" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}">Directions</a>
      <div class="links">
        <a class="chip" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${q}">Google Maps</a>
        <a class="chip" target="_blank" rel="noopener" href="https://www.instagram.com/explore/tags/${encodeURIComponent(tag)}/">Instagram</a>
        <a class="chip" target="_blank" rel="noopener" href="https://www.youtube.com/results?search_query=${q}">YouTube</a>
        ${p.enwiki ? `<a class="chip" target="_blank" rel="noopener" href="https://en.wikipedia.org/wiki/${encodeURIComponent(p.enwiki.replace(/ /g, '_'))}">Wikipedia</a>` : ''}
        ${p.osmUrl ? `<a class="chip" target="_blank" rel="noopener" href="${esc(p.osmUrl)}">OpenStreetMap</a>` : ''}
      </div>
    </div>`);
  if (p.enwiki) {
    try {
      const r = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(p.enwiki.replace(/ /g, '_'))}`);
      const j = await r.json();
      const el = $('#extract'); if (el) el.textContent = j.extract || '';
    } catch { const el = $('#extract'); if (el) el.textContent = ''; }
  }
}
const withDriveIfNeeded = p => (S.origin ? { ...p, crowKm: haversineKm(S.origin, p), driveMins: estimateMins(haversineKm(S.origin, p)) } : p);

function openSheet(html) { $('#sheet').innerHTML = '<button class="close" data-act="close" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' + html; $('#sheet').hidden = false; $('#sheetBack').hidden = false; $('#sheet').scrollTop = 0; }
function closeSheet() { $('#sheet').hidden = true; $('#sheetBack').hidden = true; }

// ---------- plan for a place ----------
function askPlace(msg) {
  openSheet(`<div class="grab"></div><div class="search">
    <h3 style="font-family:Fraunces,serif;font-size:22px;margin:6px 0 4px">Where from?</h3>
    <p class="lede">${esc(msg || 'Use where you are now, or plan ahead for any place in the world.')}</p>
    <button class="btn" style="width:100%;margin-bottom:12px" data-act="locate">Use my location</button>
    <input id="q" type="search" placeholder="A city, town or hotel…" autocomplete="off" enterkeyhint="search">
    <div id="results"></div></div>`);
  setTimeout(() => $('#q')?.focus(), 100);
}

let searchTimer;
async function search(q) {
  clearTimeout(searchTimer);
  if (q.trim().length < 3) { $('#results').innerHTML = ''; return; }
  searchTimer = setTimeout(async () => {
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=en&q=${encodeURIComponent(q)}`);
      const res = await r.json();
      $('#results').innerHTML = res.map((x, i) => `<button class="result" data-pick="${i}">${esc(x.name || x.display_name.split(',')[0])}<small>${esc(x.display_name)}</small></button>`).join('') || '<p class="lede">No match.</p>';
      S.results = res;
    } catch { $('#results').innerHTML = '<p class="lede">Search is unavailable right now.</p>'; }
  }, 450);
}

// ---------- events ----------
document.addEventListener('click', e => {
  const t = e.target.closest('[data-tab],[data-cat],[data-band],[data-hidden],[data-sort],[data-more],[data-save],[data-done],[data-open],[data-act],[data-pick]');
  if (!t) { if (e.target.id === 'sheetBack') closeSheet(); return; }
  const d = t.dataset;
  if (d.tab) { S.view = d.tab; document.querySelectorAll('.tab').forEach(b => b.classList.toggle('on', b.dataset.tab === d.tab)); document.querySelectorAll('.view').forEach(v => { v.hidden = v.dataset.view !== d.tab; }); renderAll(); return; }
  if (d.cat) { S.cat = d.cat; S.shown = 40; renderAll(); return; }
  if (d.band) { S.band = d.band; S.shown = 40; renderAll(); return; }
  if (d.hidden) { S.hiddenOnly = !S.hiddenOnly; S.shown = 40; renderAll(); return; }
  if (d.sort) { S.sort = d.sort; S.shown = 40; renderAll(); return; }
  if (d.more) { S.shown += 40; renderAll(); return; }
  if (d.save) { e.stopPropagation(); const p = findPlace(d.save); if (p) store.toggleSaved(p.id, slim([p])[0]); renderAll(); if (d.insheet) openPlace(d.save); return; }
  if (d.done) { const p = findPlace(d.done); if (p) store.toggleDone(p.id, slim([p])[0]); renderAll(); openPlace(d.done); return; }
  if (d.open) { openPlace(d.open); return; }
  if (d.act === 'close') { closeSheet(); return; }
  if (d.act === 'locate') { closeSheet(); locate(); return; }
  if (d.act === 'search') { askPlace(); return; }
  if (d.pick) {
    const x = S.results?.[Number(d.pick)]; if (!x) return;
    closeSheet(); S.mode = 'place'; S.mapFitted = false;
    setOrigin({ lat: Number(x.lat), lng: Number(x.lon) }, `Around ${x.name || x.display_name.split(',')[0]}`, '');
  }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); if (e.key === 'Enter' && e.target.closest?.('.card')) e.target.click(); });
document.addEventListener('input', e => { if (e.target.id === 'q') search(e.target.value); });
$('#where').addEventListener('click', () => askPlace());

// ---------- start ----------
(async () => {
  const last = store.getPref('last');
  if (last?.mode === 'place') { S.mode = 'place'; setOrigin(last.origin, last.label, ''); }
  else locate();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
