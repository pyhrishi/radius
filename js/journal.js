// The been-there journal, goals and streaks, and the year recap. Pure logic (no DOM) so it can be tested; the browser bits live at the bottom.

export const MOODS = [['joy', 'Joyful'], ['calm', 'Peaceful'], ['wow', 'Awestruck'], ['fun', 'Fun'], ['meh', 'Not for me']];
export const RATING_WORD = ['', 'Skip it', 'Fine', 'Good', 'Loved it', 'Unforgettable'];
const MOOD_IDS = new Set(MOODS.map(m => m[0]));

/** Keep what a person wrote, within limits; null when nothing is left. */
export function cleanEntry(e = {}) {
  const line = String(e.line || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  const rating = Math.max(0, Math.min(5, Math.round(+e.rating || 0)));
  const mood = MOOD_IDS.has(e.mood) ? e.mood : '';
  const photo = !!e.photo, pv = photo && +e.pv ? { pv: +e.pv } : {};   // pv: which version of the photo, so other devices know when to fetch it
  if (!line && !rating && !mood && !photo) return null;
  return { line, rating, mood, photo, ...pv, at: e.at || Date.now() };
}

/** How much a place counts towards taste, by the star rating (no rating = a plain visit). */
export const ratingWeight = r => ({ 1: -0.5, 2: 0.5, 3: 2, 4: 3, 5: 4 })[r] ?? 2;

/** The day a trip happened: the date they chose, else the day it was marked. */
export const tripDate = d => d.on ? new Date(d.on + 'T12:00:00') : new Date(d.at);
const DAY = 86400000;
const weekOf = date => Math.floor((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(1970, 0, 5)) / (7 * DAY));
const monthOf = date => date.getFullYear() * 12 + date.getMonth();

/** Count back from `from` while each step has a trip (it may start at `from` or one step before, so a streak is not lost until the step is over). */
function streak(set, from) {
  let k = set.has(from) ? from : from - 1, n = 0;
  while (set.has(k)) { n++; k--; }
  return n;
}

/** Goals that need no setup: they are measured from the trips you have already marked. */
export function goalsFor(done, now = new Date()) {
  const trips = Object.values(done || {}), dates = trips.map(tripDate);
  const y = now.getFullYear(), m = monthOf(now), w = weekOf(now);
  const inYear = trips.filter((_, i) => dates[i].getFullYear() === y);
  const months = new Set(dates.map(monthOf)), weeks = new Set(dates.map(weekOf));
  const monthStreak = streak(months, m), weekStreak = streak(weeks, w);
  const kindsBefore = new Set(), kindsNow = new Set();
  trips.forEach((d, i) => { const k = d.place?.primary; if (!k) return; (monthOf(dates[i]) === m ? kindsNow : monthOf(dates[i]) < m ? kindsBefore : kindsNow).add(k); });
  const fresh = [...kindsNow].filter(k => !kindsBefore.has(k)).length;
  const goal = (id, name, have, want, note) => ({ id, name, have: Math.min(want, have), want, note, done: have >= want });
  return {
    monthStreak, weekStreak,
    goals: [
      goal('year', `12 places in ${y}`, inYear.length, 12, inYear.length >= 12 ? 'Done, and still counting' : `${12 - inYear.length} to go`),
      goal('month', 'A trip every month', monthStreak, 12, monthStreak ? `${monthStreak}-month run` : 'Go this month to start one'),
      goal('weekend', 'Out three weekends running', weekStreak, 3, weekStreak ? `${weekStreak} in a row` : 'Go this week to start one'),
      goal('new', 'Something new this month', fresh, 1, fresh ? 'A new kind of place' : 'Try a kind you have not been to'),
    ],
  };
}

/** One line to cheer a new been-there, or '' when nothing changed. */
export function milestone(before, after, now = new Date()) {
  const a = goalsFor(before, now), b = goalsFor(after, now);
  for (let i = 0; i < b.goals.length; i++) if (b.goals[i].done && !a.goals[i].done) return `Goal reached: ${b.goals[i].name}`;
  if (b.monthStreak > a.monthStreak && b.monthStreak > 1) return `${b.monthStreak} months in a row`;
  if (b.weekStreak > a.weekStreak && b.weekStreak > 1) return `${b.weekStreak} weekends in a row`;
  const n = Object.keys(after).length;
  if (n > Object.keys(before).length && [1, 5, 10, 25, 50, 100].includes(n)) return n === 1 ? 'Your first trip is in the book' : `Trip number ${n}`;
  return '';
}

/** Every year with a trip in it, newest first. */
export const yearsOf = done => [...new Set(Object.values(done || {}).map(d => tripDate(d).getFullYear()).filter(Number.isFinite))].sort((a, b) => b - a);
/** This year once it has a trip, until then the last year that has one, so January does not hide the year that just ended. */
export const yearToShow = (years, now = new Date()) => (years.includes(now.getFullYear()) ? now.getFullYear() : years.find(y => y < now.getFullYear()) ?? years[0] ?? null);

/** A year in numbers: from the trips and the journal. */
export function yearRecap(done, journal = {}, year = new Date().getFullYear()) {
  const rows = Object.entries(done || {}).map(([id, d]) => ({ id, d, date: tripDate(d), j: journal[id] })).filter(r => r.date.getFullYear() === year);
  if (!rows.length) return null;
  const kinds = {}, months = Array(12).fill(0);
  let km = 0, far = rows[0], sum = 0, nr = 0;
  for (const r of rows) {
    const p = r.d.place || {}; kinds[p.primary] = (kinds[p.primary] || 0) + 1; months[r.date.getMonth()]++;
    km += (p.crowKm || 0) * 2; if ((p.crowKm || 0) > (far.d.place?.crowKm || 0)) far = r;
    if (r.j?.rating) { sum += r.j.rating; nr++; }
  }
  const top = Object.entries(kinds).sort((a, b) => b[1] - a[1])[0];
  const best = rows.filter(r => r.j?.rating).sort((a, b) => b.j.rating - a.j.rating || b.date - a.date)[0];
  return {
    year, count: rows.length, kinds: Object.keys(kinds).length, topKind: top[0], topN: top[1], km: Math.round(km),
    busy: months.indexOf(Math.max(...months)), months, farthest: far.d.place, avg: nr ? Math.round(sum / nr * 10) / 10 : 0,
    best: best ? { place: best.d.place, rating: best.j.rating, line: best.j.line } : null,
    photoIds: rows.filter(r => r.j?.photo).sort((a, b) => b.date - a.date).map(r => r.id),
    lines: rows.filter(r => r.j?.line).sort((a, b) => b.date - a.date).slice(0, 3).map(r => ({ name: r.d.place?.name, line: r.j.line })),
  };
}

// ---------- browser side ----------
/** Shrink a photo to at most `max` px on its long side and return a JPEG Blob (a phone photo is several MB; this is about 100 KB). */
export async function downscale(file, max = 900, quality = 0.82) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
  return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('no image')), 'image/jpeg', quality));
}
