import { validateInternationalSnapshot, internationalHealthRows } from '../public/international-uap.mjs';
import { kpValue } from '../public/kp.mjs';
import { awarenessResponse } from './awareness.mjs';
import { upstreamJSON } from './upstream.mjs';
import { weatherResponse } from './weather.mjs';
import { volcanoEvents } from '../public/volcano.mjs';
import { validEvent } from '../public/core.mjs';
const json = (x, status = 200) => Response.json(x, { status, headers: { 'Cache-Control': 'no-store' } });
const files = new Set([
  'snapshot.json',
  'environment.json',
  'catalogs.json',
  'uap-sources.json',
  'launches.json',
  'live-kp.json',
  'volcanoes.json',
  'conflicts.json',
  'international-uap.json',
]);
const now = () => new Date().toISOString();
const key = (file) => 'snapshots/' + file;
export function kpEvents(data) {
  const items =
    Array.isArray(data) && Array.isArray(data[0])
      ? data.slice(1).map((row) => Object.fromEntries(data[0].map((k, i) => [k, row[i]])))
      : data;
  if (!Array.isArray(items)) throw Error('Invalid Kp response');
  return items
    .map((r) => {
      const time = String(r.time_tag || '')
          .replace(' ', 'T')
          .replace(/Z?$/, 'Z'),
        value = kpValue(r);
      if (!Number.isFinite(Date.parse(time)) || !Number.isFinite(value) || value < 0 || value > 9)
        return null;
      return {
        id: 'kp:' + time,
        title: 'Planetary geomagnetic Kp ' + value,
        source: 'NOAA SWPC Kp',
        type: 'Magnetic / plasma',
        time,
        intervalEnd: new Date(Date.parse(time) + 3 * 36e5).toISOString(),
        frame: 'space',
        lat: null,
        lon: null,
        coordinateRole: 'unknown',
        mission: 'NOAA geomagnetic monitoring',
        instrument: 'Ground magnetic network',
        product: 'Planetary Kp',
        evidenceKind: 'measurement',
        analysisRole: 'environmental context',
        status: 'Insufficient data',
        temporalCorrelationEligible: false,
        spatialCorrelationEligible: false,
        value,
        units: 'Kp index',
        url: 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json',
        notes:
          'Global three-hour geomagnetic index; no unique Earth-source coordinate. Provisional measurements, not localized anomalies.',
      };
    })
    .filter(Boolean);
}
export function sourceStats(data, kind) {
  let count = 0,
    times = [],
    points = [];
  if (kind === 'usgs') {
    count = data.features.length;
    times = data.features.map((f) => new Date(f.properties.time).toISOString());
    points = data.features
      .map((f) => f.geometry?.coordinates)
      .filter((c) => c?.length >= 2)
      .map((c) => [c[1], c[0]]);
  } else if (kind === 'eonet') {
    count = data.events.length;
    times = data.events.flatMap((e) => e.geometry.map((g) => g.date));
    points = data.events.flatMap((e) =>
      e.geometry.filter((g) => g.type === 'Point').map((g) => [g.coordinates[1], g.coordinates[0]]),
    );
  } else if (kind === 'cneos') {
    count = (data.data || []).length;
    const ix = data.fields.indexOf('date');
    times = (data.data || []).map((r) => r[ix].replace(' ', 'T') + 'Z');
    const i = (k) => data.fields.indexOf(k);
    points = (data.data || [])
      .filter(
        (r) =>
          r[i('lat')] != null &&
          r[i('lon')] != null &&
          String(r[i('lat')]).trim() !== '' &&
          String(r[i('lon')]).trim() !== '',
      )
      .map((r) => [
        Number(r[i('lat')]) * (r[i('lat-dir')] === 'S' ? -1 : 1),
        Number(r[i('lon')]) * (r[i('lon-dir')] === 'W' ? -1 : 1),
      ]);
  } else if (kind === 'kp' || kind === 'volcano') {
    count = data.length;
    times = data.map((e) => e.time);
    points = data
      .filter((e) => e.frame === 'earth' && Number.isFinite(e.lat) && Number.isFinite(e.lon))
      .map((e) => [e.lat, e.lon]);
  } else {
    count = data.length;
    times = data
      .map((e) => e.beginTime || e.startTime)
      .filter(Boolean)
      .map((t) => t.replace(/Z?$/, 'Z'));
  }
  times = times.filter((t) => Number.isFinite(Date.parse(t))).sort((a, b) => Date.parse(a) - Date.parse(b));
  const coords = points.filter((p) => p.every(Number.isFinite));
  return {
    count,
    start: times[0] || null,
    end: times.at(-1) || null,
    located: coords.length,
    geography: coords.length
      ? JSON.stringify({
          south: Math.min(...coords.map((p) => p[0])),
          north: Math.max(...coords.map((p) => p[0])),
          west: Math.min(...coords.map((p) => p[1])),
          east: Math.max(...coords.map((p) => p[1])),
        })
      : 'No unique Earth-source point or no coordinates in response',
  };
}
async function upsert(db, s) {
  await db
    .prepare(
      `INSERT INTO source_health(id,file,category,refresh_mode,scope,last_attempt,last_success,data_start,data_end,record_count,document_count,located_count,sky_count,stale_after_hours,state,last_error,geography,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET file=excluded.file,category=excluded.category,refresh_mode=excluded.refresh_mode,scope=excluded.scope,last_attempt=excluded.last_attempt,last_success=excluded.last_success,data_start=excluded.data_start,data_end=excluded.data_end,record_count=excluded.record_count,document_count=excluded.document_count,located_count=excluded.located_count,sky_count=excluded.sky_count,stale_after_hours=excluded.stale_after_hours,state=excluded.state,last_error=excluded.last_error,geography=excluded.geography,updated_at=excluded.updated_at`,
    )
    .bind(
      s.id,
      s.file,
      s.category,
      s.refreshMode,
      s.scope,
      s.lastAttempt || null,
      s.lastSuccess || null,
      s.start || null,
      s.end || null,
      s.count || 0,
      s.documents || 0,
      s.located || 0,
      s.sky || 0,
      s.staleAfterHours || null,
      s.state,
      s.error || null,
      s.geography || null,
      now(),
    )
    .run();
}
async function getJSON(bucket, file) {
  const x = await bucket.get(key(file));
  return x ? JSON.parse(await x.text()) : null;
}

async function refresh(env) {
  const db = env.DB,
    bucket = env.BUCKET,
    started = now(),
    id = crypto.randomUUID(),
    lease = Date.now();
  const locked = await db
    .prepare(
      'INSERT INTO ingestion_control(id,lease_until) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET lease_until=excluded.lease_until WHERE ingestion_control.lease_until<? RETURNING id',
    )
    .bind('refresh', lease + 180000, lease)
    .first();
  if (!locked) return json({ error: 'An ingestion run is already active' }, 409);
  try {
    const snapshot = await getJSON(bucket, 'snapshot.json');
    if (!snapshot?.feeds) return json({ error: 'Initial snapshot seeding is required' }, 409);
    await db
      .prepare('INSERT INTO ingestion_runs(id,started_at,state,summary) VALUES(?,?,?,?)')
      .bind(id, started, 'running', '[]')
      .run();
    const end = started.slice(0, 10),
      start = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
    const specs = [
      {
        id: 'NASA EONET Volcanoes',
        category: 'Volcanic activity',
        kind: 'volcano',
        url: `https://eonet.gsfc.nasa.gov/api/v3/events?category=volcanoes&status=all&start=${start}&end=${end}&limit=5000`,
      },
      {
        id: 'USGS Earthquakes',
        category: 'Seismic',
        kind: 'usgs',
        url: `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&starttime=${start}&endtime=${end}T23:59:59&minmagnitude=2.5&limit=5000&orderby=time`,
      },
      {
        id: 'NASA EONET',
        category: 'Natural hazards / Fire',
        kind: 'eonet',
        url: `https://eonet.gsfc.nasa.gov/api/v3/events?status=all&start=${start}&end=${end}&limit=500`,
      },
      {
        id: 'NASA DONKI FLR',
        category: 'Space weather',
        kind: 'donki',
        url: `https://ccmc.gsfc.nasa.gov/DONKI/WS/get/FLR?startDate=${start}&endDate=${end}`,
      },
      {
        id: 'NASA DONKI GST',
        category: 'Space weather',
        kind: 'donki',
        url: `https://ccmc.gsfc.nasa.gov/DONKI/WS/get/GST?startDate=${start}&endDate=${end}`,
      },
      {
        id: 'NASA CNEOS fireballs',
        category: 'Other',
        kind: 'cneos',
        url: `https://ssd-api.jpl.nasa.gov/fireball.api?date-min=${start}&date-max=${end}`,
      },
      {
        id: 'NOAA SWPC Kp',
        category: 'Magnetic / plasma',
        kind: 'kp',
        url: 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json',
      },
    ];
    const results = [];
    for (const s of specs) {
      results.push(
        await (async () => {
          const attempted = now(),
            file =
              s.kind === 'kp' ? 'live-kp.json' : s.kind === 'volcano' ? 'volcanoes.json' : 'snapshot.json';
          try {
            let data = await upstreamJSON(s.url, bucket, { timeout: 10000 });
            if (s.kind === 'kp') data = kpEvents(data);
            if (s.kind === 'volcano') {
              const previous = await getJSON(bucket, 'volcanoes.json');
              if (!previous?.events) throw Error('Volcano backfill not initialized; no data overwritten');
              const merged = new Map(previous.events.map((e) => [e.id, e]));
              for (const e of volcanoEvents(data)) merged.set(e.id, { ...e, retrievedAt: now() });
              data = [...merged.values()];
              if (data.length > 20000)
                throw Error('Volcano catalog retention cap reached; previous data retained');
            }
            if (
              (s.kind === 'usgs' && !Array.isArray(data.features)) ||
              (s.kind === 'eonet' && !Array.isArray(data.events)) ||
              (s.kind === 'donki' && !Array.isArray(data)) ||
              (s.kind === 'cneos' && !Array.isArray(data.fields))
            )
              throw Error('Unexpected source schema');
            const stats = sourceStats(data, s.kind),
              retrieved = now(),
              entry = { url: s.url, data, retrievedAt: retrieved, start, end };
            if (s.kind === 'kp' || s.kind === 'volcano') {
              await bucket.put(
                key(file),
                JSON.stringify({
                  events: data,
                  retrievedAt: retrieved,
                  start: stats.start,
                  end: stats.end,
                  scope:
                    s.kind === 'volcano'
                      ? 'Retained EONET backfill plus rolling 30-day additions. Catalog reports are not independent eruptions.'
                      : 'Current provider Kp window',
                }),
              );
            } else snapshot.feeds[s.id] = entry;
            await bucket.put(
              'history/' + encodeURIComponent(s.id) + '/' + id + '.json',
              JSON.stringify(entry),
            );
            const health = {
              ...s,
              file,
              refreshMode: 'scheduled',
              scope:
                s.kind === 'volcano'
                  ? 'Retained curated backfill plus rolling 30-day additions; not a complete eruption history'
                  : s.kind === 'kp'
                    ? 'Current provider three-hour index window; no Earth point'
                    : `Rolling ${start} through ${end}; ${s.kind === 'usgs' ? 'M≥2.5, capped at 5,000 records' : s.kind === 'eonet' ? 'capped at 500 hazard records' : 'public source coverage'}`,
              lastAttempt: attempted,
              lastSuccess: retrieved,
              start: stats.start,
              end: stats.end,
              count: stats.count,
              located: stats.located,
              geography: stats.geography,
              staleAfterHours: 18,
              state: stats.count ? 'available' : 'empty',
            };
            return { source: s.id, state: stats.count ? 'available' : 'empty', count: stats.count, health };
          } catch (e) {
            await db
              .prepare('UPDATE source_health SET last_attempt=?,state=?,last_error=?,updated_at=? WHERE id=?')
              .bind(attempted, 'error_retaining_previous', String(e.message).slice(0, 250), now(), s.id)
              .run();
            return {
              source: s.id,
              state: 'error_retaining_previous',
              error: String(e.message).slice(0, 250),
            };
          }
        })(),
      );
    }
    await bucket.put(key('snapshot.json'), JSON.stringify(snapshot));
    for (const result of results) {
      if (result.health) {
        await upsert(db, result.health);
        delete result.health;
      }
    }
    const state = results.every((x) => x.state !== 'error_retaining_previous') ? 'complete' : 'partial';
    await db
      .prepare('UPDATE ingestion_runs SET finished_at=?,state=?,summary=? WHERE id=?')
      .bind(now(), state, JSON.stringify(results), id)
      .run();
    return json({ runId: id, state, results });
  } catch (e) {
    await db
      .prepare('UPDATE ingestion_runs SET finished_at=?,state=?,summary=? WHERE id=?')
      .bind(now(), 'failed', JSON.stringify({ error: String(e.message).slice(0, 250) }), id)
      .run();
    return json({ runId: id, error: 'Ingestion failed; inspect run history' }, 500);
  } finally {
    await db
      .prepare('DELETE FROM ingestion_control WHERE id=? AND lease_until=?')
      .bind('refresh', lease + 180000)
      .run();
  }
}
export async function handleObservatory(request, env) {
  if (!env.DB || !env.BUCKET) return json({ error: 'Persistent bindings unavailable' }, 503);
  const url = new URL(request.url);
  if (
    request.method === 'POST' &&
    request.headers.get('Origin') &&
    request.headers.get('Origin') !== url.origin
  )
    return json({ error: 'Cross-origin writes rejected' }, 403);
  const action = url.pathname.split('/').at(-1);
  try {
    if (action === 'awareness' && request.method === 'GET')
      return await awarenessResponse(
        env.BUCKET,
        url.searchParams.get('station') || '',
        Number(url.searchParams.get('hours') ?? 24),
        Number(url.searchParams.get('radius') ?? 100),
      );
    if (action === 'weather' && request.method === 'GET') return await weatherResponse(url, env.BUCKET);
    if (request.method === 'GET' && action === 'health') {
      const sources = await env.DB.prepare('SELECT * FROM source_health ORDER BY category,id').all(),
        runs = await env.DB.prepare('SELECT * FROM ingestion_runs ORDER BY started_at DESC LIMIT 20').all();
      return json({ sources: sources.results, runs: runs.results, asOf: now() });
    }
    if (request.method === 'GET' && action === 'snapshot') {
      const file = url.searchParams.get('file');
      if (!files.has(file)) return json({ error: 'Unsupported snapshot' }, 400);
      const object = await env.BUCKET.get(key(file));
      return object
        ? new Response(object.body, {
            headers: {
              'Content-Type': 'application/json',
              'Cache-Control': 'no-store',
              ETag: object.httpEtag,
            },
          })
        : json({ error: 'Snapshot not initialized; use published fallback' }, 404);
    }
    // Shared ingestion endpoints rely on the platform boundary of this owner-private Site.
    // Never publish these writers under a public/shared audience without separate authorization.
    if (request.method === 'POST' && action === 'refresh') return refresh(env);
    if (request.method === 'POST' && action === 'seed') {
      const file = url.searchParams.get('file');
      if (!files.has(file)) return json({ error: 'Unsupported snapshot' }, 400);
      const text = await request.text();
      if (text.length > 24000000) return json({ error: 'Snapshot exceeds 24 MB' }, 413);
      const data = JSON.parse(text);
      if (!data || typeof data !== 'object') return json({ error: 'Invalid snapshot' }, 400);
      if (file === 'international-uap.json' && !validateInternationalSnapshot(data))
        return json({ error: 'International snapshot schema rejected' }, 400);
      const groups = ['snapshot.json'].includes(file)
        ? null
        : ['live-kp.json', 'launches.json', 'volcanoes.json', 'conflicts.json'].includes(file)
          ? [data.events]
          : data.sources
            ? Object.values(data.sources).map((s) => s.events || [])
            : null;
      if (
        (file === 'snapshot.json' && !data.feeds) ||
        (file !== 'snapshot.json' &&
          (!groups || !groups.every((rows) => Array.isArray(rows) && rows.every(validEvent))))
      )
        return json({ error: 'Snapshot schema rejected' }, 400);
      if (await env.BUCKET.head(key(file))) return json({ state: 'already_initialized', file });
      await env.BUCKET.put(key(file), text);
      return json({ state: 'initialized', file, bytes: text.length });
    }
    if (request.method === 'POST' && action === 'international-uap-import') {
      const text = await request.text();
      if (text.length > 24000000) return json({ error: 'Snapshot exceeds 24 MB' }, 413);
      const data = JSON.parse(text);
      if (!validateInternationalSnapshot(data))
        return json({ error: 'International snapshot rejected; previous records retained' }, 400);
      const previous = await getJSON(env.BUCKET, 'international-uap.json');
      if (previous)
        await env.BUCKET.put(
          'history/international-uap/' + now().replace(/[:.]/g, '-') + '.json',
          JSON.stringify(previous),
        );
      await env.BUCKET.put(key('international-uap.json'), text);
      for (const row of internationalHealthRows(data)) await upsert(env.DB, row);
      return json({
        state: 'stored',
        sources: Object.fromEntries(
          Object.entries(data.sources).map(([name, s]) => [
            name,
            { events: s.events.length, documents: s.documents.length, located: s.locatedCount },
          ]),
        ),
      });
    }
    if (request.method === 'POST' && action === 'nuforc-access') {
      const data = await getJSON(env.BUCKET, 'uap-sources.json');
      if (!data?.sources) return json({ error: 'UAP registry not initialized' }, 409);
      const source = data.sources.NUFORC || { events: [] };
      const note =
        'Written NUFORC permission or a licensed export covering this use is required. Source links and authorized CSV import are available; no automated report collection is configured.';
      Object.assign(source, {
        status: 'permission_required',
        url: 'https://nuforc.org/databank/',
        termsURL: 'https://nuforc.org/terms/',
        lastAccessReviewAt: now(),
        lastError: note,
        accessNote:
          'Access terms reviewed 2026-10-28. Imported exports stay in the browser session and must follow the granted license.',
      });
      data.sources.NUFORC = source;
      await env.BUCKET.put(key('uap-sources.json'), JSON.stringify(data));
      await env.DB.prepare(
        'UPDATE source_health SET state=?,refresh_mode=?,scope=?,last_error=?,updated_at=? WHERE id=?',
      )
        .bind('permission_required', 'licensed/manual', note, note, now(), 'NUFORC')
        .run();
      return json({
        source: 'NUFORC',
        state: 'permission_required',
        preservedReportCount: (source.events || []).length,
      });
    }
    if (request.method === 'POST' && action === 'registry') {
      const rows = await request.json();
      if (!Array.isArray(rows) || rows.length > 100) return json({ error: 'Invalid registry' }, 400);
      for (const s of rows) {
        if (typeof s.id !== 'string' || !files.has(s.file))
          return json({ error: 'Invalid registry source' }, 400);
        const old = await env.DB.prepare('SELECT id FROM source_health WHERE id=?').bind(s.id).first();
        if (!old) await upsert(env.DB, s);
      }
      return json({ initialized: rows.length });
    }
    return json({ error: 'Not found' }, 404);
  } catch (e) {
    return json({ error: String(e.message).slice(0, 250) }, 500);
  }
}
