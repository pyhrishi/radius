// Category, gem score and source corroboration for merged places. Pure functions: no network.

import { CATEGORIES, TRUST } from './config.js';

/** Category from name, types, description and the Google query that found it. */
export function categorise(place) {
  const own = String(place.name || '').toLowerCase();
  const all = [place.name, place.desc, ...(place.types || []), ...(place.queries || []), ...(place.aliases || [])].join(' ').toLowerCase()
    .replace(/_/g, ' ').replace(/wd:q34038/g, 'waterfall').replace(/wd:q(8502|54050|207326)/g, 'hill')
    .replace(/wd:q(57821|23413|1785071)/g, 'fort').replace(/wd:q(842402|44539|16970|32815|160742|44613)/g, 'temple')
    .replace(/wd:q(23397|131681|12323)/g, 'lake').replace(/wd:q(46169|473972)/g, 'national park')
    .replace(/wd:q(33506)/g, 'museum').replace(/wd:q(839954|4989906)/g, 'archaeological monument').replace(/wd:q35509/g, 'cave');
  const cats = CATEGORIES.filter(c => c.rx.test(all)).map(c => c.id);
  const primary = CATEGORIES.find(c => c.rx.test(own))?.id || cats[0] || 'hills';
  return { primary, cats: [...new Set([primary, ...cats])] };
}

// Share of places strictly below v. Ties count as below-nothing.
const percentile = (sorted, v) => {
  if (!sorted.length || !v) return 0;
  let lo = 0, hi = sorted.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] < v) lo = m + 1; else hi = m; }
  return lo / sorted.length;
}

/**
 * Relative visibility score for this area, not a measure of destination quality or safety.
 * Fame uses available review counts and Wikipedia sitelinks. Gem is a heuristic only.
 */
export function gemScores(places) {
  const rated = places.filter(p => Number.isFinite(p.rating) && p.reviews > 0);
  const C = rated.length ? rated.reduce((s, p) => s + p.rating * p.reviews, 0) / rated.reduce((s, p) => s + p.reviews, 0) : 4.2;
  const m = 25;
  const revs = places.map(p => p.reviews || 0).sort((a, b) => a - b);
  const links = places.map(p => p.sitelinks || 0).sort((a, b) => a - b);
  for (const p of places) {
    const reviews = Number.isFinite(p.reviews) && p.reviews > 0 ? p.reviews : 0;
    const rating = Number.isFinite(p.rating) ? p.rating : null;
    const bayes = rating != null ? (rating * reviews + C * m) / (reviews + m) : C;
    const quality = Math.max(0, Math.min(1, (bayes - 3.5) / 1.3));
    const fame = Math.max(percentile(revs, reviews), percentile(links, p.sitelinks || 0));
    p.fame = Math.round(fame * 100) / 100;
    p.gem = Math.round(quality * (1 - fame) * 100) / 100;
    p.gemLabel = fame >= 0.9 ? 'classic' : fame >= 0.6 ? 'known' : p.gem >= 0.35 ? 'hidden' : 'lesser-known';
  }
  return places;
}

const SRC = { google: 'Google Places', osm: 'OpenStreetMap', wikidata: 'Wikidata', user: 'a user-submitted record' };
const names = a => a.map(x => SRC[x] || x).join(' and ');

const INDEPENDENT_SOURCES = new Set(['google', 'osm', 'wikidata']);

/**
 * Source agreement is not human or official verification.
 * User-submitted records are deliberately excluded from independent corroboration.
 */
export function trust(place) {
  const sources = [...new Set(Array.isArray(place.sources) ? place.sources.filter(Boolean) : [])];
  if (place.status === 'CLOSED_PERMANENTLY') return { trust: TRUST.flagged, why: 'Google Places lists it as permanently closed' };
  if (place.status === 'CLOSED_TEMPORARILY') return { trust: TRUST.flagged, why: 'Google Places lists it as temporarily closed' };

  const evidence = sources.filter(s => INDEPENDENT_SOURCES.has(s));
  if (evidence.length >= 2) {
    const status = sources.includes('google') && place.status === 'OPERATIONAL'
      ? '; Google Places lists it as operational, but this is not a manual check'
      : '; source agreement is not a manual or official verification';
    return { trust: TRUST.corroborated, why: `Found in ${names(evidence)}${status}` };
  }
  if (evidence.includes('google') && place.reviews >= 20) {
    return { trust: TRUST.likely, why: `Google Places listing has ${place.reviews} reviews; it is still a single source` };
  }
  if (evidence.includes('wikidata') && place.sitelinks >= 3) {
    return { trust: TRUST.likely, why: `Wikidata has articles in ${place.sitelinks} languages; it is still a single source` };
  }
  if (evidence.length) return { trust: TRUST.unconfirmed, why: `Only in ${names(evidence)} so far; check before you go` };
  if (sources.includes('user')) return { trust: TRUST.unconfirmed, why: 'Only user-submitted information is available; check before you go' };
  return { trust: TRUST.unconfirmed, why: sources.length ? `No independent source evidence is available (${names(sources)}); check before you go` : 'No source information is available; check before you go' };
}
