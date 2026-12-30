# Radius

Things worth doing within 300 km of wherever you are.

Open it anywhere: it reads your location, then scans Wikidata and OpenStreetMap for waterfalls, peaks, forts,
temples, lakes, reserves and viewpoints from 0 to 300 km away, merges duplicates, and ranks them.
Or pick any place in the world, or any of the ~21,800 major cities in Explore (every country and territory, up to 200 cities each), to plan a trip.

Find a place by name with the search button at the top (the scan first, the whole world when you ask), or add your own: from the map, a pasted link, a photo or where you stand.
Saved, Been, trips, the journal with its photos and your own places stay on your phone, and on your other devices when you sign in to sync. Lists are merged item by item (`cloud-sync.js`), and "Reset the entire app" clears only the device you are holding.

What's in it: a distance dial of every place around you, this weekend's forecast where the places are, a best-months chart
for each place from 3 years of local climate, weekend picks, Plan a day (a loop with nearby stops, shareable), Saved and Been,
light and dark themes, text size and reduced-motion settings, and full keyboard and screen-reader support.

The ready-made place data is built by `tools/build-tiles.mjs`: `p` holds every place of the plain kinds, `f` well-known places of any kind (`js/engine/kinds.js`). An area Wikidata could not answer is listed as a gap in `tiles/index.json`, asked again first on the next run, and asked for live by the app until then.

Free and keyless: Wikidata, OpenStreetMap (Overpass), Wikipedia, Open-Meteo, Photon and Nominatim (place search), OpenFreeMap (the map) and GeoNames (the Explore city lists, built by tools/build-cities.mjs).
Drive times are road times from OSRM plus 30% for traffic where they are known, and an estimate for the rest; the list, the place page and the planner show the same one.

Opening hours (`js/hours.js`) are read as people write them on OpenStreetMap: sunrise and sunset by the real sun at the place, seasons, holidays and loose English. Where a sight has no hours, Radius assumes daylight. Trips can be planned for any day in the next year (`js/ahead.js`): past the 10-day forecast it says what that month is usually like.

**Offline maps** (`js/offline.js`) are vector tiles from OpenFreeMap, whose [terms](https://openfreemap.org/tos/) allow it: each download is started by the person, stays under 3,000 tiles and 50 MB, and makes at most 4 requests at a time. Nothing may be saved from OpenStreetMap's own tile server ([policy](https://operations.osmfoundation.org/policies/tiles/)); it is only the fallback for the part of the map on screen. The list of saved maps lives next to the tiles in the browser's cache, so it never syncs to a device that does not have them. The map software is kept by the service worker the first time the map opens.

**Place search** (`js/geocode.js`): suggestions while typing come from Photon, which is made for it. Nominatim [forbids](https://operations.osmfoundation.org/policies/nominatim/) search-as-you-type, so it is asked only when someone taps or presses Go, at most once a second. Tests in `tools/` fail if either rule is broken.

Which country a place is in is worked out on the device from `data/borders.json` (Natural Earth outlines, `tools/build-borders.mjs`): it decides whether costs are in rupees, which holidays apply and which countries count as visited.
Holidays, moving festivals included, are in `data/holidays/` (from the open-source `holidays` library, MIT, `tools/build-holidays.py`). They cover this year and the next five, so run that script once a year.

Radius has no server of its own, but your start point does go to the services above when it asks them what is nearby. Settings says so under "Where your location goes".
