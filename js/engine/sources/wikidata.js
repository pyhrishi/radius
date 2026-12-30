// Wikidata SPARQL: notable places within the search radius, with sitelink counts as a fame signal.
// A place with a Wikipedia article in 20 languages is famous; one with a single local-language article is a gem.

import { categoryOf } from '../kinds.js';

const URL = 'https://query.wikidata.org/sparql';

// instance-of classes worth a day out (checked directly, not via subclass paths, to keep the query fast)
export const CLASSES = [
  'Q34038',   // waterfall
  'Q8502',    // mountain
  'Q54050',   // hill
  'Q57821',   // fortification
  'Q23413',   // castle
  'Q1785071', // fort
  'Q842402',  // Hindu temple
  'Q44539',   // temple
  'Q16970',   // church building
  'Q32815',   // mosque
  'Q160742',  // abbey
  'Q44613',   // monastery
  'Q23397',   // lake
  'Q131681',  // reservoir
  'Q12323',   // dam
  'Q46169',   // national park
  'Q473972',  // protected area
  'Q33506',   // museum
  'Q839954',  // archaeological site
  'Q570116',  // tourist attraction
  'Q4989906', // monument
  'Q35509',   // cave
  'Q1107656', // garden
  'Q22698',   // park
  'Q2416723', // theme park
  'Q194195',  // amusement park
  'Q40080',   // beach
  'Q207326',  // summit
  'Q150784',  // canyon
  'Q39816',   // valley
  'Q177380',  // hot spring
  'Q2319498', // landmark
];

/**
 * minLinks / limit keep a query answerable in dense regions: around Paris or London the full class list holds tens of
 * thousands of churches, parks and monuments, and Wikidata gives up after 60 s. Asking for the best-known first
 * (most Wikipedia languages) always returns something; the long tail is asked for separately and may fail quietly.
 */
export function sparql(center, radiusKm, { minLinks = 0, limit = 0 } = {}) {
  return `SELECT ?item ?itemLabel ?itemDescription ?lat ?lng ?links ?cls ?image ?title WHERE {
  SERVICE wikibase:around { ?item wdt:P625 ?loc . bd:serviceParam wikibase:center "Point(${center.lng} ${center.lat})"^^geo:wktLiteral . bd:serviceParam wikibase:radius "${radiusKm}" . }
  ?item wdt:P31 ?cls . VALUES ?cls { ${CLASSES.map(c => 'wd:' + c).join(' ')} }
  ?item wikibase:sitelinks ?links .${minLinks > 0 ? ` FILTER(?links >= ${minLinks})` : ''}
  OPTIONAL { ?item wdt:P18 ?image . }
  OPTIONAL { ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?title . }
  BIND(geof:latitude(?loc) AS ?lat) BIND(geof:longitude(?loc) AS ?lng)
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul" . }
}${limit > 0 ? ` ORDER BY DESC(?links) LIMIT ${limit}` : ''}`;
}

/** Same places, but inside a lat/lng box (for building the ready-made world tiles). No descriptions, to keep it light. */
export function sparqlBox(sw, ne, { minLinks = 0 } = {}) {
  return `SELECT ?item ?itemLabel ?lat ?lng ?links ?cls ?image ?title WHERE {
  SERVICE wikibase:box { ?item wdt:P625 ?loc . bd:serviceParam wikibase:cornerSouthWest "Point(${sw.lng} ${sw.lat})"^^geo:wktLiteral . bd:serviceParam wikibase:cornerNorthEast "Point(${ne.lng} ${ne.lat})"^^geo:wktLiteral . }
  ?item wdt:P31 ?cls . VALUES ?cls { ${CLASSES.map(c => 'wd:' + c).join(' ')} }
  ?item wikibase:sitelinks ?links .${minLinks > 0 ? ` FILTER(?links >= ${minLinks})` : ''}
  OPTIONAL { ?item wdt:P18 ?image . }
  OPTIONAL { ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?title . }
  BIND(geof:latitude(?loc) AS ?lat) BIND(geof:longitude(?loc) AS ?lng)
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul" . }
}`;
}

export function toCandidates(json) {
  const byId = new Map();
  for (const b of json.results?.bindings || []) {
    const id = b.item.value.split('/').pop();
    const prev = byId.get(id);
    const cls = b.cls.value.split('/').pop();
    if (prev) { prev.types.push(`wd:${cls}`); continue; }
    const name = b.itemLabel?.value || '';
    if (!name || /^Q\d+$/.test(name)) continue;
    byId.set(id, {
      src: 'wikidata', srcId: id, name, lat: Number(b.lat.value), lng: Number(b.lng.value), types: [`wd:${cls}`],
      desc: b.itemDescription?.value || '', wikidata: id, sitelinks: Number(b.links.value), url: `https://www.wikidata.org/wiki/${id}`,
      image: b.image?.value || null, enwiki: b.title?.value || null,
    });
  }
  return [...byId.values()];
}

/**
 * Facts for known Wikidata ids: how many Wikipedia languages, a photo, the English article. OpenStreetMap places often carry the
 * id and nothing else, so without this the Taj Mahal looks like an unknown spot on a map. Asked in groups; a group that fails is left out.
 */
export function sparqlIds(ids) {
  return `SELECT ?item ?itemLabel ?itemDescription ?lat ?lng ?links ?cls ?clsLabel ?image ?title WHERE {
  VALUES ?item { ${ids.map(q => 'wd:' + q).join(' ')} }
  ?item wikibase:sitelinks ?links . ?item wdt:P31 ?cls .
  OPTIONAL { ?item wdt:P625 ?loc . BIND(geof:latitude(?loc) AS ?lat) BIND(geof:longitude(?loc) AS ?lng) }
  OPTIONAL { ?item wdt:P18 ?image . }
  OPTIONAL { ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?title . }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul" . }
}`;
}
/** Look up facts for places that carry a Wikidata id: [{ wikidata, lat, lng, name }] in, Wikidata candidates out. */
export async function lookupIds(places, opt = {}) {
  const f = opt.fetchImpl || fetch, by = new Map(), out = [];
  for (const p of places) if (/^Q\d+$/.test(p.wikidata || '') && !by.has(p.wikidata)) by.set(p.wikidata, p);
  const ids = [...by.keys()].slice(0, opt.max ?? 1200), size = opt.group ?? 150;
  for (let i = 0; i < ids.length && !opt.signal?.aborted; i += size) {
    try {
      const res = await f(URL + '?format=json&query=' + encodeURIComponent(sparqlIds(ids.slice(i, i + size))), { headers: { Accept: 'application/sparql-results+json', ...(opt.userAgent ? { 'User-Agent': opt.userAgent } : {}) } });
      if (!res.ok) { opt.onError?.(`Wikidata facts ${res.status}`); continue; }
      const json = await res.json();
      // an item without a position of its own takes the one OpenStreetMap gave it
      for (const b of json.results?.bindings || []) { const p = by.get(b.item.value.split('/').pop()); if (!b.lat && p) { b.lat = { value: String(p.lat) }; b.lng = { value: String(p.lng) }; } }
      const names = new Map();
      for (const b of json.results?.bindings || []) { const q = b.item.value.split('/').pop(); (names.get(q) || names.set(q, []).get(q)).push(b.clsLabel?.value || ''); }
      const got = toCandidates(json).map(c => { const cat = categoryOf(names.get(c.srcId) || []); return cat ? { ...c, types: [`cat:${cat}`, ...c.types] } : c; });
      out.push(...got); opt.onGroup?.(got);
    } catch (e) { opt.onError?.(String(e?.message || e)); }
  }
  return out;
}

export async function searchWikidata(origin, radiusKm, opt = {}) {
  const f = opt.fetchImpl || fetch;
  const res = await f(URL + '?format=json&query=' + encodeURIComponent(sparql(origin, radiusKm, opt)), {
    headers: { Accept: 'application/sparql-results+json', ...(opt.userAgent ? { 'User-Agent': opt.userAgent } : {}) },
  });
  if (!res.ok) { opt.onError?.(`Wikidata ${res.status}`); return []; }
  return toCandidates(await res.json());
}
