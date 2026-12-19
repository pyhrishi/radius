// Every tunable in one place. The band and categories match the Radius concept doc.

export const BAND = {
  minKmFromUser: 0,         // everything from where you stand...
  maxCrowKm: 300,           // ...out to 300 km in a straight line
  maxDriveMins: Infinity,   // no drive-time cut-off; drive time is shown, not used to filter
  skipHomeCity: false,      // the city you're in counts too
};

// Radius categories, most specific first. `q` = Google Text Search queries for the category.
export const CATEGORIES = [
  { id: 'night-sky', name: 'Night sky & science', rx: /observatory|astronom|planetarium|dark sky|stargaz|telescope/i, q: ['observatory'] },
  { id: 'wildlife', name: 'Wildlife & birds', rx: /wildlife|sanctuar|bird|safari|national park|tiger|elephant|butterfly|grassland|zoo|reserve forest|nature reserve/i, q: ['wildlife sanctuary', 'bird sanctuary', 'national park'] },
  { id: 'water', name: 'Falls, lakes & rivers', rx: /waterfall|\bfalls?\b|lake|\bdams?\b|reservoir|river|sagar|sarovar|talav|kere\b|kund\b|backwater|confluence|sangam|coracle|kayak|cascade|hot spring|spring|beach|gorge|creek/i, q: ['waterfall', 'lake', 'dam reservoir', 'river viewpoint', 'beach'] },
  { id: 'history', name: 'Forts & history', rx: /\bfort|castle|ruin|archaeolog|historic|monument|inscription|palace|museum|heritage|stepwell|cave temple|mission/i, q: ['fort', 'heritage site ruins', 'museum'] },
  { id: 'spiritual', name: 'Temples & spiritual', rx: /temple|mandir|devasthan|sansthan|place of worship|monaster|ashram|church|cathedral|mosque|masjid|dargah|basadi|jain|gurdwara|shrine|abbey|pagoda|stupa|gompa|math\b|mutt\b/i, q: ['ancient temple', 'monastery'] },
  { id: 'crafts', name: 'Crafts & culture', rx: /craft|weav|pottery|toy|artisan|gallery|art village|folk|cultural centre|handloom/i, q: ['craft village', 'artisan village'] },
  { id: 'farms', name: 'Farms, gardens & villages', rx: /farm|dairy|vineyard|winery|orchard|plantation|coffee estate|tea estate|market|village|agri|organic|garden|botanical|\bpark\b|udyan|bagh\b/i, q: ['farm stay', 'vineyard winery', 'plantation tour'] },
  { id: 'adventure', name: 'Adventure', rx: /paraglid|rappel|zip ?line|rafting|bungee|rock climbing|skydiv|camp|theme park|water park|amusement/i, q: ['adventure sports', 'camping site'] },
  { id: 'hills', name: 'Hills & treks', rx: /hill|peak|mount|trek|hike|trail|summit|ridge|cliff|rock|viewpoint|canyon|valley|cave|monolith|betta|durga|malai|konda/i, q: ['trek', 'hiking trail', 'hill viewpoint', 'cave'] },
  { id: 'drives', name: 'Drives & rides', rx: /scenic drive|ghat|pass\b|byway|road trip/i, q: ['scenic drive'] },
];

// Google queries in priority order: if the call budget runs out, the last ones are skipped.
const PRIORITY = ['waterfall', 'trek', 'hill viewpoint', 'fort', 'lake', 'ancient temple', 'wildlife sanctuary', 'national park',
  'heritage site ruins', 'dam reservoir', 'cave', 'bird sanctuary', 'museum', 'river viewpoint', 'observatory', 'beach'];
export const ALL_QUERIES = [...new Set([...PRIORITY, ...CATEGORIES.flatMap(c => c.q)])];

// Google place types that are never a day out on their own.
export const NON_OUTING_TYPES = new Set([
  'restaurant', 'cafe', 'bar', 'lodging', 'hotel', 'store', 'shopping_mall', 'gas_station', 'atm', 'bank',
  'hospital', 'pharmacy', 'school', 'university', 'local_government_office', 'real_estate_agency',
  'car_dealer', 'car_repair', 'gym', 'spa', 'night_club', 'movie_theater', 'supermarket', 'bus_station',
  'train_station', 'airport', 'parking', 'corporate_office', 'apartment_building',
]);

export const TRUST = { verified: 'verified', likely: 'likely', unconfirmed: 'unconfirmed', flagged: 'flagged' };
