# ATLAS Event Observatory

A buildless, private-deployable science event explorer. Serve `dist/` with any static HTTP server (for example `python3 -m http.server 8080 --directory dist`). External Leaflet, OpenStreetMap basemap and font services require network access. No generated or demonstration observations are included.

## Implemented

- Date, search, event-category inclusion/exclusion, and investigation-status filters.
- Earth map, UTC histogram, timeline playback, event ledger and original-source links.
- On-demand USGS (M≥2.5; max 5,000), NASA EONET (max 500 parent events), DONKI flare/storm and CNEOS fireball connectors. Browser CORS and public quotas may prevent some connections; source status shows failures. Dates change the displayed selection; press Refresh to fetch the new range.
- Normalized JSON import (schema in dist/schema.json), export, device-local investigation notes and audit history.
- Cross-source space/time pair search with explicit limits and non-causal labeling.
- Source directory covering the broader mission, environmental, industrial and UAP scope. Directory entries do not imply implemented adapters.

## Scientific limits

This is an initial explorer, not an exhaustive mission ingestion platform. It does not automatically detect anomalies in raw imagery, waveforms or multidimensional science files. Unknown-source classification is a reviewer decision. Empty results do not establish absence. An event catalog identity does not establish its physical cause.

Correlation is a screening tool, not a significance test. It uses point coordinates without uncertainty propagation, observing-exposure correction, propagation models, or definitive cross-catalog duplicate resolution. It excludes same-source pairs but separate sources can still repeat one underlying event. At most 2,000 currently selected Earth records are compared; at most 200 pairs and 500 ledger rows are rendered. Other coordinate frames are retained for inspection/export and not mapped as Earth points.

No continuous background ingestion, server database, automatic scheduled refresh, universal keys, or persistent multi-user investigation storage is configured. Browser imports survive only the current session; review history is device-local. Export to preserve records. Credentials for additional sources should go into a future server-side secret store, not browser code.

## Expansion

Build source-specific adapters that preserve provenance, units, quality flags, source-vs-observer position, uncertainty, acquisition/retrieval times and raw links. Ingest licensed UAP/context data only under applicable reuse terms. Add a durable spatial database and job queue for scheduled archive mining and historical backfill; use separate detector pipelines for satellite rasters, time series and waveforms. Validate domain-specific baselines before automatic anomaly classification. Facility/conflict proximity is geographic context, not attribution.

## Checks

Run `node tests.mjs` with a modern Node runtime. These verify import validation, geodesic distance, time windows, cross-source screening and coordinate-frame separation.

## Archive snapshot collector

`python3 collect.py --days 30` refreshes raw public API snapshots under `dist/snapshot.json`, retaining the last successful response per source. The browser uses these only after a live request fails and displays snapshot retrieval time and coverage in the source directory. Re-run the collector and redeploy to update hosted snapshots. This is a manual refresh path, not unattended ingestion.
