# Hosted ingestion

ATLAS uses a private Worker, D1 source-health/run-history tables, and R2 science snapshot/history files. The original dashboard is served at `/observatory.html`; `/` redirects there. Source assets live in `public/`; `dist/` is generated. The Site audience must remain owner-private for shared ingestion writers to rely on platform authorization. An Origin check rejects browser writes from other origins.

Supported collector: `POST /api/observatory/refresh`. It retrieves a rolling 30-day USGS M≥2.5 earthquake window (5,000 cap), EONET (500-event cap), DONKI FLR/GST through NASA CCMC's direct public web service, CNEOS fireballs, and the current NOAA Kp window. Failed sources preserve their previous snapshot and last-success time. Each run records status and errors. A database lease prevents overlapping collections. Success snapshots and per-source successful-run archives persist without deployment. No automatic unknown-origin classification is performed.

Read back `GET /api/observatory/health` and `GET /api/observatory/snapshot?file=snapshot.json` (or `live-kp.json`). Owner-private service callers obtain supported service access from the linked Site's `get_site` response and send the returned token only to this Site as `OAI-Sites-Authorization: Bearer <token>`. Never embed credentials in source, schedule prompts, or public/browser files.

Seed is idempotent. `backend-client.cjs` accepts operation JSON on hidden stdin; use `mode=seed` once, then `refresh`, `verify`, or `health`. The client reads authored seed files under `public/`. It does not overwrite existing hosted snapshots. The source registry is generated with `prepare_registry.py` and initialized without overwriting existing health history.

Browser-only PURSUE/AARO/Launch Library and scientific archives requiring credentials remain published snapshots with their original retrieval dates, explicit access states and coverage. Health distinguishes retrieval freshness from observation latency. User imports remain session-local and review notes remain device-local; this phase persists source science snapshots and ingestion history, not shared investigations.

Build: `backend-task.cjs build`. Database schema: `db/schema.ts`; generated migrations under `drizzle/` are immutable once applied. Do not create schema in HTTP handlers. Source science collectors now write to `public/`; validate and publish if updating a manual snapshot. The six hosted-collected feeds update through the API without republishing.
