import { violenceTypes, isViolenceEvent } from './violence.mjs';
import { absorption, weatherOutlook } from './conditions.mjs';
import { km, inTimeWindow, correlationEligible } from './core.mjs';
const DAY = 86400000;
const utc = (e) => new Date(Date.parse(e.time)).toISOString();
export const reportMethods = {
  space: {
    url: 'https://www.spaceweather.gov/impacts/hf-radio-communications',
    text: 'Solar activity can affect HF propagation and navigation. Effects depend on phenomenon, geography, path and frequency; a bulletin is not evidence of a station outage.',
  },
  weather: {
    url: 'https://www.itu.int/rec/R-REC-P.618/en',
    text: 'Earth-space propagation effects depend on frequency, elevation angle and path conditions. Radar pixels or regional humidity alone do not quantify link loss.',
  },
};
export const isBroadStation = (s) => ['region', 'locality'].includes(s.precision);
export const contextRecord = (e) =>
  e.analysisRole === 'environmental context' ||
  ['measurement', 'model estimate', 'archival case index'].includes(String(e.evidenceKind).toLowerCase());
export function reportRecords(events, { from, to, type = '', source = '', includeContext = false } = {}) {
  const start = Date.parse(from + 'T00:00:00Z'),
    end = Date.parse(to + 'T23:59:59.999Z');
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end)
    throw Error('Choose a valid report date range.');
  return [
    ...new Map(
      events
        .filter(
          (e) =>
            inTimeWindow(e, start, end) &&
            (!type || e.type === type) &&
            (!source || e.source === source) &&
            (includeContext || !contextRecord(e)),
        )
        .map((e) => [e.id, e]),
    ).values(),
  ];
}
function tally(rows, key) {
  const m = new Map();
  for (const e of rows) {
    const k = key(e);
    m.set(k, (m.get(k) || 0) + 1);
  }
  return [...m]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}
export function historical(rows, from, to) {
  const span = (Date.parse(to) - Date.parse(from)) / DAY,
    unit = span <= 90 ? 'day' : span <= 3650 ? 'month' : 'year',
    size = unit === 'day' ? 10 : unit === 'month' ? 7 : 4;
  return {
    unit,
    bins: tally(rows, (e) => utc(e).slice(0, size)).sort((a, b) => a.label.localeCompare(b.label)),
    categories: tally(rows, (e) => e.type),
    sources: tally(rows, (e) => e.source),
    datedBy: 'Record start date; long intervals and repeated observations can distort counts.',
  };
}
export function seasonal(rows) {
  const years = [...new Set(rows.map((e) => utc(e).slice(0, 4)))].sort(),
    months = Array.from({ length: 12 }, (_, i) => ({
      label: new Date(Date.UTC(2000, i, 1)).toLocaleString('en', { month: 'short', timeZone: 'UTC' }),
      count: 0,
      years: new Set(),
    }));
  for (const e of rows) {
    const i = Number(utc(e).slice(5, 7)) - 1;
    if (i >= 0 && i < 12) {
      months[i].count++;
      months[i].years.add(utc(e).slice(0, 4));
    }
  }
  return {
    years,
    months: months.map((m) => ({ ...m, years: [...m.years] })),
    hasThreeReportingYears: years.length >= 3,
    note: 'Descriptive month-of-year record counts, not exposure-normalized rates or proof of seasonality. Different source histories, incomplete years and changing reporting can create apparent peaks. Global calendar months mix hemispheres; use the dashboard geographic selection for regional comparisons.',
  };
}
function median(values) {
  const a = [...values].sort((x, y) => x - y);
  return a.length
    ? a.length % 2
      ? a[Math.floor(a.length / 2)]
      : (a[a.length / 2 - 1] + a[a.length / 2]) / 2
    : null;
}
export function recurring(rows, minDays = 3) {
  const groups = new Map();
  let excluded = 0;
  for (const e of rows) {
    if (
      e.frame !== 'earth' ||
      !Number.isFinite(e.lat) ||
      !Number.isFinite(e.lon) ||
      Date.parse(e.intervalEnd || e.time) - Date.parse(e.time) >= DAY ||
      (e.type === 'UAP report' &&
        (e.temporalCorrelationEligible !== true || e.spatialCorrelationEligible !== true))
    ) {
      excluded++;
      continue;
    }
    const cell = [Math.floor(e.lat * 2) / 2, Math.floor(e.lon * 2) / 2],
      key = [e.source, e.type, ...cell].join('|'),
      g = groups.get(key) || { source: e.source, type: e.type, cell, events: [], days: new Set() };
    g.events.push(e);
    g.days.add(utc(e).slice(0, 10));
    groups.set(key, g);
  }
  return {
    excluded,
    groups: [...groups.values()]
      .filter((g) => g.days.size >= minDays)
      .map((g) => {
        const days = [...g.days].sort(),
          gaps = days.slice(1).map((d, i) => (Date.parse(d) - Date.parse(days[i])) / DAY);
        return {
          ...g,
          days,
          medianGapDays: median(gaps),
          spreadDays: median(gaps.map((x) => Math.abs(x - median(gaps)))),
        };
      })
      .sort((a, b) => b.days.length - a.days.length)
      .slice(0, 100),
    note: 'Same-source/category records in 0.5° geographic cells on distinct UTC days. Cell size in km varies with latitude, and nearby points can lie across a cell boundary. Gaps describe observed reports, not a predicted recurrence period.',
  };
}
export function stationExposure(rows, stations, radius, { includeConflict = false } = {}) {
  const allowed = new Set([
      'Seismic',
      'Fire / thermal',
      'Volcanic activity',
      'Natural hazards',
      ...(includeConflict ? violenceTypes : []),
    ]),
    eligible = rows.filter(
      (e) =>
        allowed.has(e.type) &&
        correlationEligible(e, { includeConflictContext: includeConflict }) &&
        e.qualityPass !== false &&
        e.quality_pass !== false &&
        e.quality?.pass !== false &&
        e.spatialCorrelationEligible !== false &&
        !['observer', 'city', 'region', 'reported_area'].includes(e.coordinateRole),
    ),
    sites = stations.filter((s) => !isBroadStation(s)),
    findings = [];
  for (const s of sites)
    for (const e of eligible) {
      const distance = km(s, e);
      if (distance <= radius)
        findings.push({
          station: s,
          event: e,
          distance,
          contextOnly: true,
          reason:
            e.type === 'Seismic'
              ? 'Nearby reported seismic activity; local shaking and infrastructure effects are not established.'
              : isViolenceEvent(e)
                ? 'Source-attributed political-violence context. Its category and attribution must be reviewed separately; proximity does not show a threat to or targeting of the station.'
                : 'Nearby hazard catalog report; extent, direction and actual site effects require source review.',
          suggestion:
            e.type === 'Seismic'
              ? 'Check official shaking products and station power, timing and backhaul status with the operator.'
              : isViolenceEvent(e)
                ? 'Review official local advisories and operator continuity notices; do not infer intent from proximity.'
                : 'Check official hazard advisories and operator notices for access, utility or equipment effects.',
        });
    }
  findings.sort((a, b) => Date.parse(b.event.time) - Date.parse(a.event.time) || a.distance - b.distance);
  return {
    findings: findings.slice(0, 500),
    total: findings.length,
    omitted: Math.max(0, findings.length - 500),
    excludedStations: stations.length - sites.length,
    radius,
    note: 'Screening distance is an analyst-selected reference radius, not a hazard footprint, probability or verified communications disruption. Approximate site references need location review. Locality/region-only station points are excluded.',
  };
}
function insideRing(lon, lat, ring) {
  if (!ring?.length) return false;
  const anchor = ring[0][0],
    wrap = (x) => anchor + ((x - anchor + 540) % 360) - 180;
  lon = wrap(lon);
  ring = ring.map(([x, y]) => [wrap(x), y]);
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i],
      [xj, yj] = ring[j];
    const cross = (lon - xi) * (yj - yi) - (lat - yi) * (xj - xi);
    if (
      Math.abs(cross) < 1e-9 &&
      lon >= Math.min(xi, xj) &&
      lon <= Math.max(xi, xj) &&
      lat >= Math.min(yi, yj) &&
      lat <= Math.max(yi, yj)
    )
      return true;
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export function pointInGeometry(station, geometry) {
  const poly = (coordinates) =>
    coordinates?.length &&
    insideRing(station.lon, station.lat, coordinates[0]) &&
    !coordinates.slice(1).some((r) => insideRing(station.lon, station.lat, r));
  return geometry?.type === 'Polygon'
    ? !!poly(geometry.coordinates)
    : geometry?.type === 'MultiPolygon'
      ? geometry.coordinates.some(poly)
      : false;
}
export function freshness(retrievedAt, now, maxHours = 1) {
  const ageHours = (now - Date.parse(retrievedAt)) / 3600000;
  return {
    ageHours: Number.isFinite(ageHours) ? Math.max(0, ageHours) : null,
    stale: !Number.isFinite(ageHours) || ageHours < -0.1 || ageHours > maxHours,
  };
}
export function awareness(
  bundle,
  loaded,
  stations,
  { now = Date.now(), hours = 24, radius = 100, includeConflict = false } = {},
) {
  const feeds = bundle?.feeds || {},
    quakeFeed = feeds.earthquakes,
    quakes = (quakeFeed?.data?.features || [])
      .filter((f) => Number.isFinite(f.properties?.time) && Array.isArray(f.geometry?.coordinates))
      .map((f) => ({
        id: 'usgs:' + f.id,
        source: 'USGS',
        type: 'Seismic',
        title: f.properties.title || 'Reported earthquake',
        time: new Date(f.properties.time).toISOString(),
        frame: 'earth',
        lat: f.geometry?.coordinates?.[1],
        lon: f.geometry?.coordinates?.[0],
        magnitude: f.properties.mag,
        maximumMMI: Number.isFinite(f.properties.mmi) ? f.properties.mmi : null,
        stationMMI: bundle.shaking?.estimates?.find((x) => x.id === f.id) ?? null,
        status: 'Known source',
        url: f.properties.url,
        retrievedAt: quakeFeed.retrievedAt,
        awarenessStale: !!quakeFeed.stale,
      })),
    byId = new Map(loaded.map((e) => [e.id, e]));
  quakes.forEach((e) => byId.set(e.id, e));
  const recent = [...byId.values()].filter(
    (e) => Date.parse(e.time) <= now && inTimeWindow(e, now - hours * 3600000, now),
  );
  const exposure = stationExposure(recent, stations, radius, { includeConflict }),
    warnings = [];
  for (const [key, f] of Object.entries(feeds)) {
    if (f.stale || f.error || freshness(f.retrievedAt, now, key === 'kp' ? 18 : 1).stale)
      warnings.push({
        source: f.id || key,
        message: f.error || 'Source is missing or overdue; cannot establish current conditions.',
      });
  }
  for (const f of exposure.findings) {
    const stamps = f.event.snapshotFallback
      ? (f.event.snapshotProvenance || [])
          .map((x) => x.retrievedAt)
          .filter((x) => Number.isFinite(Date.parse(x)))
      : [];
    const retrieved = stamps.length
      ? new Date(Math.min(...stamps.map(Date.parse))).toISOString()
      : f.event.retrievedAt;
    const stale =
      !!f.event.awarenessStale || f.event.catalogStatus === 'stale' || freshness(retrieved, now, 18).stale;
    f.stale = stale;
    f.priority = stale ? 'Verify source freshness' : 'Review local conditions';
  }
  const alertFindings = [];
  let noGeometry = 0;
  for (const nws of [feeds.nws, feeds.norway]) {
    const nwsStale = nws?.stale || freshness(nws?.retrievedAt, now).stale;
    for (const f of nws?.data?.features || []) {
      const p = f.properties || {},
        end = Date.parse(p.expires),
        ends = Date.parse(p.ends),
        begin = Date.parse(p.onset || p.effective);
      if (
        p.messageType === 'Cancel' ||
        !Number.isFinite(end) ||
        end <= now ||
        ends <= now ||
        (Number.isFinite(begin) && begin > now + DAY)
      )
        continue;
      if (!f.geometry) {
        noGeometry++;
        continue;
      }
      for (const station of stations.filter((s) => !isBroadStation(s)))
        if (pointInGeometry(station, f.geometry))
          alertFindings.push({
            station,
            source: nws.id || 'NWS',
            ends: p.ends,
            timeStatus:
              Number.isFinite(begin) && begin > now ? 'Upcoming within 24 hours' : 'Active interval',
            starts: p.onset || p.effective,
            event: p.event,
            severity: p.severity,
            headline: p.headline,
            description: p.description,
            instruction: p.instruction,
            effective: p.effective,
            expires: p.expires,
            url: p.web || f.id || nws.url || 'https://www.weather.gov/',
            stale: !!nwsStale,
            suggestion:
              'Review the issuing agency’s instructions and operator notices. Check site access, power and backup connectivity. Link-band and weather-path effects are not quantified.',
          });
    }
  }
  const sites = stations.filter((s) => !isBroadStation(s));
  const drap = feeds.drap?.data;
  const quakeGenerated = feeds.earthquakes?.data?.metadata?.generated;
  if (Number.isFinite(quakeGenerated) && now - quakeGenerated > 3600000) {
    warnings.push({
      source: 'USGS',
      message: 'Earthquake summary is over an hour old. Verify the reporting window.',
    });
    for (const f of exposure.findings)
      if (f.event.source === 'USGS') {
        f.stale = true;
        f.priority = 'Verify source freshness';
      }
  }
  const airports = (feeds.aviation?.data || []).filter(
    (r) => Date.parse(r.time) <= now && now - Date.parse(r.time) <= 7200000,
  );
  const storms = airports.filter(
    (r) => /\bLTG[A-Z]*\b/.test(r.raw) || /\b(?:VC)?TS[A-Z]*\b/.test(r.raw.split(' RMK ')[0]),
  );
  if (feeds.aviation && !feeds.aviation.stale && !airports.length)
    warnings.push({
      source: 'Airport observations',
      message: 'No recent airport observations within 100 km.',
    });
  const outlook = weatherOutlook(feeds.siteWeather, now);
  if (
    feeds.siteWeather?.data &&
    (!outlook.length || outlook.some((r) => r.lightningPotential === null || r.precipitation === null))
  )
    warnings.push({
      source: 'Station forecast',
      message:
        'Some precipitation or lightning potential estimates are unavailable. Check local observations.',
    });
  for (const key of ['earthquakes', 'kp', 'swpc', 'nws', 'norway', 'drap', 'gdacs'])
    if (!feeds[key]) warnings.push({ source: key, message: 'Missing feed.' });
  if (drap && freshness(drap.time, now, 0.5).stale)
    warnings.push({ source: 'NOAA D-RAP', message: 'Model validity time is missing or overdue.' });
  if (feeds.siteWeather?.data && freshness(feeds.siteWeather.data.current?.time + 'Z', now, 1).stale)
    warnings.push({ source: 'Station weather', message: 'Local model time is missing or overdue.' });
  const disasters = (feeds.gdacs?.data || [])
    .filter((d) => {
      const age = now - Date.parse(d.updated.replace(/Z?$/, 'Z'));
      return age >= 0 && age <= 72 * 3600000;
    })
    .sort((a, b) => b.updated.localeCompare(a.updated));
  const bulletins = (feeds.swpc?.data || [])
      .map((b) => ({
        ...b,
        issuedAt: String(b.issue_datetime || '')
          .replace(' ', 'T')
          .replace(/Z?$/, 'Z'),
      }))
      .filter(
        (b) =>
          Number.isFinite(Date.parse(b.issuedAt)) &&
          Date.parse(b.issuedAt) <= now &&
          now - Date.parse(b.issuedAt) <= 7 * DAY,
      )
      .sort((a, b) => Date.parse(b.issuedAt) - Date.parse(a.issuedAt)),
    latest = new Map();
  for (const b of bulletins) if (!latest.has(b.product_id)) latest.set(b.product_id, b);
  const kpRows = (feeds.kp?.data?.events || [])
    .filter(
      (e) => Number.isFinite(e.value) && Date.parse(e.time) <= now && now - Date.parse(e.time) <= 6 * 3600000,
    )
    .sort((a, b) => Date.parse(b.time) - Date.parse(a.time));
  if (feeds.kp && !kpRows.length && !feeds.kp.stale)
    warnings.push({ source: 'Kp', message: 'No valid sample within six hours.' });
  return {
    storms,
    airportReports: airports.length,
    absorption: absorption(drap, sites),
    modelWarnings: drap?.warnings || [],
    outlook,
    disasters,
    shaking: bundle.shaking,
    asOf: new Date(now).toISOString(),
    exposure,
    alertFindings,
    noGeometry,
    bulletins: [...latest.values()].slice(0, 12),
    kp: kpRows[0] || null,
    warnings,
    recentCount: recent.length,
    coverage:
      'USGS M2.5+ weekly catalog filtered to the lookback, US and Norwegian warning polygons, GDACS regional reports, plus recent NOAA SWPC bulletins and provisional planetary Kp. Other loaded sources may be delayed or incomplete. Station telemetry, link budgets, antenna pointing and actual outage data are not connected.',
  };
}
