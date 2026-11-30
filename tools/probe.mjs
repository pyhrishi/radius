// Diagnostic: what Wikidata and OpenStreetMap hold near a point. Usage: node tools/probe.mjs <lat> <lng> [km] [nameRegex]
const [lat, lng, km = '8', rx = ''] = process.argv.slice(2);
const UA = 'RadiusApp/1.0 (https://github.com/pyhrishi/radius)';
const q = `SELECT ?i ?l (GROUP_CONCAT(DISTINCT ?cl; separator=", ") AS ?cls) ?links WHERE {
  SERVICE wikibase:around { ?i wdt:P625 ?x. bd:serviceParam wikibase:center "Point(${lng} ${lat})"^^geo:wktLiteral; wikibase:radius "${km}" }
  ?i wikibase:sitelinks ?links. OPTIONAL { ?i rdfs:label ?l FILTER(lang(?l)="en") }
  OPTIONAL { ?i wdt:P31 ?c. ?c rdfs:label ?cl FILTER(lang(?cl)="en") }
} GROUP BY ?i ?l ?links ORDER BY DESC(?links) LIMIT 150`;
const wd = await fetch('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q), { headers: { 'User-Agent': UA, Accept: 'application/sparql-results+json' } }).then(r => r.json());
console.log(`== Wikidata within ${km} km ==`);
for (const b of wd.results.bindings) console.log(b.i.value.split('/').pop(), '|', b.l?.value, '|', b.cls?.value, '| links', b.links.value);
const d = Number(km) / 111, box = `${lat - d},${lng - d},${+lat + d},${+lng + d}`;
const oq = `[out:json][timeout:90][bbox:${box}];(nwr["amenity"="place_of_worship"]["name"];nwr["leisure"]["name"];nwr["tourism"]["name"];nwr["natural"="water"]["name"];nwr["historic"]["name"];);out center tags;`;
let os;
for (const url of ['https://overpass.kumi.systems/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter']) {
  try { os = await fetch(url, { method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(oq) }).then(r => r.json()); break; }
  catch (e) { console.log('overpass failed at', url, e.message); }
}
console.log(`== OSM within ${km} km: ${os.elements.length} named features ==`);
const re = rx ? new RegExp(rx, 'i') : null;
for (const e of os.elements) {
  const t = e.tags, keep = ['amenity', 'leisure', 'tourism', 'natural', 'historic', 'religion', 'wikidata', 'wikipedia', 'building', 'heritage'].filter(k => t[k]).map(k => `${k}=${t[k]}`).join(' ');
  if (!re || re.test(t.name) || re.test(t['name:en'] || '')) console.log(e.type, e.id, '|', t.name, '|', t['name:en'] || '', '|', keep);
}
