const UA = 'RadiusTiles/1.0 (https://github.com/pyhrishi/radius; reading opening hours formats)';
const HOSTS = ['https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass-api.de/api/interpreter'];
const wait = ms => new Promise(r => setTimeout(r, ms));
// OpenStreetMap's own statistics: the most used values of the tag, and the ones with the words that matter here
for (const [w, pages] of [['', 3], ['sunrise', 2], ['sunset', 1], ['dusk', 1], ['Jun', 2], ['Oct', 1], ['PH', 1], ['[', 1], ['"', 1], ['am', 1], ['to', 1]]) for (let p = 1; p <= pages; p++) { try {
  const r = await fetch(`https://taginfo.openstreetmap.org/api/4/key/values?key=opening_hours&page=${p}&rp=600&sortname=count&sortorder=desc&query=${encodeURIComponent(w)}`, { headers: { 'User-Agent': UA } });
  if (!r.ok) { console.log('HH taginfo', w, r.status); continue; }
  const d = (await r.json()).data; console.log('HN tag:' + (w || 'all'), d.length); for (const x of d) console.log('HV ' + JSON.stringify(['tag:' + (w || 'all'), x.count, x.value])); await wait(1200);
} catch (e) { console.log('HH taginfo', w, e.message); } }
const AREAS = { blr: '12.7,77.3,13.3,77.9', pune: '18.3,73.6,18.8,74.1', mumbai: '18.85,72.75,19.3,73.0', delhi: '28.4,76.9,28.9,77.4', jaipur: '26.7,75.6,27.1,76.0', mysore: '12.2,76.5,12.5,76.8', paris: '48.75,2.2,48.95,2.5', london: '51.4,-0.3,51.6,0.05' };
for (const [name, bb] of Object.entries(AREAS)) {
  const q = `[out:json][timeout:60][bbox:${bb}];(nwr["opening_hours"]["tourism"~"^(attraction|museum|viewpoint|zoo|theme_park|gallery|aquarium)$"];nwr["opening_hours"]["historic"];nwr["opening_hours"]["leisure"~"^(park|garden|nature_reserve|water_park)$"];nwr["opening_hours"]["amenity"="place_of_worship"];);out tags;`;
  let done = false;
  for (let k = 0; k < 6 && !done; k++) { const h = HOSTS[k % 3]; try {
    const r = await fetch(h, { method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q) });
    if (r.ok) { const j = await r.json(), els = j.elements; if (els.length) { const m = new Map(); for (const e of els) { const v = e.tags.opening_hours; m.set(v, (m.get(v) || 0) + 1); } console.log('HN', name, els.length, m.size); for (const [v, n] of m) console.log('HV ' + JSON.stringify([name, n, v])); done = true; break; } console.log('HH', name, h, 'empty', j.remark || ''); } else console.log('HH', name, h, r.status);
  } catch (e) { console.log('HH', name, h, e.message); } await wait(8000); }
}
