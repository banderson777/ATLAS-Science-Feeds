> [!IMPORTANT]
> Note that this project has been wholly created by AI. AI can make mistakes, come to incorrect conclusions, have hallucinations, be poisoned with bad data, etc., and its results need human validation and verification. This platform is an experiment, and available for entertainment purposes only, and in no way claims to be accurate in its findings, uses, tests, evaluations, or in any other respect. Additionally, it may not be secure, and so should not be used to hold proprietary data. It may, perhaps, serve as a somewhat useful way to explore ideas, can be freely forked to create more useful platforms, etc. under the Apache 2.0 license.

# EARTH ATLAS Event Observatory

## License

EARTH ATLAS original source code and documentation are available under the [Apache License, Version 2.0](LICENSE) (SPDX `Apache-2.0`). You may use, fork, modify, and redistribute the project under its terms. When redistributing it, include a copy of the license, retain applicable attribution notices, and mark modified files. The software is provided on an “AS IS” basis, without warranties or conditions of any kind, as described in the license.

Third-party software, maps, observations, and imported datasets retain their respective licenses and usage terms. See the [Sites Vite plugin notice](scripts/vite/sites-vite-plugin.LICENSE), the [shadcn notice](vendor/shadcn-tailwind-4.13.0.LICENSE.md), and the provider links in the observatory for attribution and reuse terms.

## Persistent backend upgrade

ATLAS now runs as a private Worker with D1 source-health/run history and R2 snapshots. The dashboard source lives in `public/`; `dist/` is generated. See `INGESTION.md` for current build, storage, refresh, and service-access operations. Earlier static-preview commands below describe the historical build and are superseded by that guide.

## Static preview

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

Correlation is a screening tool, not a significance test. It uses point coordinates without uncertainty propagation, observing-exposure correction, propagation models, or definitive cross-catalog duplicate resolution. It excludes same-source pairs but separate sources can still repeat one underlying event. All eligible Earth records are compared using time and latitude indexing. Searches above 100,000 matching pairs require narrower filters. at most 200 pairs and 500 ledger rows are rendered. Other coordinate frames are retained for inspection/export and not mapped as Earth points.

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

## PACE integration

The imagery selector includes OCI chlorophyll-a, OCI/HARP2/SPEXone true color, and OCI photosynthetically available radiation, using verified NASA GIBS EPSG:3857 layer IDs. Chlorophyll and light layers show NASA color legends. Images are context and are not included in event counts. No aerosol numerical product is inferred from true-color imagery.

**Data connections → PACE** provides instrument/collection selection, processing version, coverage, live CMR granule searches for the current map region and main date range (50-result display cap), original data links and downloadable `pace-request.json`. `pace_discover.py` refreshes the paginated public collection metadata snapshot; 134 collections were found at build time. CMR discovery covers standard/provisional products, not necessarily all diagnostic/test products. Downloading numerical science files requires Earthdata Login. No authenticated PACE download was performed during development.

The Python client and dependency list are downloadable from the app:

```sh
python3 -m pip install -r requirements-pace.txt
python3 pace.py search pace-request.json --limit 10
python3 pace.py download pace-request.json --output pace-data --limit 50
python3 pace.py extract FILE.nc --variable chlor_a --latitude 40 --longitude -70 --time 2026-10-25T12:00:00Z --version 3.2 --product PACE_OCI_L3M_BGC --output pace.csv
```

`pace.py extract` supports mapped Level-3 files with one-dimensional latitude/longitude and a scalar variable after point selection. It does not process Level-2 swath geolocation, spectra with extra dimensions, or every PACE product. Time must be supplied explicitly with UTC/offset and must reflect the actual acquisition or composite reference time. Default time uncertainty is one day; adjust for the product. Xarray handles CF fill values and scale/offset. File processing-version metadata, when present, must match the supplied version.

Extracted measurements default to `quality_pass=false`. A documented quality variable and rejection bitmask can be supplied with `--quality-variable FLAGS --reject-mask MASK`; the user must ensure the mask covers the product's relevant conditions. Alternatively review the original product quality before editing quality_pass in the CSV. Numerical validity alone does not certify quality. All samples retain units, product, instrument, version, granule ID, time and quality notes.

**Candidate screening** is opt-in and uses imported PACE CSVs only. Groups are separated by exact coordinate, metric, units, processing version, product and instrument. A point needs at least the user-selected number of earlier quality-passed independent samples (default 10; rolling maximum 100). Duplicate timestamps/granules are excluded. A candidate must exceed both a median/MAD threshold (default 5 robust deviations) and a minimum absolute change (default 0.1 in the supplied units). Zero-spread baselines are skipped. Candidates receive `Unknown source`, detector settings, baseline statistics, dates and the original observation ID. They are not evidence of toxicity, harmful blooms, pollution or a particular emitter. Seasonal baselines, exposure/coverage corrections and causation are not modeled. Re-running screening replaces previous PACE screening results, with persisted reviews reapplied by observation ID.

PACE imports remain session-local; export records to preserve observations and derived candidates. Public imagery and metadata discovery work without a password; local authenticated downloads use interactive login with credential persistence disabled. There is no unattended PACE ingestion job.

Checks: JavaScript quality/baseline/provenance tests; Python request validation and mapped NetCDF extraction tests; browser checks for real GIBS tiles, public CMR query completion, request download, CSV import and screening. Synthetic samples exist only in test processes, not deployed observation data.

## Mission and coverage controls

Mission / observing program → Instrument → Product / observation filters operate on the same event selection as dates, category, source, status, map area and timeline. Options show total loaded counts; zero-count known missions remain selectable with an explanation of their access state. EONET and DONKI are labeled aggregated/multi-mission programs; unknown source spacecraft are never guessed. FIRMS sensor products and explicit satellite fields distinguish Terra, Aqua, Suomi NPP, NOAA-20 and NOAA-21. AppEEARS product prefixes distinguish Terra/Aqua/ECOSTRESS. PACE imports retain their instrument and product. Imported normalized JSON may specify mission/instrument/product explicitly. Exports include those attribution fields and mission filter settings.

The ledger and inspector show mission/instrument attribution. Choosing a mission disables unrelated imagery options and clears an incompatible active overlay. Images remain separate from event counts. A map summary distinguishes located Earth records from sky/space/unlocalized records in the ledger.

Each category shows matching / total loaded counts. Expand Data coverage for the implemented access mode, pending adapters and import requirements. Air pollution, ocean/water and UAP categories are not automatically populated: numerical PACE data requires import, other environmental adapters remain pending, and no UAP database is connected. Empty selections explain whether ingestion is missing or existing records were filtered out; a full-date-range action can reveal loaded records without changing mission/category selections.

## UAP connections

**UAP research** loads a published snapshot from the official U.S. National Archives sanitized Project Blue Book case-file metadata index and links to FAA, NRC, ODNI and DoD document collections. It does not download the very large media bundles or copy witness narratives. Use **Show UAP archive in map & timeline** to select UAP records and their historical date range. The default recent date range will not show historical case references.

These are **archival case references**, not independently verified sightings. Structured case coverage periods are retained; when absent, a month/year explicitly present in a catalog title can supply a case reference period, with its provenance labeled. Document creation/release dates are not substituted. Undated or unsupported references remain in the separate document list, not the event timeline. File counts are not counts of independent observations. The source export contains one missing comma between otherwise valid top-level JSON objects; the collector decodes complete objects sequentially, records the separator defect, and never repairs field values.

Where an exact, unambiguous US city/state name matches the openly licensed GeoNames cities15000 gazetteer, a **city reference point** is shown as a hollow marker. It is not an object localization. Ambiguous, small-town, military-site and non-US names remain unmapped. GeoNames attribution and source IDs are retained. There is no invented numeric uncertainty radius.

Approximate UAP report references are **excluded from default proximity correlations**. Optional **Include approximate UAP report context** compares case date intervals and city reference-point distances, labeling matches as context-only. This does not establish coincident physical events, source locations, causation or anomaly confirmation. Authorized imported reports can carry an explicit source-localization/precision review flag; unreviewed reports stay excluded by default.

`python3 uap_collect.py` refreshes official metadata and the gazetteer. It retains the last good case snapshot on collection failure. It is a manual collector, not a live surveillance subscription. Metadata for agency collections is not added as sighting events. Published snapshot freshness and source access states are shown in UAP research.

Connection limits verified during this build:

- **GEIPAN:** official CSV download endpoints return HTTP 404. Authorized normalized CSV import is supported, preserving original classifications. Its terms limit copying to private/educational purposes with CNES credit; no GEIPAN database was fetched or republished.
- **NUFORC:** automated requests returned HTTP 403. No official API was verified. Authorized export import is supported; no scraping or third-party scraped substitutes are included.
- **MUFON:** requires appropriate membership/access and reuse permission. No CMS data was retrieved.
- **AARO:** the public case index returned HTTP 403 in this environment. Original official links and authorized import remain available.

Authorized report CSVs require `id,title,occurred_at` with timezone-aware occurrence time. Optional fields include location, coordinates, original classification, reported/published times and uncertainty. No source date is silently interpreted as an occurrence timestamp. GEIPAN A maps to Known source, D/D1/D2 to Unknown source, and B/C to Insufficient data while keeping their distinct original classifications. Imports remain session-local; export to preserve them. Source access restrictions are not bypassed.

Date filters use interval overlap for archival case reference periods, so a month-only case remains visible when the selected window covers the middle of that month. Exact observations retain point-in-time filtering.

Official UAP release indexes: run `capture-uap-index.cjs` with the installed Windows Node/Edge runtime from this checkout, then `python3 official_uap_collect.py`, validate, and republish. Browser capture uses ordinary access and stops on HTTP errors; it does not spoof identity or download media bundles. Captures stay checkout-local. The normalizer retains all file references, accepts only explicit day/month/year incident dates for timeline projections, preserves pairing fields, and reuses exact city/state GeoNames reference matches. File references are not deduplicated physical sightings. AARO descriptions retain official assessments; an entry in the UAP category does not imply an unresolved or anomalous object. These are published snapshots, not scheduled live refreshes. NARA API access still requires a separate key and is not needed by these collectors.

Orbital map references: `python3 orbit_collect.py --days 120` reads small public NASA HEASARC-mirror Fermi TCAT FITS headers, validates TRIGTIME against the GCN trigger ID, and attaches a separate `orbitReference`. GEO_LAT/GEO_LONG are detector subpoints at trigger, not celestial or atmospheric source localizations. Display diamonds are optional, do not change the original coordinate frame, and cannot enter Earth proximity correlations. No altitude, field of view, or uncertainty radius is invented. Missing CALET/other orbital positions remain unmapped. Standard catalog refresh retains these references; rerun the orbit collector and republish to extend coverage.

Event-source viewing: Earth records retain their reported source/footprint/observer roles. Orbital references are off by default. `Sky sources` plots validated celestial RA/Dec separately from Earth coordinates, using the same active filters and timeline cutoff. The Fermi GCN directions are J2000. GBM numeric angular-error radii are drawn as spherical small-circle boundaries with RA seam breaks; no LAT arcminute conversion or confidence/systematic correction is guessed. An angular direction supplies no source distance. Earth uncertainty circles require an explicit positive `locationUncertaintyKm` on a source-role record. No celestial position is projected onto Earth. Terrestrial gamma-ray source localization still requires independently supplied localization/lightning data; it is not derived from the spacecraft subpoint.

Category discovery: the five prominent category buttons reset filters, select all loaded dates for that category, and route to Earth, sky, or activity views. Space-weather counts and planetary Kp are plotted without artificial map coordinates. Kp plots preserve the measured 0–9 values and break gaps over six hours. UAP references remain file/case references rather than independent incident counts; unparseable/future incident dates stay in document metadata and do not stretch the timeline. Launch coverage is the latest 100 completed launches in the published capture, at reported launch pads, not trajectories or aircraft surveillance. Refresh with ordinary Edge using `launch-capture.cjs`, then `python3 launch_collect.py`, validate and republish. Launch Library permits 15 unauthenticated API requests/hour; one capture makes two requests. No image assets are copied. Fireballs are categorized as Other, not aircraft/launches.
