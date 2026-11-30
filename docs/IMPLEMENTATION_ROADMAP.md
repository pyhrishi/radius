# Radius — Repo-Adapted Product Implementation Roadmap

**Baseline:** `main` at `7213d4e55c06dd43a78bb300dfdb62f268f27c00`  
**Programme:** 20 initiatives, delivered sequentially in 13 implementation phases after the completed Phase 00 audit.  
**Product promise:** Free to use, local-first personal data, no paid API dependency, no advertising or paywalls.

This roadmap is deliberately adapted to the existing Radius repository. It is not a proposal to redesign its architecture.

## 1. Architecture preservation contract

The programme will retain:

- Static HTML, CSS and native JavaScript ES modules.
- The current `js/main.js` app coordinator and existing supporting modules.
- Leaflet and the existing map presentation.
- The current Wikidata, OpenStreetMap, Wikipedia, Wikimedia Commons and Open-Meteo integrations.
- The existing static JSON tile format and tile-generation workflow.
- localStorage for small personal records/preferences and IndexedDB for larger local data.
- The current service-worker model and GitHub Pages deployment.

The programme will not introduce a framework migration, bundler, backend, Supabase, account system, cloud sync, new hosted database, paid API, or mandatory AI service.

A small new JavaScript module is acceptable only when it is a natural extension of the current ES-module layout and can be imported by the existing app. It must not create a parallel application architecture.

## 2. Delivery sequence

| Phase | Name | Main outcome | Depends on |
|---|---|---|---|
| 00 | Repository audit | Current-state baseline and constraints | Complete |
| 01 | Destination data quality and trust | Better place identity, provenance and confidence | 00 |
| 02 | Complete destination details | More useful place profiles | 01 |
| 03 | Photo and visual quality | Relevant, attributable destination galleries | 02 |
| 04 | Discovery intelligence | More useful nearby and personalised discovery | 01, 02 |
| 05 | Map exploration improvements | Better geographic exploration using Leaflet | 01, 04 |
| 06 | Season and weather intelligence | Better visit timing and suitability | 02 |
| 07 | Multi-day trip planning | Practical editable multi-day itineraries | 01, 04, 05, 06 |
| 08 | Road trips and logistics | Trip preparation, estimates and packing | 07 |
| 09 | Collections and comparison | Organise and compare destinations | 01, 02 |
| 10 | Passport and memories | Richer local travel history | Existing store |
| 11 | Offline travel packs | More useful offline access | 02, 07, 10 |
| 12 | Personal travel intelligence | Explainable local recommendations | 04, 09, 10 |
| 13 | Release hardening | Quality, accessibility and operational confidence | All |

Each phase is split into reviewable batches. Phase completion is based on acceptance tests, not the number of commits.

## 3. Phase specifications

## Phase 01 — Destination data quality and trust

**Initiatives:** deepen the existing destination database and verification experience.

**Existing code to extend:** `js/area.js`, `js/engine/merge.js`, `js/engine/score.js`, `js/engine/config.js`, `js/tiles.js`, `js/store.js`.

### Batches

1. Document the current place record shape and all source fields.
2. Add tests for source normalisation, missing coordinates, duplicate records, aliases and source collisions.
3. Improve deduplication edge cases without changing current place IDs.
4. Preserve source references and source-specific URLs in displayed place details.
5. Separate source agreement, source count, freshness and human review in terminology.
6. Refine “hidden gem” wording so low Wikipedia visibility is not represented as verified quality or popularity.
7. Add a lightweight local correction/report action if it can be supported without an account or backend; store a user-created note locally and do not claim it was sent to a provider.
8. Make missing or conflicting facts visible rather than inventing a single answer.

### Acceptance criteria

- Existing Wikidata/OSM places still load and merge.
- No mass identity changes or loss of Saved/Been references.
- A place's trust label explains what evidence exists and what it does not prove.
- Duplicate and invalid-record cases have automated tests.
- Source references are retained and can be opened.

## Phase 02 — Complete destination details

**Initiatives:** deepen Place Details into a more complete travel guide.

**Existing code to extend:** `openPlace()` in `js/main.js`, `js/area.js`, `js/photos.js`, `js/engine/score.js`.

### Batches

1. Improve the overview and source summary using fields already available.
2. Add structured sections for geography, history, activities and practical visitor information where reliable source data exists.
3. Show coordinates, elevation, access, fee and opening-hours fields only when present and sourced.
4. Add nearby destinations using the existing loaded place set and geographic calculations.
5. Add recommended visit duration as an explicitly labelled estimate based on category/rules, not a claimed official duration.
6. Add “last checked” or source-date information only when the source actually provides a meaningful date.
7. Improve empty states for places with limited information.

### Acceptance criteria

- No unsupported facts or invented opening hours, fees, access details or duration.
- Each fact is either linked to a source or clearly labelled as an estimate.
- Existing actions (Save, Been, Share, Plan, Directions and explore links) continue working.
- The detail sheet remains usable on small screens.

## Phase 03 — Photo and visual quality

**Initiatives:** deepen Destination Visual Intelligence.

**Existing code to extend:** `js/photos.js`, `photo()`, `media()` and `observePhotos()` in `js/main.js`.

### Batches

1. Improve place-name token matching and reject weak Commons matches.
2. Retain image source, attribution and license metadata where available.
3. Distinguish a lead image, a nearby Commons photograph and generated/illustrative artwork.
4. Add a gallery from multiple relevant, source-backed images.
5. Preserve full-screen image viewing and keyboard close behaviour.
6. Improve broken-image, slow-network and no-photo states.
7. Avoid excessive provider requests; use existing local caching and bounded concurrency.

### Acceptance criteria

- No photo is presented as a confirmed view of a place without a relevant source match.
- Attribution is visible and links to the source.
- Gallery remains responsive and accessible.
- Photo provider failure never blocks place details.

## Phase 04 — Discovery intelligence

**Initiatives:** Nearby Discovery Radar and Context-aware Discovery.

**Existing code to extend:** `js/area.js`, `js/main.js` discovery renderers, `js/smart.js`, `js/engine/geo.js`, `js/engine/score.js`.

### Batches

1. Add selectable discovery radii (5, 10, 25, 50 and 100 km) within the current 300 km scan envelope.
2. Add filters for interests, trip duration and available time.
3. Improve the current recommendation score and expose the reasons for each recommendation.
4. Use the existing climate and forecast values when available, but never penalise a place as unsafe solely because forecast data is missing.
5. Improve nearby alternatives and “similar places” using category, geography and existing source attributes.
6. Improve discovery in areas with sparse tile coverage by preserving the existing live Wikidata/OSM fallback.
7. Keep recommendation scoring deterministic and explainable.

### Acceptance criteria

- Filters combine correctly and can be cleared.
- Each recommendation has a human-readable reason.
- Results do not imply that “lesser-known” means better or safer.
- The app still works if weather or one discovery provider is unavailable.

## Phase 05 — Map exploration improvements

**Initiatives:** deepen Geographic Intelligence.

**Existing code to extend:** `renderMap()`, `fitMap()`, `selectOnMap()` in `js/main.js`; `js/dial.js`; `js/engine/geo.js`; existing Leaflet and CARTO setup.

### Batches

1. Improve marker clustering/decluttering using the current marker system or a small in-house grouping approach.
2. Add map-driven category and discovery-radius filters.
3. Add a selected-place context panel and nearby-place actions.
4. Improve map/list synchronisation and selected-marker focus.
5. Add optional geographic overlays only when a reliable public data source and compatible licensing are available.
6. Add route-corridor discovery using the current geometry utilities where practical.
7. Improve map failure and slow-tile states without hiding the place list.

### Acceptance criteria

- No replacement of Leaflet or the current tile provider as part of this phase.
- Map remains optional: Discover and lists work if map tiles fail.
- No unlicensed map-tile bulk download or offline caching.
- Mobile map interactions remain usable.

## Phase 06 — Season and weather intelligence

**Initiatives:** Best Time to Visit Calendar and deeper Travel Suitability.

**Existing code to extend:** `js/weather.js`, `loadSky()`, `decorate()`, `dayFor()`, `dayVerdict()` and `seasonFit()`.

### Batches

1. Present the existing 12-month climate fit as a clear calendar.
2. Show which values come from historical climate and which come from a live forecast.
3. Add activity-specific suitability rules using existing categories.
4. Explain heat, rain and storm signals in plain language.
5. Add date selection only within the forecast range actually returned by Open-Meteo.
6. Offer alternatives when current conditions are unfavourable, while retaining uncertainty labels.
7. Add caching and freshness information without changing the provider.

### Acceptance criteria

- Historical climate is never presented as a forecast.
- Forecast suitability is not presented as a safety guarantee.
- Missing weather data does not create a false “good” result.
- Weather provider failure leaves discovery and place details usable.

## Phase 07 — Multi-day trip planning

**Initiatives:** Multi-day Trip Builder and deeper itinerary optimisation.

**Existing code to extend:** `js/plan.js`, `openPlan()` and trip-related state/rendering in `js/main.js`, `js/store.js`.

### Batches

1. Extend the current one-day planner into a day-by-day trip structure.
2. Add a trip editor for trip name, dates/duration and selected destinations.
3. Allow stops to be added, removed and reordered.
4. Group stops by geography using current distance calculations.
5. Add realistic time budgets with explicit estimated drive times and stay durations.
6. Add relaxed, balanced and full-day planning presets.
7. Add itinerary warnings for excessive travel, impossible timing or missing data.
8. Save and reopen trips locally.
9. Share a trip summary and hand off route legs to Google Maps.

### Acceptance criteria

- Existing Plan a day continues to work.
- Multi-day plans survive app restarts.
- No claim of live traffic or exact road routing.
- Itinerary changes are reversible and do not modify Saved/Been records.
- A trip with missing weather data remains editable.

## Phase 08 — Road trips and logistics

**Initiatives:** Road Trip Explorer and Smart Packing Checklist; deepen Travel Cost Intelligence.

**Existing code to extend:** `js/plan.js`, `js/engine/drive.js`, `js/store.js`, existing place and weather data.

### Batches

1. Add a road-trip start, destination and ordered-stop workflow.
2. Suggest attractions near the straight-line corridor between stops, clearly identifying the corridor as approximate.
3. Add optional food/rest stops only from actual discovered records; do not invent businesses.
4. Add transport, stay, food and activity budget fields as user-entered or clearly sourced estimates.
5. Add per-person and group expense calculations.
6. Add actual-versus-estimated expense tracking.
7. Add reusable packing lists based on trip duration, weather and selected activities.
8. Keep all trip and expense data local.

### Acceptance criteria

- All prices are user-entered or have an identifiable source and date.
- No booking, availability or live price claims.
- Road-trip detours are suggestions, not asserted route geometry.
- Packing lists can be edited and reused.

## Phase 09 — Collections and destination comparison

**Initiatives:** Travel Collections and Destination Comparison.

**Existing code to extend:** `js/store.js`, `js/main.js` Saved/Discover renderers, current place records and map helpers.

### Batches

1. Add user-created local collections with title and optional note.
2. Add/remove places from collections.
3. Add a collection-specific map/list view using the existing Leaflet map.
4. Export/share a collection using a portable text or JSON representation.
5. Compare two to four places on fields that exist for all compared places.
6. Display unavailable fields as unavailable, not as zero or a guessed value.

### Acceptance criteria

- Existing Saved and Been data remain unchanged.
- Collections persist across restarts and can be exported.
- Comparison uses consistent units and labels estimates.
- No account or cloud sync is required.

## Phase 10 — Passport and memories

**Initiatives:** Travel Bucket List Progress and Travel Memory Timeline; deepen Passport/Been.

**Existing code to extend:** `js/store.js`, `renderSaved()`, `renderBeen()`, `liven()`, existing destination coordinates.

### Batches

1. Improve visited-place statistics and geographic grouping.
2. Add user-entered visit date, notes and optional trip association.
3. Add personal memory entries for a visited place.
4. Add a chronological memory timeline.
5. Add a visited-place map and simple yearly summaries.
6. Add user-controlled export and clear/delete actions.
7. Preserve the current Been toggle and migrate existing records safely if the record shape is extended.

### Acceptance criteria

- Existing Been records remain readable.
- User can edit and remove their own memories.
- Personal content remains local and exportable.
- No personal photo or note is uploaded to a third party.

## Phase 11 — Offline travel packs

**Initiatives:** Offline Destination Packs.

**Existing code to extend:** `sw.js`, `js/store.js`, `js/tiles.js`, existing cached-area data.

### Batches

1. Define exactly what can be saved offline: place details, selected photos when permitted, itineraries, notes and checklists.
2. Add user-controlled download and removal of a destination pack.
3. Reuse the current local storage approach; any IndexedDB additions must be additive and preserve the existing `areas` store.
4. Add storage usage and pack freshness indicators.
5. Add offline search within downloaded records.
6. Test interrupted downloads, quota failures, app restarts and airplane mode.
7. Keep third-party map tiles outside offline packs unless the provider explicitly permits caching.

### Acceptance criteria

- A downloaded pack is usable after restart in airplane mode.
- App shell, downloaded place content and map-tile availability are described separately.
- Failed downloads can resume or be safely discarded.
- Existing scanned-area cache remains intact.

## Phase 12 — Personal travel intelligence

**Initiatives:** Personal Travel Intelligence.

**Existing code to extend:** `js/smart.js`, `taste()`, `smartScore()`, `reasonFor()`, `forYou()`, and local preference storage.

### Batches

1. Improve local preference signals from Saved, Been and collections.
2. Add optional explicit interest preferences.
3. Add explainable recommendation reasons.
4. Suggest similar destinations and alternatives.
5. Add controls to reset or disable personalisation.
6. Keep all preference processing on-device.
7. Avoid black-box model calls and paid AI services.

### Acceptance criteria

- Recommendations can be explained.
- Personalisation is optional and resettable.
- No data leaves the device for recommendation scoring.
- A cold-start user still gets useful general recommendations.

## Phase 13 — Quality and release hardening

**Scope:** release confidence across every phase.

### Batches

1. Verify every navigation path and user action.
2. Test small-screen, tablet and desktop layouts.
3. Test keyboard navigation, screen readers, contrast and reduced motion.
4. Test offline, provider timeout, 429/5xx, malformed data and quota failures.
5. Test existing Saved/Been/preferences/cache data through upgrades.
6. Measure startup, discovery, map and detail performance.
7. Verify attribution, provider terms and data freshness.
8. Run automated tests and a real browser/device smoke test.
9. Verify GitHub Pages deployment and post-deploy behaviour.
10. Document rollback and known limitations.

### Acceptance criteria

- No critical regression in Discover, Map, Saved, Been or Place Details.
- No user data loss.
- No unhandled provider failure that blocks core navigation.
- All shipped claims match tested behaviour.

## 4. Initiative-to-phase mapping

| # | Initiative | Phase |
|---:|---|---|
| 1 | Travel Collections | 09 |
| 2 | Nearby Discovery Radar | 04 |
| 3 | Travel Bucket List Progress | 10 |
| 4 | Best Time to Visit Calendar | 06 |
| 5 | Destination Comparison | 09 |
| 6 | Multi-day Trip Builder | 07 |
| 7 | Smart Packing Checklist | 08 |
| 8 | Road Trip Explorer | 08 |
| 9 | Travel Memory Timeline | 10 |
| 10 | Offline Destination Packs | 11 |
| 11 | Context-aware Discovery | 04 |
| 12 | Complete Destination Intelligence | 02 |
| 13 | Geographic Intelligence | 05 |
| 14 | Intelligent Itinerary Optimisation | 07 |
| 15 | Travel Cost Intelligence | 08 |
| 16 | Travel Suitability Engine | 06 |
| 17 | Personal Travel Graph | 10 |
| 18 | Destination Visual Intelligence | 03 |
| 19 | Verified Destination Data | 01 |
| 20 | Personal Travel Intelligence | 12 |

## 5. Release process for every phase

1. Start from the latest `main`.
2. Create a focused feature branch.
3. Inspect the existing implementation and avoid unrelated refactors.
4. Implement one small batch at a time.
5. Run relevant automated checks.
6. Review the complete diff for data loss, accessibility, provider usage and architecture drift.
7. Run browser/device checks for user-facing changes.
8. Open a PR with scope, screenshots where useful, test evidence and known limitations.
9. Merge only after validation.
10. Verify the GitHub Pages deployment and smoke-test the live app.

Do not merge the separate draft PR #1 automatically. Review it as a distinct reliability/test-foundation proposal before deciding whether its small, additive changes fit this preservation contract.

## 6. Definition of done

A feature is complete only when:

- It works in the existing app and visual system.
- It works on mobile.
- Existing features continue to work.
- It preserves local user data.
- It handles missing and failed provider data.
- It labels estimates and confidence honestly.
- It respects accessibility and reduced motion.
- It has relevant tests and a recorded browser check.
- Its code is merged through a reviewed PR.
- The deployed app has been checked.

## 7. First implementation target

With Phase 00 audited and documented, begin Phase 01 with a narrowly scoped first batch:

1. Capture the current place-record shape and source provenance.
2. Add focused tests around existing `mergeCandidates()`, `samePlace()`, `trust()` and `categorise()`.
3. Correct trust and hidden-gem language so it does not overstate verification.
4. Preserve current IDs and all Saved/Been references.

Do not start a global knowledge-graph rewrite. Do not alter the storage model or provider architecture. The first implementation PR should be small, additive and easy to roll back.
