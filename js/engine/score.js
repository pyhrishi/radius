// Category, gem score and trust for merged places. Pure functions: no network.

import { CATEGORIES, TRUST } from './config.js';

// Kinds whose place names rarely say what they are.
const KIND_CAT = [[/^wd:Q2319498$/, 'history'], [/^wd:Q40080$/, 'water'], [/^wd:Q1107656$/, 'farms'], [/^(historic=|tourism=museum)/, 'history']];

/** Category from name, types, description and the Google query that found it. */
export function categorise(place) {
  const own = place.name.toLowerCase();
  const all = [place.name, place.desc, ...(place.types || []), ...(place.queries || []), ...(place.aliases || [])].join(' ').toLowerCase()
    .replace(/_/g, ' ').replace(/wd:q34038/g, 'waterfall').replace(/wd:q(8502|54050|207326)/g, 'hill')
    .replace(/wd:q(57821|23413|1785071)/g, 'fort').replace(/wd:q(842402|44539|16970|32815|160742|44613)/g, 'temple')
    .replace(/wd:q(23397|131681|12323)/g, 'lake').replace(/wd:q(46169|473972)/g, 'national park')
    .replace(/wd:q(33506)/g, 'museum').replace(/wd:q(839954|4989906)/g, 'archaeological monument').replace(/wd:q35509/g, 'cave').replace(/wd:q22698/g, 'park').replace(/wd:q(2416723|194195)/g, 'theme park');
  const cats = CATEGORIES.filter(c => c.rx.test(all)).map(c => c.id);
  // theme parks are often caught by 'village' or 'market' in a resort name or description, so they are recognised first
  const park = /theme park|amusement park|water park/.test(all) || /disneyland|legoland|europa-park|parc ast[ée]rix|six flags|universal studios|futuroscope|puy du fou|walibi|phantasialand|efteling/.test(own);
  // well-known places come with a category worked out from what they are, for names that say nothing ("Taj Mahal", "Hawa Mahal")
  const given = (place.types || []).find(t => t.startsWith('cat:'))?.slice(4) || KIND_CAT.find(([rx]) => (place.types || []).some(t => rx.test(t)))?.[1];
  const primary = (park && !/zoo|safari|museum/.test(own) ? 'adventure' : null) || CATEGORIES.find(c => c.rx.test(own))?.id || (CATEGORIES.some(c => c.id === given) ? given : null) || cats[0] || 'hills';
  return { primary, cats: [...new Set([primary, ...cats])] };
}

// Share of places strictly below v. Ties count as below-nothing, so the many places with 0 reviews or
// 0 Wikipedia articles get fame 0 instead of sharing a high percentile.
const percentile = (sorted, v) => {
  if (!sorted.length || !v) return 0;
  let lo = 0, hi = sorted.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] < v) lo = m + 1; else hi = m; }
  return lo / sorted.length;
};

/**
 * Gem score 0-1: loved but rarely mentioned, judged against the other places in THIS area,
 * so it means the same thing in rural Karnataka and near Los Angeles.
 *   quality = Bayesian average rating (pulls low-review ratings towards the area mean)
 *   fame    = max(percentile of review count, percentile of Wikipedia sitelinks)
 *   gem     = quality_norm x (1 - fame)
 */
export function gemScores(places) {
  const rated = places.filter(p => p.rating != null && p.reviews > 0);
  const C = rated.length ? rated.reduce((s, p) => s + p.rating * p.reviews, 0) / rated.reduce((s, p) => s + p.reviews, 0) : 4.2;
  const m = 25;
  const revs = places.map(p => p.reviews || 0).sort((a, b) => a - b);
  const links = places.map(p => p.sitelinks || 0).sort((a, b) => a - b);
  for (const p of places) {
    const bayes = p.rating != null ? (p.rating * p.reviews + C * m) / (p.reviews + m) : C;
    const quality = Math.max(0, Math.min(1, (bayes - 3.5) / 1.3));    // 3.5 -> 0, 4.8 -> 1
    const fame = Math.max(percentile(revs, p.reviews || 0), percentile(links, p.sitelinks || 0));
    p.fame = Math.round(fame * 100) / 100;
    p.gem = Math.round(quality * (1 - fame) * 100) / 100;
    p.gemLabel = fame >= 0.9 ? 'classic' : fame >= 0.6 ? 'known' : p.gem >= 0.35 ? 'hidden' : 'lesser-known';
  }
  return places;
}

const SRC = { google: 'Google Places', osm: 'OpenStreetMap', wikidata: 'Wikidata', user: 'a user share' };
const names = a => a.map(x => SRC[x] || x).join(' and ');

/** Trust from agreement between independent sources (nobody hand-checks the world). */
export function trust(place) {
  if (place.status === 'CLOSED_PERMANENTLY') return { trust: TRUST.flagged, why: 'Google lists it as permanently closed' };
  if (place.status === 'CLOSED_TEMPORARILY') return { trust: TRUST.flagged, why: 'Google lists it as temporarily closed' };
  const indep = place.sources.filter(s => s !== 'google');
  const gOpen = place.sources.includes('google') && place.status === 'OPERATIONAL';
  if (gOpen && indep.length >= 1) return { trust: TRUST.verified, why: `Open on Google Places and also in ${names(indep)}` };
  if (place.sources.length >= 2) return { trust: TRUST.likely, why: `Found in ${names(place.sources)}` };
  if (place.sources[0] === 'user') return { trust: TRUST.likely, why: 'You added this place' };
  if (gOpen && place.reviews >= 20) return { trust: TRUST.likely, why: `Open on Google Places with ${place.reviews} reviews` };
  if (place.sitelinks >= 3) return { trust: TRUST.likely, why: `Wikipedia articles in ${place.sitelinks} languages` };
  if (place.sources[0] === 'osm' && place.wikidata) return { trust: TRUST.likely, why: 'On OpenStreetMap, which links it to a Wikidata record' };
  return { trust: TRUST.unconfirmed, why: `Only in ${names(place.sources)} so far: check before you go` };
}
