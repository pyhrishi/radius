// Markup for the place search and the "add your own place" form. Pure strings; `e` carries the app's helpers.
const GLASS = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>';
const PLUS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';

export function findSheet(e, { count = 0, where = '' } = {}) {
  return `<div class="pad search picker finder">
    <h2 class="sheet-title" id="find-title">Find a place</h2>
    <p class="lede">${count ? `Search ${count.toLocaleString('en-IN')} places around ${e.esc(where)}, or look anywhere in the world.` : 'Look for a place anywhere in the world.'}</p>
    <div class="searchbox">${GLASS}
      <input id="fq" type="search" placeholder="Nandi Hills, Taj Mahal…" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="search" aria-label="Search for a place by name">
    </div>
    <div id="find-out" aria-live="polite">${findIdle(e)}</div>
  </div>`;
}
export const findIdle = () => `<button class="hit addown" data-addplace=""><span class="hit-ico" aria-hidden="true">${PLUS}</span><span class="hit-txt"><b>Add your own place</b><small>A spot that is on no map: from a pin, a link, a photo or where you stand</small></span></button>`;

const row = (p, e) => `<div role="listitem"><button class="hit" data-open="${e.esc(p.id)}"><span class="hit-ico" aria-hidden="true">${e.icon(p.primary, 24)}</span>
  <span class="hit-txt"><b>${e.esc(p.name)}</b><small>${e.esc([e.CAT_NAME[p.primary], p.crowKm != null ? `${e.dist(p.crowKm)}${p.dir && !p.far ? ' ' + e.DIRWORD[p.dir] : ''}` : ''].filter(Boolean).join(' · '))}</small></span>
  ${p.tag ? `<span class="hit-kind">${e.esc(p.tag)}</span>` : ''}</button></div>`;

/** hits: places Radius knows; world: null (not asked), 'loading', 'error' or [{ p | town }]. */
export function findResults(text, hits, world, e) {
  const t = e.esc(text.trim());
  const near = hits.length ? `<h3 class="sec">Places Radius knows</h3><div class="hit-list" role="list">${hits.map(p => row(p, e)).join('')}</div>` : `<p class="lede nores">Nothing called “${t}” around here yet.</p>`;
  let far = `<button class="btn quiet wide findworld" data-findworld>Search the whole world for “${t}”</button>`;
  if (world === 'loading') far = '<div class="searching" role="status"><span class="spinner" aria-hidden="true"></span>Searching the world</div>';
  else if (world === 'error') far = `<p class="lede nores">The world search did not answer. Check your connection.</p><button class="btn quiet wide findworld" data-findworld>Try again</button>`;
  else if (Array.isArray(world)) far = world.length ? `<h3 class="sec">Anywhere</h3><div class="hit-list" role="list">${world.map((w, i) => w.town
    ? `<div role="listitem"><button class="hit" data-findtown="${i}"><span class="hit-ico" aria-hidden="true">${GLASS}</span><span class="hit-txt"><b>${e.esc(w.name)}</b><small>${e.esc(w.sub)}</small></span><span class="hit-kind">Look around here</span></button></div>`
    : row({ ...w.p, tag: '' }, e)).join('')}</div>` : `<p class="lede nores">Nothing else found for “${t}”.</p>`;
  return `${near}${far}<button class="hit addown" data-addplace="${t}"><span class="hit-ico" aria-hidden="true">${PLUS}</span><span class="hit-txt"><b>Add “${t}” yourself</b><small>Put it on the map and keep it</small></span></button>`;
}

/** The form for a place of your own. d = { id, name, lat, lng, primary, note, photoUrl, from }. */
export function addSheet(d, cats, e) {
  return `<div class="pad addform">
    <h2 class="sheet-title" id="add-title">${d.id ? 'Edit your place' : 'Add your own place'}</h2>
    <label class="field"><span>Name</span><input id="add-name" type="text" maxlength="80" autocomplete="off" value="${e.esc(d.name || '')}" placeholder="What do you call it?"></label>
    <div class="field"><span id="add-where-l">Where it is</span>
      <div class="addmap-wrap"><div class="addmap" id="add-map" role="application" aria-labelledby="add-where-l"></div><i class="crosshair" aria-hidden="true"></i></div>
      <p class="muted small" id="add-pos" role="status">${d.lat != null ? '' : 'Move the map until the cross sits on the place.'}</p>
      <div class="addways"><button class="chip" data-addhere type="button">Where I am now</button>
        <label class="chip"><input type="file" accept="image/*" id="add-photo" hidden>${d.photoUrl ? 'Change photo' : 'From a photo'}</label></div>
      <label class="sr" for="add-paste">Or paste a Google Maps link or coordinates</label>
      <input id="add-paste" type="text" autocomplete="off" placeholder="Or paste a Google Maps link or coordinates"></div>
    <div id="add-pic">${d.photoUrl ? `<img src="${e.esc(d.photoUrl)}" alt="Your photo of the place">` : ''}</div>
    <div class="field"><span id="add-kind-l">Kind of place</span><div class="kindpick" role="group" aria-labelledby="add-kind-l">${cats.map(c => `<button class="chip small" type="button" data-addkind="${c.id}" aria-pressed="${d.primary === c.id}">${e.icon(c.id, 18)}${e.esc(c.name)}</button>`).join('')}</div></div>
    <label class="field"><span>Note</span><textarea id="add-note" class="note-box" rows="3" maxlength="2000" placeholder="How to get there, who told you, what to look for">${e.esc(d.note || '')}</textarea></label>
    <p class="add-err" id="add-err" role="alert" hidden></p>
    <div class="set-acts"><button class="btn" data-addsave>${d.id ? 'Save changes' : 'Add this place'}</button>
      ${d.id ? `<button class="btn danger" data-adddelete="${e.esc(d.id)}">Delete this place</button>` : ''}</div>
  </div>`;
}
