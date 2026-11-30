const params = new URLSearchParams(location.search);
const lat = Number(params.get('lat')), lng = Number(params.get('lng'));
const name = (params.get('name') || 'Selected destination').slice(0, 100);
const elevation = Number(params.get('ele'));
const valid = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
const $ = id => document.getElementById(id);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const setStatus = message => { $('map-status').textContent = message; $('map-status').hidden = !message; };
$('place-name').textContent = name;
$('place-meta').textContent = Number.isFinite(elevation) && elevation > -500 ? `Elevation ${Math.round(elevation).toLocaleString()} m · satellite imagery + 3D relief` : 'Satellite imagery · real elevation';
$('coordinates').textContent = valid ? `${lat.toFixed(5)}°, ${lng.toFixed(5)}°` : 'Coordinates unavailable';
$('back').addEventListener('click', event => {
  if (history.length > 1) { event.preventDefault(); history.back(); }
});
if (valid) {
  const altitude = Number.isFinite(elevation) && elevation > 0 ? elevation : 0;
  $('earth-link').href = `https://earth.google.com/web/@${lat},${lng},${Math.max(1800, altitude + 1400)}a,35y,60h,0t,0r`;
} else {
  $('earth-link').href = `https://earth.google.com/web/search/${encodeURIComponent(name)}`;
}
if (!valid) {
  setStatus('This place has no valid coordinates. Return to Radius and choose another place.');
  $('flight-state').textContent = 'Location unavailable';
  throw new Error('Invalid flyover coordinates');
}
if (!window.maplibregl) {
  setStatus('The 3D map library did not load. Check your connection and reopen the flyover.');
  throw new Error('MapLibre unavailable');
}

const terrainUrl = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
const imageryUrl = 'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const map = new maplibregl.Map({
  container: 'map',
  center: [lng, lat],
  zoom: 4.2,
  pitch: 12,
  bearing: -25,
  maxPitch: 82,
  minZoom: 2,
  maxZoom: 17,
  attributionControl: true,
  cooperativeGestures: true,
  style: {
    version: 8,
    sources: {
      imagery: { type: 'raster', tiles: [imageryUrl], tileSize: 256, maxzoom: 19,
        attribution: 'Imagery © Esri, Vantor, Earthstar Geographics and the GIS User Community' },
      terrain: { type: 'raster-dem', tiles: [terrainUrl], tileSize: 256, maxzoom: 15, encoding: 'terrarium',
        attribution: 'Elevation © AWS Open Data / Mapzen' }
    },
    layers: [
      { id: 'satellite', type: 'raster', source: 'imagery', paint: { 'raster-fade-duration': 250 } },
      { id: 'terrain-shade', type: 'hillshade', source: 'terrain',
        paint: { 'hillshade-exaggeration': 0.35, 'hillshade-shadow-color': '#26342e', 'hillshade-highlight-color': '#f4e9d2', 'hillshade-illumination-direction': 315 } }
    ]
  }
});
map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
map.addControl(new maplibregl.ScaleControl({ maxWidth: 110, unit: 'metric' }), 'bottom-left');

let orbiting = false, raf = 0, lastFrame = 0, bearing = -25, exaggeration = 1.35, flightStarted = false;
const markerEl = document.createElement('div');
markerEl.className = 'place-pin';
const dot = document.createElement('i');
const label = document.createElement('b');
label.textContent = name;
markerEl.append(dot, label);
const marker = new maplibregl.Marker({ element: markerEl, anchor: 'bottom' }).setLngLat([lng, lat]);

function stopOrbit() {
  orbiting = false;
  cancelAnimationFrame(raf);
  $('play').textContent = 'Resume orbit';
  $('flight-state').textContent = 'Explore the terrain';
}
function orbitFrame(timestamp) {
  if (!orbiting) return;
  if (!lastFrame || timestamp - lastFrame >= 33) {
    const seconds = lastFrame ? Math.min((timestamp - lastFrame) / 1000, 0.08) : 0;
    bearing = (bearing + seconds * 4.2) % 360;
    map.jumpTo({ bearing });
    lastFrame = timestamp;
  }
  raf = requestAnimationFrame(orbitFrame);
}
function startOrbit() {
  if (reducedMotion) { $('flight-state').textContent = 'Motion is reduced by your device setting'; return; }
  orbiting = true;
  lastFrame = 0;
  $('play').textContent = 'Pause orbit';
  $('flight-state').textContent = 'Orbiting the landscape · drag to look around';
  raf = requestAnimationFrame(orbitFrame);
}
function flyIn() {
  stopOrbit();
  $('play').disabled = true;
  $('flight-state').textContent = 'Flying in to ' + name;
  const target = { center: [lng, lat], zoom: 13.2, pitch: 68, bearing: 28, duration: reducedMotion ? 0 : 7200, curve: 1.45, speed: 0.62, essential: !reducedMotion };
  if (reducedMotion) map.jumpTo(target);
  else map.flyTo(target);
  bearing = 28;
  if (!reducedMotion) {
    map.once('moveend', () => {
      if (flightStarted) { $('play').disabled = false; startOrbit(); }
    });
  } else {
    $('play').textContent = 'Motion reduced';
  }
}
map.on('error', event => {
  if (event?.error) console.warn('3D flyover tile or map error:', event.error);
});
map.on('load', () => {
  map.setTerrain({ source: 'terrain', exaggeration });
  marker.addTo(map);
  $('play').disabled = true;
  $('replay').disabled = false;
  $('relief').disabled = false;
  $('north').disabled = false;
  $('relief').textContent = `Relief ${exaggeration.toFixed(2)}×`;
  setStatus('');
  flightStarted = true;
  if (reducedMotion) {
    map.jumpTo({ center: [lng, lat], zoom: 13.2, pitch: 68, bearing: 28 });
    $('flight-state').textContent = 'Ready · motion reduced by device setting';
    $('play').textContent = 'Motion reduced';
  } else {
    flyIn();
  }
});
$('play').addEventListener('click', () => orbiting ? stopOrbit() : startOrbit());
$('replay').addEventListener('click', () => { flightStarted = true; flyIn(); });
$('relief').addEventListener('click', () => {
  exaggeration = exaggeration >= 1.8 ? 1.15 : Number((exaggeration + 0.25).toFixed(2));
  map.setTerrain({ source: 'terrain', exaggeration });
  $('relief').textContent = `Relief ${exaggeration.toFixed(2)}×`;
});
$('north').addEventListener('click', () => {
  stopOrbit();
  map.easeTo({ bearing: 0, pitch: 68, duration: reducedMotion ? 0 : 700 });
  bearing = 0;
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopOrbit();
});
window.addEventListener('pagehide', () => {
  stopOrbit();
  map.remove();
});
