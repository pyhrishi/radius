// Which well-known Wikidata items are worth a day out, judged from the English name of what they are ("mausoleum", "sea fort",
// "lattice tower"), because Wikidata has hundreds of such kinds and a fixed list of ids kept missing the Taj Mahal and the Eiffel Tower.
// Each kind maps to one of Radius's categories; the first match in this order wins, so "artificial island, palace" is a palace.

export const KINDS = ['adventure', 'night-sky', 'wildlife', 'spiritual', 'history', 'crafts', 'water', 'drives', 'farms', 'hills'];

const RULES = [
  ['adventure', /\b(theme|amusement|water) park\b|\bferris wheel\b|\bski (resort|area)\b|\bcable car\b|\baerial (tramway|lift)\b|\bfunicular\b/],
  ['night-sky', /\bobservatory\b|\bplanetarium\b/],
  ['wildlife', /\bnational park\b|\b(nature|tiger|game|biosphere|forest|marine) reserve\b|\bwildlife\b|\bsanctuary\b|\bzoo\b|\bsafari\b|\baquarium\b|\bramsar\b/],
  ['spiritual', /\b(temple|mosque|church|cathedral|basilica|shrine|monastery|abbey|stupa|pagoda|gurdwara|gurudwara|synagogue|dargah|vihara|mandir|convent|priory)\b/],
  ['history', /\b(palace|mausoleum|tomb|fort|fortress|fortification|castle|citadel|alcazar|kremlin|stepwell|cenotaph|obelisk|pyramid|megalith|dolmen|archaeological|amphitheat(er|re)|aqueduct|lighthouse|windmill|memorial|monument|statue|colossal|museum|ruins?|ghost town|triumphal arch|rock-cut|cave temple|landmark|tower|skyscraper|cultural heritage|world heritage|city (gate|wall)s?|ch[âa]teau|manor house|villa|haveli)\b|\bancient (city|egyptian|greek|roman)\b|\bhistoric (site|district|house|building|monument)\b/],
  ['crafts', /\b(opera house|art gallery|cultural (cent(er|re)|institution)|concert hall|theat(er|re)( building)?)\b/],
  ['water', /\b(waterfall|lake|lagoon|reservoir|dam|beach|bay|fjord|hot spring|geyser|island|archipelago|atoll|backwater|oasis|strait)\b/],
  ['drives', /\b(mountain pass|scenic (route|road|byway)|ghat road)\b/],
  ['farms', /\b(garden|arboretum|park|winery|vineyard|market|bazaar|market square|square|plaza|promenade)\b/],
  ['hills', /\b(mountain|mountain range|hill|hill station|hill range|volcano|cave|canyon|gorge|valley|cliff|rock formation|monolith|glacier|dune|desert|plateau|viewpoint|peak|summit|karst)\b/],
];
// Kinds that share a word with something worth visiting, but are not.
const REJECT = /\b(districts?|municipality|commune|parish|county|province|constituency|station|airport|school|university|college|hospital|company|business|industrial|retail|car|office|science|trailer|holiday|baseball|football|sports|cricket|club|team|battle|siege|event|organi[sz]ation|agency|diocese|road|street|highway|railway|metro|cooling|radio|transmission|television|water|power|control|pylon|tower block|housing|demolished|destroyed|proposed|fictional|crater|meteorite|submarine|seamount|undersea|former country|theater company|theatre company|television tower|market town|stock|supermarket|capital market)\b/;
const ALLOW = /\b(hill station|historic district|water park|waterfall|television tower|water castle|state park|former (palace|castle|fort|church|monastery|temple)|railway museum|science museum|university museum|maritime museum|car museum|automobile museum|sports museum|football museum)\b/;
// Common kinds that need to be better known before they count as an outing.
const NEEDS = [[/\b(skyscraper|tower|landmark|bridge|island|archipelago|strait|bay|square|plaza|theat(er|re)|concert hall|cultural institution|cultural cent(er|re)|villa|manor house|windmill|lighthouse|statue|memorial|dam|reservoir|valley|desert|mountain range)\b/, 8]];

// Whole countries and peoples can also be filed as an island or an ancient place. One of these and the item is out, whatever else it is.
const VETO = /^((sovereign|island|archipelagic|historical|former|constituent) (state|country)|country|dependent territory|disputed territory|(ancient )?civili[sz]ation|archaeological culture)$/i;
// Big stretches of land and water are not somewhere to go: a pin in the middle of the Deccan Plateau or the Bay of Bengal helps nobody.
// Islands, valleys, bays and the like are dropped above a size (km²); ranges, plateaus and deserts also when their size is not known.
const SIZES = [[/\b(mountain range|hill range|mountain system|plateau|desert|strait)\b/, 500, true], [/\b(island|archipelago|atoll|valley|island group)\b/, 550, false], [/\b(bay|lagoon)\b/, 2000, false]];
const tooWide = (l, km2) => { const s = SIZES.find(([rx]) => rx.test(l)); return !!s && (km2 == null ? s[2] : km2 > s[1]); };
// Closed to visitors by law, or dangerous to approach.
const CLOSED = /^(north sentinel island|abdul kalam island|anjidiv island|ilha da queimada grande|surtsey|diego garcia|heard island)$/i;

/** { kind, min } for one class name, or null. `min` is how many Wikipedia languages an item of this kind needs. */
export function kindOf(label) {
  const l = String(label || '').toLowerCase();
  if (REJECT.test(l) && !ALLOW.test(l)) return null;
  const hit = RULES.find(([, rx]) => rx.test(l));
  return hit ? { kind: hit[0], min: NEEDS.find(([rx]) => rx.test(l))?.[1] || 3 } : null;
}

// Hill stations are often filed as plain settlements ("Nandi Hills: human settlement"), so their name decides.
const SETTLED = /^(human settlement|hill station|locality)$/i;
const SIGHT_NAME = /\b(hills|ghats?|falls|caves|valley|beach|fort)$/i;

/** The category for an item from all its class names (and its size in km², when known), or null when it is not somewhere to go. */
export function pickKind(labels, links, name = '', km2 = null) {
  if (CLOSED.test(name) || labels.some(l => VETO.test(l))) return null;
  const hits = labels.filter(l => !tooWide(l.toLowerCase(), km2)).map(kindOf).filter(k => k && links >= k.min);
  if (hits.length) return KINDS.find(k => hits.some(h => h.kind === k));
  if (links >= 5 && labels.some(l => SETTLED.test(l)) && SIGHT_NAME.test(name)) return /falls|beach/i.test(name) ? 'water' : /fort/i.test(name) ? 'history' : 'hills';
  return null;
}

/** The category for a place from its class names alone, however well known it is. For places found some other way that only lack facts. */
export function categoryOf(labels) {
  const hits = labels.map(kindOf).filter(Boolean);
  return KINDS.find(k => hits.some(h => h.kind === k)) || null;
}

/** One loose pattern for the query itself, so Wikidata only sends class names that could match. */
export const PREFILTER = 'palace|mausoleum|tomb|fort|castle|citadel|kremlin|alcazar|stepwell|cenotaph|obelisk|pyramid|megalith|dolmen|archaeolog|ancient|historic|amphitheat|aqueduct|lighthouse|windmill|memorial|monument|statue|colossal|museum|gallery|ruin|ghost town|arch|rock-cut|cave|landmark|tower|skyscraper|heritage|city gate|city wall|teau|villa|haveli|manor|observatory|planetarium|theme park|amusement|water park|wheel|ski |cable car|aerial|funicular|park|reserve|wildlife|sanctuary|zoo|safari|aquarium|ramsar|temple|mosque|church|cathedral|basilica|shrine|monastery|abbey|stupa|pagoda|gurdwara|gurudwara|synagogue|dargah|vihara|mandir|convent|priory|opera|cultural|concert|theat|waterfall|lake|lagoon|reservoir|dam|beach|bay|fjord|spring|geyser|island|archipelago|atoll|backwater|oasis|strait|mountain|scenic|ghat|garden|arboretum|winery|vineyard|market|bazaar|square|plaza|promenade|hill|volcano|canyon|gorge|valley|cliff|rock|monolith|glacier|dune|desert|plateau|viewpoint|peak|summit|karst|human settlement|locality|sovereign state|country|civili';

/** Well-known items of any kind inside a box, with the names of what they are. */
export function sparqlFamous(sw, ne, { minLinks = 3 } = {}) {
  // Written in the order Wikidata should work: the box first, then only the well-known, then their kinds and names. Left to plan
  // the query itself it starts from the names and gives up after 60 s, on any busy box; its label service is as slow, so names are read directly.
  const order = 'hint:Query hint:optimizer "None" .';
  return `SELECT ?item ?itemLabel ?lat ?lng ?links ?cls ?clsLabel ?image ?title ?area WITH {
  SELECT ?item ?loc ?links WHERE { ${order}
    SERVICE wikibase:box { ?item wdt:P625 ?loc . bd:serviceParam wikibase:cornerSouthWest "Point(${sw.lng} ${sw.lat})"^^geo:wktLiteral . bd:serviceParam wikibase:cornerNorthEast "Point(${ne.lng} ${ne.lat})"^^geo:wktLiteral . }
    ?item wikibase:sitelinks ?links . FILTER(?links >= ${minLinks})
  }
} AS %known WHERE { ${order}
  INCLUDE %known .
  ?item wdt:P31 ?cls . ?cls rdfs:label ?clsLabel . FILTER(LANG(?clsLabel) = "en") FILTER(REGEX(LCASE(STR(?clsLabel)), "${PREFILTER}"))
  OPTIONAL { ?item rdfs:label ?en . FILTER(LANG(?en) = "en") }
  OPTIONAL { ?item rdfs:label ?mul . FILTER(LANG(?mul) = "mul") }
  OPTIONAL { ?item wdt:P18 ?image . }
  OPTIONAL { ?item p:P2046/psn:P2046/wikibase:quantityAmount ?area . }
  OPTIONAL { ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?title . }
  BIND(COALESCE(?en, ?mul) AS ?itemLabel) BIND(geof:latitude(?loc) AS ?lat) BIND(geof:longitude(?loc) AS ?lng)
}`;
}

/** Query answer to places: [{ wikidata, name, lat, lng, sitelinks, kind, image, enwiki, classes }]. */
export function toFamous(json) {
  const by = new Map();
  for (const b of json.results?.bindings || []) {
    const id = b.item.value.split('/').pop(), cur = by.get(id), label = b.clsLabel?.value || '', cls = b.cls?.value.split('/').pop(), km2 = b.area ? Number(b.area.value) / 1e6 : null;
    if (cur) { if (km2 != null) cur.km2 = Math.max(cur.km2 ?? 0, km2); if (!cur.labels.includes(label)) cur.labels.push(label); if (!cur.classes.includes(cls)) cur.classes.push(cls); continue; }
    const name = b.itemLabel?.value || ''; if (!name || /^Q\d+$/.test(name)) continue;
    by.set(id, { wikidata: id, name, lat: Number(b.lat.value), lng: Number(b.lng.value), sitelinks: Number(b.links.value), labels: [label], classes: [cls], km2, image: b.image?.value || null, enwiki: b.title?.value || null });
  }
  return [...by.values()].map(p => ({ ...p, kind: pickKind(p.labels, p.sitelinks, p.name, p.km2) })).filter(p => p.kind);
}
