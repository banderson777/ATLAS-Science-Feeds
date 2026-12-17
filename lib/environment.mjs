import { upstreamJSON } from './upstream.mjs';
import { km } from '../public/core.mjs';

export function parseDrap(text) {
  const valid = text.match(/Product Valid At\s*:\s*(\d{4}-\d\d-\d\d) (\d\d:\d\d) UTC/);
  const lines = text.split(/\r?\n/);
  const columns = lines
    .find((line) => /^\s*-178\s/.test(line))
    ?.trim()
    .split(/\s+/)
    .map(Number);
  const rows = lines
    .filter((line) => line.includes('|'))
    .map((line) => {
      const [lat, values] = line.split('|');
      return { lat: Number(lat), values: values.trim().split(/\s+/).map(Number) };
    });
  if (!valid || columns?.length !== 90 || rows.length !== 90 || rows.some((row) => row.values.length !== 90))
    throw Error('Incomplete NOAA D-RAP grid');
  return {
    time: valid[1] + 'T' + valid[2] + ':00Z',
    columns,
    rows,
    warnings: lines.filter((line) => /Warning\s*:\s*\S/.test(line)).map((line) => line.replace(/^#\s*/, '')),
  };
}

export function metAlerts(data) {
  if (!Array.isArray(data.features)) throw Error('Missing MET Norway warning features');
  return {
    features: data.features
      .filter((f) => f.properties?.status === 'Actual')
      .map((f) => {
        const p = f.properties;
        const [onset, expires] = f.when?.interval || [];
        return {
          geometry: f.geometry,
          properties: {
            event: p.eventAwarenessName || p.event,
            onset,
            expires,
            headline: p.title,
            severity: p.severity,
            instruction: p.instruction,
            web:
              p.resources?.find((r) => r.description === 'CAP file')?.uri || 'https://www.yr.no/en/warnings',
          },
        };
      }),
  };
}

export function disasters(data) {
  if (!Array.isArray(data.features)) throw Error('Missing GDACS events');
  return data.features
    .map((f) => f.properties)
    .filter((p) => ['Orange', 'Red'].includes(p?.alertlevel) && p.url?.report && p.datemodified)
    .map((p) => ({
      title: p.name || p.eventname,
      level: p.alertlevel,
      updated: p.datemodified,
      url: p.url.report,
    }));
}

export function stationIntensity(grid, site) {
  const { x, y } = grid.domain?.axes || {},
    range = grid.ranges?.MMI;
  if (
    !x ||
    !y ||
    range?.axisNames?.join() !== 'y,x' ||
    range.shape?.join() !== [y.num, x.num].join() ||
    range.values?.length !== x.num * y.num
  )
    return null;
  function cell(axis, value) {
    const position = (value - axis.start) / (axis.stop - axis.start);
    return position >= 0 && position <= 1 ? Math.round(position * (axis.num - 1)) : null;
  }
  const col = cell(x, site.lon) ?? cell(x, site.lon + 360) ?? cell(x, site.lon - 360),
    row = cell(y, site.lat);
  if (col === null || row === null) return null;
  const value = range.values[row * x.num + col];
  return Number.isFinite(value) && value >= 1 && value <= 12 ? value : null;
}

export async function shakeMaps(bucket, features, station, hours, radius) {
  const candidates = features
    .filter((f) => {
      const p = f.properties,
        coords = f.geometry?.coordinates;
      return (
        Number.isFinite(p?.mmi) &&
        p.time >= Date.now() - hours * 3600000 &&
        coords &&
        km(station, { lat: coords[1], lon: coords[0] }) <= radius &&
        /^[a-z0-9_-]+$/i.test(f.id)
      );
    })
    .sort((a, b) => b.properties.mmi - a.properties.mmi);
  const estimates = [];
  for (const f of candidates.slice(0, 3)) {
    const key = 'awareness/shaking/' + f.id + '.json';
    try {
      const saved = await bucket.get(key);
      let grid = saved ? await saved.json() : null;
      if (!grid || grid.updated !== f.properties.updated || !grid.updated) {
        const detail = await upstreamJSON(
          'https://earthquake.usgs.gov/earthquakes/feed/v1.0/detail/' + f.id + '.geojson',
          bucket,
          { timeout: 6000 },
        );
        const url =
          detail.properties?.products?.shakemap?.[0]?.contents?.['download/coverage_mmi_low_res.covjson']
            ?.url;
        if (!url || new URL(url).origin !== 'https://earthquake.usgs.gov')
          throw Error('No USGS intensity grid');
        const coverage = await upstreamJSON(url, bucket, { timeout: 6000 });
        grid = { updated: f.properties.updated, coverage, url };
        if (coverage.ranges?.MMI) await bucket.put(key, JSON.stringify(grid));
      }
      estimates.push({ id: f.id, url: grid.url, mmi: stationIntensity(grid.coverage, station) });
    } catch {
      estimates.push({ id: f.id, mmi: null });
    }
  }
  return { estimates, eligible: candidates.length };
}

// Distances describe reporting airports, never individual flashes.
export async function aviationWeather(bucket, station) {
  const key = 'awareness/metar-' + station.id + '.json';
  const cached = await (await bucket.get(key))?.json();
  const age = Date.now() - Date.parse(cached?.retrievedAt);
  if (age >= 0 && age < 600000) return { ...cached, cached: true };
  const span = 1 / Math.cos((station.lat * Math.PI) / 180);
  const bbox = [
    station.lat - 1,
    Math.max(-180, station.lon - span),
    station.lat + 1,
    Math.min(180, station.lon + span),
  ]
    .map((n) => n.toFixed(3))
    .join(',');
  const url = 'https://aviationweather.gov/api/data/metar?bbox=' + bbox + '&format=json&hours=2';
  const meta = {
    id: 'NOAA Aviation Weather Center',
    url,
    scope: 'Airport observations within 100 km of the selected reference, past two hours.',
  };
  try {
    const rows = await upstreamJSON(url, bucket, { timeout: 7000 });
    if (!Array.isArray(rows)) throw Error('No usable airport observations');
    const data = rows
      .filter(
        (r) => Number.isFinite(r.lat) && Number.isFinite(r.lon) && Number.isFinite(r.obsTime) && r.rawOb,
      )
      .map((r) => ({
        airport: r.icaoId,
        time: new Date(r.obsTime * 1000).toISOString(),
        distance: km(station, r),
        raw: r.rawOb,
      }))
      .filter((r) => r.distance <= 100);
    const result = { ...meta, data, retrievedAt: new Date().toISOString(), stale: false };
    await bucket.put(key, JSON.stringify(result));
    return result;
  } catch (error) {
    return { ...(cached || meta), stale: true, error: error.message };
  }
}
