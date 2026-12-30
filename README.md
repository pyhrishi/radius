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

Free and keyless: Wikidata, OpenStreetMap (Overpass), Wikipedia, Open-Meteo, Nominatim, CARTO map tiles and GeoNames (the Explore city lists, built by tools/build-cities.mjs).
Drive times are estimates. Google ratings, real drive times and AI notes come with the Radius backend.
