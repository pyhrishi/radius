# Radius Phase 00 — Repository Audit

**Audit baseline:** `main` at `7213d4e55c06dd43a78bb300dfdb62f268f27c00`  
**Repository:** `pyhrishi/radius`  
**Audit date:** 2026-12-01  
**Scope:** Read-only inspection. No application code, data, dependencies, deployment configuration, or production branch changed.

## 1. Executive summary

Radius already has a working, lightweight travel-discovery PWA. The approved programme should extend this product in place. It does not need a framework migration, a backend, a database replacement, a new authentication model, or a rewrite.

The current architecture is:

- Static HTML, CSS and browser-native JavaScript ES modules.
- A single application coordinator in `js/main.js`, with focused supporting modules under `js/` and `js/engine/`.
- Leaflet for the interactive map.
- Prebuilt JSON place tiles plus live Wikidata and OpenStreetMap discovery.
- Open-Meteo for forecasts and historical climate.
- Wikipedia and Wikimedia Commons for summaries and images.
- localStorage for small preferences and personal lists; IndexedDB for scanned-area data.
- A service worker for the same-origin application shell.
- GitHub Pages for static hosting and a scheduled GitHub Actions workflow for tile generation.

**Implementation direction:** retain these choices. Improve existing modules and data flows, and make only additive, backwards-compatible changes when a feature genuinely requires them.

## 2. Repository instructions and baseline

- The current `main` commit is `7213d4e` (Instagram place-search update).
- A repository-wide `AGENTS.md` was not present in the inspected main-branch file tree.
- The GitHub Pages deployment for `7213d4e` completed successfully (run `46506387463`).
- The current app is static and has no backend service or account system.
- The main branch has no `package.json`; the existing Node test file can be run directly with Node's test runner, but there is no main-branch npm test command or dedicated test workflow.
- An existing draft PR #1 contains a proposed Node 22 test/CI and provider-resilience tranche. Its test workflow runs on that separate branch succeeded, but the PR remains separate from main and has not been included in this audit baseline. It must be reviewed independently before any decision to integrate it.

## 3. Current product surface

### Navigation

The four current primary tabs are:

1. **Discover** — destination feed, filters, curated shelves, recommendations and distance dial.
2. **Map** — Leaflet map, distance rings, category/distance filters and a corresponding place-card strip.
3. **Saved** — locally saved places, nearby saved-place suggestions and suggested combinations for a day out.
4. **Been there** — locally recorded visits, simple travel statistics, badges, monthly history and a personal distance dial.

Display settings are in a dialog, not a separate tab. They include theme, text size, reduced motion and clearing cached areas. Place selection is available through GPS or Nominatim search.

### Discovery

Already implemented:

- Discovery within a 300 km straight-line radius.
- Distance bands, categories, lesser-known, in-season and good-weather filters.
- Sorting by nearest, seasonal fit, least-known and best-known.
- Curated shelves such as waterfalls, hills, forts, temples, wildlife, nearby places and weekend-distance places.
- A small recommendation feed influenced by saved/visited categories, season, weather, photographs and source signals.
- A distance/direction dial.

The curated shelves are static rules in `js/main.js`, not user-editable collections.

### Place detail

Already implemented:

- Name, category, aliases, distance, estimated drive time and fame/knowledge signals.
- Forecast for available weekend dates.
- A 12-month best-time chart derived from three years of local rain and temperature data.
- Wikipedia summary when an English article is available.
- Source description and selected OSM facts such as elevation, fee and opening hours.
- A source-agreement trust explanation.
- Google Maps, Google Earth, YouTube and Instagram links.
- Plan-a-day, directions, share, Save and Mark as been actions.

Important distinction: the trust indicator means that sources agree; it is not a claim that a person has manually verified the destination. Seasonal suitability is a heuristic, not a guarantee. Drive time is labelled as an estimate.

### Trip planning

The current planner creates a **single-day outing** around one anchor destination, optionally adding nearby stops. It uses estimated travel time, stay-duration rules and sunrise/sunset when forecast data is available. It can open a route in Google Maps and share the plan.

There is no multi-day trip workspace, saved trip library, booking system, live road-routing service or collaborative planning feature in the current main branch.

### Personal data

- Saved and Been records are stored on-device in localStorage.
- Scanned areas are stored in IndexedDB database `radius`, version 1, object store `areas`.
- Preferences and recent locations are also stored locally.
- There is no sign-in, cross-device sync, server-side user profile or cloud backup.
- Preserve existing local records and keys during all future changes.

### Photos and weather

- Wikipedia lead images are requested in batches.
- Wikimedia Commons geosearch is used as a fallback for places without a cached image, with a name-token match.
- Photo results are cached locally.
- Open-Meteo provides a 10-day forecast and historical climate data.
- Current weather suitability and season-fit scores are rule-based.

### Map and offline

- Leaflet is loaded from a CDN.
- CARTO supplies map tiles.
- The service worker caches the same-origin app shell and uses network-first behaviour for same-origin GET requests.
- Live discovery, weather, Wikipedia/Commons and third-party map tiles are network-dependent.
- Scanned-area data is cached separately in IndexedDB.
- There is no user-managed offline destination pack or guaranteed offline map coverage.

## 4. Existing code map

| Area | Existing implementation | Planned approach |
|---|---|---|
| App shell and navigation | `index.html`, `js/main.js` | Preserve existing screens and interaction model |
| Main UI and events | `js/main.js` | Extend targeted renderers and event handlers; avoid a rewrite |
| Destination discovery | `js/area.js` | Improve current source orchestration and filtering |
| Source adapters | `js/engine/sources/*` | Keep provider-specific work inside existing adapters |
| Deduplication | `js/engine/merge.js` | Improve matching with tests; preserve current IDs |
| Categories and trust | `js/engine/score.js`, `config.js` | Make labels and confidence semantics more precise |
| Distance and geography | `js/engine/geo.js`, `band.js`, `dial.js` | Reuse existing calculations and map conventions |
| Drive estimates | `js/engine/drive.js` | Keep estimates explicit; no paid routing dependency |
| Weather and seasonality | `js/weather.js` | Extend existing forecast/climate logic |
| Trip planning | `js/plan.js` | Extend the existing planner incrementally |
| Personal recommendations | `js/smart.js` | Extend transparent local scoring |
| Personal storage | `js/store.js` | Preserve local-first storage and existing keys |
| Photos | `js/photos.js` | Improve matching, attribution and fallbacks |
| Ready-made data | `js/tiles.js`, `tiles/*` | Preserve the existing static tile format |
| Tile generation | `tools/build-tiles.mjs`, `.github/workflows/tiles.yml` | Improve safeguards without replacing the workflow |
| Offline shell | `sw.js` | Extend its current cache list/version only when needed |

## 5. Risks and gaps to address without redesigning the architecture

1. **Large UI coordinator:** `js/main.js` is approximately 70 KB and handles navigation, rendering, event delegation, map, detail sheets and trip UI. Keep changes narrow and avoid a broad refactor. Extract a small helper only when it directly reduces feature complexity and remains compatible with the current ES-module structure.
2. **Test coverage on main:** there is one existing tile-builder test file, but no package script or dedicated CI test workflow on main. Review the separate PR #1 quality work before deciding whether to adopt it.
3. **Tile workflow safety:** the current tile workflow commits with `if: always()`. A failed build should not publish generated output. This is a concrete reliability issue to address in a separately reviewed, minimal workflow change.
4. **Trust wording:** current source agreement must not be described as human verification or official confirmation.
5. **Hidden-gem wording:** current fame/knowledge signals are not the same as popularity, quality or a confirmed hidden gem. Keep these concepts separate in UI copy and scoring.
6. **Weather confidence:** a rule based on historical climate or a 10-day forecast is indicative. Show the data period and uncertainty.
7. **Routing confidence:** current drive duration is an estimate. Do not present it as live traffic or actual road routing.
8. **Provider dependency:** public endpoints can rate-limit, change or fail. Retain timeouts, bounded retries, caching, attribution and graceful fallbacks.
9. **Offline expectations:** shell caching is not full offline travel. Clearly distinguish cached app shell, cached scanned places, and any future downloadable pack.
10. **README claims:** the README mentions Google ratings, real drive times and AI notes as future backend capabilities. There is no backend in this baseline; do not build these as dependencies for the free/static programme.

## 6. Non-negotiable implementation constraints

- Do not migrate frameworks or introduce a bundler/build system.
- Do not replace Leaflet or the current static GitHub Pages hosting.
- Do not introduce a backend, Supabase project, database service, authentication or cloud sync.
- Do not replace localStorage or IndexedDB. Preserve existing keys and the current `radius` database; any future schema addition must be additive, backwards-compatible and explicitly tested.
- Do not replace the destination tile format or provider pipeline.
- Do not require paid API keys, paid AI, subscriptions, ads or affiliate services.
- Do not claim provider capacity or availability is unlimited.
- Do not force users to create an account.
- Do not rewrite `js/main.js` as a prerequisite for adding features.
- Keep current visual language, responsive layout, accessibility and reduced-motion support.
- Build on a feature branch, test, review the diff, and release through a PR.
- Preserve Saved, Been, preferences, recent locations and cached areas across updates.

## 7. Phase 00 exit decision

**Phase 00 audit is complete.** The current repository can support the proposed product work through incremental additions to its existing modules and local storage.

The next implementation phase should be **Phase 01 — Destination data quality and trust**, not a new global knowledge-graph service. It should improve source traceability, deduplication tests, confidence labels and correction handling using the existing Wikidata/OSM candidates and current place records.

No application code or production configuration was changed as part of this audit.
