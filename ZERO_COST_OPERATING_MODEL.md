# Radius Zero-Cost Operating Model

**Status:** Proposed operating baseline for implementation  
**Decision:** Radius is free for every user, with a target of **$0 recurring infrastructure spend**.  
**Production status:** This document only. No production code, Supabase project, billing setting, or deployment was changed.

## Product promise

- No subscriptions, premium tiers, paywalls, in-app purchases, advertising, affiliate commissions, or paid feature unlocks.
- All shipped user-facing capabilities are available without payment.
- No feature may require a paid API key or a paid account to work.
- When a free provider is unavailable or a quota is reached, Radius degrades gracefully; it must not silently create a bill.
- Free must not mean careless: protect privacy, show source attribution, and keep core discovery usable.

## What "zero cost" means

The engineering target is zero recurring cash expenditure for the operator. It is not a promise that third-party public infrastructure has unlimited capacity, uptime, or permanent free terms. Public endpoints can throttle, change policy, or become unavailable. Radius must therefore cache responsibly, limit request rates, offer fallbacks, and remain useful without any one provider.

Do not add a credit card, enable paid usage, upgrade a service, or accept a recurring charge as an implementation shortcut. Any future exception requires explicit owner approval before it is configured.

## Existing baseline found in the repository

- Static HTML, CSS, and vanilla JavaScript PWA; no application server or backend in this repository.
- GitHub Pages is the current hosting path.
- Saved and Been records and preferences are stored locally; scanned areas use IndexedDB.
- Discovery uses Wikidata and OpenStreetMap/Overpass, with prebuilt Wikidata tiles.
- Weather uses Open-Meteo.
- Place images use Wikipedia and Wikimedia Commons.
- Leaflet is loaded from jsDelivr; fonts are loaded from Google Fonts; map tiles are served by the configured external tile provider.
- Google Routes and OSRM code exists as optional routing adapters, but the current app labels straight-line-derived drive times as estimates.
- The repository has a tile-builder test file, but no root package manifest or complete browser test suite was found in the audit.

## Architecture decisions

| Domain | Default | Guardrail |
|---|---|---|
| Hosting | Keep the current static hosting while it fits the product and provider terms | Monitor bandwidth/build limits; reassess before commercial-scale or high-traffic use |
| App architecture | Static, client-side PWA | No mandatory server runtime |
| Personal data | Local-first: localStorage + IndexedDB | No cloud dependency for Saved, Been, preferences, or basic trips |
| Cross-device sync | Deferred until a genuinely sustainable zero-cost design is proven | Do not provision Supabase Pro or any paid database |
| Discovery data | Wikidata + OpenStreetMap | Cache, rate-limit, attribute, retry with backoff, and support partial results |
| Prebuilt destination index | Versioned static JSON tiles built by GitHub Actions | Incremental/resumable jobs; tests before generated data is committed |
| Weather | Open-Meteo when available | Cache responses; provide neutral no-weather state on failure |
| Images | Wikipedia/Wikimedia Commons references | Respect source licences/attribution; avoid re-hosting duplicate image files |
| Maps | Leaflet + currently configured tile source | Display required attribution; respect tile usage policy; support map failure without blocking list discovery |
| Routing | Local estimates by default; open routing only when a permitted public/self-hosted endpoint is available | Never call paid Google Routes in the default product |
| AI | Optional enhancement only | Core product must work without AI; no paid model dependency or hidden per-request cost |
| Email, notifications, analytics | Avoid server-dependent features by default | Prefer device-local capabilities; no paid third-party trackers |

## Supabase decision

Do not create a Radius Supabase project now. Supabase Free currently advertises limited quotas (including 500 MB database, 1 GB storage, and 5 GB egress) and free projects can pause after a week of low activity. Those properties make it an optional prototype path, not a dependable always-on foundation for core Radius functionality. A Pro project has a recurring fee and is outside this policy.

If cross-device sync becomes essential, first compare:
1. Local export/import and user-controlled backup (no hosted backend).
2. A static encrypted backup flow that does not require Radius to operate a server.
3. A genuinely free hosted backend, with explicit pause/quota/failure handling and a no-cloud fallback.

Do not promise always-on sync until its ongoing cost, provider limits, privacy model, and recovery behavior have been validated.

## Provider resilience requirements

- Centralise provider configuration and request wrappers; do not scatter endpoint URLs and retry rules across UI code.
- Apply timeouts, bounded concurrency, exponential backoff with jitter, and provider-specific rate limits.
- Cache successful responses with freshness metadata; distinguish stale data from current data.
- Treat 429, 5xx, timeout, malformed JSON, and empty responses as normal recoverable states.
- Do not repeatedly retry a failing provider in a tight loop.
- Show partial results when one source fails; never let weather, photos, routing, or AI failure block destination discovery.
- Keep provider attribution and licence/source information attached to records.
- Never ship private API keys or service-role credentials in browser code.
- Add a provider kill switch and a static/local fallback for every non-essential integration.

## Cost and usage guardrails

- Maintain a provider register with endpoint, purpose, terms/policy URL, attribution, rate limit, cache duration, fallback, and owner.
- No paid API keys in production configuration.
- No billing-enabled service without explicit approval.
- Track GitHub Pages bandwidth/build usage and GitHub Actions usage.
- Keep map tiles, photos, and external assets from being fetched unnecessarily.
- Prefer system fonts and locally bundled static assets where this reduces third-party requests without unacceptable bundle cost.
- Do not run scheduled jobs more frequently than needed; preserve resumability and avoid repeated full-world rebuilds.
- Add automated checks that reject new paid-provider dependencies or secrets in client bundles.

## Delivery sequence

### ZC-01 — Inventory and policy (this document)
Record current dependencies, costs, terms, attribution, and failure modes before changing providers.

### ZC-02 — Test and provider foundation
Introduce a minimal Node test command and browser smoke tests. Add provider adapters, mocked tests, timeout/retry/cache behavior, and a no-network UI fallback. Keep this work on a feature branch.

### ZC-03 — Free-first frontend hardening
Make map, weather, image, and discovery failures non-blocking. Remove unused paid routing paths from the default execution path. Verify PWA shell and local personal data still work offline.

### ZC-04 — Data and operations efficiency
Improve static tile build verification, incremental updates, request budgets, storage footprint, and bandwidth visibility.

### ZC-05 — Re-evaluate optional cloud features
Only after a measured need exists. Document exact free quotas, inactivity pausing, data export, backup/restore, security, and the fallback before any project is created.

## Acceptance criteria

- A new user can use all currently shipped core features without entering payment details.
- No runtime request to a paid provider is required for discovery, place details, Saved, Been, or basic trip planning.
- A provider outage or quota response does not blank the app or erase local data.
- Saved and Been survive reloads and remain usable offline on the same device.
- No unexpected network request or service can incur a charge.
- Every external data source and map layer has required attribution.
- Automated tests cover provider errors, caching, local persistence, and critical discovery flows.
- Production deployment remains unchanged until branch tests pass and a separate deployment decision is made.

## Known external constraints to keep visible

- GitHub Pages has published size, build, bandwidth, and acceptable-use limits. Reassess hosting if Radius becomes a high-traffic service or its usage pattern falls outside those terms.
- Public Overpass, Wikidata, Wikimedia, weather, and tile endpoints are community/public services, not a guaranteed free SLA.
- Supabase Free projects may pause after inactivity and have quotas; it is not equivalent to a permanent always-on production backend.
- Provider pricing and terms can change. Re-check them before relying on a provider for a new feature.

## Change control

Any proposal that adds a paid dependency, paid tier, billing account, or recurring operating expense must include:
1. Why the capability cannot be delivered free-first.
2. Expected monthly cost and worst-case exposure.
3. Free/open alternative and graceful fallback.
4. Explicit owner approval before implementation.
