// More photos, free and keyless:
//  1. Wikipedia lead images for places with an English article, 50 titles per request.
//  2. Wikimedia Commons photos taken within 1.5 km of places with no article, fetched only for cards on screen.
//     A Commons photo is used only if its file name shares a word with the place's name, to avoid random snaps.
// Results are cached on the phone so each place is looked up once.

import { tokens } from './engine/merge.js';
import { fetchWithRetry } from './engine/provider.js';

const KEY = 'radius:photos';
let cache;
try { cache = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { cache = {}; }
let saveTimer;
const save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { cache = {}; } }, 800); };

export const cachedPhoto = id => cache[id] || null;   // url, or '' for "looked, none"

/** Wikipedia lead images for every place that has an English article and no photo yet. */
export async function wikipediaImages(places, fetchT) {
  const need = places.filter(p => !p.image && p.enwiki && cache[p.id] === undefined);
  const byTitle = new Map(need.map(p => [p.enwiki, p]));
  const titles = [...byTitle.keys()];
  for (let i = 0; i < titles.length; i += 50) {
    const part = titles.slice(i, i + 50);
    try {
      const url = 'https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&prop=pageimages&piprop=thumbnail&pithumbsize=900&redirects=1&titles=' + encodeURIComponent(part.join('|'));
      const response = await fetchWithRetry(url, {}, { fetchImpl: (u, init) => fetchT(u, init, 20000), timeoutMs: 22000, maxAttempts: 2 });
      if (!response.ok) throw new Error(`Wikipedia images ${response.status}`);
      const j = await response.json();
      const redirect = new Map([...(j.query?.normalized || []), ...(j.query?.redirects || [])].map(r => [r.to, r.from]));
      for (const pg of Object.values(j.query?.pages || {})) {
        let t = pg.title; while (redirect.has(t) && !byTitle.has(t)) t = redirect.get(t);
        const p = byTitle.get(t); if (!p) continue;
        cache[p.id] = pg.thumbnail?.source || '';
      }
      for (const t of part) { const p = byTitle.get(t); if (cache[p.id] === undefined) cache[p.id] = ''; }
      save();
    } catch { /* try again next time */ }
  }
}

const queue = [];
let running = 0;
/** Ask Commons for a photo near this place; resolves to a url or ''. Max 3 requests at a time. */
export function commonsPhoto(p, fetchT) {
  if (cache[p.id] !== undefined) return Promise.resolve(cache[p.id]);
  return new Promise(resolve => { queue.push({ p, resolve, fetchT }); pump(); });
}
function pump() {
  while (running < 3 && queue.length) {
    const { p, resolve, fetchT } = queue.shift();
    if (cache[p.id] !== undefined) { resolve(cache[p.id]); continue; }
    running++;
    const url = `https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=geosearch&ggscoord=${p.lat}|${p.lng}&ggsradius=1500&ggsnamespace=6&ggslimit=12&prop=imageinfo&iiprop=url|mime&iiurlwidth=900`;
    fetchWithRetry(url, {}, { fetchImpl: (u, init) => fetchT(u, init, 15000), timeoutMs: 17000, maxAttempts: 2 })
      .then(r => { if (!r.ok) throw new Error(`Commons photos ${r.status}`); return r.json(); }).then(j => {
      const want = tokens(p.name);
      const files = Object.values(j.query?.pages || {}).filter(f => /image\/(jpeg|png|webp)/.test(f.imageinfo?.[0]?.mime || ''));
      const hit = files.find(f => { const t = tokens(f.title.replace(/^File:/, '').replace(/\.[a-z]+$/i, '')); return [...want].some(w => t.has(w)); });
      cache[p.id] = hit?.imageinfo?.[0]?.thumburl || '';
      save(); resolve(cache[p.id]);
    }).catch(() => resolve('')).finally(() => { running--; pump(); });
  }
}
