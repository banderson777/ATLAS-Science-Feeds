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

## Thermal and high-energy expansion

- **GIBS:** live, date-selectable Terra/Aqua true color and Terra daytime land-surface-temperature overlays. Opacity control, optional timeline synchronization, NASA temperature legend, tile status and Worldview link. Uses verified EPSG:3857 WMTS layer metadata. Imagery is context, not a numerical event feed.
- **FIRMS:** session-only map-key field, 1–5 day regional API requests, and direct official CSV import. CSV import/API results preserve footprint, confidence, brightness and fire radiative power metadata. No physical origin is inferred. `firms.py` is an alternate local downloader if browser access fails; it prompts for a key without saving it. A real key is required to validate live authenticated access.
- **CALET/Fermi:** `python3 catalogs.py` fetches the official GCN trigger tables and deduplicates notices by mission trigger ID. Sky directions and detector triggers are never assigned Earth source coordinates. Fermi TGF TAP query is implemented separately for the triggered subset; its TLS certificate verification failed during this build, so that source has no snapshot. The full Fermi offline TGF CSV catalog is not ingested. GCN trigger data are not a substitute for that complete TGF catalog.
- **AppEEARS:** product/layer discovery for ECOSTRESS ECO_L2T_LSTE.002 and Terra MOD11A2.061 / Aqua MYD11A2.061, verified ECOSTRESS metadata fallback, point extraction request download with associated quality layers where available. `appeears.py` submits requests, checks status and downloads results with interactive Earthdata authentication. No extraction was submitted during development, because user credentials are required.
- **Temperature conversion:** `normalize_temperature.py --help` describes column mapping, date parsing, scale/offset and units for AppEEARS point CSVs. It excludes implausible/fill values but does not certify QA or detect anomalies. Review cloud/quality fields before analysis. Date-only values receive one-day time uncertainty.

The gamma catalog snapshot contains 7,260 Fermi and 1,540 CALET unique triggers at collection time, spanning historical records. Use **Show full gamma-ray archive period** in Source directory to expand dates; the default view remains recent observations. Archive snapshots are not continuously refreshed. Run both collectors and redeploy to refresh hosted snapshots. Existing investigation reviews remain device-local.

### Extraction example

Download `task.json` from Data connections, then run:

```sh
python3 appeears.py submit task.json
python3 appeears.py status TASK_ID
python3 appeears.py download TASK_ID --output downloads
python3 normalize_temperature.py downloads/your-point-file.csv --value-column YOUR_LST_COLUMN --latitude-column Latitude --longitude-column Longitude --date-column Date --date-format '%Y-%m-%d' --units Kelvin --product ECO_L2T_LSTE.002 --output temperature-events.json
```

Column names, date format, units and scaling must match the actual export and product metadata. Import `temperature-events.json` through the dashboard. Neither an elevated temperature nor a gamma-ray trigger is automatically an unknown-source anomaly.

The official Fermi offline-search CSV can also be imported under Data connections. This preserves raw catalog fields and time precision but does not infer an atmospheric location from spacecraft coordinates. Related TTE instrument files are FITS; the catalog tables themselves are CSV.
