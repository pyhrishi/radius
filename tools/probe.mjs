const UA = 'RadiusTiles/1.0 (https://github.com/pyhrishi/radius; reading opening hours formats)';
const HOSTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const AREAS = { agra: '27.16,78.03,27.19,78.05', south: '10.5,73.0,20.5,81.0', north: '24.5,72.5,30.8,81.0', paris: '47.9,1.0,49.8,4.0', london: '50.7,-1.8,52.4,1.2' };
for (const [name, bb] of Object.entries(AREAS)) {
  const q = `[out:json][timeout:120][bbox:${bb}];(nwr["opening_hours"]["tourism"~"^(attraction|museum|viewpoint|zoo|theme_park|gallery|aquarium|artwork)$"];nwr["opening_hours"]["historic"];nwr["opening_hours"]["leisure"~"^(park|garden|nature_reserve|water_park)$"];nwr["opening_hours"]["amenity"~"^(place_of_worship|planetarium|arts_centre)$"];nwr["opening_hours"]["boundary"~"^(national_park|protected_area)$"];);out tags;`;
  let done = false;
  for (const h of HOSTS) { if (done) break; try {
    const r = await fetch(h, { method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q) });
    if (!r.ok) { console.log('HH', name, h, r.status); continue; }
    const els = (await r.json()).elements, m = new Map(); for (const e of els) { const k = e.tags.opening_hours; m.set(k, (m.get(k) || 0) + 1); }
    console.log('HN', name, els.length, m.size); for (const [k, n] of [...m].sort((a, b) => b[1] - a[1]).slice(0, 1500)) console.log('HV ' + JSON.stringify([name, n, k]));
    if (name === 'agra') for (const e of els) console.log('HA ' + JSON.stringify([e.tags['name:en'] || e.tags.name, e.tags.opening_hours]));
    done = true;
  } catch (e) { console.log('HH', name, h, e.message); } await new Promise(r => setTimeout(r, 4000)); }
}
