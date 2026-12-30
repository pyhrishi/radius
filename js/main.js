// Radius: things worth doing within 300 km of wherever you are.
import { mergeCandidates } from './engine/merge.js';
import { buildAreaLive, CAT_NAME, prepareFar } from './area.js';
import { loadIndex, loadCountry, exploreHtml, countryHtml, countryRowsHtml, filterCountries, matchingRows, cityRowsHtml, PAGE , countryCardHtml, cityCardHtml, boundsOf } from './explore.js';
import { areaKey, haversineKm, bearingDeg, offset } from './engine/geo.js';
import { estimateMins } from './engine/drive.js';
import { CATEGORIES } from './engine/config.js';
import * as store from './store.js';
import { fetchForecast, fetchClimate, placeClock, placeClockKnown, dayFor, dayVerdict, wmo, weekendDates, seasonFit, zoneOffset } from './weather.js';
import { homeLeg, localLeg, draftTrip, timeline, suggestStops, nextStops, rainPlan, carryList, stayFor, STAY_STEPS, bestHour, mapsRoute, planText, clock, fmt } from './plan.js';
import { roadLegs } from './route.js';
import { buildIndex, potentialLine } from './pockets.js';
import { stopIntel, detourOf, addVerdict } from './stopintel.js';
import { buildTrips, tasteBonus, bestInsertion, optimizeRoute, LENGTHS } from './autotrip.js';
import { routeStops, hourlyAt, rainBetween, dayLine, foodNear, staysNear } from './near.js';
import { dialSvg, bandAt, BANDS, bandOf } from './dial.js';
import { fetchT } from './area.js';
import { WORLD, REGIONS, flag, fold, localMatches, fromNominatim, fromPhoton, usable } from './worldcities.js';
import { placeLink, parsePlaceLink, parseAround, icsEvent, fuelCost } from './share.js';
import { placeIntel, NOUN } from './placeintel.js';
import { goNow, todayPlan, weekendShape, pickTripFor, savedAlerts, seasonCalendar, nextDays } from './ideas.js';
import * as off from './offline.js';
import * as geo from './geocode.js';
import { tripLink, parseTripLink } from './tripshare.js';
import { liveState, tripMinute, tripAlive, tripDay } from './live.js';
import { loadWhere, countryAt, stateAt, whereReady } from './where.js';
import { loadHolidays, holidayOn } from './holidays.js';
import { offlineRow, offlineSettings, liveScreen, sharedTripSheet, goNowBar, goNowSheet, todayCard, todayAsk, weekendCard, weekendSheet, alertsCard, seasonSection } from './ideasui.js';
import { piHero, piCards, piDayHere, piDayHereLoading, piWeek } from './placeui.js';
import { openNow, setHoursWorld } from './hours.js';
import { longWeekends, usually, daysBetween } from './ahead.js';
import { sunMinutes, roughOffset, daylightLeft, goldenHour, clock as sunClock } from './sun.js';
import { refineDriveTimes } from './roads.js';
import { qualityScore, seasonNotes, crowdLevel, moodsOf, MOODS, todayPicks } from './quality.js';
import { yearSummary } from './extras.js';
import { cleanEntry, goalsFor, milestone, yearRecap, yearsOf, yearToShow, downscale, tripDate } from './journal.js';
import { savePhoto, loadPhoto, removePhoto, adoptOldPhotos, flush as flushPhotos, ownKey } from './photosync.js';
import { findPlaces, fromWorld } from './find.js';
import { cleanPlace, withMine, gpsFromJpeg, guessKind, isMine } from './mine.js';
import { findSheet, findIdle, findResults, addSheet } from './findui.js';
import { lookupIds } from './engine/sources/wikidata.js';
import { journalBlock, goalsSection, memoriesSection, tasteCard, yearSheet, recapBlob } from './journalui.js';
import { parsePasted, fuzzyMatches, clusterPoints, groupByDrive, countryProgress, fmtDistance, haptic } from './extras.js';
import { cuteIcon, cuteWeather } from './icons.js';
import { wikipediaImages, commonsPhoto, cachedPhoto } from './photos.js';
import { googleMapsUrl, googleEarthUrl, lookupArea, isIPad, instagramAppUrl, gpx, mapsThrough } from './links.js';
import { TRIPS, tripOf, taste, smartScore, reasonFor, forYou, diversify, notability, dayGroups, badges } from './smart.js';

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtMins = m => (m < 5 ? 'Under 5 min' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ' ' + String(m % 60).padStart(2, '0') : ''}`);
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DIRWORD = { N: 'north', NE: 'north-east', E: 'east', SE: 'south-east', S: 'south', SW: 'south-west', W: 'west', NW: 'north-west' };
const FAME = { hidden: 'Hidden', 'lesser-known': 'Lesser known', known: 'Known', classic: 'Classic' };
let nowMonth = new Date().getMonth();   // moves on by itself when the month does, see freshDay

const catIcon = (c, size = 20) => cuteIcon(c, size);
const wxIcon = code => cuteWeather(wmo(code).icon);
const photo = (p, w = 500) => p.mine ? photoUrls.get(ownKey(p.id)) || null : (p.image ? p.image.replace(/^http:/, 'https:') + `?width=${w}` : cachedPhoto(p.id) || null);

/** Contour artwork for places without a photo: wobbly rings seeded by the place, in its category colour. */
const artMemo = new Map();
function contourArt(p, size = 400) {
  const ak = `${p.id || p.name}|${p.primary}|${size}`, hit = artMemo.get(ak); if (hit) return hit;
  const out = contourArt0(p, size); if (artMemo.size > 1500) artMemo.clear(); artMemo.set(ak, out); return out;
}
function contourArt0(p, size = 400) {
  let h = 2166136261; for (const ch of p.id || p.name) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const rnd = () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0) / 4294967296);
  const cx = size * (0.35 + rnd() * 0.3), cy = size * (0.3 + rnd() * 0.3);
  let paths = '';
  for (let k = 1; k <= 9; k++) {
    const r = k * size * 0.085, pts = [];
    const ph = rnd() * 6.28, amp = 0.08 + rnd() * 0.06;
    for (let a = 0; a <= 24; a++) { const t = (a / 24) * Math.PI * 2; const rr = r * (1 + amp * Math.sin(3 * t + ph) + amp * 0.6 * Math.cos(5 * t + ph * 1.7)); pts.push(`${(cx + rr * Math.cos(t)).toFixed(1)},${(cy + rr * Math.sin(t)).toFixed(1)}`); }
    paths += `<polygon points="${pts.join(' ')}" fill="none" stroke="var(--c-${p.primary})" stroke-opacity="${(0.55 - k * 0.04).toFixed(2)}" stroke-width="1.2"/>`;
  }
  return `<svg class="art" viewBox="0 0 ${size} ${size}" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="${size}" height="${size}" fill="var(--raised)"/>${paths}</svg>`;
}

const S = {
  origin: null, label: '', mode: 'gps', places: [], city: null, building: false, key: null, firstPaint: true,
  view: 'discover', cats: new Set(), moods: new Set(), maxMins: 0, openOnly: false, col: null, band: 'all', lesser: false, inSeason: false, dry: false, sort: 'near', shown: 30,
  fc: null, climate: null, days: weekendDates(), day: null, map: null, results: null, lastFocus: null,
  locating: false, steps: null, skyState: 'idle', scanError: null, extra: new Map(), trip: null,
  unit: store.getPref('unit') || 'km',
};
S.day = S.days[0].date;

// ---------- feedback ----------
let toastTimer;
// The app itself does not zoom (it is laid out for the phone); only the map does. Text size is in Settings.
if (location.search.includes('r=')) history.replaceState(null, '', location.pathname);
for (const ev of ['gesturestart', 'gesturechange']) document.addEventListener(ev, e => { if (!e.target.closest?.('#map, .addmap')) e.preventDefault(); }, { passive: false });
document.addEventListener('touchmove', e => { if (e.touches.length > 1 && !e.target.closest?.('#map, .addmap')) e.preventDefault(); }, { passive: false });

function announce(msg, toast = true) {
  $('#live').textContent = msg;
  if (!toast) return;
  const t = $('#toast'); t.textContent = msg; t.hidden = false; t.classList.toggle('on-map', S.view === 'map');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 2200);
}
function setStatus(pct, text) {
  const s = $('#status');
  if (text == null) { s.hidden = true; S.scanLine = ''; renderWhere(); return; }
  s.hidden = false; $('#meter').style.setProperty('--p', pct + '%'); $('#statusText').textContent = text;
  // the line under the place name carries the progress, so the header stays one slim row
  const m = text.match(/^([\d,]+) places so far · still scanning, (\d+)%/);
  S.scanLine = m ? `${Number(m[1].replace(/,/g, '')).toLocaleString('en-IN')} places · scanning ${m[2]}%` : text;
  if (!S.scanSeen || S.scanSeen.line !== S.scanLine) S.scanSeen = { line: S.scanLine, at: Date.now(), pct };
  renderWhere();
}
// A scan that has not moved for a while says so, instead of looking frozen at the same percentage.
setInterval(() => {
  if (!S.building || !S.scanSeen || !S.scanLine || S.scanLine.includes('slow')) return;
  if (Date.now() - S.scanSeen.at > 20000) { S.scanLine = S.scanLine.replace(/scanning \d+%/, 'slow connection, still trying'); renderWhere(); }
}, 5000);

// ---------- location ----------
function locate({ quiet = false } = {}) {
  S.mode = 'gps';
  if (!quiet) { S.locating = true; setWhere('Finding you', 'Allow location when your phone asks'); renderAll(); }
  if (!('geolocation' in navigator)) { S.locating = false; renderAll(); return askPlace('This browser cannot share your location. Pick a place instead.'); }
  navigator.geolocation.getCurrentPosition(pos => {
    S.locating = false;
    if (S.mode !== 'gps') return;                               // you picked a place while the phone was still looking: that wins
    const o = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    if (quiet && S.origin) {
      const moved = haversineKm(S.origin, o);
      if (moved < 0.5) return;                                  // standing still: nothing to redo
      if ((S.key === areaKey(o) || moved < 15) && S.places.length && !S.building) { moveOrigin(o); return; }   // same scanned area: re-measure from where you are now, no rescan
      if (moved < 15 && S.building) return;                     // a scan is running here already
    }
    setOrigin(o, 'Near you');
    reverseName(o).then(n => { if (n && S.mode === 'gps') { S.placeName = n; S.label = `Near ${n}`; renderWhere(); store.setPref('last', { origin: o, label: S.label, mode: 'gps' }); } });
  }, () => { if (quiet) return; S.locating = false; if (S.mode !== 'gps') return; setWhere('Location is off', 'Pick a place to start from'); renderAll(); askPlace('Location is off for Radius. Turn it on in your phone settings, or pick a place instead.'); }, { timeout: 15000, maximumAge: quiet ? 20000 : 600000 });
}

async function reverseName(o) {
  try {
    const j = await geo.nominatim('reverse', { zoom: 10, lat: o.lat, lon: o.lng }, fetchT);
    const a = j.address || {};
    return a.city || a.town || a.county || a.state_district || a.state || j.name || '';
  } catch { return ''; }
}

function setWhere(label, sub) { S.label = label; S.sub = sub; renderWhere(); }
function renderWhere() {
  $('#whereLabel').textContent = S.label;
  $('#whereSub').textContent = (S.scanLine && ['discover', 'map'].includes(S.view) ? S.scanLine : '') || S.sub || 'Within 300 km · tap to change';
}

/** The scan as the person should see it: their own places added, the ones they hid left out. */
const around = ps => withMine(ps, store.mine(), S.origin).filter(notSkipped);

/** You moved inside the area already scanned: every distance and time is measured again from your real position. */
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
function moveOrigin(o) {
  S.origin = o;
  const re = p => { const km = Math.round(haversineKm(o, p) * 10) / 10; p.crowKm = km; p.driveMins = estimateMins(km); p.road = false; p.bearing = Math.round(bearingDeg(o, p)); p.dir = COMPASS[Math.round(p.bearing / 45) % 8]; };
  S.places.forEach(re); S.all?.forEach?.(re);
  S.places.sort((x, y) => x.crowKm - y.crowKm);
  S.places = around(S.places);
  const roads = roadCache(); for (const p of S.places) if (roads[p.id]) { p.driveMins = roads[p.id]; p.road = true; }
  store.setPref('last', { origin: o, label: S.label, mode: 'gps' });
  decorate(); renderAll(); idle(() => refineRoads());
}
// Live location: look again when the app comes back to the front and every few minutes while it is open.
let lastLocate = 0;
function relocateQuiet() { if (S.mode !== 'gps' || S.locating || document.hidden || Date.now() - lastLocate < 60000) return; lastLocate = Date.now(); locate({ quiet: true }); }
document.addEventListener('visibilitychange', relocateQuiet);
setInterval(relocateQuiet, 180000);

async function setOrigin(o, label) {
  S.origin = o; S.sub = ''; S.label = label; renderWhere();
  S.abort?.abort();
  S.all = null; S.col = null; S.key = areaKey(o); S.fc = null; S.climate = null; S.firstPaint = true; S.mapFitted = false;
  store.setPref('last', { origin: o, label, mode: S.mode });
  const cached = await store.getArea(S.key);
  if (cached && cached.v === AREA_V && Date.now() - cached.savedAt < 30 * 864e5) {
    applyArea(cached);
    renderAll();
    loadSky();
    wikipediaImages(S.places, fetchT).then(() => { if (S.key === areaKey(o)) { S.imgv = (S.imgv || 0) + 1; renderAuto(); } });
    if (cached.partial) build(o);
    return;
  }
  S.places = []; S.city = null;
  build(o);
}

function applyArea(a) {
  S.places = a.places.map(p => {
    const crowKm = Math.round(haversineKm(S.origin, p) * 10) / 10;
    return { ...p, crowKm, driveMins: estimateMins(crowKm), bearing: Math.round(bearingDeg(S.origin, p)) };
  }).filter(notSkipped).sort((x, y) => x.crowKm - y.crowKm);
  S.places = around(S.places);
  S.city = a.city; S.scannedAt = a.savedAt; scanAge = a.savedAt;
  const roads = roadCache();
  for (const p of S.places) if (roads[p.id]) { p.driveMins = roads[p.id]; p.road = true; }
  decorate();
  idle(() => refineRoads());
}

let scanAge = 0;
/** One calm line at the top when there is no connection: saved areas still open, new scans wait. */
function netBanner() {
  let b = document.getElementById('offline');
  if (!b) { b = document.createElement('div'); b.id = 'offline'; b.className = 'offline'; b.setAttribute('role', 'status'); document.body.prepend(b); }
  const off = !navigator.onLine;
  b.hidden = !off;
  if (off) b.textContent = scanAge ? `Offline. Showing the scan from ${new Date(scanAge).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}.` : 'Offline. Saved areas still open; new scans wait for a connection.';
}
addEventListener('online', netBanner); addEventListener('offline', netBanner); netBanner();
const idle = f => (window.requestIdleCallback || (g => setTimeout(g, 1500)))(f);
const roadKey = () => `radius:roads2:${S.key}:${S.mode === 'gps' && S.origin ? `${S.origin.lat.toFixed(2)},${S.origin.lng.toFixed(2)}` : 'fixed'}`;
const roadCache = () => { try { return JSON.parse(localStorage.getItem(roadKey())) || {}; } catch { return {}; } };
try { for (const k of Object.keys(localStorage)) if (k.startsWith('radius:roads:')) localStorage.removeItem(k); } catch { /* old times without traffic */ }
/** The planner has asked for the exact route: the list and the place page show that time from now on too. */
function keepRoadTime(id, mins) {
  const p = S.places.find(x => x.id === id); if (!p || !mins || p.road && p.driveMins === mins) return;
  p.driveMins = mins; p.road = true;
  try { localStorage.setItem(roadKey(), JSON.stringify({ ...roadCache(), [id]: mins })); } catch { /* storage full */ }
  renderAll();
}
/** Real road times for the 40 places most likely to be opened, once per area; the rest keep the straight-line estimate. */
async function refineRoads() {
  if (!S.origin || !S.places.length || S.building) return;
  const key = S.key, t = myTaste();
  const top = [...S.places].filter(p => !p.road).sort((a, b) => smartScore(b, t, nowMonth) - smartScore(a, t, nowMonth)).slice(0, 40);
  if (!top.length || await refineDriveTimes(S.origin, top) === 0 || key !== S.key) return;
  const saved = roadCache(); for (const p of top) if (p.road) saved[p.id] = p.driveMins;
  try { localStorage.setItem(roadKey(), JSON.stringify(saved)); } catch { /* storage full: times are simply asked for again */ }
  renderAll();
}

// Saving the whole area on every scan update was the heaviest thing the scan did; once every 4 s is plenty, and the end always saves.
let saveTimer = 0, savedAt = 0;
function saveArea(now = false) {
  clearTimeout(saveTimer);
  const key = S.key, origin = S.origin;
  const go = () => { if (key !== S.key || !S.places.length) return; savedAt = Date.now(); store.putArea(key, { v: AREA_V, places: slim(S.all || S.places), city: S.city, origin, savedAt: Date.now(), partial: S.building || S.gaps > 0 }); };
  if (now || Date.now() - savedAt > 4000) go(); else saveTimer = setTimeout(go, 4000);
}

async function build(o) {
  S.building = true; S.abort = new AbortController(); S.scanError = null; S.gaps = 0;
  try { S.wake = await navigator.wakeLock?.request('screen'); } catch { /* not allowed: the scan still runs while the app stays open */ }
  S.steps = { tiles: 'active', wd: 'active', osm: 'active', osmDone: 0, osmTotal: 0, sky: 'wait' };
  const signal = S.abort.signal, where = S.placeName || S.label.replace(/^(Near|Around) /, '');
  let lastErrors = [], gaps = 0;
  setStatus(0, null); // the scan screen explains progress until the first places arrive
  renderAll();
  let lastRender = 0, skyStarted = false;
  try {
    await buildAreaLive(o, {
      signal,
      onUpdate: st => {
        if (signal.aborted) return;
        S.all = st.places; S.places = around(st.places); S.city = st.city; lastErrors = st.errors || []; gaps = st.gaps || 0;
        S.steps.tiles = st.steps.tiles ? 'done' : st.steps.wikidata ? 'skip' : 'active'; S.steps.wd = st.steps.wikidata ? 'done' : 'active';
        S.steps.osm = st.phase === 'done' ? 'done' : 'active'; S.steps.osmDone = st.steps.osmDone; S.steps.osmTotal = st.steps.osmTotal;
        decorate();
        const pct = st.phase === 'done' ? 100 : Math.min(99, Math.round((st.done / st.total) * 100));
        if (st.phase !== 'done' && st.places.length) setStatus(pct, st.steps.retrying ? `${st.places.length} places so far · retrying ${st.steps.retrying} areas that did not answer` : `${st.places.length} places so far · still scanning, ${pct}%`);
        const cn = document.getElementById('countNum'); if (cn) cn.textContent = st.places.length.toLocaleString('en-IN');
        renderWhere();
        if (!skyStarted && st.places.length) { skyStarted = true; loadSky(); }
        if (st.phase === 'wikidata') wikipediaImages(st.places, fetchT).then(() => { if (!signal.aborted) { S.imgv = (S.imgv || 0) + 1; renderAuto(); } });
        const now = Date.now();
        if (st.phase !== 'osm' || now - lastRender > (S.view === 'discover' ? 4000 : 2500)) { lastRender = now; renderAll(); }
        saveArea(st.phase === 'done');
      },
    });
  } catch (e) { console.error(e); }
  if (signal.aborted) return;
  S.building = false; S.gaps = gaps; setStatus(0, null); try { S.wake?.release(); } catch {} S.wake = null;
  if (!S.all?.length) {   // your own places alone do not make a scan
    S.places = []; S.scanError = lastErrors.length ? 'The map services did not answer. This usually means a weak connection or that the free service is busy.' : 'No places came back for this area.';
    store.deleteArea(S.key); renderAll(); return;
  }
  saveArea(true);
  announce(`Found ${S.places.length} places within 300 km`, false);
  S.scannedAt = Date.now(); idle(() => refineRoads());
  wikipediaImages(S.places, fetchT).then(() => { S.imgv = (S.imgv || 0) + 1; renderAuto(); });
  await loadSky(true);
  renderAuto();
}

const slim = ps => ps.map(p => ({
  id: p.id, name: p.name, aliases: p.aliases, lat: p.lat, lng: p.lng, dir: p.dir, bearing: p.bearing, crowKm: p.crowKm, driveMins: p.driveMins,
  primary: p.primary, cats: p.cats, types: (p.types || []).slice(0, 6), mine: p.mine, fame: p.fame, gemLabel: p.gemLabel, trust: p.trust, trustWhy: p.trustWhy, sitelinks: p.sitelinks,
  wikidata: p.wikidata, enwiki: p.enwiki, far: p.far, cc: p.cc, landmark: p.landmark, image: p.image, desc: p.desc, ele: p.ele, fee: p.fee, access: p.access, openingHours: p.openingHours, osmUrl: p.osmUrl, sources: p.sources,
}));

// ---------- weather & season ----------
async function loadSky(refresh = false) {
  const key = S.key;
  if (S.steps) S.steps.sky = 'active';
  S.skyState = 'loading'; if (!S.fc) renderAll();
  try {
    if (!S.climate) {
      const cached = store.getPref('climate:' + key);
      S.climate = cached || await fetchClimate(S.origin, offset);
      if (!cached) store.setPref('climate:' + key, S.climate);
    }
    if (!S.fc || refresh) { S.fc = await fetchForecast([S.origin, ...S.places]); S.fcAt = Date.now(); }
    S.skyState = 'done';
  } catch (e) { console.warn('weather', e); S.skyState = S.fc ? 'done' : 'error'; S.fcAt = Date.now() - 2.75 * 3600e3; }   // keep the forecast there is; ask again in a quarter of an hour
  if (S.steps) S.steps.sky = S.skyState === 'error' ? 'error' : 'done';
  if (key !== S.key) return;
  decorate(); renderAuto();
}

/** The app can stay open for days. When the date changes the weekend, the month and the forecast move with it; an old forecast is asked for again. */
let dayStamp = new Date().toLocaleDateString('en-CA');
function freshDay() {
  const today = todayIso(), turned = today !== dayStamp;
  if (turned) {
    dayStamp = today; nowMonth = new Date().getMonth(); S.seasonMonth = undefined;
    S.days = weekendDates(); if (!S.days.some(d => d.date === S.day)) S.day = S.days[0].date;
    if (S.placeDay && S.placeDay < today) S.placeDay = null;
    if (S.tday && S.tday < today) S.tday = null;
    goodMemo = { k: '', v: {} }; alertMemo = { k: '', v: [] };
    if (S.places.length) decorate();
    renderAll();
  }
  if (S.places.length && S.openStamp !== Math.floor(Date.now() / 6e5) && refreshOpen()) renderAuto();
  if (S.origin && S.places.length && !S.building && S.skyState !== 'loading' && navigator.onLine && (turned || Date.now() - (S.fcAt || 0) > 3 * 3600e3)) loadSky(true);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) freshDay(); });
addEventListener('pageshow', () => freshDay());
setInterval(() => { if (!document.hidden) freshDay(); }, 60000);

function decorate() {
  for (const p of S.places) {
    const s = seasonFit(p, S.climate);
    p.fits = s?.fit || null; p.best = s?.best || []; p.isFall = s?.isFall;
    p.inSeason = !!s && s.fit[nowMonth] >= 0.8;
    p.wx = dayFor(S.fc, p, S.day);
    p.verdict = dayVerdict(p.wx, p.primary);
    p.openNow = p.openingHours ? openNow(p.openingHours, clockAt(p), p) : null;
  }
  S.openStamp = Math.floor(Date.now() / 6e5);
}
/** The wall clock at a place: your own where you stand, the place's when you are looking at somewhere else. */
const clockAt = p => (S.mode === 'gps' && !p.far ? new Date() : placeClock(S.fc, p));
/** Minutes east of UTC at a place on a day: from the time zone the forecast named, else yours, else from the map. */
function offsetOn(p, iso) {
  const z = S.fc?.zone?.get(S.fc.cellOf(p)), v = z ? zoneOffset(z, iso) : null; if (v != null) return v;
  if (S.mode === 'gps' && S.origin && haversineKm(S.origin, p) < 400) return -new Date(`${iso}T12:00:00`).getTimezoneOffset();
  return roughOffset(p.lat, p.lng);
}
/** Sunrise and sunset at a place on any day, in minutes, worked out on the device: it does not need a forecast. */
const sunOn = (p, iso) => (p?.lat != null && sunMinutes(p.lat, p.lng, iso, offsetOn(p, iso))) || { sunrise: 375, sunset: 1110 };
setHoursWorld({ offset: offsetOn, holiday: (p, iso) => holidayAt(p)(iso) });
/** "Open now" is only true for a while: worked out again every ten minutes, and when you ask for it. */
function refreshOpen() {
  let changed = false;
  for (const p of S.places) if (p.openingHours) { const o = openNow(p.openingHours, clockAt(p), p); if (o.open !== p.openNow?.open) changed = true; p.openNow = o; }
  S.openStamp = Math.floor(Date.now() / 6e5); return changed;
}

// ---------- views ----------
/** Redraw only when something Discover shows has changed. For background callers (forecast, photos, a scan tick); anything the person does still calls renderAll. */
let lastDK = '';
const discoverKey = () => [S.places.length, S.places[0]?.id, S.places.at(-1)?.id, S.day, S.days[0]?.label, S.col, S.band, [...S.cats].join(), [...S.moods].join(), S.maxMins, S.openOnly, S.openStamp, S.sort, S.shown, S.lesser, S.inSeason, S.dry, S.unit, S.skyState, !!S.climate, S.fc?.byCell?.size || 0, S.building, S.heroSkip?.size || 0, S.imgv || 0,
  Object.keys(store.done()).length, Object.keys(store.saved()).length, Object.keys(store.skipped()).length, S.label, S.city?.name, S.scannedAt].join('|');
function renderAuto() {
  if (S.view === 'discover' && S.places.length >= SHOW_AT && $('#view-discover').childElementCount && discoverKey() === lastDK) return;
  renderAll();
}
/** A dot on the Saved tab when a saved place has something worth knowing this week. */
function paintSavedDot() { const b = document.querySelector('.tab[data-tab="yours"]'); if (!b) return; let n = 0; try { n = alertsNow().length; } catch {} b.classList.toggle('has-dot', n > 0); b.setAttribute('aria-label', n ? `Yours, ${n} ${n === 1 ? 'update' : 'updates'}` : 'Yours'); }
/** Contour lines that draw themselves: the quiet art behind loading and empty screens. */
const drawnContours = (cls = '') => `<svg class="ix-contour ${cls}" viewBox="0 0 200 120" aria-hidden="true">${[0, 1, 2, 3, 4].map(i => `<path style="--i:${i}" d="M${100 - 18 - i * 17} ${64 + i * 2} C ${96 - i * 15} ${40 - i * 8}, ${150 + i * 12} ${34 - i * 6}, ${166 + i * 14} ${66 + i * 3} S ${130 + i * 6} ${106 + i * 3}, ${96 - i * 4} ${96 + i * 3} S ${78 - i * 16} ${86}, ${100 - 18 - i * 17} ${64 + i * 2}z"/>`).join('')}</svg>`;
function renderAll() {
  setTimeout(paintSavedDot, 0);
  if (S.view === 'discover') renderDiscover();
  if (S.view === 'map') renderMap();
  if (S.view === 'saved') renderSaved();
  if (S.view === 'been') renderBeen();
}

/** The shelf opened with See all, or null. Its list is exactly what the shelf holds. */
const openCol = () => (S.col && COLLECTIONS.find(c => c.id === S.col)) || null;
const colTitle = c => (c.id === 'famous' && S.city?.name ? `Famous in ${S.city.name}` : c.title);
/** Kinds add up (forts or waterfalls); moods narrow down (quiet and with kids). */
const catOk = p => !S.cats.size || !!p.cats?.some(c => S.cats.has(c));
const timeOk = p => !S.maxMins || p.driveMins != null && p.driveMins <= S.maxMins;
const openOk = p => !S.openOnly || p.openNow?.open === true;
const DRIVE_LIMITS = [[60, '1 hour'], [90, '1½ hours'], [120, '2 hours'], [180, '3 hours'], [240, '4 hours']];
/** How many filters are on, and all of them off again. */
const filterCount = () => (S.col ? 1 : 0) + (S.cats.size && !S.col ? 1 : 0) + (S.moods.size ? 1 : 0) + (S.maxMins ? 1 : 0) + (S.openOnly ? 1 : 0) + (S.band !== 'all' ? 1 : 0) + (S.lesser ? 1 : 0) + (S.inSeason ? 1 : 0) + (S.dry ? 1 : 0);
const clearFilters = () => Object.assign(S, { col: null, cats: new Set(), moods: new Set(), maxMins: 0, openOnly: false, band: 'all', lesser: false, inSeason: false, dry: false, shown: 30, mapSel: null });
const passes = p => (!S.col || openCol()?.f(p)) && catOk(p) && timeOk(p) && openOk(p) && (S.band === 'all' || bandOf(p.crowKm) === S.band)
  && (!S.moods.size || (ms => [...S.moods].every(m => ms.includes(m)))(moodsOf(p))) && (!S.lesser || (strictGems() ? p.gemLabel === 'hidden' && p.trust !== 'unconfirmed' : p.gemLabel === 'hidden' || p.gemLabel === 'lesser-known')) && (!S.inSeason || p.inSeason) && (!S.dry || p.verdict?.ok);
const trustRank = p => ({ verified: 2, likely: 1 }[p.trust] || 0);
function filtered() {
  let ps = S.places.filter(passes);
  if (S.sort === 'rings') ps = [...ps].sort((a, b) => a.driveMins - b.driveMins || a.crowKm - b.crowKm);
  if (S.sort === 'near') ps = [...ps].sort((a, b) => a.crowKm - b.crowKm);
  if (S.sort === 'gems') ps = [...ps].sort((a, b) => a.fame - b.fame || trustRank(b) - trustRank(a) || a.driveMins - b.driveMins);
  if (S.sort === 'famous') ps = [...ps].sort((a, b) => b.fame - a.fame || (b.sitelinks || 0) - (a.sitelinks || 0));
  if (S.sort === 'season') ps = [...ps].sort((a, b) => (b.fits?.[nowMonth] ?? 0) - (a.fits?.[nowMonth] ?? 0) || a.driveMins - b.driveMins);
  return ps;
}

// Bump when the area builder finds new kinds of places, so cached areas are scanned again.
const AREA_V = 6;
const myTaste = () => taste(store.saved(), store.done(), store.skipped(), store.ratings(), store.tasteSince());
const strictGems = () => !!store.getPref('strictGems');
const hiddenKinds = () => new Set(store.getPref('hiddenCats') || []);
let filterCache = null;
const invalidateFilters = () => { filterCache = null; };
/** Skipped, reported and switched-off kinds are read once per half second, not once per place. */
const notSkipped = p => {
  if (!filterCache || Date.now() - filterCache.t > 500) filterCache = { t: Date.now(), sk: store.skipped(), hk: hiddenKinds(), rp: store.reported() };
  return !filterCache.sk[p.id] && !filterCache.hk.has(p.primary) && !filterCache.rp[p.id];
};

function picks() {
  const done = store.done(), week = Math.floor(Date.now() / (7 * 864e5));
  const jitter = id => { let h = 0; for (const c of id + week) h = (h * 31 + c.charCodeAt(0)) >>> 0; return (h % 1000) / 1000; };
  const t = myTaste();
  const reach = p => Math.min(0.6, Math.max(0, (p.driveMins ?? 0) - 120) / 480);   // a top pick should be a day out, not a 7 hour drive
  const score = p => -reach(p) + (p.fits ? p.fits[nowMonth] * 0.35 : 0.15) + (p.verdict ? (p.verdict.ok ? 0.3 : -0.3) : 0) + (hasPhoto(p) ? 0.35 : 0) + (1 - (p.fame ?? 0.5)) * 0.15 + jitter(p.id) * 0.12 + (t.ready ? (t.cat[p.primary] || 0) * 0.25 : 0) + (p.landmark ? 0.3 : 0);
  const pool = S.places.filter(p => p.trust !== 'unconfirmed' && !done[p.id] && p.gemLabel !== 'classic' && (hasPhoto(p) || p.sitelinks > 0 || p.landmark)).sort((a, b) => score(b) - score(a));
  const out = [], cats = {}, dirs = {};
  for (const p of pool) {
    if (out.length >= 8) break;
    if ((cats[p.primary] || 0) >= 2 || (dirs[p.dir] || 0) >= 2) continue;
    out.push(p); cats[p.primary] = (cats[p.primary] || 0) + 1; dirs[p.dir] = (dirs[p.dir] || 0) + 1;
  }
  return out;
}

const COLLECTIONS = [
  { id: 'famous', title: 'Famous around here', note: 'The places the local town is known for', f: p => p.landmark },
  { id: 'season', title: 'In season this month', note: 'Best around now, judged from local rain and heat', f: p => p.inSeason },
  { id: 'falls', title: 'Waterfalls', note: 'Strongest in and just after the rains', f: p => p.primary === 'water' && /fall|cascade|chilume|teertha/i.test(p.name), see: { cat: 'water' } },
  { id: 'hills', title: 'Hills and sunrise treks', note: 'Go early: rock gets hot by 10', f: p => p.primary === 'hills', see: { cat: 'hills' } },
  { id: 'hidden', title: 'Hidden gems', note: 'Barely on Wikipedia, but more than one source agrees', f: p => (p.gemLabel === 'hidden' || p.gemLabel === 'lesser-known') && p.trust !== 'unconfirmed' },
  { id: 'history', title: 'Forts and ruins', f: p => p.primary === 'history', see: { cat: 'history' } },
  { id: 'water', title: 'Lakes, dams and rivers', f: p => p.primary === 'water' && !/fall|cascade/i.test(p.name), see: { cat: 'water' } },
  { id: 'spiritual', title: 'Temples and shrines', f: p => p.primary === 'spiritual', see: { cat: 'spiritual' } },
  { id: 'wildlife', title: 'Wildlife and birds', f: p => p.primary === 'wildlife', see: { cat: 'wildlife' } },
  { id: 'close', title: 'Close by', note: 'Under 25 km, for an evening or a free morning', f: p => p.crowKm < 25 },
  { id: 'near', title: 'Within 90 minutes', note: 'For a half day', f: p => p.driveMins <= 90 },
  { id: 'weekend', title: 'Worth a night away', note: 'Over 200 km: go for the weekend', f: p => p.crowKm >= 200 && p.trust !== 'unconfirmed' },
];
const hasPhoto = p => !!photo(p, 200);
const colRank = p => (hasPhoto(p) ? 2 : 0) + trustRank(p) * 0.5 + (p.fits ? p.fits[nowMonth] : 0.5) + (p.verdict?.ok ? 0.3 : 0);

const SHOW_AT = 40;
/** The list rows; under a heading for each hour of driving when that sort is chosen. */
function listHtml(list, saved, done, all = list) {
  if (S.sort !== 'rings') return list.map(p => rowHtml(p, saved, done)).join('');
  return groupByDrive(list, all).map(g => `<li class="ring-h" role="presentation"><b>${esc(g.band.label)}</b><span>${g.total.toLocaleString('en-IN')}</span></li>${g.items.map(p => rowHtml(p, saved, done)).join('')}`).join('');
}

/** How many places look good on a day. Worked out once per forecast and place count, not on every redraw while scanning. */
let goodMemo = { k: '', v: {} };
function goodCount(date) {
  const k = `${S.places.length}|${S.key}|${S.fc?.byCell?.size ?? 0}|${S.fcAt}|${S.skyState}`;
  if (goodMemo.k !== k) goodMemo = { k, v: {} };
  return goodMemo.v[date] ??= S.places.filter(p => dayVerdict(dayFor(S.fc, p, date), p.primary)?.ok).length;
}
/* ---- Go now, weekend planner, saved alerts, seasonal calendar (logic in ideas.js, markup in ideasui.js) ---- */
const todayIso = () => new Date().toLocaleDateString('en-CA');
const ixEnv = () => ({ esc, fmt, fmtMins, clock, photo, media, CAT_NAME, DIRWORD, NOUN, wxIcon, card: cardHtml, dayName, fmtBytes: off.fmtBytes });
const placeNow = () => S.mode === 'gps' ? new Date() : placeClock(S.fc, S.origin, new Date());
const placeToday = () => { const d = placeNow(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function goNowRun() {
  const now = placeNow(), iso = placeToday();
  return goNow({ places: S.places, now, hours: S.goHours || 3, wxOf: p => (S.fc ? dayFor(S.fc, p, iso) : null), done: store.done(), skipped: store.skipped(), taste: myTaste() });
}
const todaySkips = () => { const v = store.getPref('todayskip'); return v && v.date === placeToday() ? v.ids : []; };
function dailyPickHtml() {
  if (!S.places.length || !S.origin) return '';
  const iso = placeToday(), sk = { ...store.skipped() };
  for (const id of todaySkips()) sk[id] = true;
  const plan = todayPlan({ places: S.places, now: placeNow(), wxOf: p => (S.fc ? dayFor(S.fc, p, iso) : null), done: store.done(), skipped: sk, taste: myTaste() });
  const gone = store.getPref('todaygo');
  let ask = '';
  if (gone && gone.date !== iso && Date.now() - gone.at < 4 * 86400000) { const gp = S.places.find(p => p.id === gone.id) || store.saved()[gone.id]?.place; if (gp) ask = todayAsk(gp, ixEnv()); }
  if (plan.none) return ask;
  const d = placeNow(), word = d.getDay() === 0 || d.getDay() === 6 ? d.toLocaleDateString([], { weekday: 'long' }) : 'Today';
  return ask + todayCard(plan, ixEnv(), { dayWord: word });
}
function openGoNow() {
  S.goHours ||= 3;
  const t = placeNow().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }), at = S.mode === 'gps' || !placeClockKnown(S.fc, S.origin) ? '' : ` in ${S.placeName || S.label.replace(/^(Near|Around) /, '')}`;
  openSheet(goNowSheet(goNowRun(), S.goHours, ixEnv(), { nowLabel: `It is ${t}${at}. ` }), 'gn-t');
  observePhotos($('#sheet'));
}
function weekendDays() {
  if (!S.fc || !S.origin) return [];
  return weekendShape(weekendDates().map(d => { const w = dayFor(S.fc, S.origin, d.date), v = w ? dayVerdict(w, 'hills') : null; return { ...d, w, v, word: v?.word }; }));
}
function openWeekend() {
  const days = weekendDays(); if (!days.length) return announce('The forecast has not loaded yet');
  S.wkd = days.map(d => ({ ...d, ready: false, trip: null }));
  openSheet(weekendSheet(S.wkd, ixEnv()), 'wk-t');
  setTimeout(() => {
    const used = new Set(), order = S.wkd.map((d, i) => i).sort((a, b) => (S.wkd[a].mode === 'outdoor' ? 0 : 1) - (S.wkd[b].mode === 'outdoor' ? 0 : 1));
    for (const i of order) {
      const d = S.wkd[i], w = d.w;
      const trips = buildTrips(tripOrigin(), S.places, LENGTHS.day, planOpts({ when: new Date(`${d.date}T11:00:00`), sunrise: hhmmOf(w?.sunrise) ?? undefined, sunset: hhmmOf(w?.sunset) ?? undefined, hasWeather: !!w, month: new Date(`${d.date}T12:00:00`).getMonth() }));
      const t = pickTripFor(trips, d.mode, used);
      if (t) t.days.forEach(x => x.stops.forEach(st => used.add(st.id)));
      S.wkd[i] = { ...d, ready: true, trip: t };
    }
    const out = $('#sheet .ix-list'); if (out && $('#wk-t')) { out.outerHTML = weekendSheet(S.wkd, ixEnv()).match(/<div class="ix-list">[\s\S]*<\/div>(?=<\/div>$)/)[0]; observePhotos($('#sheet')); }
  }, 60);
}
let alertMemo = { k: '', v: [] };
function alertsNow() {
  if (!S.fc || !S.origin) return [];
  const sv = store.saved(), k = `${Object.keys(sv).length}|${S.day}|${dayStamp}|${S.fcAt}|${S.fc.byCell.size}|${store.done() && Object.keys(store.done()).length}`;
  if (alertMemo.k === k) return alertMemo.v;
  const v = savedAlerts({ saved: sv, dates: nextDays(new Date(), 7), wxOf: (p, d) => dayFor(S.fc, p, d), crowd: (p, d) => ({ quiet: 0.3, moderate: 0.55, busy: 0.85 }[crowdLevel(p, new Date(`${d}T11:00:00`), !!holidayAt(p)(d)).level]), done: store.done() }).filter(a => (a.p.crowKm ?? 0) < 300);
  alertMemo = { k, v }; return v;
}
function seasonHtml() {
  if (!S.places.length) return '';
  const cal = seasonCalendar(S.places, nowMonth); S.seasonMonth ??= nowMonth;
  return cal.months.some(m => m.count) ? seasonSection(cal, S.seasonMonth, ixEnv()) : '';
}

/* ---- Offline packs ---- */
const offScope = scope => {
  if (scope === 'trip') { const tr = S.trip; if (!tr) return null; const ps = tr.stops.map(x => findPlace(x.id)).filter(Boolean);
    return { id: `t:${tr.anchorId}|${tr.date}`, kind: 'trip', name: `Trip: ${findPlace(tr.anchorId)?.name || 'day out'}`, points: [{ ...S.origin, home: true }, ...ps], road: tr.legs?.line || null, placeIds: ps.map(x => x.id), photos: ps.map(x => photo(x, 200)).filter(Boolean) }; }
  const p = findPlace(S.placeId); if (!p) return null;
  return { id: `p:${p.id}`, kind: 'place', name: p.name, points: [p], placeIds: [p.id], photos: [photo(p, 1000)].filter(Boolean) };
};
function paintOff(scope) {
  const el = $(scope === 'trip' ? '#tr-off' : '#pl-off'); if (!el) return;
  const sc = offScope(scope); if (!sc) { el.innerHTML = ''; return; }
  const have = off.packs().find(x => x.id === sc.id), old = off.oldPacks().some(x => x.id === sc.id);
  const busy = S.offBusy?.id === sc.id ? S.offBusy : null, size = have ? have.bytes : off.makePack(sc).bytes;
  el.innerHTML = offlineRow(busy ? { state: 'busy', done: busy.done, total: busy.total } : { state: have ? 'saved' : old ? 'old' : 'none', id: have?.id, size: off.fmtBytes(size) }, ixEnv(), scope);
}
const paintOffAll = () => { paintOff('place'); paintOff('trip'); const el = $('#ix-offline'); if (el) el.outerHTML = offlineSettings(off.packs(), ixEnv(), off.oldPacks(), S.offBusy); };
/** Save a pack the person asked for. The old kind of the same pack goes once the new one is in. */
async function savePack(sc) {
  if (!sc || S.offBusy) return;
  if (!off.supported() || !hasWebGL()) return announce('This browser cannot keep maps for offline');
  if (navigator.onLine === false) return announce('Connect to the internet to save a map for offline');
  const pack = off.makePack(sc); S.offBusy = { id: pack.id, done: 0, total: pack.tiles.length }; paintOffAll();
  navigator.storage?.persist?.().catch(() => {});                 // ask the browser not to clear it when space runs low
  try {
    const kept = await off.download(pack, { onProgress: (d, t) => { S.offBusy = { id: pack.id, done: d, total: t }; if (d % 8 === 0 || d === t) paintOffAll(); } });
    if (off.oldPacks().some(x => x.id === pack.id)) await dropOld(pack.id);
    S.offBusy = null; announce(`Saved for offline, ${off.fmtBytes(kept.bytes)}`);
  } catch (e) {
    S.offBusy = null; announce(e?.name === 'QuotaExceededError' ? 'There is not enough free space on this device for that map' : 'The map did not finish saving. Try again with a better signal; it carries on from here.');
  }
  paintOffAll();
}
const saveOffline = scope => savePack(offScope(scope));
async function dropOld(id) { await off.removeOld(id); store.setPref('packs', (store.getPref('packs') || []).filter(x => x.id !== id)); }
function saveAgain(id) {
  const p = off.oldPacks().find(x => x.id === id); if (!p) return;
  const known = (p.placeIds || []).map(findPlace).filter(Boolean);
  return savePack({ id: p.id, kind: p.kind, name: p.name, points: known.length ? (p.kind === 'trip' && S.origin ? [{ ...S.origin, home: true }, ...known] : known) : off.oldPoints(p), placeIds: p.placeIds || [], photos: p.photos || [] });
}
async function removePack(id) {
  if (S.offBusy) return announce('Wait until the map has finished saving');
  await off.remove(id); if (off.oldPacks().some(x => x.id === id)) await dropOld(id);
  announce('Removed from offline'); paintOffAll();
}

/* ---- Trip links and shared trips ---- */
function tripLinkNow() {
  const { stops, tl } = tripModel(), tr = S.trip;
  const day = stops.map((s, i) => ({ name: s.place.name, lat: s.place.lat, lng: s.place.lng, primary: s.place.primary, stay: s.stay, wikidata: s.place.wikidata, t: tl.steps.find(x => x.kind === 'stop' && x.index === i)?.t }));
  return tripLink({ from: { lat: S.origin.lat, lng: S.origin.lng, label: S.mode === 'gps' ? '' : (S.placeName || S.label.replace(/^(Near|Around) /, '')) }, date: tr.date, leave: tl.leave, back: tl.back, days: [day] });
}
function sharedStop(x) {
  const cand = mergeCandidates([{ src: 'wikidata', srcId: x.wikidata || x.name, name: x.name, lat: x.lat, lng: x.lng, types: [], desc: '', wikidata: x.wikidata || undefined, sitelinks: 0 }])[0];
  const p = prepareFar(cand, S.origin || { lat: x.lat, lng: x.lng }); if (x.primary) p.primary = x.primary;
  const lp = liven(p); S.extra.set(lp.id, lp); return lp;
}
function openSharedTrip(t) {
  S.sharedTrip = t;
  openSheet(sharedTripSheet(t, { esc, fmt, clock, dayName }), 'st-t');
}
function makeSharedMine() {
  const t = S.sharedTrip; if (!t) return;
  if (!S.origin) return announce('Set your start point first, then open the link again.');
  const days = t.days.filter(d => d.length).map(d => d.map(x => ({ id: sharedStop(x).id, stay: x.stay })));
  const today = todayIso(), date = t.date && t.date >= today ? t.date : (S.day || today);
  if (days.length === 1) return openPlan(days[0][0].id, date, null, days[0]);
  const byDay = days.map(d => d.map(s => ({ ...s, place: findPlace(s.id) })));
  openMulti({ date, name: 'Shared trip', anchor: byDay[0][0].place, oneWay: false, saved: false, days: byDay.map(stops => ({ stops })) });
}

/* ---- Live trip mode ---- */
/** Minutes since midnight of the day the live trip began: a night-sky trip keeps counting past 12. */
const nowMin = () => tripMinute(S.live?.day || todayIso());
function startLive() {
  const { tl } = tripModel(), tr = S.trip; if (!tl || !S.origin) return;
  const plan = { date: tr.date, home: { lat: S.origin.lat, lng: S.origin.lng }, homeBy: tl.back,
    stops: tl.steps.filter(x => x.kind === 'stop').map(x => ({ id: x.place.id, name: x.place.name, lat: x.place.lat, lng: x.place.lng, arrive: x.t, stay: x.stay })) };
  S.live = { plan, day: tripDay(plan), run: { idx: 0, arrivedAt: null, skipped: [] }, pos: null };
  store.setPref('live', { plan, run: S.live.run, day: S.live.day });
  closeSheet(); mountLive();
}
function resumeLive() {
  const saved = store.getPref('live'); if (!tripAlive(saved)) { store.setPref('live', null); return renderAll(); }
  S.live = { plan: saved.plan, day: saved.day, run: saved.run, pos: null }; mountLive();
}
function mountLive() {
  let el = $('#livetrip');
  if (!el) { el = document.createElement('div'); el.id = 'livetrip'; el.className = 'livetrip'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Live trip'); document.body.append(el); }
  $('#app').inert = true;
  if (navigator.geolocation) S.live.watch = navigator.geolocation.watchPosition(p => { S.live.pos = { lat: p.coords.latitude, lng: p.coords.longitude, speed: p.coords.speed }; paintLive(); }, () => { S.live.pos = null; paintLive(); }, { enableHighAccuracy: true, maximumAge: 8000, timeout: 20000 });
  try { navigator.wakeLock?.request('screen').then(w => { S.live.wake = w; }).catch(() => {}); } catch {}
  clearInterval(S.live.tick); S.live.tick = setInterval(paintLive, 20000);
  paintLive();
}
function paintLive() {
  const L = S.live, el = $('#livetrip'); if (!L || !el) return;
  const now = nowMin(); let ls = liveState(L.plan, L.run, L.pos, now);
  if (ls.phase === 'there' && L.run.arrivedAt == null) { L.run.arrivedAt = now; ls = liveState(L.plan, L.run, L.pos, now); haptic?.(20); }
  if (ls.phase === 'there' && ls.toLeave <= 0 && L.nudged !== ls.next.id) { L.nudged = ls.next.id; haptic?.([30, 60, 30]); }
  store.setPref('live', { plan: L.plan, run: L.run, day: L.day });
  el.innerHTML = liveScreen(ls, L.plan, L.run, { esc, fmt, clock, today: L.day, dayName });
  L.last = ls;
}
function liveAct(a) {
  const L = S.live; if (!L) return;
  const now = nowMin(), ls = L.last;
  if (a === 'here') L.run.arrivedAt = now;
  else if (a === 'next' && ls?.next) { L.run.idx = ls.next.i + 1; L.run.arrivedAt = null; }
  else if (a === 'skip' && ls?.next) { L.run.skipped.push(ls.next.id); L.run.idx = ls.next.i + 1; L.run.arrivedAt = null; }
  else if (a === 'end') return endLive();
  paintLive();
}
function endLive() {
  const L = S.live; if (!L) return;
  const sk = new Set(L.run.skipped), went = L.plan.stops.filter((x, i) => i < L.run.idx && !sk.has(x.id)), fresh = went.filter(x => !store.done()[x.id]);
  if (went.length && (L.last?.phase === 'headhome' || L.last?.phase === 'home')) {
    for (const x of fresh) { const p = findPlace(x.id); if (p) { store.toggleDone(x.id, slim([p])[0]); store.setDoneDate(x.id, L.day || todayIso()); } }
    if (fresh.length) announce(`Marked ${fresh.length} ${fresh.length === 1 ? 'place' : 'places'} as been`);
  }
  if (L.watch != null) navigator.geolocation?.clearWatch(L.watch);
  clearInterval(L.tick); try { L.wake?.release(); } catch {}
  S.live = null; store.setPref('live', null); $('#livetrip')?.remove(); $('#app').inert = false; renderAll();
}
const liveBanner = () => { const l = store.getPref('live'); return tripAlive(l) && !S.live ? `<button class="ix-live" data-live="resume"><span class="pulse"></span><span><b>Trip in progress</b><small>${esc(l.plan.stops[Math.min(l.run.idx, l.plan.stops.length - 1)]?.name || '')} is next. Tap to resume.</small></span></button>` : ''; };

function renderDiscover() {
  const v = $('#view-discover');
  const keepScroll = v.scrollTop;
  if (!S.origin && S.locating) { v.innerHTML = locatingHtml(); return; }
  if (!S.origin) { v.innerHTML = emptyHtml('Where do you start from?', 'Radius shows what is worth doing within 300 km of a place: where you are now, or anywhere you are about to visit.', true); return; }
  // While scanning, keep the progress screen until there is a worthwhile list (SHOW_AT places), then switch to the results.
  if (!S.places.length || (S.building && S.places.length < SHOW_AT)) {
    v.innerHTML = S.building ? scanHtml()
      : S.scanError ? errorHtml('Could not scan this area', S.scanError, 'retry', 'Try again')
      : emptyHtml('Nothing found here yet', 'No places came back for this area. Check your connection, then try again.', true);
    return;
  }
  const done = store.done(), saved = store.saved();
  const counts = {}; for (const p of S.places) for (const c of p.cats) counts[c] = (counts[c] || 0) + 1;
  const bandCount = Object.fromEntries(BANDS.map(b => [b.id, S.places.filter(p => bandOf(p.crowKm) === b.id).length]));
  const list = filtered(), pk = picks();
  const day = S.days.find(d => d.date === S.day) || S.days[0];
  const animate = S.firstPaint && !reduced(); S.firstPaint = false;
  const where = S.placeName || S.label.replace(/^(Near|Around) /, '');
  // "Another" cycles through the day's picks; after the last one it starts again.
  S.heroSkip ||= new Set();
  let hi = pk.findIndex(p => !S.heroSkip.has(p.id));
  if (hi < 0) { S.heroSkip.clear(); hi = 0; }
  const top = pk[hi], rest = pk.filter((_, j) => j !== hi);
  S.heroId = top?.id;
  const colsAll = COLLECTIONS.map(c => ({ ...c, items: S.places.filter(c.f).sort((a, b) => colRank(b) - colRank(a)) })).filter(c => c.items.length >= (c.id === 'famous' ? 1 : 3))
    .map(c => ({ ...c, title: colTitle(c) }));
  // Rows you are likely to care about come first: famous and in-season stay on top, then by your taste.
  { const t = myTaste(), w = c => (c.id === 'famous' ? 9 : c.id === 'season' ? 8 : t.ready ? (t.cat[c.see?.cat] || 0) * 2 + (c.id === 'hidden' ? t.gemShare : 0) : 0);
    colsAll.sort((x, y) => w(y) - w(x)); }
  // Four shelves, in three different shapes, and no place shown twice down the page; the rest sit behind "More ways to browse".
  const seen = new Set([top?.id, ...rest.map(p => p.id)].filter(Boolean)), SHAPES = ['feature', 'card', 'list', 'card'];
  const cols = [], more = [];
  for (const c of colsAll) {
    const fresh = c.items.filter(p => !seen.has(p.id));
    if (cols.length < 4 && fresh.length >= 3) { const shape = SHAPES[cols.length]; const items = fresh.slice(0, shape === 'list' ? 4 : 12); items.forEach(p => seen.add(p.id)); cols.push({ ...c, items, shape }); }
    else more.push(c);
  }
  const shelfBody = c => c.shape === 'feature' ? `<div class="picks feat">${c.items.slice(0, 8).map(p => pickHtml(p)).join('')}</div>`
    : c.shape === 'list' ? `<ul class="list">${c.items.map(p => rowHtml(p, saved, done)).join('')}</ul>`
    : `<div class="shelf">${c.items.map(p => cardHtml(p)).join('')}</div>`;
  const moreHtml = more.length ? `<section class="morecols" aria-labelledby="more-h"><h2 class="sec" id="more-h">More ways to browse</h2>
    <div class="moregrid">${more.map(c => `<button class="moretile" data-see="${c.id}" style="--tint:var(--c-${esc(c.see?.cat || '')})"><b>${esc(c.title)}</b><span>${c.items.length.toLocaleString('en-IN')} places</span></button>`).join('')}</div></section>` : '';

  v.innerHTML = `
  ${top ? heroHtml(top, day, saved) : ''}

  ${S.fc ? `<div class="wkstrip" role="group" aria-label="Choose a day">${S.days.map(d => {
      const w = dayFor(S.fc, S.origin, d.date);
      const good = goodCount(d.date);
      return `<button class="wkpill" data-day="${d.date}" aria-pressed="${d.date === S.day}">${w ? wxIcon(w.code) : ''}<span><b>${esc(d.label)}</b> ${w ? `${w.tmax}°, ${esc(wmo(w.code).label.toLowerCase())}` : ''}<small>${good} places look good</small></span></button>`; }).join('')}</div>`
    : S.skyState === 'loading' ? `<div class="wkstrip" aria-hidden="true">${S.days.map(() => '<div class="wkpill"><span class="skel skel-icon" style="width:30px;height:30px"></span><span style="flex:1"><span class="skel skel-line w60"></span><span class="skel skel-line w80"></span></span></div>').join('')}</div>`
    : S.skyState === 'error' ? `<button class="chip small fc-note" data-act="retrysky" aria-label="Forecast unavailable, so picks ignore the weather. Retry">Forecast unavailable · Retry</button>` : ''}

  ${liveBanner()}
  ${dailyPickHtml()}
  ${S.places.length ? goNowBar(S.mode === 'gps' ? '' : esc(S.placeName || S.label.replace(/^(Near|Around) /, '')), true) : ''}
  ${alertsCard(alertsNow(), ixEnv(), 2)}
  ${S.mode === 'gps' && S.fc ? weekendCard(weekendDays(), ixEnv()) : ''}

  ${rest.length ? `<section aria-labelledby="pk-h"><div class="rowhead"><h2 class="sec" id="pk-h">More for ${esc(day.long)}</h2></div>
    <div class="picks">${rest.map(p => pickHtml(p)).join('')}</div></section>` : ''}

  ${forYouHtml(pk, saved, done)}

  ${tripsTeaserHtml()}

  ${seasonHtml()}

  ${cols.map(c => `<section class="col col-${c.shape}" aria-labelledby="col-${c.id}">
    <div class="rowhead"><div><h2 class="sec" id="col-${c.id}">${esc(c.title)}</h2>${c.note ? `<p class="sec-note">${esc(c.note)}</p>` : ''}</div>
      <button class="see" data-see="${c.id}" aria-label="See all ${esc(c.title)}">See all</button></div>
    ${shelfBody(c)}</section>`).join('')}

  ${moreHtml}

  <section class="radius-card" aria-labelledby="dial-h">
    <h2 class="sec" id="dial-h"><span id="countNum">${S.places.length.toLocaleString('en-IN')}</span> places within 300 km</h2>
    <p class="sec-note">Around ${esc(where)}. Darker shading is where places gather; dots are the best of them, by direction and distance. Tap a ring to filter the list.</p>
    <div class="dial">${dialSvg({ places: S.places, band: S.band === 'all' ? null : S.band, cityName: esc(S.city?.name || ''), doneIds: done, animate })}</div>
    <div class="bands" role="group" aria-label="Filter by distance">${BANDS.map(b =>
      `<button class="band" data-band="${b.id}" aria-pressed="${S.band === b.id}"><b>${bandCount[b.id].toLocaleString('en-IN')}</b><span>${b.label}</span></button>`).join('')}</div>
  </section>

  ${todayHtml()}
  <section aria-labelledby="all-h"><div class="rowhead"><h2 class="sec" id="all-h">${openCol() ? esc(colTitle(openCol())) : 'Everything'}</h2>
    <button class="surprise" data-act="surprise" aria-label="Surprise me: open a random good place"><svg viewBox="0 0 24 24" aria-hidden="true" width="18" height="18"><rect x="4" y="4" width="16" height="16" rx="4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="9" cy="9" r="1.3" fill="currentColor"/><circle cx="15" cy="15" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/></svg><span>Surprise me</span></button></div>
    <div class="filters">
      <div class="scroller moods" role="group" aria-label="Mood">${MOODS.map(m => `<button class="chip small" data-mood="${m.id}" aria-pressed="${S.moods.has(m.id)}">${m.label}</button>`).join('')}</div>
      <div class="scroller" role="group" aria-label="Kinds of place, pick as many as you like">${[['all', 'All', S.places.length], ...CATEGORIES.filter(c => counts[c.id]).map(c => [c.id, c.name, counts[c.id]])].map(([id, n, k]) =>
        `<button class="chip" data-cat="${id}" aria-pressed="${id === 'all' ? !S.cats.size : S.cats.has(id)}">${id !== 'all' ? catIcon(id) : ''}${esc(n)} <span class="n">${k}</span></button>`).join('')}</div>
      <div class="scroller" role="group" aria-label="Show only">
        ${openCol() ? `<button class="chip" data-act="clearcol" aria-pressed="true" aria-label="Showing ${esc(colTitle(openCol()))}. Show everything instead">${esc(colTitle(openCol()))} ✕</button>` : ''}
        <label class="chip pickchip${S.maxMins ? ' on' : ''}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 11l1.6-4.4A2 2 0 018.5 5.3h7a2 2 0 011.9 1.3L19 11M4 11h16v6H4zM6.5 17v2M17.5 17v2"/></svg><span class="sr">Drive time</span><select data-maxdrive aria-label="Longest drive"><option value="0">Any drive</option>${DRIVE_LIMITS.map(([m, n]) => `<option value="${m}" ${S.maxMins === m ? 'selected' : ''}>Within ${n}</option>`).join('')}</select></label>
        <button class="chip" data-toggle="openOnly" aria-pressed="${S.openOnly}">Open now</button>
        <button class="chip" data-toggle="lesser" aria-pressed="${S.lesser}">Lesser known</button>
        ${S.climate ? `<button class="chip" data-toggle="inSeason" aria-pressed="${S.inSeason}">In season now</button>` : ''}
        ${S.fc ? `<button class="chip" data-toggle="dry" aria-pressed="${S.dry}">Good weather ${esc(day.label === 'Today' || day.label === 'Tomorrow' ? day.label.toLowerCase() : 'on ' + day.label)}</button>` : ''}
        ${S.band !== 'all' ? `<button class="chip" data-band="${S.band}" aria-pressed="true">${esc(BANDS.find(b => b.id === S.band).label)} ✕</button>` : ''}
        ${filterCount() > 1 ? '<button class="chip" data-act="clearfilters">Clear all</button>' : ''}
      </div>
      ${S.openOnly ? `<p class="small muted fnote">Only places whose hours are on OpenStreetMap and that are open at this moment${S.mode === 'gps' ? '' : ' there'}. ${S.places.filter(p => p.openNow?.open == null).length.toLocaleString('en-IN')} others have no hours listed.</p>` : ''}
    </div>
    <div class="sortrow"><span>${list.length.toLocaleString('en-IN')} ${list.length === 1 ? 'place' : 'places'}</span>
      <label><span class="sr">Sort by</span><select class="select" data-sort="1">
        ${[['near', 'Nearest first'], ['rings', 'Grouped by drive time'], ['season', 'Best this month'], ['gems', 'Least known first'], ['famous', 'Best known first']].map(([k, n]) => `<option value="${k}" ${S.sort === k ? 'selected' : ''}>${n}</option>`).join('')}
      </select></label></div>
    <ul class="list">${listHtml(list.slice(0, S.shown), saved, done, list) || '<li class="empty">Nothing matches these filters. <button class="see" data-act="clearfilters">Clear them</button></li>'}</ul>
    ${list.length > S.shown ? `<button class="more" data-more="1">Show ${Math.min(30, list.length - S.shown)} more</button>` : ''}
    ${S.building ? `<div class="still" role="status"><span class="spinner" aria-hidden="true"></span>Still scanning: more places will appear here</div>${skelRows(2)}` : ''}
  </section>
  <p class="note">Places from OpenStreetMap and Wikidata, photos from Wikipedia and Wikimedia Commons, weather from Open-Meteo. Drive times are estimates that allow for traffic. A green dot means two sources agree, yellow means likely, an empty ring means one source only, so check before you go.</p>`;
  v.scrollTop = keepScroll;
  observePhotos(v);
  lastDK = discoverKey();
}

/** Why the top pick is the top pick, in one line. */
function heroWhy(p, day) {
  const t = myTaste(), bits = [];
  if (p.verdict?.ok) bits.push(`${p.verdict.word} on ${day.label === 'Today' ? 'today' : day.label}`);
  if (p.inSeason) bits.push('in season');
  if (p.landmark) bits.push(`${p.landmark} is known for it`);
  else if (t.ready && (t.cat[p.primary] || 0) >= 0.5 && t.names[p.primary] && t.names[p.primary] !== p.name) bits.push(`like ${t.names[p.primary]}`);
  if (!store.done()[p.id]) bits.push('new to you');
  const s = bits.slice(0, 3).join(', ');
  return s ? s[0].toUpperCase() + s.slice(1) : '';
}

function heroHtml(p, day, saved) {
  return `<article class="hero-pick" aria-labelledby="hero-name">
    ${media(p, photo(p, 1100), 600)}
    <div class="shade"></div>
    <div class="tags">${p.inSeason ? '<span class="tag season">In season</span>' : ''}${p.verdict ? `<span class="tag">${esc(p.verdict.word)}${p.wx ? `, ${p.wx.tmax}°` : ''}</span>` : ''}</div>
    <div class="hero-body">
      <div class="kicker-row"><p class="kicker">Top pick for ${esc(day.long)}</p>
        <button class="glass newpick" data-skip="${esc(p.id)}" aria-label="Not for me: hide ${esc(p.name)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
        <button class="glass newpick" data-act="newpick" aria-label="Show a different top pick"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6"/></svg>Another</button></div>
      <h1 id="hero-name">${esc(p.name)}</h1>
      <p class="hero-meta">${esc(CAT_NAME[p.primary])} · ${fmtMins(p.driveMins)} · ${esc(DIRWORD[p.dir] || '')}</p>
      ${(() => { const w = heroWhy(p, day); return w ? `<p class="hero-why">${esc(w)}</p>` : ''; })()}
      <div class="hero-acts">
        <button class="btn" data-open="${esc(p.id)}">See the place</button>
        <button class="btn glass" data-plan="${esc(p.id)}">Plan a day</button>
        <button class="mark glass" data-save="${esc(p.id)}" aria-pressed="${!!saved[p.id]}" aria-label="Save ${esc(p.name)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h12v17l-6-4-6 4z"/></svg></button>
      </div>
    </div>
  </article>`;
}

function cardHtml(p) {
  return `<button class="ccard" data-open="${esc(p.id)}" aria-label="${esc(`${p.name}, ${CAT_NAME[p.primary]}, ${fmtMins(p.driveMins)} ${DIRWORD[p.dir] || ''}`)}">
    ${media(p, photo(p, 420), 240)}<div class="shade"></div>
    ${photo(p, 420) ? '' : `<span class="cc-ico">${cuteIcon(p.primary, 22, true)}</span>`}
    ${p.inSeason ? '<span class="dotseason" aria-hidden="true"></span>' : ''}
    <span class="cc-body" aria-hidden="true"><b>${esc(p.name)}</b><span>${fmtMins(p.driveMins)} · ${esc(p.dir)}</span></span>
  </button>`;
}

// Fill in Commons photos for cards that scroll into view and have none yet.
let photoObserver;
function observePhotos(root) {
  if (!('IntersectionObserver' in window)) return;
  photoObserver?.disconnect();
  photoObserver = new IntersectionObserver(entries => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      const el = en.target; photoObserver.unobserve(el);
      const p = S.places.find(x => x.id === el.dataset.pid); if (!p) continue;
      commonsPhoto(p, fetchT).then(url => {
        if (!url || !document.contains(el) || el.querySelector('img')) return;
        el.classList.remove('loaded');
        const img = new Image(); img.alt = ''; img.decoding = 'async';
        img.onload = () => { el.classList.add('loaded'); el.parentElement?.querySelectorAll('.ico, .cc-ico').forEach(n => n.remove()); };
        img.onerror = () => { el.classList.add('loaded'); img.remove(); };
        img.src = url; el.appendChild(img);
      });
    }
  }, { rootMargin: '200px' });
  root.querySelectorAll('.media[data-pid]').forEach(el => photoObserver.observe(el));
}

/** Photo with a shimmer until it loads; the contour art underneath shows if it fails. */
function media(p, url, size) {
  const ask = !url && !p.mine && cachedPhoto(p.id) === null && p.id;
  return `<div class="media${url ? '' : ' loaded'}"${p.primary ? ` style="--tint:var(--c-${esc(p.primary)})"` : ''}${ask ? ` data-pid="${esc(p.id)}"` : ''}>${contourArt(p, size)}${url ? `<img src="${esc(url)}" alt="" loading="lazy" decoding="async" onload="this.parentNode.classList.add('loaded')" onerror="this.parentNode.classList.add('loaded');this.remove()">` : ''}</div>`;
}
const skelRows = n => `<ul class="list" aria-hidden="true">${Array.from({ length: n }, () => '<li class="row skel-row"><span class="skel skel-thumb"></span><span><span class="skel skel-line w80"></span><span class="skel skel-line w50"></span></span><span></span></li>').join('')}</ul>`;

function locatingHtml() {
  return `<div class="locating" role="status" aria-live="polite">
    ${drawnContours('big')}<div class="pulse" aria-hidden="true"><i></i><i></i><i></i><b></b></div>
    <h1 class="scan-title">Finding where you are</h1>
    <p class="lede">Allow location when your phone asks. Radius uses it to measure distances and to ask free map, place and weather services what is around you.</p>
    <button class="btn quiet" data-act="search">Pick a place instead</button>${skelRows(2)}</div>`;
}

function scanHtml() {
  const st = S.steps || {}, where = S.placeName || S.label.replace(/^(Near|Around) /, '');
  const step = (state, label, detail) => `<li class="step ${state}"><span class="step-mark" aria-hidden="true">${state === 'done' ? '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>' : state === 'active' ? '<span class="spinner"></span>' : '<i></i>'}</span>
    <span><b>${label}</b>${detail ? `<span>${detail}</span>` : ''}</span><span class="sr">${state === 'done' ? 'done' : state === 'active' ? 'in progress' : 'waiting'}</span></li>`;
  return `<section class="scan" aria-labelledby="scan-h" aria-busy="true">
    <div class="dial scanning" aria-hidden="true">${dialSvg({ places: [], band: null, cityName: '', doneIds: {}, animate: false, scanning: true })}</div>
    <h1 class="scan-title" id="scan-h">Looking around ${esc(where)}</h1>
    <p class="lede">Everything within 300 km. The list opens as soon as ${SHOW_AT} good places are found and keeps filling in; after the first time this area opens instantly.</p>
    ${S.places.length ? `<p class="lede" role="status"><b>${S.places.length}</b> places found so far</p>` : ''}
    <ol class="steps">
      ${step(st.tiles === 'skip' ? 'done' : st.tiles || 'active', 'Loading ready-made places', st.tiles === 'skip' ? 'Not built for this area yet, asking Wikidata live' : 'Well-known places with photos, prepared every week')}
      ${step(st.wd || 'active', 'Checking Wikidata', 'The nearest 60 km first, then the rest')}
      ${step(st.osm || 'wait', 'Scanning OpenStreetMap', st.osmTotal ? `Ring by ring, nearest first: ${st.osmDone} of ${st.osmTotal} sections` : 'Peaks, falls, forts and reserves, ring by ring')}
      ${step(st.sky || 'wait', 'Checking weather and seasons', 'The weekend forecast and 3 years of local climate')}
    </ol>
    ${skelRows(3)}
  </section>`;
}

function errorHtml(title, text, act, label) {
  return `<div class="empty" role="alert"><svg viewBox="0 0 24 24" width="56" height="56" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="var(--moss)" stroke-dasharray="1.5 3"/><path d="M12 7v6M12 16.5v.5" stroke="var(--amber)" stroke-width="2" stroke-linecap="round"/></svg>
    <h2>${esc(title)}</h2><p>${esc(text)}</p><div class="acts"><button class="btn" data-act="${act}">${esc(label)}</button><button class="btn quiet" data-act="search">Pick another place</button></div></div>`;
}

function pickHtml(p, why = '') {
  const ph = photo(p, 700);
  return `<button class="pick" data-open="${esc(p.id)}" aria-label="${esc(`${p.name}, ${CAT_NAME[p.primary]}, ${fmtMins(p.driveMins)} ${DIRWORD[p.dir] || ''}${p.inSeason ? ', in season' : ''}${p.verdict ? ', ' + p.verdict.word : ''}`)}">
    ${media(p, ph, 400)}
    <div class="shade"></div>
    <div class="tags">${p.inSeason ? '<span class="tag season">In season</span>' : ''}${p.verdict ? `<span class="tag">${esc(p.verdict.word)}${p.wx ? `, ${p.wx.tmax}°` : ''}</span>` : ''}</div>
    <div class="meta"><div class="t">${esc(p.name)}</div><div class="s">${esc(CAT_NAME[p.primary])} · ${fmtMins(p.driveMins)} · ${esc(DIRWORD[p.dir] || '')}</div>${why ? `<div class="why">${esc(why)}</div>` : ''}</div>
  </button>`;
}

function rowHtml(p, saved, done) {
  const ph = photo(p, 180);
  const fame = FAME[p.gemLabel];
  return `<li class="row">
    <div class="thumb">${media(p, ph, 120)}${ph ? '' : `<span class="ico">${cuteIcon(p.primary, 34, true)}</span>`}</div>
    <div class="body">
      <button class="open" data-open="${esc(p.id)}"><span class="sr">${esc(p.name)}, ${esc(CAT_NAME[p.primary])}, ${fmtMins(p.driveMins)} ${esc(DIRWORD[p.dir] || '')}. ${esc(trustWord(p.trust))}.</span></button>
      <div class="name" aria-hidden="true">${esc(p.name)}</div>
      <div class="info" aria-hidden="true"><span class="drive">${fmtMins(p.driveMins)} ${esc(p.dir)}</span><span>${esc(CAT_NAME[p.primary])}</span>
        <span class="trust-dot t-${p.trust}"></span>
        ${done[p.id] ? '<span class="flag season">Been</span>' : ''}
        ${p.openNow?.open === true ? '<span class="flag good"><i></i>Open now</span>' : p.openNow?.open === false ? '<span class="flag bad"><i></i>Closed now</span>' : ''}
        ${p.inSeason ? '<span class="flag season">In season</span>' : ''}
        ${p.verdict ? `<span class="flag ${p.verdict.level}"><i></i>${esc(p.verdict.word)}</span>` : ''}
        ${fame === 'Hidden' || fame === 'Lesser known' ? `<span>${fame}</span>` : ''}</div>
    </div>
    <div class="marks">    <a class="mark go" href="https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}" target="_blank" rel="noopener" aria-label="Directions to ${esc(p.name)} in Google Maps"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11l18-8-8 18-2-8z"/></svg></a>
    <button class="mark" data-save="${esc(p.id)}" aria-pressed="${!!saved[p.id]}" aria-label="Save ${esc(p.name)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h12v17l-6-4-6 4z"/></svg></button></div>
  </li>`;
}
const trustWord = t => ({ verified: 'Two sources agree', likely: 'Likely', unconfirmed: 'One source only, check before going' }[t] || '');

function emptyHtml(title, text, withActions) {
  return `<div class="empty"><svg viewBox="0 0 24 24" width="56" height="56" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="var(--moss)" stroke-dasharray="1.5 3"/><circle cx="12" cy="12" r="6" fill="none" stroke="var(--amber)" stroke-width="1.6"/><circle cx="12" cy="12" r="2" fill="var(--amber)"/></svg>
    <h2>${esc(title)}</h2><p>${esc(text)}</p>
    ${withActions ? '<div class="acts"><button class="btn" data-act="locate">Use my location</button><button class="btn quiet" data-act="search">Pick a place</button></div>' : ''}</div>`;
}

// ---------- For you ----------
function forYouHtml(pk, saved, done) {
  const t = myTaste();
  if (!t.ready) return '';
  const skip = new Set(pk.map(p => p.id));
  const items = forYou(S.places.filter(p => !skip.has(p.id)), t, done, saved, nowMonth, 8);
  if (items.length < 2) return '';
  return `<section aria-labelledby="fy-h"><div class="rowhead"><div><h2 class="sec" id="fy-h">For you</h2>
    <p class="sec-note">Learned from what you save and where you go, worked out on this device.</p></div></div>
    <div class="picks">${items.map(p => pickHtml(p, reasonFor(p, t))).join('')}</div></section>`;
}

// ---------- Saved ----------
function renderSaved() {
  const v = $('#view-saved'), saved = store.saved(), done = store.done(), t = myTaste();
  const all = Object.values(saved).sort((a, b) => b.savedAt - a.savedAt).map(x => liven(x.place));
  if (!all.length && !store.trips().length) { // with saved trips but no saved places, the full page below still shows the trips
    const starters = S.places.length ? forYou(S.places, t, done, saved, nowMonth, 6) : [];
    v.innerHTML = `${yoursSeg('saved')}<h1 class="title">Saved</h1>
      <div class="empty-hero">${drawnContours()}<div><h2>Keep the places you like</h2>
        <p>Tap the bookmark on any place. Radius then tells you which one to do next, and which saved places fit into one day out.</p></div></div>
      <button class="btn quiet" data-addplace="">Add your own place</button>
      ${starters.length ? `<h2 class="sec">Good ones to start with</h2><div class="picks feat">${starters.map(p => pickHtml(p, reasonFor(p, t))).join('')}</div>` : ''}`;
    observePhotos(v); return;
  }
  const near = all.filter(p => S.origin && p.crowKm < 300), far = all.filter(p => !near.includes(p));
  const live = near.filter(p => !done[p.id]);
  const next = [...live].sort((a, b) => smartScore(b, t, nowMonth) - smartScore(a, t, nowMonth))[0];
  const groups = dayGroups(live.filter(p => p.crowKm >= 15)).slice(0, 3);
  const day = S.days.find(d => d.date === S.day) || S.days[0];
  const rows = arr => `<ul class="list">${arr.map(p => rowHtml(p, saved, done)).join('')}</ul>`;

  const trips = store.trips();
  const ready = live.filter(p => p !== next && p.verdict?.ok && (p.inSeason || !p.fits)).slice(0, 4);
  v.innerHTML = `${yoursSeg('saved')}<h1 class="title">Saved</h1>
    ${alertsCard(alertsNow(), ixEnv(), 3)}
    <p class="lede">${all.length} ${all.length === 1 ? 'place' : 'places'}${near.length && far.length ? `, ${near.length} within 300 km of here` : ''}${trips.length ? `, ${trips.length} planned ${trips.length === 1 ? 'trip' : 'trips'}` : ''}. <button class="see" data-addplace="">Add your own place</button></p>
    ${trips.length ? `<section aria-labelledby="trips-h"><h2 class="sec" id="trips-h">Your trips</h2>
      ${trips.map(t => `<div class="combo">
        <div class="combo-icons" aria-hidden="true">${t.stops.slice(0, 3).map(s => cuteIcon(s.place?.primary || 'hills', 22, true)).join('')}</div>
        <div class="combo-body"><b>${esc(t.title)}</b><span>${esc(dayName(t.date))} · ${t.stops.length} ${t.stops.length === 1 ? 'stop' : 'stops'}: ${t.stops.map(s => esc(s.place?.name || '')).join(', ')}</span></div>
        <div class="combo-acts"><button class="btn quiet" data-opentrip="${esc(t.key)}">Open the plan</button>
        <button class="ib" data-deltrip="${esc(t.key)}" aria-label="Delete ${esc(t.title)}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
      </div>`).join('')}</section>` : ''}

    ${next ? `<section aria-labelledby="next-h" class="next-up">
      <h2 class="sec" id="next-h">Do this one next</h2>
      ${pickHtml(next, nextWhy(next, day))}
      <div class="row-acts"><button class="btn" data-plan="${esc(next.id)}">Plan ${esc(day.label === 'Today' ? 'today' : day.label)}</button><button class="btn quiet" data-open="${esc(next.id)}">See the place</button></div>
    </section>` : ''}

    ${ready.length ? `<section><h2 class="sec">Also good this weekend</h2><p class="sec-note">Saved places with good weather and the right season.</p>
      <div class="picks">${ready.map(p => pickHtml(p, nextWhy(p, day))).join('')}</div></section>` : ''}

    ${groups.length ? `<section aria-labelledby="grp-h"><h2 class="sec" id="grp-h">Make a day of it</h2>
      <p class="sec-note">Saved places close enough to each other to see in one trip.</p>
      ${groups.map(g => `<div class="combo">
        <div class="combo-icons" aria-hidden="true">${g.map(p => cuteIcon(p.primary, 22, true)).join('')}</div>
        <div class="combo-body"><b>${g.map(p => esc(p.name)).join(' + ')}</b>
          <span>${tripOf(Math.max(...g.map(p => p.driveMins))).name} · about ${fmtMins(Math.max(...g.map(p => p.driveMins)))} · ${esc(DIRWORD[g[0].dir] || '')}</span></div>
        <button class="btn quiet" data-plangroup="${g.map(p => esc(p.id)).join('|')}">Plan this day</button>
      </div>`).join('')}</section>` : ''}

    ${TRIPS.map(tr => { const xs = near.filter(p => tripOf(p.driveMins).id === tr.id); return xs.length ? `<section><h2 class="sec trip-h">${cuteIcon(TRIP_ICON[tr.id], 22)}${esc(tr.name)} <span class="n">${xs.length}</span></h2><p class="sec-note">${esc(tr.range)}</p>${rows(xs)}</section>` : ''; }).join('')}
    ${far.length ? `<section><h2 class="sec">Elsewhere</h2><p class="sec-note">Saved around other places. They move up when you are near them.</p>${rows(far)}</section>` : ''}`;
  observePhotos(v);
}
const TRIP_ICON = { 1: 'night-sky', 2: 'farms', 3: 'hills', 4: 'drives' };
function nextWhy(p, day) {
  const bits = [];
  if (p.verdict?.ok) bits.push(`${p.verdict.word} on ${day.label}`);
  else if (p.verdict) bits.push(`${p.verdict.word} on ${day.label}, so pick another day`);
  if (p.inSeason) bits.push('in season');
  else if (p.best?.length) bits.push(`best ${monthRange(p.best)}`);
  return bits.join(', ') || `${fmtMins(p.driveMins)} away`;
}

// ---------- journal ----------
const photoUrls = new Map();
/** Fill every <img data-jph="id"> under root with the photo kept on this phone. */
async function fillPhotos(root = document) {
  for (const img of root.querySelectorAll('img[data-jph]')) {
    const id = img.dataset.jph; let u = photoUrls.get(id);
    if (!u) { const b = await loadPhoto(id); if (!b) { img.remove(); continue; } u = URL.createObjectURL(b); photoUrls.set(id, u); }
    img.src = u;
  }
}
const signedIn = () => !!window.CloudSync?.user && !window.CloudSync.off;
/** Pictures of places you added, ready before they are drawn. */
async function loadOwnPhotos() {
  let n = 0;
  for (const [id, m] of Object.entries(store.mine())) {
    const k = ownKey(id); if (!m.pv || photoUrls.has(k)) continue;
    const b = await loadPhoto(k); if (b) { photoUrls.set(k, URL.createObjectURL(b)); n++; }
  }
  if (n) { S.imgv = (S.imgv || 0) + 1; renderAll(); }
}
function paintJournal(id) {
  const w = document.querySelector('#pl-jrw'); if (!w) return;
  w.innerHTML = store.done()[id] ? journalBlock(id, store.journal()[id], { esc, synced: signedIn() }) : '';
  fillPhotos(w);
}
function saveJournal(id, patch) {
  const cur = store.journal()[id] || {};
  const next = cleanEntry({ ...cur, ...patch, at: cur.at });
  store.setJournal(id, next);
  return next;
}
const whenOf = d => tripDate(d).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
function openYear(year) {
  const years = yearsOf(store.done()), y = years.includes(+year) ? +year : yearToShow(years), r = y && yearRecap(store.done(), store.journal(), y);
  if (!r) return;
  S.yearShown = y;
  openSheet(yearSheet(r, { esc, catName: id => CAT_NAME[id] || id, years }), 'yr-title');
  fillPhotos($('#sheet'));
}
async function shareYear() {
  const r = yearRecap(store.done(), store.journal(), S.yearShown || undefined); if (!r) return;
  const imgs = [];
  for (const id of r.photoIds.slice(0, 9)) { const b = await loadPhoto(id); if (b) try { imgs.push(await createImageBitmap(b)); } catch {} }
  const blob = await recapBlob(r, imgs, id => CAT_NAME[id] || id);
  const file = new File([blob], `my-${r.year}-radius.png`, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: `My ${r.year} with Radius` }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  announce('Picture saved');
}

// ---------- Been ----------
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** The year so far in one card you can share as text. Built on the phone from the places you marked as been. */
function yearCardHtml(trips) {
  const now = new Date().getFullYear(), y = yearSummary(trips, yearToShow(yearsOf(store.done()))); if (!y) return '';
  const line = `${y.count} ${y.count === 1 ? 'trip' : 'trips'} in ${y.year}, ${y.kinds} kinds of place, about ${y.km.toLocaleString('en-IN')} km travelled. Farthest: ${y.farthest.name}.`;
  return `<section class="yearcard" aria-label="Your ${y.year}"><p class="eyebrow">Your ${y.year}${y.year === now ? ' so far' : ''}</p>
    <div class="yc-big"><b>${y.count}</b><span>${y.count === 1 ? 'trip' : 'trips'}</span></div>
    <p>Mostly ${esc((CAT_NAME[y.kind] || y.kind).toLowerCase())} (${y.kindN}). Busiest month: ${MONTHS[y.month]}. Farthest: <b>${esc(y.farthest.name)}</b>, ${Math.round(y.farthest.crowKm)} km away. About ${y.km.toLocaleString('en-IN')} km there and back in all.</p>
    <div class="btnrow"><button class="btn quiet" data-yearopen="${y.year}">Year in review</button><button class="btn quiet" data-yearshare="${esc(line)}">Share as text</button></div></section>`;
}

/**
 * A trip as it happened: the distance, drive and direction noted when it was marked, and the day it was made. Moving house or looking
 * at another city must not turn a 45 km outing into a 700 km one. `now` is the same place seen from where you are today.
 */
function visitOf(d) {
  const now = liven(d.place), p = d.place || {}, then = {};
  for (const k of ['crowKm', 'driveMins', 'dir', 'bearing']) if (p[k] != null && Number.isFinite(p.crowKm)) then[k] = p[k];
  return { ...now, ...then, at: tripDate(d).getTime(), now };
}
function renderBeen() {
  const v = $('#view-been'), saved = store.saved(), done = store.done(), t = myTaste();
  const trips = Object.values(done).map(visitOf).sort((a, b) => b.at - a.at);
  const bs = badges(trips);
  const badgeGrid = `<div class="badges">${bs.map(b => `<div class="badge${b.earned ? ' on' : ''}">
    ${cuteIcon(b.cat, 30, true)}<b>${esc(b.name)}</b><span>${b.earned ? 'Earned' : `${b.have} of ${b.goal}`}</span>
    ${b.earned ? '' : `<i style="--w:${Math.round(b.have / b.goal * 100)}%" aria-hidden="true"></i>`}</div>`).join('')}</div>`;

  if (!trips.length) {
    const firsts = TRIPS.map(tr => ({ tr, p: S.places.length ? forYou(S.places.filter(p => tripOf(p.driveMins).id === tr.id), t, done, saved, nowMonth, 1)[0] : null })).filter(x => x.p);
    v.innerHTML = `${yoursSeg('been')}<h1 class="title">Been there</h1>
      <div class="empty-hero">${drawnContours()}<div><h2>Your trips collect here</h2>
        <p>After a day out, open the place and tap Mark as been. You earn badges, and Radius learns what you like.</p></div></div>
      ${firsts.length ? `<h2 class="sec">One for every trip length</h2><p class="sec-note">From an evening out to a weekend away, picked for this month.</p>
        <div class="picks feat">${firsts.map(x => pickHtml(x.p, x.tr.name)).join('')}</div>` : ''}
      <h2 class="sec">Badges to earn</h2>${badgeGrid}`;
    observePhotos(v); return;
  }
  const kinds = new Set(trips.map(p => p.primary)).size, rings = new Set(trips.map(p => tripOf(p.driveMins).id)).size;
  const farthest = trips.reduce((a, b) => (b.crowKm > a.crowKm ? b : a));
  const top = Object.entries(t.cat).sort((a, b) => b[1] - a[1])[0]?.[0];
  const next = S.places.length ? forYou(S.places, t, done, saved, nowMonth, 6) : [];
  const byMonth = {};
  for (const p of trips) { const k = new Date(p.at).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }); (byMonth[k] ||= []).push(p); }

  v.innerHTML = `${yoursSeg('been')}<h1 class="title">Been there</h1>
    <div class="stats">
      <div><b>${trips.length}</b><span>${trips.length === 1 ? 'trip' : 'trips'}</span></div>
      <div><b>${kinds}<small>/10</small></b><span>kinds of place</span></div>
      <div><b>${rings}<small>/4</small></b><span>trip lengths</span></div>
      <div><b>${Math.round(farthest.crowKm)}<small> km</small></b><span>farthest</span></div>
    </div>
    ${yearCardHtml(trips)}
    ${goalsSection(goalsFor(done), { esc })}
    ${top ? `<p class="lede">You lean towards ${esc(CAT_NAME[top].toLowerCase())}. Your farthest trip was ${esc(farthest.name)}.</p>` : ''}

    ${(() => {
      const back = trips.filter(p => p.best?.length && !p.best.includes(new Date(p.at).getMonth() + 1)).slice(0, 3);
      return back.length ? `<section><h2 class="sec">Worth going back</h2><p class="sec-note">You went outside their best months.</p><ul class="list">${back.map(p =>
        `<li class="row"><div class="thumb">${media(p, photo(p, 180), 120)}</div><div class="body"><button class="open" data-open="${esc(p.id)}"><span class="sr">${esc(p.name)}</span></button>
          <div class="name" aria-hidden="true">${esc(p.name)}</div><div class="info" aria-hidden="true"><span>You went in ${MON[new Date(p.at).getMonth()]}; best ${esc(monthRange(p.best))}</span></div></div></li>`).join('')}</ul></section>` : '';
    })()}
    ${(() => {
      const went = new Set(trips.filter(p => p.now.crowKm <= 300).map(p => p.now.dir)), dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'].filter(d => !went.has(d));
      const picks = dirs.map(d => ({ d, p: forYou(S.places.filter(p => p.dir === d && p.crowKm >= 30), t, done, saved, nowMonth, 1)[0] })).filter(x => x.p).slice(0, 4);
      return picks.length && trips.length >= 2 ? `<section><h2 class="sec">Directions you have not tried</h2><p class="sec-note">No trips ${picks.map(x => esc(DIRWORD[x.d])).join(', ')} of here yet.</p>
        <div class="picks">${picks.map(x => pickHtml(x.p, `Head ${DIRWORD[x.d]}`)).join('')}</div></section>` : '';
    })()}

    ${next.length ? `<section><h2 class="sec">Where to next</h2><p class="sec-note">New to you, picked from your trips and this month's weather.</p>
      <div class="picks">${next.map(p => pickHtml(p, reasonFor(p, t))).join('')}</div></section>` : ''}

    ${memoriesSection(Object.entries(store.journal()).filter(([id, j]) => done[id] && (j.photo || j.line || j.rating)).map(([id, j]) => ({ p: done[id].place, j, when: whenOf(done[id]), t: done[id].at })).sort((a, b) => b.t - a.t).slice(0, 12), { esc })}

    <section><h2 class="sec">Badges</h2><p class="sec-note">${bs.filter(b => b.earned).length} of ${bs.length} earned</p>${badgeGrid}</section>

    <section class="radius-card"><h2 class="sec">Your rings</h2><p class="sec-note">Every place you have been, by direction and distance from where you set out.</p>
      <div class="dial">${dialSvg({ places: trips, band: null, cityName: esc(S.city?.name || ''), doneIds: done, animate: false })}</div></section>

    ${Object.entries(byMonth).map(([m, ps]) => `<section><h2 class="sec">${esc(m)}</h2><ul class="list">${ps.map(p => rowHtml(p.now, saved, done)).join('')}</ul></section>`).join('')}`;
  observePhotos(v); fillPhotos(v);
}

const liven = p => {
  const live = S.places.find(x => x.id === p.id);
  if (live) return live;
  if (!S.origin) return p;
  const crowKm = haversineKm(S.origin, p);
  const bearing = bearingDeg(S.origin, p);
  // a place from Explore can sit on another continent: judge "far" from where you are now, not where it was saved
  return { ...p, cats: p.cats || [p.primary], crowKm, driveMins: estimateMins(crowKm), bearing, dir: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(bearing / 45) % 8],
    far: p.far === undefined ? p.far : crowKm > 600 };
};

// ---------- map ----------
function theme() { const t = document.documentElement.dataset.theme; return t || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'); }

function mapRanked() {
  const t = myTaste();
  const sv = store.saved(), dn = store.done();
  let pool = S.mapLayer === 'saved' ? Object.keys(sv).map(findPlace).filter(Boolean)
    : S.mapLayer === 'been' ? Object.keys(dn).map(findPlace).filter(Boolean)
    : S.mapSpot ? S.places.filter(p => catOk(p) && timeOk(p) && openOk(p) && haversineKm(S.mapSpot, p) <= 20)
    : S.mapView ? S.places.filter(p => passes(p) && S.mapView.contains([p.lat, p.lng]))
    : S.places.filter(passes);
  pool = pool.filter(p => p.lat != null && (!S.mapLayer || catOk(p) && timeOk(p) && openOk(p)));
  const scored = pool.map(p => ({ p, s: smartScore(p, t, nowMonth) })).sort((a, b) => b.s - a.s);
  // the cards under the map are the top of the list, mixed so they do not all sit on one hill; the rest follows in score order
  const top = diversify(scored, 20, { perKind: 5 }), seen = new Set(top);
  return [...top, ...scored.map(x => x.p).filter(p => !seen.has(p))];
}

// The map library (about 150 KB) is only fetched when the map is first opened, so the first screen never waits for it.
let leafletLoad, leafletReady = false;
const offReady = off.load(store.getPref('packs') || []).then(() => { paintOffAll(); setTimeout(() => { if (!S.offBusy) off.tidy().catch(() => {}); }, 20000); });   // which maps this device has
const loadScript = src => new Promise((ok, no) => { const j = document.createElement('script'); j.src = src; j.onload = ok; j.onerror = () => { j.remove(); no(new Error(src)); }; document.head.append(j); });
function ensureLeaflet() {
  if (window.L && leafletReady) return Promise.resolve();
  leafletLoad ||= new Promise((ok, no) => {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = off.LIB_URLS[0]; document.head.append(css);
    const js = document.createElement('script'); js.src = off.LIB_URLS[1];
    // OpenFreeMap's vector map (MapLibre) is loaded beside Leaflet. It is optional: if it cannot load, the plain OpenStreetMap tiles are used.
    js.onload = () => { Promise.all([vectorLoad(), offReady]).finally(() => { leafletReady = true; ok(); }); }; js.onerror = () => { leafletLoad = null; js.remove(); no(new Error('leaflet')); }; document.head.append(js);
  });
  return leafletLoad;
}
let vecLoad;
function vectorLoad() {
  vecLoad ||= (async () => {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = off.LIB_URLS[2]; document.head.append(css);
    await loadScript(off.LIB_URLS[3]);
    maplibregl.addProtocol('radius', async (req, ac) => ({ data: await off.serve(req.url, req.type, ac.signal) }));   // maps saved on this device
    await loadScript(off.LIB_URLS[4]);
  })().catch(() => {});
  return vecLoad;
}
const OFM_ATTR = '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
const OSM_ATTR = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
function hasWebGL() { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } }

/**
 * The base map: OpenFreeMap vector tiles (free, no key, OpenStreetMap data) drawn by MapLibre inside Leaflet, so every pin, ring and
 * popup stays plain Leaflet. If the vector map cannot start (no WebGL, blocked, style down) it falls back to the OpenStreetMap
 * raster tiles, only for the part on screen. Once a map is saved for offline, the style and every saved tile come from this device
 * first, with or without a signal. The dark look is the same grey style, inverted. Returns the layer; onLoad fires once something is on screen.
 */
function addBaseMap(map, { maxZoom = 18, onLoad } = {}) {
  const dark = theme() !== 'light';
  map.setMaxZoom(maxZoom);
  if (!map._loaded) { map.once('load', () => addBaseMap(map, { maxZoom, onLoad })); return null; } // MapLibre needs a centre first
  const raster = () => L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, className: 'osm-tiles', attribution: OSM_ATTR }).addTo(map);
  const saved = off.style(), here = map.getCenter(), away = !navigator.onLine;
  if (!(window.maplibregl && L.maplibreGL && hasWebGL()) || (away && (!saved || (off.oldAt(here) && !off.savedAt(here))))) {
    const r = raster(); r.on('load', () => onLoad?.()); return r;
  }
  let layer = L.maplibreGL({ style: saved ? structuredClone(saved) : off.STYLE_URL, attribution: OFM_ATTR }).addTo(map), shown = false, fell = false;
  layer.getContainer()?.classList.toggle('vec-dark', dark);
  const gl = layer.getMaplibreMap();
  const done = () => { if (!shown) { shown = true; onLoad?.(); } };
  const fallBack = () => {
    if (fell || shown || saved || !map._mapPane) return; fell = true;             // with a saved map, a missing tile is only a gap, not a failure
    try { layer.remove(); } catch {}
    layer = raster(); layer.on('load', () => onLoad?.()); out.layer = layer;
  };
  gl?.once('load', done);
  // A tile that is neither saved nor reachable: MapLibre stretches the next wider tile over the gap, but only looks for it when the map moves.
  let nudge = 0; const lookWider = () => { nudge ||= setTimeout(() => { nudge = 0; if (layer._map) gl.jumpTo({ center: gl.getCenter() }); }, 40); };
  gl?.on('error', e => { if (saved) { if (e.tile) lookWider(); } else if (!gl.isStyleLoaded?.() && !shown) fallBack(); });
  setTimeout(() => { if (!shown && !gl?.isStyleLoaded?.()) fallBack(); }, 8000);
  if (saved) setTimeout(done, 2500);
  // tiles that were missing without a signal are asked for again when it returns
  if (saved) { const again = () => { const g = map._container?.isConnected && out.layer._map ? out.layer.getMaplibreMap?.() : null; if (!g) return removeEventListener('online', again); for (const id of Object.keys(saved.sources)) g.refreshTiles?.(id); }; addEventListener('online', again); }
  const out = { layer, remove() { try { out.layer.remove(); } catch {} } };
  return new Proxy(out, { get: (t, k) => k in t ? t[k] : t.layer[k] });
}

function renderMap() {
  const top = $('#mapTop'), cards = $('#mapCards');
  if (!S.origin) { top.innerHTML = ''; cards.innerHTML = `<div class="map-msg">${emptyHtml('Where do you start from?', 'Pick a place or use your location, and the map fills with everything within 300 km.', true)}</div>`; return; }
  if (!window.L) {
    top.innerHTML = '';
    cards.innerHTML = `<div class="map-msg"><div class="xp-skel" aria-busy="true" role="status"><span class="sr">Loading the map</span><i class="skel"></i><i class="skel"></i></div></div>`;
    ensureLeaflet().then(() => renderMap(), () => {
      cards.innerHTML = `<div class="map-msg">${errorHtml('The map did not load', 'The map library could not be downloaded. Check your connection, then try again. Everything is still in Discover.', 'reload', 'Try again')}</div>`;
    });
    return;
  }
  let ranked = [], fp = '';
  if (S.mapMode === 'trips') tripsPanel(); else {
  $('#mapCards').dataset.mode = 'places';
  const t = myTaste(), done = store.done();
  const ringCount = Object.fromEntries(BANDS.map(b => [b.id, S.places.filter(p => catOk(p) && timeOk(p) && openOk(p) && bandOf(p.crowKm) === b.id).length]));
  const catCount = {}; for (const p of S.places) for (const c of p.cats) catCount[c] = (catCount[c] || 0) + 1;
  fp = `<h3 class="fh">How far</h3><div class="fwrap" role="group" aria-label="Distance">
      <button class="chip" data-band="all" aria-pressed="${S.band === 'all'}">Anything <span class="n">${S.places.length}</span></button>
      ${BANDS.map(b => `<button class="chip" data-band="${b.id}" aria-pressed="${S.band === b.id}">${esc(b.label)} <span class="n">${ringCount[b.id]}</span></button>`).join('')}</div>
    ${Object.keys(store.saved()).length || Object.keys(store.done()).length ? `<h3 class="fh">Only show</h3><div class="fwrap" role="group" aria-label="Only show">
      ${Object.keys(store.saved()).length ? `<button class="chip" data-layer="saved" aria-pressed="${S.mapLayer === 'saved'}">${cuteIcon('hills', 18)}Saved <span class="n">${Object.keys(store.saved()).length}</span></button>` : ''}
      ${Object.keys(store.done()).length ? `<button class="chip" data-layer="been" aria-pressed="${S.mapLayer === 'been'}">${cuteIcon('drives', 18)}Been <span class="n">${Object.keys(store.done()).length}</span></button>` : ''}</div>` : ''}
    <h3 class="fh">Longest drive</h3><div class="fwrap" role="group" aria-label="Longest drive">
      <button class="chip small" data-maxmins="0" aria-pressed="${!S.maxMins}">Any</button>${DRIVE_LIMITS.map(([m, n]) => `<button class="chip small" data-maxmins="${m}" aria-pressed="${S.maxMins === m}">${n}</button>`).join('')}</div>
    <h3 class="fh">Kinds of place <small>${S.cats.size ? `${S.cats.size} chosen` : 'pick as many as you like'}</small></h3><div class="fwrap" role="group" aria-label="Kinds of place">
      <button class="chip small" data-cat="all" aria-pressed="${!S.cats.size}">All kinds</button>
      ${CATEGORIES.filter(c => catCount[c.id]).map(c => `<button class="chip small" data-cat="${c.id}" aria-pressed="${S.cats.has(c.id)}">${catIcon(c.id, 18)}${esc(c.name)}</button>`).join('')}</div>
    <h3 class="fh">Right now</h3><div class="fwrap" role="group" aria-label="Right now"><button class="chip small" data-toggle="openOnly" aria-pressed="${S.openOnly}">Open now</button>${filterCount() ? '<button class="chip small" data-act="clearfilters">Clear all filters</button>' : ''}</div>`;

  ranked = mapRanked();
  if (S.mapSel && !ranked.some(p => p.id === S.mapSel)) S.mapSel = null;
  const shown = ranked.slice(0, 20);
  const sel = S.mapSel ? ranked.find(p => p.id === S.mapSel) : null;
  if (sel && !shown.includes(sel)) shown.unshift(sel);
  const tr = S.band === 'all' ? null : BANDS.find(x => x.id === S.band);
  const recenter = `<span class="map-ctrls"><span class="map-zoom"><button class="map-recenter" data-act="zoomin" aria-label="Zoom in"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button><button class="map-recenter" data-act="zoomout" aria-label="Zoom out"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg></button></span><button class="map-recenter" data-act="recenter" aria-label="Fit the whole ring on screen"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg></button></span>`;
  const what = S.mapView ? 'in the part of the map you chose' : S.mapLayer === 'saved' ? 'you saved' : S.mapLayer === 'been' ? 'you have been to' : S.mapSpot ? 'within 20 km of the spot you tapped' : tr ? esc(tr.label.replace('Under', 'under')) : 'within 300 km';
  const inCol = !S.mapLayer && !S.mapSpot ? openCol() : null;
  const clear = S.mapSpot || S.mapView || inCol ? `<span class="map-acts">${inCol ? `<button class="chip small" data-act="clearcol">${esc(colTitle(inCol))} ✕</button>` : ''}${S.mapSpot ? '<button class="chip small" data-addspot>Add a place here</button>' : ''}${S.mapSpot || S.mapView ? '<button class="chip small" data-act="clearspot">Clear</button>' : ''}</span>` : '';
  cards.innerHTML = shown.length ? `<div class="map-head"><p aria-live="polite"><b>${ranked.length.toLocaleString('en-IN')} ${ranked.length === 1 ? 'place' : 'places'}</b> ${what}${S.building ? ' · scanning' : ''}${S.gaps && !S.building ? ' · <button class="see" data-act="rescan">Scan again</button>' : ''}</p>${clear}${recenter}</div>
    <div class="mcards" id="mcards">${shown.map(p => `<div class="mcard${p.id === S.mapSel ? ' sel' : ''}" data-id="${esc(p.id)}">
      <button class="mcard-open" data-open="${esc(p.id)}"><span class="mthumb">${media(p, photo(p, 200), 120)}</span>
        <span class="mbody"><b>${esc(p.name)}</b><span>${fmtMins(p.driveMins)} ${esc(p.dir)} · ${esc(CAT_NAME[p.primary])}</span>
        ${(() => { const w = reasonFor(p, t); return w ? `<small>${esc(w)}</small>` : ''; })()}</span></button>
      <button class="mcard-pin" data-mapsel="${esc(p.id)}" aria-label="Show ${esc(p.name)} on the map">${catIcon(p.primary, 22)}</button>
    </div>`).join('')}</div>`
    : `<div class="map-head"><p>${S.mapSpot ? 'Nothing within 20 km of that spot.' : 'Nothing here with these filters. Try Anything or All kinds.'}</p>${clear}${recenter}</div>`;

  }
  mapChrome(S.mapMode === 'trips' ? tripFilters() : fp);

  // the map itself
  const el = $('#map'), style = theme() === 'light' ? 'light_all' : 'dark_all';
  if (!S.map) {
    S.map = L.map(el, { zoomControl: false, attributionControl: false }).setView([S.origin.lat, S.origin.lng], 8);
    L.control.attribution({ position: 'bottomleft', prefix: false }).addTo(S.map);
    S.map.on('click', e => { if (S.mapFiltersOpen) { S.mapFiltersOpen = false; return renderMap(); } S.mapSpot = { lat: e.latlng.lat, lng: e.latlng.lng }; S.mapLayer = null; S.mapSel = null; renderMap(); });
    S.layer = L.layerGroup().addTo(S.map); S.plLayer = L.layerGroup().addTo(S.map);
    S.map.on('zoomend', () => drawMarkers());
    S.map.on('dragend', () => { const b = $('#mapArea'); if (b && !S.mapView) b.hidden = false; });
    cards.addEventListener('scroll', onCardsScroll, { passive: true, capture: true });
  }
  if (S.tileStyle !== style) {
    S.tiles?.remove();
    $('#mapLoading').hidden = false;
    S.tiles = addBaseMap(S.map, { maxZoom: 17, onLoad: () => { $('#mapLoading').hidden = true; } });
    setTimeout(() => { $('#mapLoading').hidden = true; }, 10000);
    S.tileStyle = style;
  }
  S.layer.clearLayers(); S.markers = new Map();
  const css = getComputedStyle(document.documentElement), col = n => css.getPropertyValue(n).trim();
  const o = [S.origin.lat, S.origin.lng];
  for (const x of BANDS) {
    const km = Math.min(300, x.max), on = S.band === x.id;
    L.circle(o, { radius: km * 1000, color: on || km === 300 ? col('--amber') : col('--moss'), weight: on ? 2.2 : km === 300 ? 1.4 : 1, dashArray: on || km === 300 ? null : '3 6', fill: false, interactive: false }).addTo(S.layer);
    L.marker([S.origin.lat + km / 111, S.origin.lng], { icon: L.divIcon({ className: 'map-ring', html: `${km} km`, iconSize: [50, 14], iconAnchor: [25, 7] }), interactive: false, keyboard: false }).addTo(S.layer);
  }
  if (S.mapSpot) L.circle([S.mapSpot.lat, S.mapSpot.lng], { radius: 20000, color: col('--amber'), weight: 2, fillColor: col('--amber'), fillOpacity: .08, interactive: false }).addTo(S.layer);
  L.marker(o, { icon: L.divIcon({ className: 'me-pin', html: '<i></i>', iconSize: [22, 22], iconAnchor: [11, 11] }), interactive: false, keyboard: false, zIndexOffset: 900 }).addTo(S.layer);
  S.mapRanked = ranked; drawMarkers();
  if (S.mapMode !== 'trips') fitMap();
}

/**
 * The places on the map: the best 30 as pins, the rest as dots, and dots that would overlap at this zoom merged into one
 * numbered circle (tap it to zoom in). Redrawn when the zoom changes, so the map never turns into a smear.
 */
function drawMarkers() {
  if (!S.map || !S.mapRanked) return;
  if (S.mapMode === 'trips') return drawTripOnMap();
  S.plLayer.clearLayers(); S.markers = new Map();
  const done = store.done(), css = getComputedStyle(document.documentElement), col = n => css.getPropertyValue(n).trim();
  const ranked = S.mapRanked, pinned = new Set(ranked.slice(0, 30).map(p => p.id));
  if (S.mapSel) pinned.add(S.mapSel);
  const rest = ranked.filter(p => !pinned.has(p.id));
  for (const c of clusterPoints(rest, S.map.getZoom(), 34)) {
    if (c.count > 1) {
      L.marker([c.lat, c.lng], { icon: L.divIcon({ className: 'cluster', html: `<b>${c.count}</b>`, iconSize: [34, 34], iconAnchor: [17, 17] }), keyboard: false, title: `${c.count} places` })
        .on('click', () => S.map.fitBounds(L.latLngBounds(c.items.map(p => [p.lat, p.lng])).pad(0.4), { maxZoom: 14, animate: !reduced() })).addTo(S.plLayer);
      continue;
    }
    const p = c.items[0];
    const m = L.circleMarker([p.lat, p.lng], { radius: 5, color: col('--bg'), weight: 1, fillColor: col(`--c-${p.primary}`) || '#999', fillOpacity: p.trust === 'unconfirmed' ? .4 : .85 });
    m.on('click', () => selectOnMap(p.id, false)).addTo(S.plLayer); S.markers.set(p.id, m);
  }
  for (const p of ranked.filter(x => pinned.has(x.id)).reverse()) { // best drawn last, on top
    const m = L.marker([p.lat, p.lng], { icon: pinIcon(p, p.id === S.mapSel, done[p.id]), title: p.name, zIndexOffset: p.id === S.mapSel ? 1000 : 0 });
    m.on('click', () => selectOnMap(p.id, false)).addTo(S.plLayer); S.markers.set(p.id, m);
  }
}

const pinIcon = (p, sel, been) => L.divIcon({ className: `pin${sel ? ' sel' : ''}${been ? ' been' : ''}`, html: cuteIcon(p.primary, sel ? 24 : 18, true), iconSize: sel ? [46, 46] : [34, 34], iconAnchor: sel ? [23, 23] : [17, 17] });

/** Fit the chosen ring once the map has a size (it has none while its tab is hidden). */
function fitMap() {
  const el = $('#map');
  if (!el.clientHeight) { requestAnimationFrame(fitMap); return; }
  S.map.invalidateSize();
  const key = `${S.key}|${S.band}`;
  if (S.mapFitKey === key) return;
  if (S.mapFitKey !== key && !S.refit) S.mapWide = false;   // a new place or band opens close in; the fit button widens to the whole ring
  S.refit = false; S.mapFitKey = key;
  const km = S.band === 'all' ? (S.mapWide ? 300 : 120) : Math.min(300, BANDS.find(x => x.id === S.band).max);
  S.map.fitBounds(L.latLng(S.origin.lat, S.origin.lng).toBounds(km * 2000), {
    paddingTopLeft: [8, $('#mapTop').offsetHeight + 8], paddingBottomRight: [8, $('#mapCards').offsetHeight + 8], animate: !reduced(),
  });
}

/** Highlight one place: its pin grows, its card scrolls into view. */
function selectOnMap(id, pan) {
  const p = S.places.find(x => x.id === id); if (!p || !S.map) return;
  const prev = S.mapSel; S.mapSel = id;
  const done = store.done();
  if (prev && prev !== id) S.markers.get(prev)?.setIcon?.(pinIcon(S.places.find(x => x.id === prev) || p, false, done[prev]));
  let m = S.markers.get(id);
  if (!m?.setIcon) return renderMap(); // a small dot: redraw so it becomes a pin with a card
  m.setIcon(pinIcon(p, true, done[id])); m.setZIndexOffset(1000);
  document.querySelectorAll('.mcard').forEach(c => c.classList.toggle('sel', c.dataset.id === id));
  const card = document.querySelector(`.mcard[data-id="${CSS.escape(id)}"]`);
  if (!card) return renderMap();
  if (!pan) { S.cardScrollLock = Date.now(); card.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', inline: 'center', block: 'nearest' }); }
  if (pan || !S.map.getBounds().pad(-0.15).contains([p.lat, p.lng])) S.map.panTo([p.lat, p.lng], { animate: !reduced() });
  announce(`${p.name}, ${fmtMins(p.driveMins)} away`, false);
}

let cardTimer;
function onCardsScroll(e) {
  if (e.target.id !== 'mcards') return;
  clearTimeout(cardTimer);
  cardTimer = setTimeout(() => {
    if (Date.now() - (S.cardScrollLock || 0) < 700) return;
    const box = e.target.getBoundingClientRect(), mid = box.left + box.width / 2;
    let best = null, bd = 1e9;
    for (const c of e.target.children) { const r = c.getBoundingClientRect(), d = Math.abs(r.left + r.width / 2 - mid); if (d < bd) { bd = d; best = c; } }
    if (best && best.dataset.id !== S.mapSel) selectOnMap(best.dataset.id, true);
  }, 160);
}

// ---------- sheets (dialogs) ----------
function openSheet(html, labelId, edge = 'bottom') {
  const sh = $('#sheet');
  sh.classList.toggle('sheet-top', edge === 'top');
  if (sh.hidden) S.lastFocus = document.activeElement;
  if (!S.sheetH) { history.pushState({ sheet: 1 }, ''); S.sheetH = true; }   // so the phone's back gesture closes the sheet
  sh.innerHTML = `<button class="close" data-act="close" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>${html}`;
  if (labelId) sh.setAttribute('aria-labelledby', labelId); else sh.removeAttribute('aria-labelledby');
  sh.hidden = false; $('#sheetBack').hidden = false; sh.scrollTop = 0;
  $('#app').inert = true;
  const target = labelId ? document.getElementById(labelId) : sh.querySelector('.close');
  if (target) { target.setAttribute('tabindex', '-1'); target.focus({ preventScroll: true }); }
}
function closeSheet() {
  if (document.body.classList.contains('picking')) { document.body.classList.remove('picking'); setTimeout(() => { if (!S.origin && !S.places.length) document.body.classList.add('onboarding-active'); }, 600); }
  if (S.pmap) { try { S.pmap.remove(); } catch {} S.pmap = null; S.pdot = null; }
  dropAddMap();
  if ($('#sheet').hidden) return;
  $('#sheet').hidden = true; $('#sheetBack').hidden = true;
  $('#app').inert = false;
  if (S.lastFocus && document.contains(S.lastFocus)) S.lastFocus.focus({ preventScroll: true });
  // Drop the history entry the sheet added, unless another sheet opens straight away and reuses it.
  clearTimeout(S.sheetT);
  S.sheetT = setTimeout(() => { if ($('#sheet').hidden && S.sheetH) { S.sheetH = false; S.popSkip = (S.popSkip || 0) + 1; history.back(); } }, 0);
}

// ---------- back: the phone's back gesture and a swipe from the left edge ----------
function goBack() {
  if (!$('#sheet').hidden) return closeSheet();
  if (S.view === 'explore' && S.ex.iso) return exitCountry();
  if (S.view !== 'discover') return setView('discover');
}
function exitCountry() {
  S.cmap?.remove(); S.cmap = null;
  S.ex.iso = null; window.scrollTo(0, 0);
  if (S.exH) { S.exH = false; S.popSkip = (S.popSkip || 0) + 1; history.back(); }
  return renderExplore();
}
addEventListener('popstate', () => {
  if (S.popSkip > 0) { S.popSkip--; return; }
  if (!$('#sheet').hidden) { S.sheetH = false; clearTimeout(S.sheetT); return closeSheetNow(); }
  if (S.ex.iso && S.exH) { S.exH = false; S.cmap?.remove(); S.cmap = null; S.ex.iso = null; if (S.view === 'explore') renderExplore(); }
});
function closeSheetNow() {
  if (document.body.classList.contains('picking')) { document.body.classList.remove('picking'); setTimeout(() => { if (!S.origin && !S.places.length) document.body.classList.add('onboarding-active'); }, 600); }
  if (S.pmap) { try { S.pmap.remove(); } catch {} S.pmap = null; S.pdot = null; }
  dropAddMap();
  $('#sheet').hidden = true; $('#sheetBack').hidden = true; $('#app').inert = false;
  if (S.lastFocus && document.contains(S.lastFocus)) S.lastFocus.focus({ preventScroll: true });
}
{
  let g = null;
  const SKIP = '.leaflet-container, .scroller, .region-row, .recent-row, .gallery, .dial, input, textarea, select, .seg, .months';
  document.addEventListener('touchstart', e => {
    const t = e.touches[0];
    g = e.touches.length === 1 ? { x: t.clientX, y: t.clientY, edge: t.clientX < 28, skip: !!e.target.closest?.(SKIP) } : null;
  }, { passive: true });
  document.addEventListener('touchend', e => {
    if (!g) return;
    const t = e.changedTouches[0], dx = t.clientX - g.x, dy = Math.abs(t.clientY - g.y);
    const ok = dx > (g.edge ? 70 : 110) && dy < 60 && dx > dy * 2 && (g.edge || !g.skip);
    g = null;
    if (ok) { haptic(8); goBack(); }
  }, { passive: true });
}

function findPlace(id) {
  const live = S.places.find(p => p.id === id) || S.extra.get(id);
  if (live) return live;
  const p = store.mine()[id]?.place || store.saved()[id]?.place || store.done()[id]?.place;
  if (!p) return null;
  const q = liven(p); const s = seasonFit(q, S.climate);
  return { ...q, fits: s?.fit, best: s?.best || [], isFall: s?.isFall, inSeason: !!s && s.fit[nowMonth] >= .8 };
}

function monthRange(ms) {
  if (!ms?.length) return '';
  if (ms.length === 12) return 'any month';
  const runs = []; let start = ms[0], prev = ms[0];
  for (const m of [...ms.slice(1), null]) { if (m === prev + 1) { prev = m; continue; } runs.push([start, prev]); start = prev = m; }
  if (runs.length > 1 && runs[0][0] === 1 && runs.at(-1)[1] === 12) { const last = runs.pop(); runs[0] = [last[0], runs[0][1]]; }
  return runs.map(([a, b]) => (a === b ? MON[a - 1] : `${MON[a - 1]} to ${MON[b - 1]}`)).join(', ');
}

// Build an Instagram hashtag from a place name, following Summit Atlas' place-search behaviour.
const IG_TRAIL_WORDS = new Set(['national','park','parks','reserve','sanctuary','lake','falls','waterfall','beach','island','islands','valley','gorge','temple','fort','palace','museum','base','camp','old','town','city','market','trek','trail','tour','festival','cruise','walk','hike','ride','region','village','caves','cave','gardens','garden','square','bridge','monastery','cathedral','church','castle','mosque','ruins','site','chateau','great','grand','climb','experience','safari','circuit','pass','glacier','route','peak']);
const IG_LEAD_WORDS = new Set(['the','mount','mt','isla','ile']);
function instagramTag(name) {
  const words = String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, 'and')
    .split(/[\s\-–\/]+/).map(w => w.replace(/[^A-Za-z0-9]/g, '').toLowerCase()).filter(Boolean);
  const full = words.join('');
  const trimmed = [...words];
  while (trimmed.length > 1 && IG_LEAD_WORDS.has(trimmed[0])) trimmed.shift();
  while (trimmed.length > 1 && IG_TRAIL_WORDS.has(trimmed[trimmed.length - 1])) trimmed.pop();
  const concise = trimmed.join('');
  return (full.length >= 4 && full.length <= 30 ? full :
    concise.length >= 4 && concise.length <= 30 ? concise :
    full.slice(0, 30)) || 'travel';
}

const climateAt = p => (S.climate || []).reduce((best, c) => (!best || haversineKm(c, p) < haversineKm(best, p) ? c : best), null);
const CROWD_WORD = { quiet: 'Quiet', moderate: 'Moderate crowds', busy: 'Often busy' };

/** The block on a place page with everything that decides whether today is the day: open or shut, crowds, season cautions, who it suits, how sure we are. */
/** "Today": what can be seen and got back from in the daylight that is left, right now. */
function todayHtml() {
  if (!S.origin) return '';
  const left = daylightLeft(S.origin.lat, S.origin.lng), t = myTaste();
  if (left === 0) return `<section aria-labelledby="today-h"><h2 class="sec" id="today-h">Today</h2><p class="muted small">The sun has set. Tomorrow's best are in the picks above.</p></section>`;
  const { picks, reachMins } = todayPicks(S.places.filter(notSkipped), { taste: t, month: nowMonth, daylightMins: left });
  if (!picks.length) return '';
  const g = goldenHour(S.origin.lat, S.origin.lng);
  return `<section aria-labelledby="today-h"><div class="rowhead"><h2 class="sec" id="today-h">Today</h2><span class="muted small">${left == null ? '' : `${Math.floor(left / 60)} h ${left % 60} min of daylight left. `}Up to ${reachMins} min away${g ? ` · golden hour ${sunClock(g.evening[0])}` : ''}</span></div>
    <ul class="list today">${picks.map(p => rowHtml(p, store.saved(), store.done())).join('')}</ul></section>`;
}

function goodToKnowHtml(p) {
  const rows = [], crowd = crowdLevel(p, new Date(), !!holidayAt(p)(todayIso())), notes = seasonNotes(p, climateAt(p), nowMonth), moods = moodsOf(p), q = qualityScore(p);
  if (p.openNow?.open != null) rows.push(`<li class="gk ${p.openNow.open ? 'good' : 'bad'}"><b>${esc(p.openNow.label)}</b><span>From the opening hours on OpenStreetMap${p.openingHours ? `: ${esc(p.openingHours)}` : ''}. Check before a long drive.</span></li>`);
  if (p.crowKm > 5 && !p.far) {
    const f = fuelCost(p.crowKm * 1.3), rs = rupees(p);
    rows.push(`<li class="gk"><b>About ${rs ? `₹${f.cost.toLocaleString('en-IN')} in fuel` : `${Math.max(1, Math.round(f.litres))} litres of fuel`}</b><span>${f.km} km there and back at 14 km per litre${rs ? ' and ₹100 a litre' : ''}. A guide only.</span></li>`);
  }
  rows.push(`<li class="gk"><b>${CROWD_WORD[crowd.level]}</b><span>${esc(crowd.tip)} <i>An estimate from how famous it is and the day.</i></span></li>`);
  for (const n of notes) rows.push(`<li class="gk warn"><b>Watch out</b><span>${esc(n)}</span></li>`);
  if (moods.length) rows.push(`<li class="gk"><b>Good for</b><span>${moods.map(m => MOODS.find(x => x.id === m).label.toLowerCase()).join(', ')}</span></li>`);
  if (['hills', 'water', 'history', 'spiritual', 'wildlife'].includes(p.primary) && p.lat != null) { const g = goldenHour(p.lat, p.lng); if (g) rows.push(`<li class="gk"><b>Best light</b><span>Sunrise ${sunClock(g.morning[0])}, golden hour ${sunClock(g.evening[0])} to ${sunClock(g.evening[1])}. Photographers go then.</span></li>`); }
  const scanned = S.scannedAt ? new Date(S.scannedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  return `<div class="block"><h3>Good to know</h3><ul class="gk-list">${rows.join('')}</ul>
    <details class="quality"><summary><span class="q-meter q-${q.level}" aria-hidden="true"><i style="width:${q.score}%"></i></span><span>How sure are we? <b>${q.score}/100</b></span></summary>
      <ul class="q-why">${q.why.map(([n, t]) => `<li><b>${n > 0 ? '+' : ''}${n}</b> ${esc(t)}</li>`).join('')}</ul>
      <p class="small muted">${scanned ? `Details checked on ${scanned} from ${esc((p.sources || []).map(x => ({ osm: 'OpenStreetMap', wikidata: 'Wikidata', google: 'Google Places', user: 'you' }[x] || x)).join(' and '))}.` : ''} Nobody checks the world by hand: a high score means several sources agree.</p></details></div>`;
}

const REPORT_REASONS = [['gone', 'Closed or no longer there'], ['wrong', 'In the wrong place on the map'], ['not-a-place', 'Not somewhere to visit'], ['duplicate', 'Listed twice'], ['other', 'Something else']];
function openReport(id) {
  const p = findPlace(id); if (!p) return;
  openSheet(`<div class="pad"><h2 class="sheet-title" id="rep-title">Report a problem</h2>
    <p class="lede">What is wrong with <b>${esc(p.name)}</b>? It is hidden for you straight away, on every device where you are signed in. Nothing is sent anywhere else.</p>
    <div class="rep-list" role="group" aria-label="Reason">${REPORT_REASONS.map(([k, n]) => `<button class="btn quiet wide" data-report="${esc(id)}:${k}">${n}</button>`).join('')}</div></div>`, 'rep-title');
}

/** Why this place sits where it does in the ranking, in plain words: only reasons that are true for it. */
function rankWhy(p) {
  const r = [];
  if (p.sitelinks >= 3) r.push(`covered in ${p.sitelinks} Wikipedia languages`);
  if (p.landmark) r.push(`one of the places ${p.landmark} is known for`);
  if (p.inSeason) r.push('in season now');
  if (p.verdict?.ok) r.push(`${p.verdict.word.toLowerCase()} on ${S.days.find(d => d.date === S.day)?.label.toLowerCase() || 'the day'}`);
  if (p.trust === 'verified') r.push('two sources agree it exists');
  if (!p.far && p.driveMins != null && p.driveMins <= 90) r.push(`only ${fmtMins(p.driveMins)} away`);
  if (photo(p, 200)) r.push('has a photo');
  return r.length >= 2 ? `Ranks well because it is ${r.slice(0, 4).join(', ')}.` : '';
}

/** Photos of a place from Wikimedia Commons: pictures tagged as depicting it, else a search by name. */
async function loadGallery(p) {
  const api = q => `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=10&prop=imageinfo&iiprop=url|mime&iiurlwidth=640&format=json&origin=*&gsrsearch=${encodeURIComponent(q)}`;
  const run = async q => Object.values((await (await fetchT(api(q), {}, 12000)).json()).query?.pages || {}).map(x => x.imageinfo?.[0]).filter(i => i && /^image\/(jpeg|png)$/.test(i.mime) && i.thumburl);
  let imgs = []; try { if (p.wikidata) imgs = await run(`haswbstatement:P180=${p.wikidata} filetype:bitmap`); if (imgs.length < 3) imgs = await run(`${p.name} filetype:bitmap`); } catch { /* the hero photo stays */ }
  const el = document.querySelector('#sheet #pl-gallery'); if (!el || imgs.length < 2) return;
  el.hidden = false;
  el.innerHTML = imgs.slice(0, 8).map(i => `<a href="${esc(i.descriptionurl || i.url)}" target="_blank" rel="noopener" aria-label="Photo of ${esc(p.name)} on Wikimedia Commons"><img src="${esc(i.thumburl)}" alt="" loading="lazy" decoding="async"></a>`).join('');
  el.addEventListener('error', ev => { if (ev.target.tagName === 'IMG') ev.target.closest('a')?.remove(); }, true);
}

/** More of the same kind close to this place. */
function moreLike(p) {
  if (p.far) return '';
  const near = S.places.filter(x => x.id !== p.id && x.primary === p.primary && x.trust !== 'unconfirmed' && haversineKm(x, p) <= 80)
    .sort((a, b) => notability(b) - notability(a)).slice(0, 4);
  return near.length ? `<div class="block"><h3>More like this nearby</h3><ul class="trip-sug">${near.map(c => `<li><span class="tthumb sm">${media(c, photo(c, 120), 80)}</span>
    <button class="tc-txt linkish" data-open="${esc(c.id)}"><b>${esc(c.name)}</b><span>${esc(CAT_NAME[c.primary])} · ${fmtDistance(Math.round(haversineKm(c, p)), S.unit)} from here</span></button></li>`).join('')}</ul></div>` : '';
}

async function openPlace(id) {
  const p = findPlace(id); if (!p) return;
  // Google links search by name + town + state; fill in the town as soon as it is known.
  lookupArea(p, fetchT).then(area => {
    if (!area) return;
    const m = document.querySelector('#sheet [data-glink="maps"]'), e = document.querySelector('#sheet [data-glink="earth"]');
    if (m) m.href = googleMapsUrl(p, area); if (e) e.href = googleEarthUrl(p, area);
  });
  const saved = !!store.saved()[id], done = !!store.done()[id];
  const q = encodeURIComponent(p.name), ph = photo(p, 1000);
  const tag = p.name.toLowerCase().replace(/[^a-z0-9]/g, '');
  const days = S.fc ? S.days.map(d => ({ d, w: dayFor(S.fc, p, d.date) })).filter(x => x.w) : [];
  openSheet(`
    <div class="hero${ph ? '' : ' noimg'}">
      ${media(p, ph, 600)}
      ${p.image ? `<a class="credit" href="https://commons.wikimedia.org/wiki/File:${esc(decodeURIComponent(p.image.split('/').pop()))}" target="_blank" rel="noopener">Photo: Wikimedia Commons</a>` : ph && !p.mine ? '<span class="credit">Photo: Wikimedia Commons</span>' : ''}
      <div class="shade"></div>
      <div class="hact" role="group" aria-label="Save or share">
        <button data-save="${esc(p.id)}" aria-pressed="${saved}" aria-label="Save"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h12v17l-6-4-6 4z"/></svg><span class="sr lbl">${saved ? 'Saved' : 'Save'}</span></button>
        <button data-share="${esc(p.id)}" aria-label="Share"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M7 8l5-5 5 5M5 13v7h14v-7"/></svg></button>
      </div>
      <div class="ttl"><div class="kicker">${catIcon(p.primary)}<span>${esc(CAT_NAME[p.primary])}${p.cats.length > 1 ? `, ${p.cats.slice(1, 3).map(c => esc(CAT_NAME[c].toLowerCase())).join(', ')}` : ''}</span>${FAME[p.gemLabel] ? `<em class="fame">${esc(FAME[p.gemLabel])}</em>` : ''}</div>
        <h2 id="place-title">${esc(p.name)}</h2>
        ${p.landmark ? `<p class="hwhy">${esc(p.landmark)} is known for it</p>` : ''}
        <ul class="hmeta" aria-label="At a glance">
          ${p.far ? `<li><b>${p.crowKm != null ? fmtDistance(Math.round(p.crowKm), S.unit) : '—'}</b><span>${p.crowKm != null ? `${esc(DIRWORD[p.dir] || p.dir)} of you` : 'set where you start'}</span></li>`
            : `<li><b>${fmtMins(p.driveMins)}</b><span>${p.road ? 'by road' : 'drive'}, ${fmtDistance(Math.round(p.crowKm), S.unit)} ${esc(DIRWORD[p.dir] || p.dir)}</span></li>`}
          <li><b>${fmt(stayFor(p))}</b><span>usual stay</span></li>
          ${p.best?.length ? `<li><b>${esc(monthRange(p.best))}</b><span>best months</span></li>` : ''}
        </ul></div>
    </div>
    <div class="pad">
      <div class="pl-act" role="group" aria-label="Go or mark">
        <a class="btn" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11l18-8-8 18-2-8z"/></svg>Directions</a>
        <button class="btn quiet" data-done="${esc(p.id)}" aria-pressed="${done}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg><span class="lbl">${done ? 'Been there' : 'Mark as been'}</span></button>
      </div>
      ${rankWhy(p) ? `<p class="pl-why">${esc(rankWhy(p))}</p>` : ''}
      <nav class="pl-nav" aria-label="Sections"><button data-jump="s-place">Place</button><button data-jump="s-when">When</button><button data-jump="s-how">Plan</button><button data-jump="s-near">Nearby</button><button data-jump="s-mine">Yours</button></nav>
      <div id="pl-intel" data-id="${esc(p.id)}" hidden></div>
      <section class="pl-sec" id="s-place" aria-labelledby="s-place-h"><h3 class="pl-h" id="s-place-h"><span>The place</span><small>what it is like</small></h3>
      <div class="block about-block"><div class="about-heading"><h3>About</h3>${p.enwiki ? `<a class="wiki-mark" target="_blank" rel="noopener" href="https://en.wikipedia.org/wiki/${encodeURIComponent(p.enwiki.replace(/ /g, '_'))}" aria-label="Read this place on Wikipedia" title="Read on Wikipedia"><svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="14" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M5 11h4l3.2 10L16 9l3.8 12L23 11h4M8 11l4.2 10M20 21 24 11" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></a>` : ''}</div>
        <div id="extract" aria-busy="${!!p.enwiki}">${p.enwiki ? '<span class="sr">Loading the Wikipedia summary</span><span class="skel skel-line w100" aria-hidden="true"></span><span class="skel skel-line w90" aria-hidden="true"></span><span class="skel skel-line w70" aria-hidden="true"></span>' : ''}</div>
        ${p.ele || p.fee || p.openingHours ? `<p class="small muted">${[p.ele ? `Elevation ${Math.round(p.ele)} m` : '', p.fee ? `Entry fee: ${esc(p.fee)}` : '', p.openingHours ? `Hours on OpenStreetMap: ${esc(p.openingHours)}` : ''].filter(Boolean).join(' · ')}</p>` : ''}
        <p class="small" style="display:flex;gap:8px;align-items:center;margin-top:10px"><span class="trust-dot t-${p.trust}" aria-hidden="true"></span><span class="muted">${esc(p.trustWhy || '')}</span></p>
      </div>

      <div class="gallery" id="pl-gallery" hidden aria-label="More photos"></div>
      <div id="pi-like"></div>
      <details class="pl-fold"><summary><span>Good to know</span><small>hours, light, how sure</small></summary>
      ${goodToKnowHtml(p)}
      </details>
      ${p.aliases?.length ? `<p class="small muted" style="margin:12px 0 0">Also called ${p.aliases.slice(0, 3).map(esc).join(', ')}</p>` : ''}

      </section>
      <section class="pl-sec pl-tools" id="s-tools" aria-label="Open elsewhere and your own notes"><h3 class="pl-h"><span>Open elsewhere</span><small>maps, videos, photos</small></h3>
      <div class="openin" role="group" aria-label="Explore this place">
        <a class="openin-btn" data-glink="maps" target="_blank" rel="noopener" href="${googleMapsUrl(p)}">
          <svg class="brand-mark" viewBox="0 0 32 32" aria-hidden="true"><path d="M16 3.5c-5.7 0-10.3 4.6-10.3 10.3 0 7.4 10.3 14.7 10.3 14.7s10.3-7.3 10.3-14.7C26.3 8.1 21.7 3.5 16 3.5Z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="16" cy="13.8" r="3.5" fill="none" stroke="currentColor" stroke-width="2"/></svg>
          <span><b>Google Maps</b><small>Reviews, photos, hours</small></span></a>
        <a class="openin-btn" data-glink="earth" target="_blank" rel="noopener" href="${googleEarthUrl(p)}">
          <svg class="brand-mark" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="12.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3.8 16h24.4M16 3.5c3.5 3.5 5.2 7.7 5.2 12.5S19.5 25 16 28.5C12.5 25 10.8 20.8 10.8 16S12.5 7 16 3.5Z" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>
          <span><b>Google Earth</b><small>Explore in 3D</small></span></a>
        <a class="openin-btn" target="_blank" rel="noopener" href="https://www.youtube.com/results?search_query=${q}">
          <svg class="brand-mark" viewBox="0 0 32 32" aria-hidden="true"><rect x="3.5" y="7" width="25" height="18" rx="5" fill="none" stroke="currentColor" stroke-width="2"/><path d="m13 11.5 8 4.5-8 4.5z" fill="currentColor"/></svg>
          <span><b>YouTube</b><small>Videos &amp; travel guides</small></span></a>
        <a class="openin-btn" data-ig target="_blank" rel="noopener" href="https://www.instagram.com/explore/tags/${instagramTag(p.name)}/">
          <svg class="brand-mark" viewBox="0 0 32 32" aria-hidden="true"><rect x="4" y="4" width="24" height="24" rx="7" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="16" cy="16" r="5.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="23.3" cy="8.9" r="1.4" fill="currentColor"/></svg>
          <span><b>Instagram</b><small>Search place hashtag</small></span></a>
      </div>
      <p class="small muted" style="margin:8px 0 0;text-align:center"><a target="_blank" rel="noopener" href="https://www.google.com/search?q=${encodeURIComponent('site:instagram.com "' + p.name + '"')}">Search Instagram posts and reels</a></p>
      </section>
      <section class="pl-sec" id="s-when" aria-labelledby="s-when-h"><h3 class="pl-h" id="s-when-h"><span>When to go</span><small>pick a day</small></h3>
      <div id="pi-week"></div><div id="pi-verdict"></div><div id="pi-when"></div>
      ${p.far || !p.driveMins ? `<p class="besthour">${cuteIcon('night-sky', 18)}<span><b>Best time of day:</b> ${esc(bestHour(p))}</span></p>` : ''}
      <div class="block" id="pl-wx" aria-busy="true"><h3>Hour by hour</h3><span class="skel skel-line w90"></span><span class="skel skel-line w70"></span></div>
      </section>
      <section class="pl-sec" id="s-how" aria-labelledby="s-how-h"><h3 class="pl-h" id="s-how-h"><span>Getting there</span><small>your day, door to door</small></h3>
      <div id="pi-plan"></div><div id="pi-how"></div><div id="pl-here"></div>
      </section>
      <section class="pl-sec" id="s-near" aria-labelledby="s-near-h"><h3 class="pl-h" id="s-near-h"><span>Nearby</span><small>what else is worth it</small></h3>
      <div id="pi-near"></div>
      ${(() => { const idx = S.origin && !p.far ? tripIndex() : null, pair = idx ? nextStops(tripOrigin(), [p], S.places, { done: store.done(), density: idx.density }).slice(0, 14)
          .map(c => { const stay = Math.min(stayFor(c.p), 90), ins = bestInsertion(tripOrigin(), [{ p }], c.p, stay, true); return { ...c, ins, per: c.score / (ins.delta + 20) }; })
          .sort((x, y) => y.per - x.per).slice(0, 4) : [];
        return pair.length ? `<div class="block"><h3>Then where?</h3><p class="small muted">${esc(potentialLine(idx, p))} Next stops from here, best for the time they add first.</p><ul class="trip-sug">${pair.map(c => `<li><span class="tthumb sm">${media(c.p, photo(c.p, 120), 80)}</span>
          <button class="tc-txt linkish" data-open="${esc(c.p.id)}"><b>${esc(c.p.name)}</b><span>${esc(CAT_NAME[c.p.primary])} · ${esc(c.why)}</span><small class="addinfo">Adds ${fmt(Math.round(c.ins.delta))} to a trip here</small></button></li>`).join('')}</ul></div>` : ''; })()}
      ${moreLike(p)}
      <div class="block" id="pl-food"><h3>Food nearby</h3><span class="skel skel-line w70"></span></div>

      </section>
      <section class="pl-sec pl-mine" id="s-mine" aria-label="Your notes and history"><h3 class="pl-h"><span>Yours</span><small>notes and history</small></h3>
      <div id="pl-off"></div>
      <div id="pl-jrw"></div>
      <div class="block"><h3><label for="pl-note">Your notes</label></h3><textarea id="pl-note" class="note-box" rows="3" maxlength="2000" placeholder="Parking, who to bring, what to order…" data-noteid="${esc(p.id)}">${esc(store.getNote(p.id))}</textarea><p class="small muted">Saved on this phone and synced if you are signed in.</p></div>
      <div class="cta2">
        <ul class="rowacts">
          <li><button data-done="${esc(p.id)}" aria-pressed="${done}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg><span class="lbl">${done ? 'Been there' : 'Mark as been'}</span></button></li>
          <li id="pl-datewrap" ${done ? '' : 'hidden'}><label class="datewrap"><span>When did you go?</span><input type="date" id="pl-date" data-doneid="${esc(p.id)}" value="${esc(store.done()[p.id]?.on || '')}" max="${todayIso()}"></label></li>
          ${S.origin && !p.far ? `<li><button data-from="${esc(p.id)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19V5M5 7h12l-3 4 3 4H5"/></svg><span class="lbl">Trips from here</span></button></li>` : ''}
          <li><button data-cal="${esc(p.id)}"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/></svg><span class="lbl">Add to calendar</span></button></li>
          ${p.mine ? `<li><button data-editplace="${esc(p.id)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-4L16 5l3 3L8 19z"/></svg><span class="lbl">Edit this place</span></button></li>` : `<li><button data-skip="${esc(p.id)}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/></svg><span class="lbl">Not for me</span></button></li>
          <li><button data-reportopen="${esc(p.id)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4M5 5h13l-3 4 3 4H5"/></svg><span class="lbl">Report a problem</span></button></li>`}
        </ul>
      </div>
      </section>
      <div class="stickybar"><a class="btn quiet dirs" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}" aria-label="Directions"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11l18-8-8 18-2-8z"/></svg><span>Directions</span></a><button class="btn plan" data-plan="${esc(p.id)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4v16M5 6h11l-2 3.5 2 3.5H5"/></svg>Plan a day<span class="ai">&nbsp;around it</span></button></div>
    </div>`, 'place-title');
  S.placeDay = S.placeDay && S.placeDay >= todayIso() ? S.placeDay : S.day;
  S.dayHere = null;
  navSpy(); S.placeId = p.id; paintOff('place'); paintJournal(p.id);
  { const sh = $('#sheet'); sh.classList.add('enter'); clearTimeout(sh._en); sh._en = setTimeout(() => sh.classList.remove('enter'), 1600); }
  requestAnimationFrame(() => paintIntel(p, true));
  hourlyAt(p).then(h => { fillPlaceWeather(p, h); paintIntel(p, false); loadRoute(p); });
  countryReady(p).then(more => { if (more) paintIntel(p, S.placeHourly?.p !== p); });
  if (!p.mine) loadGallery(p);
  const foodFallback = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('restaurants near ' + p.name + ' ' + p.lat + ',' + p.lng)}`;
  foodNear(p).then(f => {
    const el = document.querySelector('#sheet #pl-food'); if (!el) return;
    el.innerHTML = `<h3>Food nearby</h3>${f.length ? `<ul class="food">${f.slice(0, 4).map(x => `<li><a target="_blank" rel="noopener" href="${googleMapsUrl({ name: x.name, lat: x.lat, lng: x.lng })}"><b>${esc(x.name)}</b><span>${[x.cuisine, x.veg ? 'vegetarian' : '', `${x.km} km`].filter(Boolean).map(esc).join(' · ')}</span></a></li>`).join('')}</ul>` : f.error ? `<p class="small muted">Nearby food data is temporarily unavailable.</p><a class="btn quiet" target="_blank" rel="noopener" href="${foodFallback}">Find restaurants in Google Maps</a>` : `<p class="small muted">No named eateries are mapped within 5 km.</p><a class="btn quiet" target="_blank" rel="noopener" href="${foodFallback}">Find restaurants in Google Maps</a>`}`;
  }).catch(err => {
    console.warn('Radius food lookup failed', err);
    const el = document.querySelector('#sheet #pl-food'); if (!el) return;
    el.innerHTML = `<h3>Food nearby</h3><p class="small muted">Radius could not load nearby food right now.</p><a class="btn quiet" target="_blank" rel="noopener" href="${foodFallback}">Find restaurants in Google Maps</a>`;
  });
  if (p.enwiki) {
    try {
      const u = `https://en.wikipedia.org/w/api.php?action=query&prop=extracts&exintro=1&explaintext=1&redirects=1&format=json&origin=*&titles=${encodeURIComponent(p.enwiki)}`;
      const page = Object.values((await (await fetchT(u, {}, 12000)).json()).query?.pages || {})[0];
      const paras = (page?.extract || '').split(/\n+/).map(x => x.trim()).filter(x => x.length > 40);
      const el = $('#extract');
      if (el) {
        el.innerHTML = paras.length ? `<p>${esc(paras[0])}</p>${paras.length > 1 ? `<div class="more-text" hidden>${paras.slice(1, 6).map(x => `<p>${esc(x)}</p>`).join('')}</div><button class="see" data-act="moretext">Read more</button>` : ''}
          ` : '<p>Wikipedia has no summary for this place.</p>';
        el.setAttribute('aria-busy', 'false');
      }
    } catch { const el = $('#extract'); if (el) { el.innerHTML = '<p class="muted">The Wikipedia summary did not load. Check your connection.</p>'; el.setAttribute('aria-busy', 'false'); } }
  }
}


// ---------- place sheet: your day there (verdict, when to leave, a day here, cards that fit the kind of place) ----------
const longDay = date => {
  const d = new Date(date + 'T12:00:00'), t = new Date(); t.setHours(12, 0, 0, 0);
  const diff = Math.round((d - t) / 864e5);
  return diff === 0 ? 'today' : diff === 1 ? 'tomorrow' : diff > 6 ? farDay(date) : d.toLocaleDateString('en-IN', { weekday: 'long' });
};
// Which country a place is in, worked out on the device. Until the outlines have loaded, a rough box stands in for India so rupees do not blink.
const ccOf = p => (!p || p.lat == null ? null : whereReady() ? countryAt(p.lat, p.lng) : inIndia(p) ? 'in' : null);
/** Rupees only when you both set out and spend in India. */
const rupees = p => ccOf(S.origin) === 'in' && ccOf(p) === 'in';
/** Holidays as they are at a place: date -> { name, moon } or null. In India a state's own days count for the place and for where you set out. */
function holidayAt(p) {
  const cc = ccOf(p), st = cc === 'in' ? [...new Set([p, S.origin].filter(Boolean).map(x => stateAt(x.lat, x.lng)).filter(Boolean))] : [];
  return d => (cc ? holidayOn(d, cc, st) : null);
}
/** Load what the two above need for a place. Resolves to true when something new arrived. */
async function countryReady(p) { const had = whereReady(), ok = await loadWhere(fetchT); const more = ok && p ? await loadHolidays(countryAt(p.lat, p.lng), fetchT) : false; return more || ok && !had; }

const inIndia = o => !!o && o.lat > 6 && o.lat < 37.5 && o.lng > 68 && o.lng < 98;
const intelEnv = () => ({ esc, clock, fmt, dayName, media, photo, CAT_NAME, monthRange });
function dayHereFor(p) {
  if (!S.origin || p.far || !tripIndex()) return null;
  const date = S.placeDay || S.day, k = `${p.id}|${date}|${tripIdx.k}`;
  if (S.dayHere?.k === k) return S.dayHere.t;
  let t = null;
  try { t = buildTrips(tripOrigin(), S.places, LENGTHS.half, planOpts({ anchor: p }, date))[0] || buildTrips(tripOrigin(), S.places, LENGTHS.day, planOpts({ anchor: p }, date))[0] || null; } catch (e) { console.warn('day here', e); }
  if (t && (t.stops.length < 2 || !t.stops.some(x => x.id === p.id))) t = null;
  S.dayHere = { k, t, id: p.id };
  return t;
}
/** Everything here comes from data already on the phone, so it paints at once; the forecast fills in when it arrives. */
/** Pumps and food along the drive, fetched after the sheet has painted and remembered, so it never delays anything. */
function loadRoute(p) {
  if (!S.origin || p.far || !(p.driveMins >= 60)) return;
  S.routeStops ||= {};
  const k = `${p.id}|${S.key}`; if (S.routeStops[k]) return;
  S.routeStops[k] = { state: 'loading', v: null };
  setTimeout(() => routeStops(S.origin, p).then(v => {
    S.routeStops[k] = { state: 'done', v };
    if (document.querySelector('#sheet #pl-intel')?.dataset.id === p.id) paintIntel(p, false);
  }).catch(() => { S.routeStops[k] = { state: 'done', v: null }; }), 700);
}
function paintIntel(p, pending = false) {
  const root = document.querySelector('#sheet #pl-intel'); if (!root || root.dataset.id !== p.id) return;
  const date = S.placeDay || S.day, h = S.placeHourly?.p === p ? S.placeHourly.h : null;
  const wx = h?.days.find(d => d.date === date) || null;
  const ahead = !!h && date > h.days.at(-1).date, sun = sunOn(p, date);
  const it = placeIntel(p, { ahead, sunrise: wx ? undefined : sun.sunrise, sunset: wx ? undefined : sun.sunset, origin: S.origin, places: S.places, date, dayLabel: longDay(date), wx, days: h?.days || null, weatherPending: pending, month: new Date(date + 'T12:00:00').getMonth(), people: Number(store.getPref('people')) || 2, done: store.done(), india: rupees(p), holiday: holidayAt(p), route: S.routeStops?.[`${p.id}|${S.key}`]?.v || null, routeState: S.routeStops?.[`${p.id}|${S.key}`]?.state });
  S.lastIntel = { id: p.id, it };
  const env = { ...intelEnv(), id: p.id };
  const k = S.dayHere?.id === p.id && S.dayHere.t ? piDayHere(S.dayHere.t, env) : piDayHereLoading();
  const put = (id, html) => { const el = document.querySelector('#sheet #' + id); if (el) el.innerHTML = html; };
  const een = { ...env, more: 'More about this place' };
  put('pi-week', `${piWeek(it, env)}<div class="ahead">${dateChip('place', it.week?.rows.some(x => x.date === date) ? '' : date)}</div>`); put('pi-verdict', piHero(it, env, 'verdict'));
  put('pi-when', piCards(it, env, 9, ['festival', 'dry']));
  put('pi-plan', piHero(it, env, 'plan')); put('pi-how', piCards(it, env, 9, ['cost', 'drive', 'bring']));
  put('pi-like', piCards(it, een, 4, ['effort', 'crowd', 'season', 'access', 'suits', 'rank', 'novelty']));
  put('pi-near', piCards(it, env, 9, ['backup']));
  const hereEl = document.querySelector('#sheet #pl-here');
  if (hereEl) hereEl.innerHTML = S.origin && !p.far ? (S.dayHere?.id === p.id && S.dayHere.t ? piDayHere(S.dayHere.t, env) : piDayHereLoading()) : '';
  if (S.origin && !p.far && !(S.dayHere?.id === p.id && S.dayHere.k.startsWith(p.id + '|' + date))) {
    setTimeout(() => { const t = dayHereFor(p), el = document.querySelector('#sheet #pl-here'); if (el && root.dataset.id === p.id) el.innerHTML = t ? piDayHere(t, env) : ''; }, 40);
  } else if (S.dayHere?.id === p.id && !S.dayHere.t && hereEl) hereEl.innerHTML = '';
}

/** Highlights the section you are reading in the sheet's quick-jump bar. */
function navSpy() {
  const sh = $('#sheet'), btns = [...sh.querySelectorAll('.pl-nav [data-jump]')]; if (!btns.length) return;
  const secs = btns.map(b => document.getElementById(b.dataset.jump));
  const on = () => { const y = sh.scrollTop + 90; let cur = 0; secs.forEach((el, i) => { if (el && el.offsetTop <= y + 0) cur = i; }); btns.forEach((b, i) => b.classList.toggle('on', i === cur)); };
  if (sh._spy) sh.removeEventListener('scroll', sh._spy);
  sh._spy = () => { cancelAnimationFrame(sh._spyf); sh._spyf = requestAnimationFrame(on); };
  sh.addEventListener('scroll', sh._spy, { passive: true }); on();
}
function fillPlaceWeather(p, h) {
  const el = document.querySelector('#sheet #pl-wx'); if (!el) return;
  if (!h) { el.innerHTML = '<h3>Hour by hour</h3><p class="small muted">The forecast did not load. Check your connection.</p>'; el.setAttribute('aria-busy', 'false'); return; }
  S.placeHourly = { p, h };
  if (S.placeDay > h.days.at(-1).date) { const s = sunOn(p, S.placeDay); el.innerHTML = `<h3>Weather on ${esc(farDay(S.placeDay))}</h3><p>${esc(usually(climateAt(p), S.placeDay))}</p><p class="small muted">Sunrise ${clock(s.sunrise)}, sunset ${clock(s.sunset)}.</p>`; el.setAttribute('aria-busy', 'false'); return; }
  const day = h.days.find(d => d.date === S.placeDay) || h.days.find(d => d.date >= S.placeDay) || h.days[0];
  el.innerHTML = `<h3>Hour by hour</h3>
    <div class="hourly"><p class="hour-line">${esc(dayLine(day))}</p>
      <div class="hours" aria-hidden="true">${day.hours.filter(x => x.h >= 5 && x.h <= 21).map(x => `<i class="in"><b style="height:${Math.max(4, x.rp)}%"></b><span>${x.h % 3 === 0 ? `${(x.h % 12) || 12}${x.h < 12 ? 'a' : 'p'}` : ''}</span></i>`).join('')}</div>
      <p class="small muted">Chance of rain each hour. Sunrise ${esc(day.sunrise || '?')}, sunset ${esc(day.sunset || '?')}.</p></div>`;
  el.setAttribute('aria-busy', 'false');
  S.placeHourly = { p, h };
}

// ---------- Trips: pockets, auto-built trips, and the Trips tab ----------
// Everything here runs only when the Trips tab (or a "Trips from here" sheet) is open, never while Discover redraws during a scan.
// The result is cached by what it depends on, recalculated off the paint path, and painted into its own container, so nothing else on the page redraws.
let tripIdx = { k: '', v: null };
/** Places grow in bursts while a scan runs; the index is rebuilt only when they have grown by about a quarter, or when the scan is done. */
const placesBucket = () => (S.building ? Math.floor(Math.log(Math.max(1, S.places.length)) / Math.log(1.25)) : 'final');
function tripIndex() {
  const k = `${placesBucket()}|${S.key}`;
  if (tripIdx.k !== k) tripIdx = { k, v: S.places.length ? buildIndex(S.places) : null };
  return tripIdx.v;
}
const hhmmOf = x => { if (!x) return null; const [h, m] = x.split(':').map(Number); return h * 60 + (m || 0); };
/** The day trips are planned for: one you picked further ahead, else the day chosen everywhere else. */
const planDay = () => S.tday || S.day;
/** What the planner should know about a day: sunrise and sunset at the start point, and whether a forecast exists. */
function dayContext(date) {
  const w = S.fc && S.origin ? dayFor(S.fc, S.origin, date) : null, sun = sunOn(S.origin, date);
  return { sunrise: hhmmOf(w?.sunrise) ?? sun.sunrise, sunset: hhmmOf(w?.sunset) ?? sun.sunset, hasWeather: !!w, month: new Date(`${date}T12:00:00`).getMonth() };
}
function planOpts(extra = {}, date = planDay()) {
  const tt = myTaste();
  return { idx: tripIndex(), done: store.done(), taste: tt, skipped: store.skipped(), saved: store.saved(), when: new Date(`${date}T11:00:00`), ...dayContext(date), ...extra };
}
/** "Tue 26 Jan": a day too far off for its weekday alone. */
const farDay = iso => new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
/** A chip that opens the phone's own calendar. `kind` says what the date is for; `on` is the date it holds when it is the one in use. */
const dateChip = (kind, on = '', label = 'Another date') => `<label class="chip datechip${on ? ' on' : ''}"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/></svg><span>${on ? esc(farDay(on)) : label}</span><input type="date" data-date="${kind}" value="${on}" min="${todayIso()}" max="${addDays(todayIso(), 365)}" aria-label="${on ? `${farDay(on)}. Pick another date` : 'Pick another date'}"></label>`;
/** The long weekends coming up where you start from. Worked out once a day and place. */
let lwMemo = { k: '', v: [] };
function comingWeekends() {
  if (!S.origin) return [];
  const cc = ccOf(S.origin), k = `${dayStamp}|${S.key}|${cc}|${!!holidayAt(S.origin)('2027-01-01') || !!holidayAt(S.origin)('2027-05-01')}`;
  if (lwMemo.k !== k) lwMemo = { k, v: longWeekends(todayIso(), holidayAt(S.origin)) };
  return lwMemo.v;
}
const span = w => { const a = new Date(`${w.from}T12:00:00`), b = new Date(`${w.to}T12:00:00`), M = d => MON[d.getMonth()]; return a.getMonth() === b.getMonth() ? `${a.getDate()} to ${b.getDate()} ${M(b)}` : `${a.getDate()} ${M(a)} to ${b.getDate()} ${M(b)}`; };
const longWeekendsHtml = () => { const xs = comingWeekends(); return xs.length ? `<h3 class="fh">Long weekends</h3><div class="fwrap" role="group" aria-label="Long weekends">${xs.map((w, i) => `<button class="chip lwchip" data-lw="${i}" aria-pressed="${S.tday === w.from}"><span>${esc(w.name)}<small>${esc(span(w))}${w.leave ? `, take ${esc(farDay(w.leave).replace(/ \w+$/, ''))} off` : ''}</small></span></button>`).join('')}</div>` : ''; };
/** A date picked from a calendar chip. */
function pickDate(kind, v) {
  if (!/^\d{4}-\d\d-\d\d$/.test(v) || v < todayIso() || v > addDays(todayIso(), 365)) { if (v) announce('Pick a day in the next 12 months'); return; }
  if (kind === 'place') { S.placeDay = v; return repaintPlaceDay(); }
  if (kind === 'plan') return tripAct({ trip: 'day', v });
  if (kind === 'multi') { const t = S.multi; if (!t) return; t.date = v; t.saved = false; return renderMulti(); }
  if (S.days.some(d => d.date === v)) { S.day = v; S.tday = null; decorate(); } else S.tday = v;
  if (kind === 'from') return renderFrom();
  renderAll();
}
function repaintPlaceDay() { const L = S.placeHourly; if (!L) return; fillPlaceWeather(L.p, L.h); paintIntel(L.p, false); }
document.addEventListener('change', e => { const k = e.target.dataset?.date; if (k) pickDate(k, e.target.value); });
document.addEventListener('click', e => { if (e.target.dataset?.date) { try { e.target.showPicker?.(); } catch { /* the phone opens it by itself */ } } });
/** The kinds of place the person leans towards, in plain words ("waterfalls and forts"). */
function likes() {
  const t = myTaste(), top = Object.entries(t.cat).filter(([, v]) => v > 0.3).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k]) => CAT_NAME[k]?.toLowerCase()).filter(Boolean);
  return top.length ? top.join(' and ') : 'the places you save';
}

/** Fill each trip card with the forecast at its main place, and say when another day is clearly drier. Free Open-Meteo, cached an hour. */
function fillWeather(trips, ns, still) {
  trips.forEach((t, i) => hourlyAt(t.anchor).then(h => {
    const el = document.querySelector(`[data-wx="${ns}${i}"]`); if (!el || !h || !still()) return;
    if (!h.days.some(d => d.date === planDay()) && planDay() > h.days.at(-1).date) { el.textContent = `${dayName(planDay())}. ${usually(climateAt(t.anchor), planDay())}`; return; }
    const day = h.days.find(d => d.date === planDay()) || h.days[0], best = h.days.filter(d => d.rp != null).sort((a, b) => a.rp - b.rp)[0];
    let line = `${dayName(day.date)}: ${dayLine(day)}`;
    if (day.rp >= 50 && best && best.date !== day.date && best.rp + 20 <= day.rp) line += `. Drier on ${dayName(best.date)} (${best.rp}% rain).`;
    el.textContent = line;
  }));
}

// ----- small drawings -----
const PROFILE_ICON = {
  hits: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8 6.8 19.6l1-5.8L3.5 9.7l5.9-.8z"/>',
  gems: '<path d="M6 4h12l3 5-9 11L3 9z M3 9h18 M9 4l3 16 M15 4l-3 16"/>',
  you: '<path d="M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z"/>',
  mine: '<path d="M6 3.5h12v17l-6-4-6 4z"/>',
  easy: '<path d="M5 19c0-8 5-13 14-14 0 9-5 14-14 14z M5 19c3-4 6-7 9-9"/>',
};
const profileIcon = id => `<svg viewBox="0 0 24 24" aria-hidden="true">${PROFILE_ICON[id] || PROFILE_ICON.hits}</svg>`;
const DAY_COLORS = ['#f2a541', '#5fb7e6', '#7fcf8f'];

/** The shape of the trip as a tiny map: home, numbered stops, a line per day. Pure SVG, instant, no map library. */
function routeSketch(t) {
  const o = S.origin; if (!o) return '';
  const W = 320, Hh = 96, pad = 16, lat0 = o.lat, kx = Math.cos(lat0 * Math.PI / 180);
  const pts = [o, ...t.days.flatMap(d => d.stops.map(x => x.place))];
  const xs = pts.map(p => p.lng * kx), ys = pts.map(p => -p.lat);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const sc = Math.min((W - 2 * pad) / Math.max(1e-6, maxX - minX), (Hh - 2 * pad) / Math.max(1e-6, maxY - minY));
  const ox = (W - (maxX - minX) * sc) / 2, oy = (Hh - (maxY - minY) * sc) / 2;
  const P = p => [(p.lng * kx - minX) * sc + ox, (-p.lat - minY) * sc + oy];
  let k = 0, prev = o; const lines = [], dots = [];
  t.days.forEach((d, di) => {
    const seq = [prev, ...d.stops.map(x => x.place)]; if (di === t.days.length - 1 && !t.oneWay) seq.push(o);
    lines.push(`<polyline points="${seq.map(p => P(p).map(v => v.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="${DAY_COLORS[di % 3]}" stroke-width="2.4" stroke-linejoin="round" stroke-dasharray="5 4" opacity=".9"/>`);
    d.stops.forEach(x => { k++; const [px, py] = P(x.place); dots.push(`<g><circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="8" fill="${DAY_COLORS[di % 3]}"/><text x="${px.toFixed(1)}" y="${(py + 3.4).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#14171a">${k}</text></g>`); });
    prev = d.stops.at(-1).place;
  });
  const [hx, hy] = P(o);
  return `<svg class="sketch" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Shape of the route">${lines.join('')}${dots.join('')}<circle cx="${hx.toFixed(1)}" cy="${hy.toFixed(1)}" r="6" fill="var(--bg)" stroke="var(--amber)" stroke-width="3"/></svg>`;
}
/** A cluster as dots on a tiny plate. */
function dotPlate(members, lead) {
  const W = 120, Hh = 64, pad = 8, kx = Math.cos(lead.lat * Math.PI / 180);
  const xs = members.map(m => m.lng * kx), ys = members.map(m => -m.lat), minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const sc = Math.min((W - 2 * pad) / Math.max(1e-6, maxX - minX), (Hh - 2 * pad) / Math.max(1e-6, maxY - minY)), ox = (W - (maxX - minX) * sc) / 2, oy = (Hh - (maxY - minY) * sc) / 2;
  return `<svg class="plate" viewBox="0 0 ${W} ${Hh}" aria-hidden="true">${members.slice(0, 24).map(m => `<circle cx="${((m.lng * kx - minX) * sc + ox).toFixed(1)}" cy="${((-m.lat - minY) * sc + oy).toFixed(1)}" r="${m.id === lead.id ? 4.5 : 3}" fill="var(--c-${m.primary})" opacity=".9"/>`).join('')}</svg>`;
}

// ----- a trip card -----
function tripCard(t, i, ns, hero = false, mini = false) {
  const n = t.stops.length, open = ns === 't' ? 'data-topen' : 'data-fromopen';
  const when = t.days.length > 1 ? `${t.days.length} days, ${t.nights} ${t.nights === 1 ? 'night' : 'nights'}` : t.oneWay ? `ends at ${t.stops.at(-1).place.name}` : `${clock(t.start)} to ${clock(t.end)}`;
  const strip = t.stops.map((s, j) => `<li><span class="sn">${j + 1}</span><span class="tthumb">${media(s.place, photo(s.place, 160), 100)}</span><b>${esc(s.place.name)}</b><small>${esc(CAT_NAME[s.place.primary])}</small></li>`).join('');
  return `<article class="tcard2${hero ? ' best' : ''}${mini ? ' mini' : ''}">
    <header ${mini ? `data-tsel="${i}"` : ''}><span class="pbadge p-${t.profile}">${profileIcon(t.profile)}</span>
      <div><h3>${esc(t.name)}${hero ? '<em>Best match</em>' : ''}</h3><p>Around ${esc(t.anchor.name)}</p></div></header>
    ${mini ? '' : routeSketch(t)}
    <ol class="tc-strip" aria-label="Stops">${strip}</ol>
    <div class="tc-facts"><span><b>${n}</b> ${n === 1 ? 'stop' : 'stops'}</span><span><b>${fmtMins(t.drive)}</b> driving</span><span>${esc(when)}</span></div>
    <ul class="tc-why">${t.reasons.slice(0, mini ? 1 : 3).map(r => `<li${r.warn ? ' class="warn"' : ''}>${esc(r.text)}</li>`).join('')}</ul>
    <p class="small auto-wx" data-wx="${ns}${i}"></p>
    <button class="btn" ${open}="${i}">Open this trip</button>
  </article>`;
}
function openAutoTrip(t) { if (!t) return; return t.days.length > 1 || t.oneWay ? openMulti(t) : openPlan(t.anchor.id, planDay(), null, t.stops.map(x => ({ id: x.id, stay: x.stay }))); }

// ----- the Trips tab -----
S.mapMode = 'places';
S.tv = { len: 'day', way: 'loop', kinds: new Set(), key: '', results: [], areas: [], timer: 0 };
function tripsKey() {
  const tt = myTaste();
  return [S.tv.len, S.tv.way, [...S.tv.kinds].sort().join(','), planDay(), S.key, placesBucket(), tt.ready ? tt.n : '-', Object.keys(store.skipped()).length, Object.keys(store.saved()).length, Object.keys(store.done()).length, S.fc ? 'fc' : 'nofc'].join('|');
}
function lenIcon(id) { return { eve: '<path d="M4 16h16M7 16a5 5 0 0110 0M12 6v2M5.5 9.5L7 11M18.5 9.5L17 11"/>', half: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>', day: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', wkd: '<path d="M4 18l5-9 4 6 3-4 4 7z"/><circle cx="17" cy="6" r="1.8"/>', d3: '<path d="M3 18l5-10 4 7 3-5 6 8z"/><path d="M12 3l1 2 2 .3-1.5 1.4.4 2L12 7.7 10.1 8.7l.4-2L9 5.3l2-.3z"/>' }[id]; }
const lenSub = { eve: '4 hours', half: '7 hours', day: '11 hours', wkd: '2 days', d3: '3 days' };

const lenRow = () => `<div class="lenpick" role="group" aria-label="How long">${Object.values(LENGTHS).map(l => `<button data-tlen="${l.id}" aria-pressed="${S.tv.len === l.id}" title="${lenSub[l.id]}"><svg viewBox="0 0 24 24" aria-hidden="true">${lenIcon(l.id)}</svg><b>${esc(l.label)}</b></button>`).join('')}</div>`;
const tripFilters = () => {
  const tv = S.tv, present = CATEGORIES.filter(c => S.places.some(p => p.primary === c.id));
  return `<h3 class="fh">Which day</h3><div class="fwrap daypick" id="tr-days" role="group" aria-label="Which day">${daysHtml()}${dateChip('trip', S.tday && !comingWeekends().some(w => w.from === S.tday) ? S.tday : '')}</div>
    ${longWeekendsHtml()}
    <h3 class="fh">The trip</h3><div class="fwrap" role="group" aria-label="Where it ends"><button class="chip" data-tway="loop" aria-pressed="${tv.way !== 'oneway'}">Back home</button><button class="chip" data-tway="oneway" aria-pressed="${tv.way === 'oneway'}">One way</button></div>
    <h3 class="fh">Kinds of place <small>${tv.kinds.size ? `${tv.kinds.size} chosen` : 'all'}</small></h3><div class="fwrap" role="group" aria-label="Kinds of place">${present.map(c => `<button class="chip small" data-tkind="${esc(c.id)}" aria-pressed="${tv.kinds.has(c.id)}">${catIcon(c.id, 18)}${esc(c.name)}</button>`).join('')}</div>`;
};
/** Day chips with the forecast; the driest day is marked, so the choice of day is informed. */
function daysHtml() {
  const rows = S.days.map(d => { const w = S.fc && S.origin ? dayFor(S.fc, S.origin, d.date) : null; return { d, w }; });
  const best = rows.filter(r => r.w && r.w.rainProb != null).sort((a, b) => a.w.rainProb - b.w.rainProb || a.w.rainMm - b.w.rainMm)[0];
  return rows.map(({ d, w }) => `<button class="chip daychip" data-day="${d.date}" aria-pressed="${!S.tday && d.date === S.day}">${w ? wxIcon(w.code) : ''}<span>${esc(d.label)}<small>${w ? `${w.tmax}° · ${w.rainProb ?? 0}% rain` : ''}</small></span>${best && best.d.date === d.date && rows.length > 2 ? '<i class="bestday">Driest</i>' : ''}</button>`).join('');
}

/** Trips live in the Map tab: the controls sit on top of the map, the trips are a swipeable rail at the bottom, and the chosen trip is drawn on the map. */
const tripsOn = () => S.view === 'map' && S.mapMode === 'trips';
function tripsPanel() {
  const cards = $('#mapCards'), sig = `trips|${S.key}`;
  if (cards.dataset.mode !== sig) {            // first time for this start point: lay out the rail once
    cards.dataset.mode = sig; S.tv.key = ''; S.tv.results = []; S.tv.sel = 0;
    cards.innerHTML = `<p class="tr-lede" id="tr-lede" hidden></p><div id="tr-out" class="tr-rail" aria-live="polite"></div>`;
    $('#tr-out').addEventListener('scroll', railScrolled, { passive: true });
  }
  { const l = $('#tr-lede'); l.textContent = S.building ? 'Still scanning, so trips improve as more places arrive.' : ''; l.hidden = !S.building; }
  scheduleTrips();
}
/** The bar over the map: what it shows, and one button for everything else. */
function mapBarInner() {
  const trips = S.mapMode === 'trips';
  const n = trips ? S.tv.kinds.size + (S.tv.way === 'oneway' ? 1 : 0) : filterCount() + (S.mapLayer ? 1 : 0);
  const day = trips ? (S.tday ? farDay(S.tday) : S.days.find(d => d.date === S.day)?.label) : '';
  return `${modeSwitch()}<button class="fbtn" data-act="mapfilters" aria-expanded="${!!S.mapFiltersOpen}" aria-controls="mapFilters"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></svg>${trips ? esc(day || 'Options') : 'Filters'}${n ? `<i>${n}</i>` : ''}</button>`;
}
/** Bar, length row and the filter panel. The panel is only rewritten when its content changes, so it never flickers under a finger. */
function mapChrome(fp) {
  const top = $('#mapTop'); if (!$('#mbar')) top.innerHTML = '<div class="mapbar" id="mbar"></div><div id="mrow"></div>';
  $('#mbar').innerHTML = mapBarInner();
  $('#mrow').innerHTML = S.mapMode === 'trips' ? lenRow() : '';
  const f = $('#mapFilters'), html = `<div class="fpanel">${fp}<button class="btn wide" data-act="mapfilters">Done</button></div>`;
  if (S.fhtml !== html) { f.innerHTML = html; S.fhtml = html; }
  f.hidden = !S.mapFiltersOpen;
  if (!S.mapRO) {                              // keep the attribution and the panel clear of the bars as they change size
    const size = () => { const v = $('#view-map'), c = $('#mapCards'); if (!v || !v.clientHeight) return; v.style.setProperty('--cards-top', `${Math.round(v.getBoundingClientRect().bottom - c.getBoundingClientRect().top + 4)}px`); v.style.setProperty('--top-h', `${$('#mapTop').offsetHeight}px`); };
    S.mapRO = new ResizeObserver(size); S.mapRO.observe($('#mapCards')); S.mapRO.observe($('#mapTop')); addEventListener('resize', size);
  }
}
const modeSwitch = () => `<div class="modeswitch" role="group" aria-label="What the map shows"><button data-mapmode="places" aria-pressed="${S.mapMode !== 'trips'}">Places</button><button data-mapmode="trips" aria-pressed="${S.mapMode === 'trips'}">Trips</button></div>`;
/** The chosen trip on the map: a dashed line per day, numbered stops, the whole thing fitted on screen. */
function drawTripOnMap() {
  if (!S.map || !S.plLayer) return;
  S.plLayer.clearLayers(); S.markers = new Map();
  const t = S.tv.results[S.tv.sel || 0]; if (!t) return;
  const o = [S.origin.lat, S.origin.lng], all = [o]; let prev = o, k = 0;
  t.days.forEach((d, di) => {
    const seq = [prev, ...d.stops.map(x => [x.place.lat, x.place.lng])]; if (di === t.days.length - 1 && !t.oneWay) seq.push(o);
    L.polyline(seq, { color: DAY_COLORS[di % 3], weight: 4, opacity: .95, dashArray: '8 8', lineJoin: 'round', interactive: false }).addTo(S.plLayer);
    d.stops.forEach(x => { k++; all.push([x.place.lat, x.place.lng]);
      L.marker([x.place.lat, x.place.lng], { icon: L.divIcon({ className: 'cpin big', html: `<span>${k}</span>`, iconSize: [30, 30] }), title: x.place.name, keyboard: false, zIndexOffset: 1000 - k })
        .on('click', () => openPlace(x.place.id)).addTo(S.plLayer); });
    prev = d.stops.at(-1) ? [d.stops.at(-1).place.lat, d.stops.at(-1).place.lng] : prev;
  });
  const bar = $('#mapCards')?.offsetHeight || 300, top = $('#mapTop')?.offsetHeight || 150;
  S.map.invalidateSize();
  S.map.fitBounds(L.latLngBounds(all), { paddingTopLeft: [24, top + 10], paddingBottomRight: [24, bar + 96], maxZoom: 13, animate: !reduced() });
}
function scheduleTrips() {
  const k = tripsKey(); if (S.tv.key === k) return;
  const out = $('#tr-out'); if (!out) return;
  if (!S.tv.results.length) out.innerHTML = '<div class="tcard2 skeleton" aria-hidden="true"><span class="skel skel-line w60"></span><span class="skel skel-block"></span><span class="skel skel-line w80"></span></div>'.repeat(2);
  else out.classList.add('busy');
  clearTimeout(S.tv.timer);
  S.tv.timer = setTimeout(() => computeTrips(k), 40);  // after the tap has painted
}
function pocketsList() {
  const idx = tripIndex(); if (!idx) return [];
  const done = store.done(), tt = myTaste();
  const pk = idx.pockets.filter(x => x.count >= 3 && x.kinds.length >= 2 && !x.lead.far).map(x => ({ ...x, fresh: x.members.filter(m => !done[m.id]) })).filter(x => x.fresh.length >= 3)
    .map(x => ({ ...x, fit: tasteBonus(tt, x.lead) * 2 + x.fresh.slice(0, 4).reduce((s, m) => s + tasteBonus(tt, m), 0) * 0.5 }))
    .sort((a, b) => (b.score + b.fit - (b.driveMins ?? 0) / 60 * 0.45) - (a.score + a.fit - (a.driveMins ?? 0) / 60 * 0.45));
  const per = {}; // two of the best from each trip length, so the shelf runs from an evening out to a weekend away
  return pk.filter(x => { const b = tripOf(x.driveMins ?? 0).id; per[b] = (per[b] || 0) + 1; return per[b] <= 2; }).sort((a, b) => (a.driveMins ?? 0) - (b.driveMins ?? 0));
}
function computeTrips(k) {
  if (!tripsOn() || !$('#tr-out')) return;
  const tv = S.tv;
  tv.results = buildTrips(tripOrigin(), S.places, LENGTHS[tv.len], planOpts({ kinds: tv.kinds.size ? tv.kinds : null, oneWay: tv.way === 'oneway' }));
  tv.areas = pocketsList(); tv.key = k;
  paintTrips();
}
function paintTrips() {
  const tv = S.tv, out = $('#tr-out'); if (!out) return;
  out.classList.remove('busy');
  tv.sel = 0; out.scrollLeft = 0;
  out.innerHTML = tv.results.length ? tv.results.map((t, i) => tripCard(t, i, 't', i === 0, true)).join('')
    : `<div class="tcard2 empty"><h3>Nothing fits ${esc(LENGTHS[tv.len].note)} from here${tv.kinds.size ? ' with those kinds' : ''}</h3><p class="small muted">Try a longer trip${tv.kinds.size ? ', or clear the kinds' : ''}.</p></div>`;
  out.firstElementChild?.classList.add('sel');
  observePhotos(out);
  fillWeather(tv.results, 't', () => S.tv.results === tv.results);
  drawTripOnMap();
}
/** The trip in view on the rail is the one drawn on the map. */
function railScrolled() {
  const out = $('#tr-out'); if (!out || !out.children.length) return;
  clearTimeout(S.tv.railT);
  S.tv.railT = setTimeout(() => {
    const c = out.firstElementChild, step = c.offsetWidth + 12, i = Math.max(0, Math.min(out.children.length - 1, Math.round(out.scrollLeft / step)));
    if (i === S.tv.sel) return;
    S.tv.sel = i; [...out.children].forEach((el, j) => el.classList.toggle('sel', j === i)); drawTripOnMap();
  }, 90);
}
/** Discover only shows a doorway into Trips: nothing to calculate while the scan redraws it. */
function tripsTeaserHtml() {
  if (!S.origin || S.places.length < 20) return '';
  return `<section class="trips-teaser" aria-label="Trips"><div><h2>Plan a trip, not just a place</h2><p>Evenings to weekends, on the map</p></div><button class="btn outline" data-gotrips="1">Open Trips</button></section>`;
}

// ----- trips built around one place -----
let fromMemo = { k: '', v: [] };
function fromTrips() {
  const f = S.from, a = f && findPlace(f.id); if (!a || !tripIndex()) return [];
  const k = `${f.id}|${f.len}|${f.way}|${planDay()}|${tripIdx.k}`;
  if (fromMemo.k !== k) fromMemo = { k, v: buildTrips(tripOrigin(), S.places, LENGTHS[f.len], planOpts({ anchor: a, oneWay: f.way === 'oneway' })) };
  return fromMemo.v;
}
function openFrom(id) {
  const a = findPlace(id); if (!a || !S.origin) return;
  S.from = { id, len: 'day', way: 'loop' };
  openSheet(`<div class="pad trip"><h2 class="sheet-title" id="from-title">Trips from ${esc(a.name)}</h2><p class="small muted">Radius builds outward from here, to fit the time you have.</p><div id="from"></div></div>`, 'from-title');
  renderFrom();
}
function renderFrom() {
  const box = $('#from'), f = S.from; if (!box || !f) return;
  const a = findPlace(f.id), trips = fromTrips();
  box.innerHTML = `<div class="lenpick" role="group" aria-label="How long">${Object.values(LENGTHS).map(l => `<button data-fromlen="${l.id}" aria-pressed="${f.len === l.id}"><svg viewBox="0 0 24 24" aria-hidden="true">${lenIcon(l.id)}</svg><b>${esc(l.label)}</b><small>${lenSub[l.id]}</small></button>`).join('')}</div>
    <div class="scroller" role="group" aria-label="Which day">${S.days.map(d => `<button class="chip small" data-fromday="${d.date}" aria-pressed="${!S.tday && d.date === S.day}">${esc(d.label)}</button>`).join('')}${dateChip('from', S.tday || '')}</div>
    <div class="scroller" role="group" aria-label="Where the trip ends"><button class="chip small" data-fromway="loop" aria-pressed="${f.way !== 'oneway'}">Back home</button><button class="chip small" data-fromway="oneway" aria-pressed="${f.way === 'oneway'}">One way</button></div>
    ${trips.length ? `<div class="tlist">${trips.map((t, i) => tripCard(t, i, 'f')).join('')}</div>`
      : `<p class="small muted auto-none">${esc(a?.name || 'This place')} does not fit ${esc(LENGTHS[f.len].note)} from here. Try a longer trip.</p>`}`;
  observePhotos(box);
  fillWeather(trips, 'f', () => fromTrips() === trips);
}

/** Multi-day and one-way trips: a day-by-day plan with times, the nights, a map and exports. */
function legMins(a, b, home) { const km = haversineKm(a, b); return a === home || b === home ? homeLeg(km, a === home ? b : a) : localLeg(km); }
const addDays = (date, n) => { const d = new Date(date + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
const hhmm = x => { if (!x) return null; const [h, m] = x.split(':').map(Number); return h * 60 + m; };
function openMulti(t) {
  S.multi = t; t.road ||= {}; t.stays ||= {}; t.asked ||= {}; t.date ||= planDay();
  openSheet(`<div class="pad trip"><h2 class="sheet-title" id="multi-title">${esc(t.name)}${t.days.length > 1 ? ` · ${t.days.length} days` : t.oneWay ? ' · one way' : ''}</h2><p class="small muted">Built around ${esc(t.anchor.name)}</p><div id="multi"></div></div>`, 'multi-title');
  renderMulti();
  hourlyAt(t.anchor).then(h => { if (S.multi === t && h) { t.wx = h; renderMulti(); } });
}
const dayPoints = (t, di) => {
  const from = di === 0 ? S.origin : t.days[di - 1].stops.at(-1).place, pts = [from, ...t.days[di].stops.map(x => x.place)];
  if (di === t.days.length - 1 && !t.oneWay) pts.push(S.origin);
  return pts;
};
const sigOf = pts => pts.map(p => p.id || 'home').join('>');
const multiPoints = t => [S.origin, ...t.days.flatMap(d => d.stops.map(x => x.place)), ...(t.oneWay ? [] : [S.origin])];

/** One day as a timeline: leave, drive, arrive, stay, lunch, drive on. Road times when the road route has arrived, estimates until then. */
function dayPlan(t, di) {
  const home = S.origin, pts = dayPoints(t, di), d = t.days[di], last = di === t.days.length - 1;
  const road = t.road[di]?.sig === sigOf(pts) ? t.road[di].legs : null;
  const wx = t.wx?.days.find(x => x.date === addDays(t.date, di)) || null;
  const date = addDays(t.date, di), sun = sunOn(t.days[di].stops[0]?.place || S.origin, date), sunset = hhmm(wx?.sunset) ?? sun.sunset;
  const legAt = i => road?.[i] ? { mins: road[i].mins, km: road[i].km, est: false } : { mins: legMins(pts[i], pts[i + 1], home), km: Math.round(haversineKm(pts[i], pts[i + 1]) * 1.3), est: true };
  const start = di === 0 ? 450 : 510; // 7:30 from home, 8:30 from the night's base
  let clock = start, lunched = false, drive = 0, km = 0, est = false;
  const steps = [], warn = [];
  d.stops.forEach((x, i) => {
    if (i > 0 && !lunched && clock >= 735 && clock <= 900) { steps.push({ kind: 'lunch', t: clock, near: pts[i] }); clock += 60; lunched = true; }
    const lg = legAt(i); drive += lg.mins; km += lg.km; est ||= lg.est; clock += lg.mins;
    steps.push({ kind: 'stop', i, x, leg: lg, arrive: clock, leave: clock + x.stay });
    if (clock > sunset - 20 && x.place.primary !== 'night-sky') warn.push(`You reach ${x.place.name} at ${clock12(clock)}, close to or after sunset (${clock12(sunset)}).`);
    clock += x.stay;
  });
  let home_ = null;
  if (last && !t.oneWay) { const lg = legAt(d.stops.length); drive += lg.mins; km += lg.km; est ||= lg.est; clock += lg.mins; home_ = { leg: lg, arrive: clock }; if (clock > sunset + 90) warn.push(`Back at ${clock12(clock)}, well after dark. Start earlier or drop a stop.`); }
  else if (clock > sunset + 30) warn.push(`You finish at ${clock12(clock)}, after dark. Book your stay ahead.`);
  const swaps = wx ? rainPlan({ steps: steps.filter(s => s.kind === 'stop').map(s => ({ kind: 'stop', place: s.x.place, t: s.arrive, stay: s.x.stay, index: s.i })) }, S.places, (p, from, to) => rainBetween(wx, from, to)) : [];
  return { di, pts, steps, start, end: clock, drive, km, est, home: home_, warn, swaps, wx, last, date, sun };
}
const clock12 = m => clock(m);

function renderMulti() {
  const t = S.multi, box = $('#multi'); if (!t || !box) return;
  const home = S.origin, label = tripOrigin().label || 'home';
  const plans = t.days.map((_, di) => dayPlan(t, di));
  // ask for the road route of each day once; times and the drawn line update when it arrives
  plans.forEach(pl => { const sig = sigOf(pl.pts); if (pl.est && t.asked[pl.di] !== sig) { t.asked[pl.di] = sig;
    roadLegs(pl.pts, fetchT).then(legs => { if (S.multi !== t || !legs || t.asked[pl.di] !== sig) return; t.road[pl.di] = { sig, legs }; renderMulti(); }); } });
  // and the places to sleep near the end of each day that is followed by a night
  plans.forEach(pl => { if (!pl.last && t.stays[pl.di] === undefined) { t.stays[pl.di] = null; const base = pl.pts.at(-1);
    staysNear(base).then(v => { if (S.multi !== t) return; t.stays[pl.di] = v; renderMulti(); }); } });
  const drive = plans.reduce((a, p) => a + p.drive, 0), km = plans.reduce((a, p) => a + p.km, 0), est = plans.some(p => p.est), stops = t.days.reduce((a, d) => a + d.stops.length, 0), nn = t.days.length - 1;
  let n = 0;
  const dayHtml = plans.map(pl => {
    const rows = pl.steps.map(s => {
      if (s.kind === 'lunch') return `<li class="mnight"><b>${clock12(s.t)}</b> Lunch near ${esc(s.near.name)}</li>`;
      n++; const p = s.x.place;
      return `<li class="mrow"><span class="mleg">${cuteIcon('drives', 14)} ${fmt(s.leg.mins)} drive${s.leg.km ? `, ${s.leg.km} km` : ''}${s.leg.est ? ' (est.)' : ''}</span>
        <div class="mstop"><span class="mnum" style="--dc:${DAY_COLORS[pl.di % 3]}">${n}</span><span class="tthumb sm">${media(p, photo(p, 120), 80)}</span>
        <button class="tc-txt linkish" data-open="${esc(p.id)}"><b>${esc(p.name)}</b><span>${clock12(s.arrive)} · ${esc(CAT_NAME[p.primary])} · about ${fmt(s.x.stay)} there</span></button></div>
        ${chipsHtml(stopIntel(p, { arrive: s.arrive, stay: s.x.stay, date: addDays(t.date, pl.di), wx: pl.wx, sunrise: hhmm(pl.wx?.sunrise) ?? pl.sun.sunrise, sunset: hhmm(pl.wx?.sunset) ?? pl.sun.sunset, month: new Date(`${addDays(t.date, pl.di)}T12:00:00`).getMonth(), detour: t.days[pl.di].stops.length > 1 ? detourOf(t.days[pl.di].stops.map(x => x.place), s.i, pl.pts[0], legFn(pl.pts[0])) : null }))}${t.days[pl.di].stops.length > 1 ? `<div class="mrow-acts"><button class="chip small" data-multi="remove" data-d="${pl.di}" data-i="${s.i}">Remove from this day</button></div>` : ''}</li>`;
    }).join('');
    let tail;
    if (pl.home) tail = `<li class="mnight"><b>${clock12(pl.end)}</b> Home: ${fmt(pl.home.leg.mins)} drive back to ${esc(label)}</li>`;
    else if (pl.last) tail = `<li class="mnight"><b>${clock12(pl.end)}</b> The end. You finish at ${esc(pl.pts.at(-1).name)}, not at home.</li>`;
    else {
      const base = pl.pts.at(-1), sv = t.stays[pl.di], link = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`hotels near ${base.lat.toFixed(4)},${base.lng.toFixed(4)}`)}`;
      tail = `<li class="mnight stay"><div><b>Night ${pl.di + 1}</b> Sleep near ${esc(base.name)}</div>
        ${sv === null || sv === undefined ? '<span class="skel skel-line w70"></span>' : sv.stays?.length
          ? `<ul class="stays">${sv.stays.slice(0, 4).map(x => `<li><a target="_blank" rel="noopener" href="${googleMapsUrl({ name: x.name, lat: x.lat, lng: x.lng })}"><b>${esc(x.name)}</b><span>${esc(x.kind)}${x.stars ? `, ${esc(x.stars)} star` : ''} · ${x.km} km away</span></a></li>`).join('')}</ul>${sv.town ? `<p class="small muted">Nearest town with more choice: ${esc(sv.town.name)}, ${sv.town.km} km.</p>` : ''}`
          : `<p class="small muted">No stays mapped close by${sv.town ? `; the nearest town is ${esc(sv.town.name)}, ${sv.town.km} km away` : ''}.</p>`}
        <a class="chip small" target="_blank" rel="noopener" href="${link}">Search stays in Google Maps</a></li>`;
    }
    const rain = pl.swaps.map(s => `<p><b>${esc(s.place.name)}</b>: ${s.rain}% chance of rain while you are there.${s.alt ? ` Swap for <b>${esc(s.alt.name)}</b>, ${esc(CAT_NAME[s.alt.primary].toLowerCase())}, ${s.d} km away?` : ' Nothing sheltered nearby; consider another day.'}</p>
      ${s.alt ? `<button class="btn quiet" data-multi="swap" data-d="${pl.di}" data-i="${s.index}" data-id="${esc(s.alt.id)}">Swap in ${esc(s.alt.name)}</button>` : ''}`).join('');
    return `<section class="mday"><h3 class="trip-h">Day ${pl.di + 1} <small>${esc(dayName(addDays(t.date, pl.di)))} · ${fmt(pl.drive)} driving</small></h3>
      ${pl.wx ? `<p class="small muted">${esc(dayLine(pl.wx))}</p>` : t.wx && pl.di === 0 && pl.date > t.wx.days.at(-1).date ? `<p class="small muted">${esc(usually(climateAt(t.anchor), pl.date))}</p>` : ''}
      ${pl.warn.length ? `<ul class="trip-warn">${pl.warn.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
      ${rain ? `<div class="rainplan"><h3>${cuteWeather('rain')} Rain plan</h3>${rain}</div>` : ''}
      <ol class="mlist"><li class="mnight"><b>${clock12(pl.start)}</b> Leave ${pl.di === 0 ? esc(label) : esc(pl.pts[0].name)}</li>${rows}${tail}</ol>
      <a class="btn quiet" target="_blank" rel="noopener" href="${esc(mapsThrough(pl.pts))}">Day ${pl.di + 1} in Google Maps</a></section>`;
  }).join('');
  const scrollY = $('#sheet').scrollTop;
  box.innerHTML = `
    <div class="trip-sum" role="group" aria-label="Summary">
      <div><b>${t.days.length}</b><span>${t.days.length === 1 ? 'day' : 'days'}</span></div>
      <div><b>${stops}</b><span>${stops === 1 ? 'stop' : 'stops'}</span></div>
      <div><b>${fmt(drive)}</b><span>driving, ${km} km</span></div>
      <div><b>${nn}</b><span>${nn === 1 ? 'night' : 'nights'}</span></div></div>
    <p class="small muted trip-basis">${est ? '<span class="spinner tiny" aria-hidden="true"></span>Drive times estimated; checking the road routes…' : 'Drive times from the road route, plus 30% for traffic.'} ${t.oneWay ? 'One way: the trip ends at the last stop.' : 'The trip loops back home.'}</p>
    <div class="tripmap" id="multimap" role="img" aria-label="Map of the route"></div>
    <div class="scroller trip-days" role="group" aria-label="When it starts">${dateChip('multi', t.date)}</div>
    ${dayHtml}
    <div class="cta">
      <a class="btn wide" target="_blank" rel="noopener" href="${esc(mapsThrough(multiPoints(t)))}">Whole route in Google Maps</a>
      <button class="btn quiet" data-multi="gpx">Download GPX</button>
      <button class="btn quiet" data-multi="share">Send the plan</button>
      <button class="btn quiet" data-multi="save" aria-pressed="${!!t.saved}">${t.saved ? 'Trip saved' : 'Save this trip'}</button></div>
    <p class="note">Check opening hours and book somewhere to stay before you set off. Turn back if a road looks unsafe.</p>`;
  observePhotos(box);
  $('#sheet').scrollTop = scrollY;
  ensureLeaflet().then(() => {
    const el = $('#multimap'); if (!el) return;
    try { S.mmap?.remove(); } catch {}
    const m = S.mmap = L.map(el, { zoomControl: false, attributionControl: false, dragging: false, scrollWheelZoom: false, touchZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false });
    const o = [home.lat, home.lng]; m.setView(o, 8, { animate: false }); addBaseMap(m, { maxZoom: 17 });
    let k = 0; const all = [o];
    plans.forEach(pl => {
      const sig = sigOf(pl.pts), line = t.road[pl.di]?.sig === sig ? t.road[pl.di].legs.line : null, straight = pl.pts.map(q => [q.lat, q.lng]);
      L.polyline(line?.length > 1 ? line : straight, { color: DAY_COLORS[pl.di % 3], weight: 4, opacity: .95, dashArray: line?.length > 1 ? null : '8 8' }).addTo(m);
      t.days[pl.di].stops.forEach(x => { k++; all.push([x.place.lat, x.place.lng]); L.marker([x.place.lat, x.place.lng], { icon: L.divIcon({ className: 'cpin big', html: `<span>${k}</span>`, iconSize: [30, 30] }), title: x.place.name, keyboard: false }).on('click', () => openPlace(x.place.id)).addTo(m); });
    });
    L.marker(o, { icon: L.divIcon({ className: 'me-pin', html: '<i></i>', iconSize: [22, 22], iconAnchor: [11, 11] }), interactive: false, keyboard: false, zIndexOffset: 900 }).addTo(m);
    m.fitBounds(L.latLngBounds(all), { padding: [28, 28], maxZoom: 12, animate: false }); m.invalidateSize();
  }, () => { $('#multimap')?.setAttribute('hidden', ''); });
}
/** Re-sequence one day of a multi-day trip: from where the day starts, ending free (or back home on the last day of a loop). */
function optimizeDay(t, di) {
  const d = t.days[di]; if (d.stops.length < 2) return null;
  const from = dayPoints(t, di)[0], last = di === t.days.length - 1, wx = t.wx?.days.find(x => x.date === addDays(t.date, di));
  const route = d.stops.map(x => ({ p: x.place, stay: x.stay, x }));
  const r = optimizeRoute({ lat: from.lat, lng: from.lng, label: from.name || '' }, route, { date: addDays(t.date, di), sunrise: hhmm(wx?.sunrise) ?? sunOn(from, addDays(t.date, di)).sunrise, sunset: hhmm(wx?.sunset) ?? sunOn(from, addDays(t.date, di)).sunset }, { loop: last && !t.oneWay, start: di === 0 ? 450 : 510 });
  if (r.changed) d.stops = r.order.map(x => x.x);
  return r;
}

function multiAct(d) {
  const t = S.multi; if (!t) return;
  const pts = multiPoints(t), title = `${t.name}: ${t.anchor.name}`;
  if (d.multi === 'gpx') {
    const blob = new Blob([gpx(title, pts.map((q, i) => ({ name: q.name || (i === 0 ? tripOrigin().label : 'Home'), lat: q.lat, lng: q.lng })))], { type: 'application/gpx+xml' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${title.replace(/[^\p{L}\p{N} ]/gu, '').trim() || 'Trip'}.gpx`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return announce('GPX file ready. Open it in your navigation app.');
  }
  if (d.multi === 'share') return share(title, [`${title} (Radius)`, ...t.days.flatMap((dy, i) => [`Day ${i + 1}:`, ...dy.stops.map(x => `  ${x.place.name}`)])].join('\n'), mapsThrough(pts));
  if (d.multi === 'swap') {
    const di = Number(d.d), i = Number(d.i), alt = findPlace(d.id); if (!alt || !t.days[di]?.stops[i]) return;
    const gone = t.days[di].stops[i].place.name;
    t.days[di].stops[i] = { id: alt.id, stay: Math.min(stayFor(alt), 90), place: alt };
    const r = optimizeDay(t, di);
    t.road = {}; t.asked = {}; t.stays = {}; t.saved = false; renderMulti();
    return announce(`Swapped ${gone} for ${alt.name}.${sameWay(r)}`, false);
  }
  if (d.multi === 'remove') {
    const di = Number(d.d), i = Number(d.i), day = t.days[di]; if (!day || day.stops.length < 2 || !day.stops[i]) return;
    const gone = day.stops[i].place.name; day.stops.splice(i, 1);
    const r = optimizeDay(t, di);
    t.road = {}; t.asked = {}; t.stays = {}; t.saved = false; renderMulti();
    return announce(`Removed ${gone}.${sameWay(r)}`, false);
  }
  if (d.multi === 'save') {
    const flat = t.days.flatMap((dy, i) => dy.stops.map(x => ({ id: x.id, stay: x.stay, day: i, place: slim([x.place])[0] })));
    store.saveTrip({ key: `multi|${t.anchor.id}|${flat.map(x => x.id).join('>')}`, title, multi: true, name: t.name, oneWay: !!t.oneWay, nights: t.days.length - 1, date: t.date || planDay(), at: Date.now(), origin: tripOrigin(), anchorId: t.anchor.id, stops: flat });
    t.saved = true; renderMulti(); return announce('Trip saved. Find it in Saved.');
  }
}

/** "Trips that work": clusters of good places, each one a ready outing. */
function pocketsHtml() {
  const idx = tripIndex(); if (!idx || !S.origin) return '';
  const done = store.done(), tt = myTaste();
  const pk = idx.pockets.filter(x => x.count >= 3 && x.kinds.length >= 2 && !x.lead.far)
    .map(x => ({ ...x, fresh: x.members.filter(m => !done[m.id]) })).filter(x => x.fresh.length >= 3)
    .map(x => ({ ...x, fit: tasteBonus(tt, x.lead) * 2 + x.fresh.slice(0, 4).reduce((s, m) => s + tasteBonus(tt, m), 0) * 0.5 }))
    .sort((a, b) => (b.score + b.fit - (b.driveMins ?? 0) / 60 * 0.45) - (a.score + a.fit - (a.driveMins ?? 0) / 60 * 0.45)); // each hour of driving costs about half a good place
  // two of the best from each trip length, so the shelf runs from an evening out to a weekend away
  const per = {}, chosen = pk.filter(x => { const b = tripOf(x.driveMins ?? 0).id; per[b] = (per[b] || 0) + 1; return per[b] <= 2; })
    .sort((a, b) => (a.driveMins ?? 0) - (b.driveMins ?? 0));
  if (chosen.length < 2) return '';
  return `<section class="col" aria-labelledby="pocket-h"><div class="rowhead"><div><h2 class="sec" id="pocket-h">Trips that work</h2>
    <p class="sec-note">Good places that sit close to each other, so they make one outing.</p></div></div>
    <div class="shelf pockets">${chosen.map(x => {
      const pick = x.fresh.slice(0, 4), km = x.crowKm != null ? fmtDistance(Math.round(x.crowKm), S.unit) : '';
      return `<article class="pocket"><div class="pk-top"><span class="combo-icons">${[...new Set(pick.map(m => m.primary))].slice(0, 3).map(c => cuteIcon(c, 28, true)).join('')}</span>
        <div><b>Around ${esc(x.lead.name)}</b><span>${x.count} places, ${x.kinds.length} kinds${x.driveMins != null ? `, ${tripOf(x.driveMins).name.toLowerCase()}` : ''}${km ? ` · ${esc(km)} away` : ''}</span></div></div>
        <ul class="pk-list">${pick.map(m => `<li>${esc(m.name)}</li>`).join('')}</ul>
        <button class="btn quiet" data-plangroup="${pick.map(m => esc(m.id)).join('|')}">Plan this trip</button></article>`;
    }).join('')}</div></section>`;
}

// ---------- trip planner ----------
const tripOrigin = () => ({ ...S.origin, label: S.mode === 'gps' ? 'home' : S.label.replace(/^(Around|Near) /, '') });
const legsKey = stops => stops.map(s => s.id).join('>') + '@' + (S.origin ? `${S.origin.lat.toFixed(3)},${S.origin.lng.toFixed(3)}` : '');
const dayName = date => {
  const d = new Date(date + 'T12:00:00'), today = new Date(); today.setHours(12, 0, 0, 0);
  const diff = Math.round((d - today) / 864e5);
  return diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : diff < 0 || diff > 9 ? farDay(date) : d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' });
};

function openPlan(id, date = S.day, prefer = null, stops = null) {
  const a = findPlace(id); if (!a || !S.origin) return;
  const pool = prefer ? [...S.places, ...[...prefer].map(findPlace).filter(p => p && !S.places.includes(p))] : S.places;
  S.trip = {
    anchorId: id, date, start: 'early', prefer, pool, food: {},
    stops: stops || draftTrip(tripOrigin(), a, pool, { done: store.done(), prefer, near: findPlace }),
    hourly: null, legs: null, legsFor: '', saved: false,
  };
  openSheet(`<div class="pad trip"><h2 class="sheet-title" id="plan-title">A day at ${esc(a.name)}</h2><div id="trip"></div></div>`, 'plan-title');
  renderTrip();
  hourlyAt(a).then(h => {
    if (!S.trip || S.trip.anchorId !== id) return;
    S.trip.hourly = h;
    if (h && S.trip.date < h.days[0].date) S.trip.date = h.days[0].date;   // a day that has passed; one further ahead than the forecast is fine
    renderTrip();
  });
}

/** Minutes between two points for a trip's own legs: long to or from the start, short hops between stops. */
const legFn = o => (a, b) => { const km = haversineKm(a, b); return a === o || b === o ? homeLeg(km, a === o ? b : a) : localLeg(km); };
const chipsHtml = chips => chips.length ? `<ul class="intel" aria-label="About this stop">${chips.map(c => `<li class="${c.tone}">${esc(c.text)}</li>`).join('')}</ul>` : '';

function tripModel() {
  const tr = S.trip, a = findPlace(tr.anchorId);
  const stops = tr.stops.map(s => ({ ...s, place: findPlace(s.id) })).filter(s => s.place);
  const day = tr.hourly?.days.find(d => d.date === tr.date) || null;
  const sky = day || (S.fc ? dayFor(S.fc, a, tr.date) : null);
  const key = legsKey(stops);
  const sun = sunOn(a, tr.date), hm = m => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
  const tl = timeline(tripOrigin(), stops, { sunrise: sky?.sunrise || hm(sun.sunrise), sunset: sky?.sunset || hm(sun.sunset), start: tr.start, legs: tr.legsFor === key ? tr.legs : null });
  if (tr.legsFor !== key && tr.legsAsked !== key) {
    tr.legsAsked = key;
    roadLegs([S.origin, ...stops.map(s => s.place), S.origin], fetchT).then(legs => {
      if (!S.trip || S.trip.legsAsked !== key || !legs) return;
      S.trip.legs = legs; S.trip.legsFor = key; if (stops[0]) keepRoadTime(stops[0].id, legs[0]?.mins); renderTrip();
    });
  }
  const swaps = day ? rainPlan(tl, S.places, (p, from, to) => rainBetween(day, from, to)) : [];
  const hrs = day?.hours.filter(h => h.h * 60 >= tl.leave - 60 && h.h * 60 <= tl.back) || null;
  const chain = stops.map(s => s.place), idx = tripIndex();
  const org = tripOrigin(), route = stops.map(s => ({ p: s.place }));
  const sug = nextStops(org, chain.length ? chain : [a], tr.pool || S.places, { exclude: tr.stops.map(s => s.id), done: store.done(), prefer: tr.prefer, density: idx ? idx.density : null }).slice(0, 14)
    .map(c => { const stay = Math.min(stayFor(c.p), 90), ins = bestInsertion(org, route, c.p, stay, true); return { ...c, stay, ins, verdict: addVerdict(ins, { endNow: tl.back, sunset: tl.sunset }), after: ins.index === 0 ? 'before stop 1' : `after stop ${ins.index}` }; })
    .sort((x, y) => (y.verdict.fits - x.verdict.fits) || (y.score / (y.ins.delta + 20) - x.score / (x.ins.delta + 20))).slice(0, 6);
  return { tr, a, stops, day, tl, swaps, carry: carryList(tl, hrs), sug };
}

/** The route on a small map: home, numbered stops, and the road once it is known (dashed straight lines until then). */
function drawTripMap(stops, legs) {
  const el = $('#tripmap'); if (!el || !S.origin) return;
  ensureLeaflet().then(() => {
    const el2 = $('#tripmap'); if (!el2) return;
    try { S.tmap?.remove(); } catch { /* the old sheet content is already gone */ }
    const m = S.tmap = L.map(el2, { zoomControl: false, attributionControl: false, dragging: false, scrollWheelZoom: false, touchZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false });
    const o = [S.origin.lat, S.origin.lng], pts = [o, ...stops.map(s => [s.place.lat, s.place.lng]), o];
    m.setView(o, 8, { animate: false });
    addBaseMap(m, { maxZoom: 17 });
    const road = legs?.line?.length > 1;
    L.polyline(road ? legs.line : pts, { color: getComputedStyle(document.documentElement).getPropertyValue('--amber').trim() || '#f2a541', weight: 4, opacity: .95, dashArray: road ? null : '8 8', lineJoin: 'round' }).addTo(m);
    L.marker(o, { icon: L.divIcon({ className: 'me-pin', html: '<i></i>', iconSize: [22, 22], iconAnchor: [11, 11] }), interactive: false, keyboard: false, zIndexOffset: 900 }).addTo(m);
    stops.forEach((s, i) => L.marker([s.place.lat, s.place.lng], { icon: L.divIcon({ className: 'cpin big', html: `<span>${i + 1}</span>`, iconSize: [30, 30] }), title: s.place.name, keyboard: false, zIndexOffset: 1000 - i })
      .on('click', () => openPlace(s.place.id)).addTo(m));
    m.fitBounds(L.latLngBounds(road ? legs.line : pts), { padding: [28, 28], maxZoom: 13, animate: false });
    m.invalidateSize();
  }, () => { el.hidden = true; });
}

function renderTrip() {
  const box = $('#trip'); if (!box || !S.trip) return;
  const { tr, a, stops, day, tl, swaps, carry, sug } = tripModel();
  const days = tr.hourly?.days || S.days.map(d => ({ date: d.date }));
  const lunch = tl.steps.find(s => s.kind === 'lunch');
  if (lunch && !(lunch.near.id in tr.food)) {
    tr.food[lunch.near.id] = null;
    foodNear(lunch.near).then(f => { if (S.trip === tr) { tr.food[lunch.near.id] = f; renderTrip(); } });
  }
  const scrollY = $('#sheet').scrollTop;
  const n = stops.length;
  tr.leaveAt = tl.leave;
  box.innerHTML = `
    <div class="trip-sum" role="group" aria-label="Summary">
      <div><b>${clock(tl.leave)}</b><span>leave</span></div>
      <div><b>${clock(tl.back)}</b><span>back</span></div>
      <div><b>${fmt(tl.driveMins)}</b><span>driving${tl.km ? `, ${tl.km} km` : ''}</span></div>
      <div><b>${n}</b><span>${n === 1 ? 'stop' : 'stops'}</span></div>
    </div>
    <div class="routebar ${tr.locked ? 'locked' : ''}"><span class="rb-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="6" cy="18" r="2.3"/><circle cx="18" cy="6" r="2.3"/><path d="M8.3 18H15a3 3 0 000-6H9a3 3 0 010-6h6.7"/></svg></span>
      <div><b>${tr.locked ? 'Your order' : 'Quickest order'}</b><small>${esc(tr.note || (tr.locked ? 'Fixed by you.' : 'Add or remove a stop and Radius re-sequences the day: least driving, each place at a good hour.'))}</small></div>
      ${tr.locked ? '<button class="chip small" data-trip="optimize">Optimise</button>' : ''}</div>
    <p class="small muted trip-basis">${tl.estimated ? '<span class="spinner tiny" aria-hidden="true"></span>Drive times estimated; checking the road route…' : 'Drive times from the road route, plus 30% for traffic.'} Sunrise ${clock(tl.sunrise)}, sunset ${clock(tl.sunset)}.</p>

    <div class="tripmap" id="tripmap" role="img" aria-label="Map of the route: ${esc(stops.map(s => s.place.name).join(', then '))}"></div>

    <h3 class="trip-h">Which day</h3>
    <div class="scroller trip-days" role="group" aria-label="Which day">${days.some(d => d.date === tr.date) ? '' : dateChip('plan', tr.date)}${days.map(d => `<button class="chip" data-trip="day" data-v="${d.date}" aria-pressed="${d.date === tr.date}">
      ${d.code != null ? cuteWeather(wmo(d.code).icon) : ''}<span>${esc(dayName(d.date))}${d.rp != null ? `<small>${d.rp}% rain</small>` : ''}</span></button>`).join('')}${days.some(d => d.date === tr.date) ? dateChip('plan') : ''}</div>
    ${!day && tr.hourly && tr.date > tr.hourly.days.at(-1).date ? `<p class="small muted">${esc(usually(climateAt(a), tr.date))}</p>` : ''}
    ${day ? `<div class="hourly" aria-label="Hour by hour at ${esc(a.name)}">
      <p class="hour-line">${esc(dayLine(day))}</p>
      <div class="hours" aria-hidden="true">${day.hours.filter(h => h.h >= 5 && h.h <= 21).map(h => `<i class="${h.h * 60 >= tl.leave - 30 && h.h * 60 <= tl.back ? 'in' : ''}"><b style="height:${Math.max(4, h.rp)}%"></b><span>${h.h % 3 === 0 ? `${(h.h % 12) || 12}${h.h < 12 ? 'a' : 'p'}` : ''}</span></i>`).join('')}</div>
      <p class="small muted">Bars: chance of rain each hour. The bright part is your trip.</p></div>` : ''}

    <h3 class="trip-h">Start</h3>
    <div class="seg" role="group" aria-label="Start">
      <button data-trip="start" data-v="early" aria-pressed="${tr.start !== 'relaxed'}">Early</button>
      <button data-trip="start" data-v="relaxed" aria-pressed="${tr.start === 'relaxed'}">Relaxed</button></div>

    ${tl.warnings.length ? `<ul class="trip-warn">${tl.warnings.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
    ${swaps.length ? `<div class="rainplan"><h3>${cuteWeather('rain')} Rain plan</h3>${swaps.map(s => `<p><b>${esc(s.place.name)}</b>: ${s.rain}% chance of rain while you are there.${s.alt ? ` Swap for <b>${esc(s.alt.name)}</b>, ${esc(CAT_NAME[s.alt.primary].toLowerCase())}, ${s.d} km away?` : ' Nothing sheltered nearby; consider another day.'}</p>
      ${s.alt ? `<button class="btn quiet" data-trip="swapin" data-i="${s.index}" data-id="${esc(s.alt.id)}">Swap in ${esc(s.alt.name)}</button>` : ''}`).join('')}</div>` : ''}

    <h3 class="trip-h">Your day</h3>
    <ol class="trip-line">${tl.steps.map(s => {
      if (s.kind === 'drive') return `<li class="t-drive"><span class="dline" aria-hidden="true"></span><span>${cuteIcon('drives', 16)} ${esc(s.title)}${s.detail ? `, ${esc(s.detail)}` : ''}${s.leg?.est ? ' (est.)' : ''}</span></li>`;
      if (s.kind === 'stop') {
        const i = s.index, p = s.place;
        const chips = chipsHtml(stopIntel(p, { arrive: s.t, stay: s.stay, date: tr.date, wx: day, sunrise: tl.sunrise, sunset: tl.sunset, month: new Date(`${tr.date}T12:00:00`).getMonth(), detour: n > 1 ? detourOf(stops.map(x => x.place), i, tripOrigin(), legFn(tripOrigin())) : null }));
        return `<li class="t-stop"><div class="tcard"><div class="tc-time"><time>${clock(s.t)}</time><span>Stop ${i + 1}</span></div>
          <button class="tc-main" data-open="${esc(p.id)}"><span class="tthumb">${media(p, photo(p, 200), 120)}</span>
            <span class="tc-txt"><b>${esc(p.name)}</b><span>${esc(CAT_NAME[p.primary])}${i === 0 && p.id === a.id ? ' · your pick' : ''}</span>${s.detail ? `<small>${esc(s.detail)}</small>` : ''}</span></button>
          ${chips}
          <div class="tc-acts">
            <button class="chip small stay" data-trip="stay" data-i="${i}" aria-label="Time at ${esc(p.name)}: ${fmt(s.stay)}. Tap to change"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/></svg>${fmt(s.stay).replace(' min', 'm')}</button>
            <button class="ib" data-trip="up" data-i="${i}" aria-label="Move ${esc(p.name)} earlier" ${i === 0 ? 'disabled' : ''}><svg viewBox="0 0 24 24"><path d="M6 15l6-6 6 6"/></svg></button>
            <button class="ib" data-trip="down" data-i="${i}" aria-label="Move ${esc(p.name)} later" ${i === n - 1 ? 'disabled' : ''}><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button>
            <button class="ib" data-trip="swap" data-i="${i}" aria-label="Swap ${esc(p.name)} for another place" ${sug.length ? '' : 'disabled'}><svg viewBox="0 0 24 24"><path d="M4 7h13l-3-3M20 17H7l3 3"/></svg></button>
            <button class="ib" data-trip="remove" data-i="${i}" aria-label="Remove ${esc(p.name)}" ${n === 1 ? 'disabled' : ''}><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
          </div></div></li>`;
      }
      if (s.kind === 'lunch') {
        const f = tr.food[s.near.id];
        return `<li class="t-lunch"><time>${clock(s.t)}</time><div><b>Lunch near ${esc(s.near.name)}</b>
          ${f === null ? '<span class="skel skel-line w70"></span>' : f?.length ? `<ul class="food">${f.map(x => `<li><a target="_blank" rel="noopener" href="${googleMapsUrl({ name: x.name, lat: x.lat, lng: x.lng })}"><b>${esc(x.name)}</b><span>${[x.cuisine, x.veg ? 'vegetarian' : '', `${x.km} km`].filter(Boolean).map(esc).join(' · ')}</span></a></li>`).join('')}</ul>`
            : '<span>No eateries mapped close by. Carry food or stop in the nearest town.</span>'}</div></li>`;
      }
      return `<li class="t-${s.kind}"><time>${clock(s.t)}</time><div><b>${esc(s.title)}</b><span>${esc(s.detail || '')}</span></div></li>`;
    }).join('')}</ol>

    ${sug.length ? `<h3 class="trip-h">Add a stop</h3><ul class="trip-sug">${sug.map(c => `<li><span class="tthumb sm">${media(c.p, photo(c.p, 120), 80)}</span>
      <span class="tc-txt"><b>${esc(c.p.name)}</b><span>${esc(CAT_NAME[c.p.primary])} · ${esc(c.why)}</span><small class="addinfo ${c.verdict.tone}">+${fmt(Math.round(c.ins.delta))} on the day · goes ${esc(c.after)} · ${esc(c.verdict.text)}</small></span>
      <button class="ib add" data-trip="add" data-id="${esc(c.p.id)}" aria-label="Add ${esc(c.p.name)}"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button></li>`).join('')}</ul>` : ''}

    <h3 class="trip-h">What to carry</h3>
    <ul class="carry">${carry.map(c => `<li>${esc(c)}</li>`).join('')}</ul>

    <div id="tr-off"></div>
    <div class="cta">
      <a class="btn wide" target="_blank" rel="noopener" href="${esc(mapsRoute(S.origin, stops.map(s => s.place)))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11l18-8-8 18-2-8z"/></svg>Open the route in Google Maps</a>
      <button class="btn" data-livego="1"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 3L5 14h6l-1 7 8-11h-6z"/></svg>Start trip</button>
      <button class="btn quiet" data-trip="share"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M7 8l5-5 5 5M5 13v7h14v-7"/></svg>Send the plan</button>
      <button class="btn quiet" data-trip="save" aria-pressed="${tr.saved}">${tr.saved ? 'Trip saved' : 'Save this trip'}</button>
    </div>
    <p class="note">Check opening hours before you set off, and turn back if a trail or road looks unsafe.</p>`;
  observePhotos(box);
  $('#sheet').scrollTop = scrollY;
  S.tripLast = tl;
  drawTripMap(stops, tr.legsFor === legsKey(stops) ? tr.legs : null);
  paintOff('trip');
}

/** Re-sequence the day so the stops are visited in the quickest order that also suits the hour of the day. Skipped while the person has fixed the order by hand. */
function resequence(tr, why) {
  const a = findPlace(tr.anchorId), org = tripOrigin();
  const route = tr.stops.map(s => ({ p: findPlace(s.id), stay: s.stay, s })).filter(x => x.p);
  if (route.length < 2) return null;
  const sky = tr.hourly?.days.find(x => x.date === tr.date) || (S.fc ? dayFor(S.fc, a, tr.date) : null);
  const r = optimizeRoute(org, route, { date: tr.date, sunrise: hhmmOf(sky?.sunrise) ?? sunOn(a, tr.date).sunrise, sunset: hhmmOf(sky?.sunset) ?? sunOn(a, tr.date).sunset }, { loop: true, start: tr.leaveAt ?? 450 });
  if (r.changed) tr.stops.splice(0, tr.stops.length, ...r.order.map(x => x.s));
  tr.note = r.changed ? `${why ? why + '. ' : ''}Re-ordered, ${r.saved > 0 ? `${fmt(r.saved)} less on the road` : 'better timing for each stop'}.` : `${why ? why + '. ' : ''}The order is already the quickest.`;
  return r;
}
const sameWay = r => r?.changed ? ` Re-ordered${r.saved > 0 ? `, ${fmt(r.saved)} less on the road` : ' for better timing'}.` : '';

function tripAct(d) {
  const tr = S.trip; if (!tr) return;
  const i = Number(d.i), st = tr.stops;
  const done = () => { tr.saved = false; renderTrip(); };
  switch (d.trip) {
    case 'day': tr.date = d.v; return done();
    case 'start': tr.start = d.v; return done();
    case 'stay': { const k = STAY_STEPS.indexOf(st[i].stay); st[i].stay = STAY_STEPS[(k + 1) % STAY_STEPS.length]; announce(`${fmt(st[i].stay)} at ${findPlace(st[i].id)?.name}`, false); return done(); }
    case 'up': if (i > 0) [st[i - 1], st[i]] = [st[i], st[i - 1]]; tr.locked = true; tr.note = 'You set the order.'; return done();
    case 'down': if (i < st.length - 1) [st[i + 1], st[i]] = [st[i], st[i + 1]]; tr.locked = true; tr.note = 'You set the order.'; return done();
    case 'optimize': { tr.locked = false; const r = resequence(tr, ''); announce(r?.changed ? `Re-ordered, ${r.saved > 0 ? fmt(r.saved) + ' less on the road' : 'better timing'}` : 'Already the quickest order', false); return done(); }
    case 'remove': if (st.length > 1) { const gone = findPlace(st[i].id)?.name; st.splice(i, 1); const r = tr.locked ? null : resequence(tr, `Removed ${gone}`); announce(`Removed ${gone}.${sameWay(r)}`, false); } return done();
    case 'swap': {
      const a = findPlace(tr.anchorId), seen = (tr.swapSeen ||= new Set()); seen.add(st[i].id);
      const before = st.slice(0, i).map(s => findPlace(s.id)).filter(Boolean);
      const next = nextStops(tripOrigin(), before.length ? before : [a], tr.pool || S.places, { exclude: [...st.map(s => s.id), ...seen], done: store.done(), density: tripIndex()?.density })[0];
      if (!next) return announce('No other place fits here');
      st[i] = { id: next.p.id, stay: Math.min(stayFor(next.p), 120) }; const r = tr.locked ? null : resequence(tr, `Swapped in ${next.p.name}`); announce(`Swapped in ${next.p.name}.${sameWay(r)}`, false); return done();
    }
    case 'swapin': { st[i] = { id: d.id, stay: stayFor(findPlace(d.id)) }; const r = tr.locked ? null : resequence(tr, 'Swapped a stop'); announce(`Swapped a stop.${sameWay(r)}`, false); return done(); }
    case 'add': {
      const p = findPlace(d.id), stay = Math.min(stayFor(p), 90), route = st.map(x => ({ p: findPlace(x.id) })).filter(x => x.p);
      const ins = bestInsertion(tripOrigin(), route, p, stay, true);  // it goes where it costs the least, not at the end
      st.splice(ins.index, 0, { id: d.id, stay });                         // cheapest position first, then the whole day is re-sequenced
      const r = tr.locked ? null : resequence(tr, `Added ${p.name}`), at = tr.stops.findIndex(x => x.id === d.id) + 1;
      announce(`Added ${p.name} as stop ${at}, +${fmt(Math.round(ins.delta))} on the day.${sameWay(r)}`, false); return done();
    }
    case 'share': { const tl = S.tripLast, route = mapsRoute(S.origin, st.map(s => findPlace(s.id)).filter(Boolean)); return share('Day out', `${planText(tl, dayName(tr.date))}\n\nRoute: ${route}\nOpen it in Radius:`, tripLinkNow()); }
    case 'save': {
      const a = findPlace(tr.anchorId);
      store.saveTrip({ key: `${tr.anchorId}|${tr.date}`, title: `A day at ${a.name}`, date: tr.date, start: tr.start, anchorId: tr.anchorId, at: Date.now(),
        origin: tripOrigin(), stops: st.map(s => ({ ...s, place: slim([findPlace(s.id)])[0] })) });
      tr.saved = true; renderTrip(); return announce('Trip saved. Find it in Saved.');
    }
  }
}

/** Open a saved trip again: its places may not be in the current area, so keep their copies at hand. */
function openSavedTrip(key) {
  const t = store.trips().find(x => x.key === key); if (!t) return;
  for (const s of t.stops) if (!findPlace(s.id)) S.extra.set(s.id, liven(s.place));
  if (t.multi) {
    const nd = Math.max(...t.stops.map(s => s.day || 0)) + 1, byDay = Array.from({ length: nd }, (_, i) => t.stops.filter(s => (s.day || 0) === i).map(s => ({ id: s.id, stay: s.stay, place: findPlace(s.id) || liven(s.place) })));
    return openMulti({ date: t.date, name: t.name || 'Trip', anchor: findPlace(t.anchorId) || byDay[0][0].place, oneWay: t.oneWay, saved: true, days: byDay.map(stops => ({ stops })) });
  }
  openPlan(t.anchorId, t.date, null, t.stops.map(s => ({ id: s.id, stay: s.stay })));
  S.trip.start = t.start; S.trip.saved = true; renderTrip();
}

// ---------- share ----------
async function share(title, text, url) {
  try {
    if (navigator.share) { await navigator.share({ title, text, url }); return; }
    await navigator.clipboard.writeText([text, url].filter(Boolean).join('\n'));
    announce('Copied, ready to paste');
  } catch (e) { if (e?.name !== 'AbortError') announce('Sharing is not available here'); }
}

// ---------- find a place by name ----------
let findTimer;
const findEnv = () => ({ esc, icon: catIcon, CAT_NAME, DIRWORD, dist: km => fmtDistance(Math.round(km), S.unit) });
function openFind(text = '') {
  S.find = { text: '', world: null };
  openSheet(findSheet(findEnv(), { count: S.places.length, where: S.placeName || S.label.replace(/^(Near|Around) /, '') }), 'find-title', 'top');
  const q = $('#fq'); q.value = text; q.focus(); if (text) findNow(text);
}
/** Everything that can be found without asking anyone: the scan, your lists, and places you added anywhere. */
function findPool() {
  const saved = store.saved(), done = store.done(), mine = store.mine(), seen = new Set(S.places.map(p => p.id)), more = [];
  for (const p of [...Object.values(mine), ...Object.values(saved), ...Object.values(done)].map(x => x.place)) if (p && !seen.has(p.id)) { seen.add(p.id); more.push(liven(p)); }
  return { all: more.length ? [...S.places, ...more] : S.places, tag: p => mine[p.id] ? 'Yours' : done[p.id] ? 'Been' : saved[p.id] ? 'Saved' : '' };
}
function findNow(text) {
  const out = $('#find-out'); if (!out) return;
  if (text.trim() !== S.find.text) S.find.world = null;
  S.find.text = text.trim();
  if (S.find.text.length < 2) { out.innerHTML = findIdle(); return; }
  const pool = findPool(), hits = findPlaces(S.find.text, pool.all).map(p => ({ ...p, tag: pool.tag(p) }));
  S.find.hits = hits; out.innerHTML = findResults(S.find.text, hits, S.find.world, findEnv());
}
/** Look the name up everywhere. Runs only when asked for, one request at a time. */
async function findWorld() {
  const text = S.find?.text; if (!text) return;
  const paint = w => { if (S.find?.text !== text) return; S.find.world = w; const o = $('#find-out'); if (o) o.innerHTML = findResults(text, S.find.hits || [], w, findEnv()); };
  paint('loading');
  try {
    const res = await geo.nominatim('search', { addressdetails: 1, extratags: 1, namedetails: 1, dedupe: 1, limit: 10, q: text }, fetchT);
    const known = new Set((S.find.hits || []).map(p => p.id)), out = [], facts = [];
    for (const x of res.map(fromWorld).filter(Boolean)) {
      if (x.town) { out.push({ town: true, name: x.cand.name, sub: x.sub, cc: x.cc, lat: x.cand.lat, lng: x.cand.lng }); continue; }
      const p = foundPlace(x.cand); if (known.has(p.id)) continue; known.add(p.id);
      out.push({ p }); if (x.cand.wikidata) facts.push(x.cand);
    }
    paint(out); announce(`${out.length} more ${out.length === 1 ? 'result' : 'results'}`, false);
    // how well known each one is, its photo and its article: filled in behind the list, ready for when it is opened
    if (facts.length) for (const f of await lookupIds(facts, { fetchImpl: (u, i) => fetchT(u, i, 15000) })) { const c = facts.find(x => x.wikidata === f.srcId); if (c) foundPlace(c, f); }
  } catch { paint('error'); }
}
/** A place from the world search, ready to open. The scan's own copy is used when it has one. */
function foundPlace(cand, facts = null) {
  const id = cand.wikidata || `osm:${cand.srcId}`, live = S.places.find(p => p.id === id); if (live) return live;
  const p = prepareFar(mergeCandidates(facts ? [cand, { ...facts, lat: cand.lat, lng: cand.lng }] : [cand])[0], S.origin);
  if (!facts) { p.fame = 0.5; p.gemLabel = ''; }
  S.extra.set(p.id, p); return p;
}

// ---------- places you add yourself ----------
const dropAddMap = () => { if (S.amap) { try { S.amap.remove(); } catch {} S.amap = null; } };
function openAdd(from = {}) {
  const old = from.id ? store.mine()[from.id] : null, pl = old?.place;
  if (from.id && !pl) return announce('That place is no longer here');
  S.add = { id: from.id || null, name: pl?.name ?? from.name ?? '', lat: pl?.lat ?? from.lat ?? null, lng: pl?.lng ?? from.lng ?? null, primary: pl?.primary || guessKind(from.name), kindSet: !!pl,
    note: from.id ? store.getNote(from.id) : '', photoUrl: from.id ? photoUrls.get(ownKey(from.id)) || '' : '', blob: null, pv: old?.pv || 0 };
  openSheet(addSheet(S.add, CATEGORIES, findEnv()), 'add-title');
  ensureLeaflet().then(() => {
    const el = $('#add-map'); if (!el) return;
    dropAddMap();
    const a = S.add, c = a.lat != null ? [a.lat, a.lng] : S.origin ? [S.origin.lat, S.origin.lng] : [20.6, 78.9];
    const m = S.amap = L.map(el, { zoomControl: false, attributionControl: false }).setView(c, a.lat != null ? 15 : S.origin ? 11 : 4);
    L.control.zoom({ position: 'bottomright' }).addTo(m); L.control.attribution({ position: 'bottomleft', prefix: false }).addTo(m);
    addBaseMap(m, { maxZoom: 18 });
    m.on('dragend zoomend', () => { const x = m.getCenter(); setAddSpot(x.lat, x.lng, false); });
    m.on('click', e => setAddSpot(e.latlng.lat, e.latlng.lng, true));
    setTimeout(() => m.invalidateSize(), 80);
    if (a.lat != null) paintAddPos();
  }, () => { const el = $('#add-map'); if (el) el.innerHTML = '<p class="lede nores">The map did not load. Use where you are now, a photo, or paste the coordinates.</p>'; });
  if (S.add.lat != null) paintAddPos();
}
function setAddSpot(lat, lng, move) {
  if (!S.add) return;
  S.add.lat = lat; S.add.lng = lng; paintAddPos(); $('#add-err')?.setAttribute('hidden', '');
  if (move && S.amap) S.amap.setView([lat, lng], Math.max(15, S.amap.getZoom()), { animate: false });
}
function paintAddPos() {
  const el = $('#add-pos'), a = S.add; if (!el || a?.lat == null) return;
  const km = S.origin ? haversineKm(S.origin, a) : null;
  el.textContent = `${a.lat.toFixed(5)}, ${a.lng.toFixed(5)}${km != null ? ` · ${fmtDistance(km < 10 ? Math.round(km * 10) / 10 : Math.round(km), S.unit)} from ${S.mode === 'gps' ? 'you' : S.placeName || 'your start point'}` : ''}`;
}
const paintAddKind = () => document.querySelectorAll('#sheet [data-addkind]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.addkind === S.add?.primary)));
function addFromHere() {
  if (!navigator.geolocation) return announce('This browser cannot share your location');
  announce('Finding where you are', false);
  navigator.geolocation.getCurrentPosition(p => { setAddSpot(p.coords.latitude, p.coords.longitude, true); announce('Set to where you are now'); }, () => announce('Location is off. Move the map instead.'), { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 });
}
function addFromPaste(v) {
  const x = parsePasted(v); if (!x) return;
  if (x.short) return announce('Short Google Maps links hide the position. Open the link and copy the long address.');
  setAddSpot(x.lat, x.lng, true); announce('Set from what you pasted');
}
async function addFromPhoto(file) {
  try {
    const spot = gpsFromJpeg(await file.slice(0, 262144).arrayBuffer());
    S.add.blob = await downscale(file, 1400); S.add.photoUrl = URL.createObjectURL(S.add.blob);
    const box = $('#add-pic'); if (box) box.innerHTML = `<img src="${S.add.photoUrl}" alt="Your photo of the place">`;
    if (spot) { setAddSpot(spot.lat, spot.lng, true); announce('Set to where the photo was taken'); }
    else announce(S.add.lat != null ? 'Photo added' : 'Photo added. It does not say where it was taken, so move the map.');
  } catch { announce('That photo could not be read'); }
}
async function saveAdd() {
  const a = S.add; if (!a || a.busy) return;
  const res = cleanPlace(a), err = $('#add-err');
  if (res.error) { if (err) { err.textContent = res.error; err.hidden = false; } (res.field === 'name' ? $('#add-name') : $('#add-map'))?.scrollIntoView({ block: 'center' }); if (res.field === 'name') $('#add-name')?.focus(); return; }
  a.busy = true;
  const p = res.place, fresh = !a.id; store.putMine(p);
  if (a.blob) try { const pv = await savePhoto(ownKey(p.id), a.blob); store.putMine(p, { pv }); photoUrls.set(ownKey(p.id), a.photoUrl); } catch { announce('The photo could not be kept'); }
  store.setNote(p.id, a.note || '');
  S.extra.delete(p.id); S.places = around(S.places); decorate();
  const now = findPlace(p.id) || p;
  if (fresh) store.toggleSaved(p.id, slim([now])[0]); else store.updateCopies(p.id, slim([now])[0]);
  S.imgv = (S.imgv || 0) + 1; haptic(18); renderAll(); openPlace(p.id);
  announce(fresh ? `${p.name} is on your map and in Saved` : 'Changes saved');
}
async function deleteAdd(id, btn) {
  if (!btn.dataset.sure) { btn.dataset.sure = '1'; btn.textContent = 'Tap again to delete it for good'; setTimeout(() => { if (btn.isConnected) { delete btn.dataset.sure; btn.textContent = 'Delete this place'; } }, 4000); return; }
  const name = store.mine()[id]?.place?.name || 'The place';
  store.deleteMine(id); if (store.saved()[id]) store.toggleSaved(id); store.setNote(id, '');
  await removePhoto(ownKey(id)); photoUrls.delete(ownKey(id)); S.extra.delete(id);
  S.places = around(S.places); closeSheet(); renderAll(); announce(`${name} is deleted`);
}

// ---------- changes that arrive from your other devices ----------
/** Show them in place. A page you are reading or a trip you are planning stays open. */
function remoteChange() {
  applyDisplay(); S.unit = store.getPref('unit') || 'km'; invalidateFilters();
  const js = store.journal(); for (const k of [...photoUrls.keys()]) if (!k.endsWith('#own') && js[k]?.pv !== undefined && js[k].pv !== photoSeen.get(k)) { photoSeen.set(k, js[k].pv); photoUrls.delete(k); }
  const shown = new Map(S.places.map(p => [p.id, p]));   // the copies on screen carry the current distances
  S.places = around(S.all ? S.all.map(p => shown.get(p.id) || p) : S.places);
  if (S.origin) decorate();
  renderAll(); loadOwnPhotos();
}
const photoSeen = new Map();
if (window.CLOUD_SYNC) window.CLOUD_SYNC.onRemoteChange = () => { clearTimeout(S.remoteT); S.remoteT = setTimeout(remoteChange, 150); };
window.CloudSync?.onReady?.(() => adoptOldPhotos().then(loadOwnPhotos));
addEventListener('online', () => setTimeout(flushPhotos, 3000));

// ---------- choose where from ----------
const PIN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0113 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/></svg>';
const hitRow = (h, i, top) => `<div role="listitem"><button class="hit${top ? ' is-top' : ''}" data-hit="${i}"><span class="hit-ico" aria-hidden="true">${flag(h.cc) || PIN}</span><span class="hit-txt"><b>${esc(h.name)}</b><small>${esc(h.sub || '')}</small></span>${h.recent ? '<span class="hit-kind">Recent</span>' : h.kind ? `<span class="hit-kind">${esc(h.kind)}</span>` : ''}</button></div>`;
const popularHtml = region => {
  const list = region === 'Popular' ? WORLD.filter(c => c.top) : WORLD.filter(c => c.region === region);
  S.pop = list;
  return list.map((c, i) => `<button class="city" data-pop="${i}"><span aria-hidden="true">${flag(c.cc)}</span>${esc(c.name)}</button>`).join('');
};

function askPlace(msg) {
  const recent = store.getPref('recent') || [];
  S.popRegion = 'Popular'; S.hits = [];
  const here = S.origin ? S.label.replace(/^(Near|Around) /, '') : '';
  openSheet(`<div class="pad search picker">
    <h2 class="sheet-title" id="where-title">Where from?</h2>
    <p class="lede">${esc(msg || 'Start from where you are, or plan ahead for anywhere in the world.')}</p>
    <div class="searchbox">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>
      <input id="q" type="search" placeholder="Search any city or place" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="go" aria-label="Search for a place" aria-describedby="results-note">
      ${SPEECH ? '<button class="qmic" id="qmic" data-act="voice" aria-label="Search by voice"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21"/></svg></button>' : ''}
      <button class="qclear" id="qclear" data-act="qclear" aria-label="Clear search" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg></button>
    </div>
    <div class="where-map" id="where-map" hidden aria-hidden="true"></div>
    <p class="sr" id="results-note">Matches appear below as you type. Press Go to open the first one.</p>
    <div id="results" aria-live="polite"></div>
    <div id="where-browse">
      <button class="where-loc" data-act="locate"><span class="where-pulse" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg></span><span><b>Use my location</b><small>${here ? `Now showing ${esc(here)}` : 'Find what is near you right now'}</small></span></button>
      ${(() => { const pins = store.getPref('pins') || [], cur = S.origin && !pins.some(x => Math.abs(x.lat - S.origin.lat) < .05 && Math.abs(x.lng - S.origin.lng) < .05);
        return pins.length || cur ? `<div class="pin-block"><div class="rowhead"><h3 class="sec">Pinned</h3>${cur ? `<button class="see" data-act="pinhere">Pin ${esc(here || 'this place')}</button>` : ''}</div>
          <div class="pin-row">${pins.map((x, i) => `<span class="pinchip"><button class="chip" data-pin="${i}">${PIN}${esc(x.name)}</button><button class="pinx" data-unpin="${i}" aria-label="Unpin ${esc(x.name)}">×</button></span>`).join('')}</div></div>` : ''; })()}
      ${recent.length ? `<div class="recent-block"><div class="rowhead"><h3 class="sec">Recent</h3><button class="see" data-act="clearrecent">Clear</button></div>
        <div class="hit-list" role="list">${recent.map((r, i) => `<div role="listitem" class="hit-wrap"><button class="hit" data-recent="${i}"><span class="hit-ico" aria-hidden="true">${flag(r.cc) || PIN}</span><span class="hit-txt"><b>${esc(r.name)}</b><small>${esc(r.sub || 'Recent place')}</small></span></button><button class="hit-x" data-recentx="${i}" aria-label="Remove ${esc(r.name)} from recent">×</button></div>`).join('')}</div></div>` : ''}
      <div class="pop-block"><h3 class="sec">Plan a trip to</h3>
        <div class="region-row" role="group" aria-label="Region">${REGIONS.map(r => `<button class="chip" data-region="${esc(r)}" aria-pressed="${r === 'Popular'}">${esc(r)}</button>`).join('')}</div>
        <div class="city-grid" id="pop-grid">${popularHtml('Popular')}</div>
        <p class="sec-note">Not here? Search any place above.</p>
      </div>
      ${S.origin && !S.building ? `<button class="quiet-link" data-act="rescan">Scan ${esc(here)} again for the latest places</button>` : ''}
    </div>
  </div>`, 'where-title', 'top');
}

const SPEECH = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
let searchTimer, searchSeq = 0;

/** A small map under the search box that shows where the top match is, so a wrong "Paris" is spotted before it is chosen. */
function previewMap(h) {
  const el = $('#where-map'); if (!el) return;
  if (!h || !Number.isFinite(h.lat)) { el.hidden = true; return; }
  el.hidden = false;
  ensureLeaflet().then(() => {
    const el2 = $('#where-map'); if (!el2 || el2.hidden) return;
    if (!S.pmap || S.pmap.getContainer() !== el2) {
      S.pmap?.remove();
      S.pmap = L.map(el2, { zoomControl: false, attributionControl: false, dragging: false, scrollWheelZoom: false, touchZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false });
      addBaseMap(S.pmap, { maxZoom: 17 });
      S.pdot = L.circleMarker([h.lat, h.lng], { radius: 8, color: '#fff', weight: 2, fillColor: '#e0a63a', fillOpacity: 1 }).addTo(S.pmap);
    }
    S.pmap.invalidateSize(); S.pdot.setLatLng([h.lat, h.lng]); S.pmap.setView([h.lat, h.lng], h.kind === 'Country' ? 4 : h.kind === 'Region' ? 6 : 9, { animate: false });
  }, () => { el.hidden = true; });
}
function paintHits(hits, status, text) {
  const box = $('#results'); if (!box) return;
  S.hits = hits; previewMap(hits[0]);
  box.innerHTML = (hits.length ? `<div class="hit-list" role="list">${hits.map((h, i) => hitRow(h, i, i === 0)).join('')}</div>` : '')
    + (status === 'loading' ? '<div class="searching" role="status"><span class="spinner" aria-hidden="true"></span>Searching the world</div>'
      : status === 'hint' ? '<p class="sec-note">Keep typing to search everywhere.</p>'
      : status === 'none' ? `<p class="lede nores">No place called “${esc(text)}”. Check the spelling, or try the nearest big town.</p>`
      : status === 'offline' ? `<p class="lede nores">The place search is not reachable right now.${hits.length ? ' Your matches above still work.' : ''}</p>` : '')
    + (status === 'nosuggest' ? '<p class="lede nores">Suggestions are not reachable right now. You can still search:</p>' : status === 'few' ? `<p class="lede nores">No suggestions for “${esc(text)}”.</p>` : '')
    + (['more', 'few', 'nosuggest'].includes(status) ? `<button class="btn quiet searchall" data-searchall="${esc(text)}">Search all of OpenStreetMap</button>` : '')
    + (text && text.length > 2 && !parsePasted(text) ? `<button class="quiet-link" data-findinstead="${esc(text)}">Looking for the place itself? Find “${esc(text)}”</button>` : '');
}

function search(q) {
  clearTimeout(searchTimer);
  const text = q.trim(), browse = $('#where-browse'), clear = $('#qclear');
  if (clear) clear.hidden = !q;
  if (!text) { searchSeq++; $('#results').innerHTML = ''; S.hits = []; if (browse) browse.hidden = false; return; }
  if (browse) browse.hidden = true;
  const pasted = parsePasted(text);
  if (pasted?.short) { paintHits([], '', text); $('#results').innerHTML = '<p class="lede nores">Short Google Maps links hide their position. Open the link, then copy the long address from the browser, or paste the coordinates.</p>'; return; }
  if (pasted) { searchSeq++; paintHits([{ name: pasted.name, sub: 'Pinned location', cc: '', lat: pasted.lat, lng: pasted.lng, kind: 'Pin' }], '', text); return; }
  let local = localMatches(text, store.getPref('recent') || []);
  if (!local.length && text.length >= 3) local = fuzzyMatches(text, [...(store.getPref('recent') || []), ...WORLD]);   // a typo: "pairs", "bangalor"
  paintHits(local, text.length >= 3 ? 'loading' : (local.length ? '' : 'hint'), text);
  if (text.length < 3) return;
  const seq = ++searchSeq;
  searchTimer = setTimeout(async () => {
    try {
      const more = freshHits((await geo.suggest(text, fetchT)).map(fromPhoton), local);
      if (seq !== searchSeq) return;
      const all = [...local, ...more]; paintHits(all, all.length ? 'more' : 'few', text); announce(`${all.length} places`, false);
    } catch { if (seq === searchSeq) paintHits(local, 'nosuggest', text); }
  }, geo.PAUSE);
}
/** The answers worth adding under the ones already on screen: real places, once each. */
function freshHits(rows, local) {
  const seen = new Set();
  return rows.filter(usable).filter(h => {
    const key = fold(h.name) + '|' + fold(h.sub); if (seen.has(key)) return false; seen.add(key);
    return !local.some(l => fold(l.name) === fold(h.name) && haversineKm(l, h) < 40);
  });
}
/** Ask OpenStreetMap's own search, once, because the person tapped or pressed Go: it may not be used while someone types. */
async function searchAll(text) {
  clearTimeout(searchTimer);
  const seq = ++searchSeq, had = S.hits || []; paintHits(had, 'loading', text);
  try {
    const more = freshHits((await geo.nominatim('search', { addressdetails: 1, dedupe: 1, limit: 10, q: text }, fetchT)).map(fromNominatim), had);
    if (seq !== searchSeq) return;
    paintHits([...had, ...more], more.length || had.length ? '' : 'none', text); announce(`${had.length + more.length} places`, false);
  } catch { if (seq === searchSeq) paintHits(had, 'offline', text); }
}

function goTo(lat, lng, name, meta = {}) {
  closeSheet(); S.mode = 'place'; S.placeName = name; S.locating = false;
  const recent = (store.getPref('recent') || []).filter(r => r.label !== `Around ${name}`);
  recent.unshift({ label: `Around ${name}`, lat, lng, name, sub: meta.sub || '', cc: meta.cc || '' }); store.setPref('recent', recent.slice(0, 6));
  setOrigin({ lat, lng }, `Around ${name}`);
}

// ---------- settings ----------
/** What the app has learned you like, drawn from what you save and visit. */
function tasteCardHtml() {
  const rt = store.ratings(), dn = store.done();
  const loved = Object.keys(rt).filter(id => rt[id] >= 4 && dn[id] && dn[id].at >= store.tasteSince()).map(id => dn[id].place?.name).filter(Boolean);
  return tasteCard(myTaste(), loved, store.tasteSince(), { esc, catName: id => CATEGORIES.find(c => c.id === id)?.name || id });
}

let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
function openSettings() {
  const s = store.getPref('display') || {};
  const seg = (key, label, opts, cur) => `<div class="seg" role="group" aria-label="${label}">${opts.map(([v, n]) => `<button data-set="${key}:${v}" aria-pressed="${(cur || opts[0][0]) === v}">${n}</button>`).join('')}</div>`;
  openSheet(`<div class="pad">
    <h2 class="sheet-title" id="set-title">Display</h2>
    <details class="set-group" open><summary><span>Display</span><small>look, text size, distances</small></summary>
    <div class="field"><span>Appearance</span>${seg('theme', 'Appearance', [['auto', 'Match phone'], ['dark', 'Dark'], ['light', 'Light']], s.theme)}</div>
    <div class="field"><span>Text size</span>${seg('text', 'Text size', [['standard', 'Standard'], ['large', 'Large'], ['largest', 'Largest']], s.text)}</div>
    <div class="field"><span>Motion</span>${seg('motion', 'Motion', [['auto', 'Match phone'], ['reduce', 'Reduce']], s.motion)}</div>
    <div class="field"><span>Vibration</span>${seg('haptic', 'Vibration', [['on', 'On'], ['off', 'Off']], s.haptic)}</div>
    <div class="field"><span>Distances</span>${seg('unit', 'Distances', [['km', 'Kilometres'], ['mi', 'Miles']], S.unit)}</div>
    </details>
    <details class="set-group"><summary><span>Places</span><small>gems filter, kinds of place</small></summary>
    <div class="field"><span>Hidden gems filter</span>${seg('strict', 'Hidden gems', [['off', 'Lesser known'], ['on', 'Truly hidden']], store.getPref('strictGems') ? 'on' : 'off')}</div>
    <div class="block" style="margin-top:18px"><h3>Kinds of place to show</h3><p class="muted small">A tick means the kind is shown. Tap to switch a kind off; it disappears from the list, picks and map.</p>
      <div class="kinds" role="group" aria-label="Kinds of place">${CATEGORIES.map(c => `<button class="chip small" data-hidecat="${c.id}" aria-pressed="${!hiddenKinds().has(c.id)}">${catIcon(c.id, 18)}${esc(c.name)}</button>`).join('')}</div></div>
    </details>
    <details class="set-group"><summary><span>For you</span><small>your taste, offline areas</small></summary>
    ${tasteCardHtml()}
    ${offlineSettings(off.packs(), ixEnv(), off.oldPacks(), S.offBusy)}
    </details>
    <details class="set-group"><summary><span>Home screen</span><small>install and today on your phone</small></summary>
    <div class="block ix-today"><h3>Today on your home screen</h3><p class="muted small">Radius cannot make a live widget, because web apps are not allowed to. What it can do: once it is added to your home screen, press and hold its icon and choose Today. That opens Go now straight away, with what is worth doing in the next few hours.</p></div>
    ${installEvt ? `<div class="field"><span>Install</span><button class="btn quiet" data-act="install">Add Radius to your home screen</button></div>` : ''}
    </details>
    <details class="set-group"><summary><span>Maintenance</span><small>refresh, saved areas, reset</small></summary>
    <div class="block" style="margin-top:18px"><h3>Refresh</h3>
      <div class="set-acts">
        <button class="btn quiet" data-act="newpick">Show a different top pick</button>
        <button class="btn quiet" data-act="clearrecent">Clear recent places</button>
        ${Object.keys(store.reported()).map(id => `<button class="btn quiet" data-unreport="${esc(id)}">Bring back ${esc(store.reported()[id].name || 'a reported place')}</button>`).slice(0, 8).join('')}
        ${Object.keys(store.skipped()).length ? `<button class="btn quiet" data-act="unskip">Show the ${Object.keys(store.skipped()).length} places I hid</button>` : ''}
        <button class="btn quiet" data-act="hardrefresh">Hard refresh the app</button>
      </div>
      <p class="muted small">Hard refresh downloads the latest version of Radius and scans this area again. Your Saved and Been lists stay.</p></div>
    <div class="block"><h3>Saved areas</h3><p class="muted small">Areas you have looked at stay on this phone for 30 days so they open instantly. Clearing them makes the next visit scan again; your Saved and Been lists stay.</p>
      <button class="btn quiet" data-act="clear">Clear saved areas</button></div>
    <div class="block"><h3>App data</h3><p class="muted small">A complete reset deletes the Saved and Been places, trips, journal, your own places, preferences and scanned areas on this device. If you sync, your account and your other devices keep everything.</p><button class="btn danger" data-act="resetapp">Reset the entire app</button></div>
    </details>
    <div class="block"><h3>Where the data comes from</h3><p class="muted small">Places: OpenStreetMap contributors and Wikidata. Photos: Wikimedia Commons. Summaries: Wikipedia. Weather and climate: Open-Meteo. Place search: Photon by komoot, and Nominatim. Map: OpenFreeMap, OpenMapTiles and OpenStreetMap. Country outlines: Natural Earth. Holidays: the open-source holidays library.</p></div>
    <div class="block"><h3>Where your location goes</h3><p class="muted small">Radius has no server of its own. To find and describe places, this device sends the spot you start from to OpenStreetMap services (places, names and road routes), Wikidata and Open-Meteo (weather), and the map loads pictures of the area you look at. What you type to choose a start point goes to Photon, a search service by komoot. Your last start point is remembered on this device${signedIn() ? ' and, because you are signed in, in your own account, so your other devices open at the same place' : '. If you sign in to sync, it is also kept in your own account'}.</p></div>
  </div>`, 'set-title');
}
function showOnboarding() {
  document.body.classList.add('onboarding-active');
  $('#view-discover').innerHTML = `<section class="welcome" aria-labelledby="welcome-title">
    <div class="welcome-mark" aria-hidden="true"><svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="27" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="2 5"/><circle cx="32" cy="32" r="17" fill="none" stroke="var(--amber)" stroke-width="2"/><circle cx="32" cy="32" r="6" fill="var(--amber)"/></svg></div>
    <p class="eyebrow">A little closer to somewhere wonderful</p><h1 id="welcome-title">Welcome to <em>Radius.</em></h1>
    <p class="welcome-lede">Find places worth the journey, within 300 km of wherever you are.</p>
    <div class="welcome-steps">
      <article><span>01</span><div><b>Start anywhere</b><p>Use your current location or search for a town you plan to visit.</p></div></article>
      <article><span>02</span><div><b>Explore with context</b><p>Discover temples, trails, waterfalls, forts, food nearby, weather and the best time to go.</p></div></article>
      <article><span>03</span><div><b>Make it yours</b><p>Save places, mark where you have been and build simple trips. Your lists stay on this device, and on your others if you sign in to sync.</p></div></article>
    </div>
    <p class="welcome-note">Free to use. No account required. Your Saved and Been data is stored on this device.</p>
    <div class="welcome-actions"><button class="btn primary" data-act="onboardlocate">Use my location</button><button class="btn textlink" data-act="onboardsearch">Choose a place instead</button></div>
  </section>`;
}
async function completeOnboarding(action) {
  store.setPref('onboarded', true);
  document.body.classList.remove('onboarding-active');
  if (action === 'search') { document.body.classList.add('picking'); return askPlace(); }
  locate();
}
function confirmFullReset() {
  openSheet(`<div class="pad reset-confirm"><p class="eyebrow">This device only</p><h2 class="sheet-title">Reset Radius on this device?</h2><p>This deletes everything Radius keeps here:</p><ul><li>Saved places, Been there, your journal and its photos</li><li>Trips and places you added yourself</li><li>Preferences, recent searches and hidden places</li><li>Scanned areas and offline packs</li></ul>${signedIn() ? '<p><b>Your account keeps its copy.</b> Your other devices are not touched, and sync stays off here until you turn it on again from the cloud at the top.</p>' : '<p><b>You are not signed in to sync, so there is no other copy.</b> This cannot be undone.</p>'}<div class="set-acts"><button class="btn danger" data-act="confirmreset">Delete everything and restart</button><button class="btn quiet" data-act="close">Cancel</button></div></div>`, 'set-title');
}
async function resetEntireApp() {
  announce('Resetting Radius…');
  closeSheet();
  // on this device only: the account and the other devices keep everything
  await (window.CloudSync?.resetDevice ? window.CloudSync.resetDevice(() => store.resetAllData()) : store.resetAllData());
  try { for (const key of await caches.keys()) await caches.delete(key); } catch {}
  try { const regs = await navigator.serviceWorker?.getRegistrations(); await Promise.all((regs || []).map(r => r.unregister())); } catch {}
  location.replace(location.pathname + '?welcome=' + Date.now());
}
function applyDisplay() {
  const s = store.getPref('display') || {}, el = document.documentElement;
  if (s.haptic === 'off') el.dataset.nohaptic = '1'; else delete el.dataset.nohaptic;
  if (s.theme && s.theme !== 'auto') el.dataset.theme = s.theme; else delete el.dataset.theme;
  if (s.text && s.text !== 'standard') el.dataset.text = s.text; else delete el.dataset.text;
  if (s.motion === 'reduce') el.dataset.motion = 'reduce'; else delete el.dataset.motion;
}
/** Hard refresh: drop the app's cached files and this area's scan, then reload the newest version. */
async function hardRefresh() {
  announce('Refreshing Radius…');
  try { for (const k of await caches.keys()) if (!off.KEEP.includes(k)) await caches.delete(k); } catch { /* no cache storage */ }   // maps saved for offline stay
  try { const r = await navigator.serviceWorker?.getRegistration(); await r?.update(); } catch { /* offline */ }
  if (S.key) await store.deleteArea(S.key);
  location.replace(location.pathname + '?r=' + Date.now());
}
const reduced = () => document.documentElement.dataset.motion === 'reduce' || matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- events ----------
// ---------- Explore: every country and territory, and its major cities; pick one and Radius scans around it ----------
S.ex = { region: 'All', q: '', iso: null, q2: '', shown: PAGE, idx: null, data: null, view: 'list', cview: 'list', sort: 'az', recent: store.getPref('exrecent') || [] };
const rememberCountry = iso => { S.ex.recent = [iso, ...S.ex.recent.filter(x => x !== iso)].slice(0, 8); store.setPref('exrecent', S.ex.recent); };
const SKEL = n => '<div class="xp-skel" aria-busy="true" role="status"><span class="sr">Loading</span>' + '<i class="skel"></i>'.repeat(n) + '</div>';
const exFail = (v, msg) => { v.innerHTML = `<h1 class="title">Explore</h1><p class="lede">${esc(msg)}</p><button class="btn" data-act="exretry">Try again</button>`; };

async function renderExplore() {
  const v = $('#view-explore'), ex = S.ex;
  if (!ex.idx) {
    v.innerHTML = `<h1 class="title">Explore</h1>${SKEL(8)}`;
    ex.idx = await loadIndex(fetchT);
    if (S.view !== 'explore') return;
    if (!ex.idx) return exFail(v, 'The country list did not load. It is built in the background and may not be ready yet, or you may be offline.');
  }
  if (ex.iso) return renderCountry();
  v.innerHTML = exploreHtml(ex.idx, ex, exploreProgress());
  if (ex.view === 'map') drawExploreMap();
}
/** Countries with a place you have marked as been. Null until there is one, or until the outlines have loaded (then the page is drawn again). */
function exploreProgress() {
  const ps = Object.values(store.done()).map(x => x.place).filter(p => p?.lat != null); if (!ps.length) return null;
  if (!whereReady()) { loadWhere(fetchT).then(ok => { if (ok && S.view === 'explore' && !S.ex.iso) renderExplore(); }); return null; }
  const listed = new Set(S.ex.idx.countries.map(c => c.c.toLowerCase()));
  return countryProgress(ps, S.ex.idx.countries.length, p => { const c = ccOf(p); return listed.has(c) ? c : null; });
}
const accent = () => getComputedStyle(document.documentElement).getPropertyValue('--amber').trim() || '#e0a63a';
const youDot = (m) => { if (S.origin) L.circleMarker([S.origin.lat, S.origin.lng], { radius: 6, color: '#fff', weight: 2, fillColor: '#4a9eff', fillOpacity: 1, interactive: false }).addTo(m); };

/** Every country on a world map: a circle sized by population that turns into a flag and name when you zoom in. Tap one for a preview card. */
function drawExploreMap() {
  ensureLeaflet().then(() => {
    const el = $('#ex-map'); if (!el || S.view !== 'explore') return;
    S.exmap?.remove();
    const m = S.exmap = L.map(el, { zoomControl: false, attributionControl: false, worldCopyJump: true, minZoom: 1, maxZoom: 9, zoomSnap: 0.5 }).setView([22, 12], 1.5);
    L.control.zoom({ position: 'bottomright' }).addTo(m);
    addBaseMap(m, { maxZoom: 9 });
    const amber = accent(), list = filterCountries(S.ex.idx, S.ex).filter(c => c.lat != null);
    const dots = L.layerGroup().addTo(m), flags = L.layerGroup();
    const pick = c => {
      S.ex.sel = c.c; const card = $('#ex-card'); card.hidden = false; card.innerHTML = countryCardHtml(c, S.ex.cache?.[c.c]);
      m.flyTo([c.lat, c.lng], Math.max(m.getZoom(), 4), { duration: reduced() ? 0 : 0.6 });
      loadCountry(c.c, fetchT).then(d => { if (d && S.ex.sel === c.c) { (S.ex.cache ||= {})[c.c] = d.p; card.innerHTML = countryCardHtml(c, d.p); } });
      haptic(8);
    };
    for (const c of list) {
      const r = 5 + Math.min(11, Math.sqrt((c.pop || 0) / 1e6) * 1.3);
      L.circleMarker([c.lat, c.lng], { radius: r, color: '#fff', weight: 1.5, fillColor: amber, fillOpacity: .75 }).bindTooltip(`${flag(c.c)} ${c.n}`, { direction: 'top' }).on('click', () => pick(c)).addTo(dots);
      L.marker([c.lat, c.lng], { icon: L.divIcon({ className: 'cflag', html: `<span>${flag(c.c)}</span><b>${esc(c.n)}</b>`, iconSize: [0, 0] }), keyboard: false }).on('click', () => pick(c)).addTo(flags);
    }
    const swap = () => { const near = m.getZoom() >= 4.5; if (near && !m.hasLayer(flags)) { m.removeLayer(dots); flags.addTo(m); } else if (!near && !m.hasLayer(dots)) { m.removeLayer(flags); dots.addTo(m); } };
    m.on('zoomend', swap);
    youDot(m);
    const bb = S.ex.region !== 'All' || S.ex.q ? boundsOf(list) : null;
    if (bb) m.fitBounds(bb, { padding: [40, 40], maxZoom: 5, animate: false });
    setTimeout(() => { m.invalidateSize(); swap(); }, 60);
  }, () => { const el = $('#ex-map'); if (el) el.innerHTML = '<p class="lede nores">The map could not load. Use the list.</p>'; });
}

/** A country's cities as numbered pins, biggest first; tap a pin for its card, and the card starts the scan. */
function drawCountryMap() {
  const d = S.ex.data; if (!d) return;
  ensureLeaflet().then(() => {
    const el = $('#ex-cmap'); if (!el || S.view !== 'explore') return;
    S.cmap?.remove();
    const m = S.cmap = L.map(el, { zoomControl: false, attributionControl: false, minZoom: 2, maxZoom: 12 });
    L.control.zoom({ position: 'bottomright' }).addTo(m);
    addBaseMap(m, { maxZoom: 12 });
    const card = $('#ex-ccard'), pins = [];
    const show = i => { S.ex.csel = i; card.hidden = false; card.innerHTML = cityCardHtml(d.p[i], i + 1, S.origin); pins.forEach((p, j) => p.getElement()?.classList.toggle('on', j === i)); haptic(8); };
    d.p.slice(0, 120).forEach((r, i) => {
      const big = i < 10;
      const mk = L.marker([r[1], r[2]], { icon: L.divIcon({ className: `cpin${big ? ' big' : ''}${r[4] ? ' cap' : ''}`, html: `<span>${i + 1}</span>`, iconSize: big ? [30, 30] : [22, 22] }), keyboard: false, zIndexOffset: 1000 - i }).on('click', () => show(i)).addTo(m);
      pins.push(mk);
    });
    youDot(m);
    const pts = d.p.slice(0, 60).map(r => [r[1], r[2]]);
    m.fitBounds(pts.length > 1 ? pts : [[pts[0][0] - 1, pts[0][1] - 1], [pts[0][0] + 1, pts[0][1] + 1]], { padding: [34, 34], maxZoom: 8, animate: false });
    show(S.ex.csel ?? 0);
    setTimeout(() => m.invalidateSize(), 60);
  }, () => { const el = $('#ex-cmap'); if (el) el.innerHTML = '<p class="lede nores">The map could not load. Use the list.</p>'; });
}
async function renderCountry() {
  const v = $('#view-explore'), ex = S.ex, c = ex.idx.countries.find(x => x.c === ex.iso);
  if (!c) { ex.iso = null; return renderExplore(); }
  const have = ex.data?.c === c.c; S.cmap?.remove(); S.cmap = null;
  v.innerHTML = countryHtml(ex.idx, c, have ? ex.data : null, ex, S.origin);
  if (!have) {
    const d = await loadCountry(c.c, fetchT);
    if (ex.iso !== c.c || S.view !== 'explore') return;
    if (!d) { v.querySelector('.xp-skel')?.replaceWith(Object.assign(document.createElement('p'), { className: 'lede', textContent: `The cities of ${c.n} did not load. Check your connection.` })); return; }
    ex.data = d; rememberCountry(c.c); v.innerHTML = countryHtml(ex.idx, c, d, ex, S.origin);
  }
  if (ex.cview === 'map') drawCountryMap();
  $('#ex-title')?.focus({ preventScroll: true });
}
/** A city picked in Explore becomes the place Radius works around: scan 0 to 300 km from it, then show the results. */
function openExploreCity(i) {
  const row = S.ex.data?.p[i], c = S.ex.idx?.countries.find(x => x.c === S.ex.iso); if (!row || !c) return;
  if (S.exH) { S.exH = false; S.popSkip = (S.popSkip || 0) + 1; history.back(); }
  S.cmap?.remove(); S.cmap = null; S.ex.iso = null;
  goTo(row[1], row[2], row[0], { cc: c.c, sub: c.n });
  setView('discover');
  window.scrollTo(0, 0);
}

function setView(v) {
  if (document.startViewTransition && !reduced() && v !== S.view) { document.startViewTransition(() => setViewNow(v)); return; }
  setViewNow(v);
}
/** Which bottom tab is lit: Trips is the Map in trips mode, and Yours holds both Saved and Been. */
function paintTabs() {
  const on = S.view === 'saved' || S.view === 'been' ? 'yours' : S.view === 'map' && S.mapMode === 'trips' ? 'trips' : S.view;
  document.querySelectorAll('.tab').forEach(b => { if (b.dataset.tab === on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
}
/** Tabs that are not views of their own: Trips opens the map in trips mode, Yours opens Saved or Been (whichever you used last). */
function goTab(t) {
  if (t === 'trips') { S.mapMode = 'trips'; $('#mapCards').dataset.mode = ''; S.mapFitKey = null; return setView('map'); }
  if (t === 'map' && S.mapMode === 'trips') { S.mapMode = 'places'; $('#mapCards').dataset.mode = ''; S.mapFitKey = null; }
  return setView(t === 'yours' ? (S.yours || 'saved') : t);
}
const yoursSeg = on => `<div class="yoursseg" role="group" aria-label="Your places">${['saved', 'been'].map(k => `<button data-tab="${k}" aria-pressed="${on === k}">${k === 'saved' ? 'Saved' : 'Been there'}</button>`).join('')}</div>`;
function setViewNow(v) {
  S.view = v; if (v === 'saved' || v === 'been') S.yours = v;
  document.body.dataset.view = v; renderWhere();
  paintTabs();
  document.querySelectorAll('.view').forEach(x => { x.hidden = x.dataset.view !== v; });
  { const cur = document.querySelector(`.view[data-view="${v}"]`); if (cur && !reduced()) { cur.classList.remove('v-enter'); void cur.offsetWidth; cur.classList.add('v-enter'); clearTimeout(cur._ve); cur._ve = setTimeout(() => cur.classList.remove('v-enter'), 1300); } }
  renderAll();
  if (v === 'explore') renderExplore();
}

document.addEventListener('click', async e => {
  const ig = e.target.closest?.('a[data-ig]');
  if (ig && isIPad() && instagramAppUrl(ig.href)) {   // iPad: the web link opens Instagram's app with the hashtag summary hidden, so open the hashtag in the app directly
    e.preventDefault();
    const web = ig.href;
    location.href = instagramAppUrl(web);
    setTimeout(() => { if (!document.hidden) location.href = web; }, 1600);   // the app did not open: use the website instead
    return;
  }
  const svg = e.target.closest('.dial-svg');
  if (svg) {
    const b = bandAt(svg, e.clientX, e.clientY);
    if (b) { S.band = S.band === b ? 'all' : b; S.shown = 30; renderAll(); announce(S.band === 'all' ? 'Showing every distance' : `Showing ${BANDS.find(x => x.id === b).label}`, false); }
    return;
  }
  const t = e.target.closest('[data-see],[data-tab],[data-cat],[data-band],[data-toggle],[data-more],[data-save],[data-done],[data-open],[data-act],[data-pick],[data-day],[data-plan],[data-plangroup],[data-mapsel],[data-trip],[data-placeday],[data-skip],[data-deltrip],[data-layer],[data-opentrip],[data-share],[data-recent],[data-set],[data-hit],[data-pop],[data-region],[data-recentx],[data-excountry],[data-exview],[data-mood],[data-hidecat],[data-excview],[data-exsort],[data-yearshare],[data-cal],[data-report],[data-reportopen],[data-unreport],[data-pin],[data-unpin],[data-exregion],[data-exmore],[data-excity],[data-tlen],[data-tkind],[data-topen],[data-tway],[data-mapmode],[data-gotrips],[data-tsel],[data-multi],[data-from],[data-fromlen],[data-fromway],[data-fromopen],[data-ppl],[data-dayhere],[data-jump],[data-gonow],[data-todaygo],[data-todayskip],[data-todayrate],[data-gohours],[data-weekend],[data-wkopen],[data-smonth],[data-offsave],[data-offagain],[data-searchall],[data-offdel],[data-live],[data-livego],[data-sharedmake],[data-jrate],[data-jmood],[data-jphotodel],[data-tasteforget],[data-tasterestore],[data-yearopen],[data-yrimg],[data-sheetclose],[data-addplace],[data-addspot],[data-editplace],[data-addhere],[data-addkind],[data-addsave],[data-adddelete],[data-findworld],[data-findtown],[data-findinstead],[data-maxmins],[data-lw],[data-fromday]');
  if (!t) { if (e.target.id === 'sheetBack') closeSheet(); return; }
  const d = t.dataset;
  if (d.tab) return goTab(d.tab);
  if (d.reportopen) return openReport(d.reportopen);
  if (d.report) {
    const [id, reason] = d.report.split(/:(?=[^:]*$)/), p = findPlace(id); if (!p) return;
    store.report(id, reason, slim([p])[0]); invalidateFilters(); S.places = S.places.filter(x => x.id !== id); closeSheet(); announce(`${p.name} is hidden. You can bring it back in settings.`); return renderAll();
  }
  if (d.unreport) { store.unreport(d.unreport); invalidateFilters(); closeSheet(); announce('Place is back'); return store.getArea(S.key).then(a => { if (a) { applyArea(a); renderAll(); } }); }
  if (d.hidecat) {
    const h = hiddenKinds(); if (h.has(d.hidecat)) h.delete(d.hidecat); else h.add(d.hidecat);
    store.setPref('hiddenCats', [...h]); invalidateFilters(); t.setAttribute('aria-pressed', !h.has(d.hidecat));
    S.places = S.places.filter(notSkipped);
    store.getArea(S.key).then(a => { if (a) applyArea(a); renderAll(); });
    return;
  }
  if (d.act === 'surprise') {
    const t2 = myTaste(), pool = S.places.filter(p => p.trust !== 'unconfirmed');
    const top = diversify(pool.map(p => ({ p, s: smartScore(p, t2, nowMonth) })).sort((a, b) => b.s - a.s), 12);
    const one = top[Math.floor(Math.random() * top.length)]; haptic();
    return one ? openPlace(one.id) : announce('Nothing to suggest yet');
  }
  if (d.excountry) { if (!S.exH) { history.pushState({ ex: 1 }, ''); S.exH = true; } S.exmap?.remove(); S.exmap = null; Object.assign(S.ex, { iso: d.excountry, q2: '', shown: PAGE, data: null, csel: null }); window.scrollTo(0, 0); return renderCountry(); }
  if (d.excview) { S.ex.cview = d.excview; S.ex.csel = null; return renderCountry(); }
  if (d.exsort) { S.ex.sort = d.exsort; return renderExplore(); }
  if (d.act === 'exsurprise') { const pool = S.ex.idx.countries.filter(c => !c.t && c.k >= 20); const c = pool[Math.floor(Math.random() * pool.length)]; if (!S.exH) { history.pushState({ ex: 1 }, ''); S.exH = true; } Object.assign(S.ex, { iso: c.c, q2: '', shown: PAGE, data: null, cview: 'list' }); haptic(); window.scrollTo(0, 0); return renderCountry(); }
  if (d.exview) { S.ex.view = d.exview; S.exmap?.remove(); S.exmap = null; return renderExplore(); }
  if (d.exregion) { S.ex.region = d.exregion; return renderExplore(); }
  if (d.exmore) { S.ex.shown += PAGE; $('#ex-places').innerHTML = cityRowsHtml(matchingRows(S.ex.data, { q: S.ex.q2 }), S.origin, S.ex.shown); return; }
  if (d.excity != null) return openExploreCity(Number(d.excity));
  if (d.act === 'exback') return exitCountry();
  if (d.act === 'exretry') return renderExplore();
  if (d.see) {
    const c = COLLECTIONS.find(x => x.id === d.see); if (!c) return;
    clearFilters(); Object.assign(S, { col: c.id, cats: new Set(c.see?.cat ? [c.see.cat] : []), sort: 'near' });
    renderAll();
    const h = $('#all-h'); h?.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' }); h?.setAttribute('tabindex', '-1'); h?.focus({ preventScroll: true });
    return;
  }
  if (d.mood) { S.moods.has(d.mood) ? S.moods.delete(d.mood) : S.moods.add(d.mood); S.shown = 30; return renderAll(); }
  if (d.cat) {   // kinds add up; a shelf opened with See all gives way to the kind you tap
    if (d.cat === 'all') S.cats.clear(); else if (S.col) S.cats = new Set([d.cat]); else S.cats.has(d.cat) ? S.cats.delete(d.cat) : S.cats.add(d.cat);
    S.col = null; S.shown = 30; S.mapSel = null; return renderAll();
  }
  if (d.maxmins != null) { S.maxMins = Number(d.maxmins); S.shown = 30; S.mapSel = null; return renderAll(); }
  if (d.band) { S.band = d.band === 'all' ? 'all' : S.band === d.band ? 'all' : d.band; S.shown = 30; S.mapSel = null; return renderAll(); }
  if (d.toggle) { S[d.toggle] = !S[d.toggle]; if (d.toggle === 'openOnly') refreshOpen(); S.mapSel = null; S.shown = 30; return renderAll(); }
  if (d.more) { S.shown += 30; return renderAll(); }
  if (d.day) { S.day = d.day; S.tday = null; decorate(); return renderAll(); }
  if (d.fromday) { S.day = d.fromday; S.tday = null; decorate(); return renderFrom(); }
  if (d.lw != null) {   // a long weekend sets the day and a trip long enough for it
    const w = comingWeekends()[Number(d.lw)]; if (!w) return;
    S.tday = w.from; S.tv.len = w.days >= 3 ? 'd3' : 'wkd'; announce(`${w.name}: trips from ${farDay(w.from)}`, false); return renderAll();
  }
  if (d.save) {
    e.stopPropagation();
    const p = findPlace(d.save); if (!p) return;
    store.toggleSaved(p.id, slim([p])[0]); haptic();
    const on = !!store.saved()[p.id];
    announce(on ? `Saved ${p.name}` : `Removed ${p.name} from Saved`);
    if ($('#sheet').contains(t)) { t.setAttribute('aria-pressed', on); (t.querySelector('.lbl') || t).textContent = on ? 'Saved' : 'Save'; }
    return renderAll();
  }
  if (d.done) {
    const p = findPlace(d.done); if (!p) return;
    const before = store.done();
    store.toggleDone(p.id, slim([p])[0]); haptic(18);
    const on = !!store.done()[p.id];
    announce((on && milestone(before, store.done())) || (on ? `Marked ${p.name} as been` : `Unmarked ${p.name}`));
    paintJournal(p.id);
    t.setAttribute('aria-pressed', on); (t.querySelector('.lbl') || t).textContent = on ? 'Been there' : 'Mark as been';
    const dw = document.querySelector('#pl-datewrap'); if (dw) dw.hidden = !on;
    return renderAll();
  }
  if (d.jrate) { const id = t.dataset.jid, cur = store.journal()[id]?.rating; saveJournal(id, { rating: cur === +d.jrate ? 0 : +d.jrate }); haptic(10); paintJournal(id); return invalidateTaste(); }
  if (d.jmood) { const id = t.dataset.jid; saveJournal(id, { mood: store.journal()[id]?.mood === d.jmood ? '' : d.jmood }); return paintJournal(id); }
  if (d.jphotodel) { await removePhoto(d.jphotodel); photoUrls.delete(d.jphotodel); saveJournal(d.jphotodel, { photo: false }); return paintJournal(d.jphotodel); }
  if (d.tasteforget !== undefined) { store.forgetTaste(); announce('Taste forgotten'); return openSettings(); }
  if (d.tasterestore !== undefined) { store.restoreTaste(); announce('Taste restored'); return openSettings(); }
  if (d.yearopen !== undefined) return openYear(d.yearopen);
  if (d.yrimg !== undefined) return shareYear();
  if (d.sheetclose !== undefined) return closeSheet();
  if (d.addplace !== undefined) return openAdd({ name: d.addplace });
  if (d.addspot !== undefined) return openAdd({ ...S.mapSpot });
  if (d.editplace) return openAdd({ id: d.editplace });
  if (d.addhere !== undefined) return addFromHere();
  if (d.addkind) { S.add.primary = d.addkind; S.add.kindSet = true; return paintAddKind(); }
  if (d.addsave !== undefined) return saveAdd();
  if (d.adddelete) return deleteAdd(d.adddelete, t);
  if (d.findworld !== undefined) return findWorld();
  if (d.findtown) { const w = S.find?.world?.[+d.findtown]; if (w) { goTo(w.lat, w.lng, w.name, { cc: w.cc, sub: w.sub }); setView('discover'); } return; }
  if (d.findinstead) return openFind(d.findinstead);
  if (d.open) return openPlace(d.open);
  if (d.trip) return tripAct(d);
  if (d.skip) {
    const p = findPlace(d.skip); if (!p) return;
    store.toggleSkipped(d.skip, slim([p])[0]); invalidateFilters();
    S.places = S.places.filter(x => x.id !== d.skip);
    if (!$('#sheet').hidden) closeSheet();
    renderAll(); return announce(`Hidden ${p.name}. Radius will show fewer places like it.`);
  }
  if (d.deltrip) { store.deleteTrip(d.deltrip); renderAll(); return announce('Trip deleted'); }
  if (d.layer) { S.mapLayer = S.mapLayer === d.layer ? null : d.layer; S.mapSel = null; S.mapSpot = null; return renderMap(); }
  if (d.offsave) return saveOffline(d.offsave);
  if (d.offagain) return saveAgain(d.offagain);
  if (d.searchall) return searchAll(d.searchall);
  if (d.offdel) return removePack(d.offdel);
  if (d.live) return d.live === 'resume' ? resumeLive() : liveAct(d.live);
  if (d.livego) return startLive();
  if (d.sharedmake) return makeSharedMine();
  if (d.todayskip) { const v = store.getPref('todayskip'), iso = placeToday(); store.setPref('todayskip', { date: iso, ids: [...(v && v.date === iso ? v.ids : []), d.todayskip] }); renderDiscover(); return announce('Here is another pick'); }
  if (d.todaygo) { store.setPref('todaygo', { id: d.todaygo, date: placeToday(), at: Date.now() }); return; }
  if (d.todayrate) {
    const id = t.dataset.id, g = store.getPref('todaygo'), pl = S.places.find(x => x.id === id);
    if (d.todayrate === 'up' && pl && !store.done()[id]) store.toggleDone(id, pl);
    if (d.todayrate === 'down' && pl && !store.skipped()[id]) store.toggleSkipped(id, pl);
    if (g && g.id === id) store.setPref('todaygo', null);
    invalidateTaste(); renderDiscover(); return announce(d.todayrate === 'x' ? 'Okay' : 'Thanks, noted');
  }
  if (d.gonow) return openGoNow();
  if (d.gohours) { S.goHours = +d.gohours; const out = $('#gn-out'), r = goNowRun(); if (out) { out.innerHTML = goNowSheet(r, S.goHours, ixEnv()).split('<div id="gn-out" class="ix-list">')[1].replace(/<\/div><\/div>$/, ''); observePhotos(out); } document.querySelectorAll('#sheet [data-gohours]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.gohours === S.goHours))); return; }
  if (d.weekend) return openWeekend();
  if (d.wkopen != null) { const x = S.wkd?.[+d.wkopen]; if (x?.trip) return openAutoTrip(x.trip); return; }
  if (d.smonth != null) { S.seasonMonth = +d.smonth; const el = $('#ix-season'); if (el) { el.outerHTML = seasonHtml(); observePhotos($('#ix-season')); } return; }
  if (d.jump) { const el = document.getElementById(d.jump); if (el) el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); return; }
  if (d.placeday) { S.placeDay = d.placeday; return repaintPlaceDay(); }
  if (d.ppl) { const n = Math.max(1, Math.min(8, (Number(store.getPref('people')) || 2) + Number(d.ppl))); store.setPref('people', n); const p = S.placeHourly?.p || findPlace(document.querySelector('#pl-intel')?.dataset.id); if (p) paintIntel(p, false); return; }
  if (d.dayhere) return openAutoTrip(S.dayHere?.t);
  if (d.shareplan) {
    const p = findPlace(d.shareplan), L = S.lastIntel, pl = L?.id === d.shareplan ? L.it.plan : null; if (!p || !pl) return;
    const day = longDay(S.placeDay || S.day), v = L.it.verdict;
    return share(`${p.name}, ${day}`, `${p.name} ${day === 'today' || day === 'tomorrow' ? day : 'on ' + day}: ${v.headline}. Leave ${clock(pl.leave)}, arrive ${clock(pl.arrive)}, home by ${clock(pl.back)}.${v.reasons.length ? ' ' + v.reasons.map(r => r.text).join(', ') + '.' : ''} Planned with Radius.`, placeLink(p));
  }
  if (d.act === 'moretext') { const m = document.querySelector('#sheet .more-text'); if (m) { m.hidden = !m.hidden; t.textContent = m.hidden ? 'Read more' : 'Show less'; } return; }
  if (d.opentrip) return openSavedTrip(d.opentrip);
  if (d.plan) return openPlan(d.plan, $('#sheet #pl-intel') && !$('#sheet').hidden ? S.placeDay || S.day : S.day, null);
  if (d.multi) return multiAct(d);
  if (d.from) return openFrom(d.from);
  if (d.fromlen) { S.from.len = d.fromlen; return renderFrom(); }
  if (d.fromway) { S.from.way = d.fromway; return renderFrom(); }
  if (d.fromopen != null) return openAutoTrip(fromTrips()[Number(d.fromopen)]);
  if (d.act === 'mapfilters') { S.mapFiltersOpen = !S.mapFiltersOpen; $('#mapFilters').hidden = !S.mapFiltersOpen; $('#mbar')?.querySelector('.fbtn')?.setAttribute('aria-expanded', String(S.mapFiltersOpen)); return; }
  if (d.mapmode) { S.mapFiltersOpen = false; S.mapMode = d.mapmode; $('#mapCards').dataset.mode = ''; S.mapFitKey = null; paintTabs(); return renderMap(); }
  if (d.gotrips) { S.mapMode = 'trips'; $('#mapCards').dataset.mode = ''; return setViewNow('map'); }
  if (d.tsel != null) { const out = $('#tr-out'), c = out?.children[Number(d.tsel)]; if (c) out.scrollTo({ left: c.offsetLeft - out.offsetLeft - 16, behavior: 'smooth' }); return; }
  if (d.tlen) { S.tv.len = d.tlen; return renderMap(); }
  if (d.tway) { S.tv.way = d.tway; return renderMap(); }
  if (d.tkind) { S.tv.kinds.has(d.tkind) ? S.tv.kinds.delete(d.tkind) : S.tv.kinds.add(d.tkind); return renderMap(); }
  if (d.topen != null) return openAutoTrip(S.tv.results[Number(d.topen)]);
  if (d.plangroup) { const ids = d.plangroup.split('|'); return openPlan(ids[0], S.day, new Set(ids.slice(1))); }
  if (d.mapsel) return selectOnMap(d.mapsel, true);
  if (d.share) { const p = findPlace(d.share); return share(p.name, `${p.name}: ${CAT_NAME[p.primary]}, about ${fmtMins(p.driveMins)} away. Found with Radius.`, placeLink(p)); }
  if (d.yearshare) return share('My year with Radius', d.yearshare + ' Found with Radius.', 'https://pyhrishi.github.io/radius/');
  if (d.cal) {
    const p = findPlace(d.cal); if (!p) return;
    const L = S.lastIntel, pl = L?.id === p.id ? L.it.plan : null, date = S.placeDay || S.day;
    let start = new Date(); start.setDate(start.getDate() + ((6 - start.getDay() + 7) % 7 || 7)); start.setHours(8, 0, 0, 0);   // next Saturday, 8 am
    let hours = Math.max(2, Math.round((p.driveMins * 2 + 90) / 60)), planned = false;
    if (pl && date) { start = new Date(`${date}T00:00:00`); start.setMinutes(pl.leave); hours = Math.max(1, Math.round((pl.back - pl.leave) / 30) / 2); planned = true; }
    const blob = new Blob([icsEvent(p, start, hours, placeLink(p))], { type: 'text/calendar' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${p.name.replace(/[^\p{L}\p{N} ]/gu, '').trim() || 'Trip'}.ics`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return announce(planned ? `Calendar file ready for ${longDay(date)}, starting when you leave.` : 'Calendar file ready: it is set for next Saturday, so move it as you like.');
  }
  if (d.recent) { const r = (store.getPref('recent') || [])[Number(d.recent)]; if (r) goTo(r.lat, r.lng, r.name, r); return; }
  if (d.hit) { const h = S.hits?.[Number(d.hit)]; if (h) goTo(h.lat, h.lng, h.name, h); return; }
  if (d.pop) { const c = S.pop?.[Number(d.pop)]; if (c) goTo(c.lat, c.lng, c.name, c); return; }
  if (d.region) { S.popRegion = d.region; document.querySelectorAll('#sheet [data-region]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.region === d.region))); $('#pop-grid').innerHTML = popularHtml(d.region); return; }
  if (d.recentx) { const list = store.getPref('recent') || []; list.splice(Number(d.recentx), 1); store.setPref('recent', list); return askPlace(); }
  if (d.pin != null && d.pin !== '') { const x = (store.getPref('pins') || [])[Number(d.pin)]; if (x) goTo(x.lat, x.lng, x.name, { cc: x.cc, sub: x.sub }); return; }
  if (d.unpin != null && d.unpin !== '') { const l = store.getPref('pins') || []; l.splice(Number(d.unpin), 1); store.setPref('pins', l); return askPlace(); }
  if (d.act === 'pinhere') {
    const l = store.getPref('pins') || [], name = S.placeName || S.label.replace(/^(Near|Around) /, '');
    if (S.origin && l.length < 6) { l.push({ name, lat: S.origin.lat, lng: S.origin.lng }); store.setPref('pins', l); haptic(); announce(`Pinned ${name}`); }
    return askPlace();
  }
  if (d.act === 'voice') {
    if (!SPEECH) return;
    const r = new SPEECH(), btn = $('#qmic'); r.lang = navigator.language || 'en-US'; r.interimResults = false; r.maxAlternatives = 1;
    btn?.classList.add('on'); announce('Listening', false);
    r.onresult = ev => { const q = $('#q'); if (q) { q.value = ev.results[0][0].transcript; search(q.value); } };
    r.onend = r.onerror = () => btn?.classList.remove('on');
    try { r.start(); } catch { btn?.classList.remove('on'); }
    return;
  }
  if (d.act === 'qclear') { const q = $('#q'); q.value = ''; search(''); q.focus(); return; }
  if (d.set) {
    const [k, v] = d.set.split(':');
    if (k === 'strict') { store.setPref('strictGems', v === 'on'); t.parentElement.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === t)); return renderAll(); }
    if (k === 'unit') { S.unit = v; store.setPref('unit', v); t.parentElement.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === t)); return renderAll(); }
    const s = store.getPref('display') || {}; s[k] = v; store.setPref('display', s); applyDisplay();
    t.parentElement.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === t));
    if (k === 'theme') S.tileStyle = null;
    return renderAll();
  }
  if (d.act === 'install') { const e = installEvt; installEvt = null; closeSheet(); return e?.prompt(); }
  if (d.act === 'close') return closeSheet();
  if (d.act === 'recenter') { S.mapWide = !S.mapWide; S.refit = true; S.mapFitKey = null; return renderMap(); }
  if (d.act === 'zoomin') return S.map?.zoomIn();
  if (d.act === 'zoomout') return S.map?.zoomOut();
  if (d.act === 'newpick') { if (S.heroId) (S.heroSkip ||= new Set()).add(S.heroId); if (S.view !== 'discover') setView('discover'); else renderAll(); closeSheet(); $('#view-discover').scrollTo?.(0, 0); const h = $('#hero-name'); if (h) announce(`New top pick: ${h.textContent}`, false); return; }
  if (d.act === 'unskip') {
    for (const id of Object.keys(store.skipped())) store.toggleSkipped(id);
    closeSheet(); announce('Hidden places are back');
    return store.getArea(S.key).then(a => { if (a) { applyArea(a); renderAll(); } });
  }
  if (d.act === 'clearfilters') { clearFilters(); announce('Filters cleared', false); return renderAll(); }
  if (d.act === 'clearcol') { S.cats.clear(); S.col = null; S.shown = 30; S.mapSel = null; return renderAll(); }
  if (d.act === 'clearspot') { S.mapSpot = null; S.mapView = null; S.mapSel = null; return renderMap(); }
  if (d.act === 'maparea') { S.mapView = S.map.getBounds(); S.mapSpot = null; S.mapLayer = null; S.mapSel = null; $('#mapArea').hidden = true; return renderMap(); }
  if (d.act === 'clearrecent') { store.setPref('recent', []); document.querySelectorAll('#sheet .recent-block').forEach(x => x.remove()); return announce('Recent places cleared'); }
  if (d.act === 'hardrefresh') return hardRefresh();
  if (d.act === 'resetapp') return confirmFullReset();
  if (d.act === 'confirmreset') return resetEntireApp();
  if (d.act === 'onboardlocate') return completeOnboarding('locate');
  if (d.act === 'onboardsearch') return completeOnboarding('search');
  if (d.act === 'reload') return location.reload();
  if (d.act === 'locate') { closeSheet(); S.placeName = null; return locate(); }
  if (d.act === 'search') return askPlace();
  if (d.act === 'find') return openFind();
  if (d.act === 'settings') return openSettings();
  if (d.act === 'retry' || d.act === 'rescan') { closeSheet(); S.scanError = null; store.deleteArea(S.key).then(() => { S.places = []; build(S.origin); }); return; }
  if (d.act === 'retrysky') { S.skyState = 'idle'; return loadSky(true); }
  if (d.act === 'clear') { store.clearAreas().then(() => announce('Saved areas cleared')); }
});
document.addEventListener('change', e => { if (e.target.matches?.('[data-maxdrive]')) { S.maxMins = Number(e.target.value); S.shown = 30; renderAll(); announce(S.maxMins ? `Up to ${fmtMins(S.maxMins)} away` : 'Any drive', false); } });
document.addEventListener('change', e => { if (e.target.dataset.sort) { S.sort = e.target.value; S.shown = 30; renderAll(); } });
let noteTimer;
const invalidateTaste = () => { if (S.view === 'discover' || S.view === 'been') renderAll(); };
document.addEventListener('change', e => { if (e.target.id === 'add-photo' && e.target.files?.[0]) addFromPhoto(e.target.files[0]); });
document.addEventListener('change', async e => {
  if (e.target.id !== 'jr-file' || !e.target.files?.[0]) return;
  const id = e.target.dataset.jid;
  try { const b = await downscale(e.target.files[0]); const pv = await savePhoto(id, b); photoUrls.delete(id); saveJournal(id, { photo: true, pv }); paintJournal(id); }
  catch { announce('That photo could not be added'); }
});
let jrTimer;
document.addEventListener('input', e => { if (e.target.id === 'jr-line') { clearTimeout(jrTimer); const id = e.target.dataset.jid, v = e.target.value; jrTimer = setTimeout(() => saveJournal(id, { line: v }), 500); } });
document.addEventListener('change', e => { if (e.target.id === 'pl-date') store.setDoneDate(e.target.dataset.doneid, e.target.value); });
document.addEventListener('input', e => {
  if (e.target.id === 'pl-note') { clearTimeout(noteTimer); const id = e.target.dataset.noteid, v = e.target.value; noteTimer = setTimeout(() => store.setNote(id, v), 500); }
  if (e.target.id === 'q') search(e.target.value);
  if (e.target.id === 'fq') { clearTimeout(findTimer); const v = e.target.value; findTimer = setTimeout(() => findNow(v), S.places.length > 8000 ? 140 : 50); }
  if (e.target.id === 'add-name') { S.add.name = e.target.value; if (!S.add.kindSet) { S.add.primary = guessKind(S.add.name); paintAddKind(); } }
  if (e.target.id === 'add-note') S.add.note = e.target.value;
  if (e.target.id === 'add-paste') addFromPaste(e.target.value);
  if (e.target.id === 'exq') { S.ex.q = e.target.value; const list = filterCountries(S.ex.idx, S.ex); if (S.ex.view === 'map') { drawExploreMap(); $('#ex-count').textContent = `${list.length} shown. Zoom in to see names.`; return; } $('#ex-list').innerHTML = countryRowsHtml(list, { sort: S.ex.sort || 'az', letters: !S.ex.q }); $('#ex-count').textContent = `${list.length} shown`; }
  if (e.target.id === 'exq2') { S.ex.q2 = e.target.value; S.ex.shown = PAGE; $('#ex-places').innerHTML = cityRowsHtml(matchingRows(S.ex.data, { q: S.ex.q2 }), S.origin, S.ex.shown); }
});
// a photo that does not load is simply left out of its row
document.addEventListener('error', e => { if (e.target?.matches?.('img.xp-thumb')) e.target.remove(); }, true);
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'fq') { e.preventDefault(); clearTimeout(findTimer); findNow(e.target.value); const h = document.querySelector('#find-out [data-open]'); if (h) h.click(); else if (e.target.value.trim()) findWorld(); } });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'q') { e.preventDefault(); const hit = document.querySelector('#results .hit'), text = e.target.value.trim(); if (hit) hit.click(); else if (text.length > 1) searchAll(text); } });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeSheet();
  if (e.key === 'Tab' && !$('#sheet').hidden) { // keep focus inside the open sheet
    const f = [...$('#sheet').querySelectorAll('button, a[href], input, select')].filter(x => !x.disabled && x.offsetParent !== null);
    if (!f.length) return;
    if (e.shiftKey && (document.activeElement === f[0] || !$('#sheet').contains(document.activeElement))) { e.preventDefault(); f.at(-1).focus(); }
    else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); }
  }
});
$('#where').addEventListener('click', () => askPlace());
matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', () => { S.tileStyle = null; renderAll(); });

// Pull the Discover list down from the top to scan this area again.
{
  const v = $('#view-discover'); let y0 = null, pulled = 0, bar = null;
  v.addEventListener('touchstart', e => { y0 = v.scrollTop <= 0 && !S.building && S.origin && e.touches.length === 1 ? e.touches[0].clientY : null; pulled = 0; }, { passive: true });
  v.addEventListener('touchmove', e => {
    if (y0 == null) return;
    pulled = e.touches[0].clientY - y0;
    if (pulled < 12) { bar?.remove(); bar = null; return; }
    if (!bar) { bar = document.createElement('div'); bar.className = 'ptr'; bar.setAttribute('aria-hidden', 'true'); v.prepend(bar); }
    bar.style.height = Math.min(70, pulled / 2) + 'px'; bar.textContent = pulled > 130 ? 'Release to scan again' : 'Pull to scan again';
  }, { passive: true });
  v.addEventListener('touchend', () => {
    bar?.remove(); bar = null;
    if (y0 != null && pulled > 130 && !S.building) { haptic(); announce('Scanning again'); store.deleteArea(S.key).then(() => { S.places = []; build(S.origin); }); }
    y0 = null; pulled = 0;
  }, { passive: true });
}

// A shared link opens its place once the app is ready: the place travels in the link, so it works even if this scan never found it.
function openSharedLink() {
  const st = parseTripLink(location.hash); if (st) { history.replaceState(null, '', location.pathname); return openSharedTrip(st); }
  const sp = parsePlaceLink(location.hash); if (!sp) return;
  history.replaceState(null, '', location.pathname);
  const cand = mergeCandidates([{ src: 'wikidata', srcId: sp.wikidata || sp.name, name: sp.name, lat: sp.lat, lng: sp.lng, types: [], desc: '', wikidata: sp.wikidata || undefined, sitelinks: 0 }])[0];
  const p = prepareFar(cand, S.origin || { lat: sp.lat, lng: sp.lng }); if (sp.primary) p.primary = sp.primary;
  S.extra.set(p.id, liven(p)); openPlace(p.id);
}

// ---------- start ----------
(async () => {
  setTimeout(openSharedLink, 600);
  loadOwnPhotos();
  { const v = new URLSearchParams(location.search).get('view'); if (['discover', 'explore', 'saved', 'map', 'been', 'trips', 'yours'].includes(v)) setTimeout(() => goTab(v), 300);
    if (v === 'today') { let n = 0; const iv = setInterval(() => { if (S.places.length >= SHOW_AT || ++n > 90) { clearInterval(iv); if (S.places.length) openGoNow(); } }, 500); } }
  const last = store.getPref('last'), around = parseAround(location.search);
  if (around) {   // opened from another app at a place: show that area once, and keep your own start point for next time
    history.replaceState(null, '', location.pathname); store.setPref('onboarded', true);
    goTo(around.lat, around.lng, around.name); store.setPref('last', last || null);
  }
  else if (!store.getPref('onboarded')) { showOnboarding(); }
  else if (last?.mode === 'place') { S.mode = 'place'; S.placeName = last.label.replace(/^Around /, ''); setOrigin(last.origin, last.label); }
  else if (last?.origin) { S.mode = 'gps'; S.placeName = last.label.replace(/^Near /, ''); setOrigin(last.origin, last.label); locate({ quiet: true }); }
  else locate();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
    // a new version was installed in the background: the next open uses it; offer it now without interrupting
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !S.building) announce('Radius was updated. Close and reopen to use the new version.'); });
  }
  (window.requestIdleCallback || (f => setTimeout(f, 4000)))(() => { ensureLeaflet().catch(() => {}); countryReady(S.origin).then(more => { if (more && S.places.length) { decorate(); renderAuto(); } }); });
})();
if (location.search.includes('debug')) window.__r = { S, moveOrigin };
