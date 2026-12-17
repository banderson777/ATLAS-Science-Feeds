import { km, correlate, inTimeWindow, correlationEligible } from './core.mjs';
const DAY = 864e5;
const text = (v) => (typeof v === 'string' ? v.trim() : '');
function urlKey(v) {
  try {
    const u = new URL(v);
    if (!['http:', 'https:'].includes(u.protocol)) return '';
    u.hash = '';
    for (const k of [...u.searchParams.keys()]) if (/^utm_|^fbclid$/.test(k)) u.searchParams.delete(k);
    return u.href;
  } catch {
    return '';
  }
}
export function lineage(e) {
  return text(e.sourceLineage?.root) || text(e.originalSource) || e.source;
}
export function interval(e) {
  const start = Date.parse(e.time),
    end = Date.parse(e.intervalEnd);
  return [start, Number.isFinite(end) && end >= start ? end : start];
}
export function withPrecisionInterval(e) {
  if (e.validationOriginalTime) return e;
  const original = Date.parse(e.time),
    units = { day: DAY, hour: 36e5, minute: 6e4, second: 1000 };
  let start = original,
    end = interval(e)[1];
  if (!e.intervalEnd && units[e.timePrecision]) {
    start = Math.floor(original / units[e.timePrecision]) * units[e.timePrecision];
    end = start + units[e.timePrecision] - 1;
  }
  const uncertainty =
    Number.isFinite(e.timeUncertaintySeconds) && e.timeUncertaintySeconds >= 0
      ? e.timeUncertaintySeconds * 1000
      : 0;
  start -= uncertainty;
  end += uncertainty;
  return {
    ...e,
    validationOriginalTime: e.time,
    time: new Date(start).toISOString(),
    intervalEnd: new Date(end).toISOString(),
    derivedTimeInterval: !e.intervalEnd && end > start,
  };
}
export function mechanismEvidence(a, b) {
  const records = [
    ...(Array.isArray(a.associationEvidence) ? a.associationEvidence : []).filter((x) => x.eventId === b.id),
    ...(Array.isArray(b.associationEvidence) ? b.associationEvidence : []).filter((x) => x.eventId === a.id),
  ].filter(
    (x) =>
      ['supports', 'contradicts'].includes(x.assessment) &&
      text(x.authority) &&
      text(x.mechanism) &&
      urlKey(x.sourceUrl),
  );
  return {
    records,
    assessment: records.some((x) => x.assessment === 'contradicts')
      ? 'contradicts'
      : records.some((x) => x.assessment === 'supports')
        ? 'supports'
        : 'unassessed',
  };
}
export function eventQuality(e) {
  const [a, b] = interval(e),
    issues = [];
  if (
    e.timeRole &&
    !['occurrence', 'reported_occurrence', 'detection', 'observation', 'trigger'].includes(e.timeRole)
  )
    issues.push('Time is a ' + e.timeRole + ' reference');
  if (b - a > DAY || /month|year|period|unknown/i.test(e.timePrecision || ''))
    issues.push('Broad occurrence-time interval');
  if (
    ['observer', 'reported_area', 'spacecraft', 'city', 'region'].includes(e.coordinateRole) ||
    /city|region|country|approx|broad/i.test(e.locationPrecision || '')
  )
    issues.push('Approximate / observer location');
  if (!e.coordinateRole) issues.push('Location role unspecified');
  if (!e.timePrecision) issues.push('Time precision unspecified');
  if (e.qualityPass === false || e.quality_pass === false || e.quality?.pass === false)
    issues.push('Failed source quality flag');
  const radius =
    Number.isFinite(e.locationUncertaintyKm) && e.locationUncertaintyKm >= 0 ? e.locationUncertaintyKm : null;
  if (radius === null) issues.push('Location uncertainty not supplied');
  return {
    issues,
    radius,
    precise: !issues.length && ['source', 'footprint'].includes(e.coordinateRole),
    coverage: e.observationCoverage?.status || 'unknown',
  };
}
// Conservative collapse: explicit identity only. Similar titles/nearby detections are warnings, never automatic duplicates.
export function deduplicate(rows) {
  const seen = new Map(),
    kept = [],
    duplicates = [];
  for (const e of rows) {
    const occurrence = e.incidentId || e.sourceEventId,
      keys = ['id:' + e.source + ':' + e.id];
    if (occurrence) keys.push('incident:' + lineage(e) + ':' + occurrence);
    const u = urlKey(e.url);
    if (u)
      keys.push(
        'record:' +
          lineage(e) +
          ':' +
          u +
          ':' +
          e.time +
          ':' +
          e.type +
          ':' +
          e.lat +
          ':' +
          e.lon +
          ':' +
          (e.metric || '') +
          ':' +
          (e.instrument || '') +
          ':' +
          (e.product || ''),
      );
    const found = keys.map((k) => seen.get(k)).find(Boolean);
    if (found) {
      duplicates.push({ record: e, retained: found });
      continue;
    }
    kept.push(e);
    keys.forEach((k) => seen.set(k, e));
  }
  return { kept, duplicates };
}
export function prepareValidation(rows, options = {}) {
  rows = rows.map(withPrecisionInterval);
  const dedup = deduplicate(rows),
    pool = options.dedup === false ? rows : dedup.kept;
  const reject = (e) =>
    eventQuality(e).issues.some((x) => x.startsWith('Failed source quality') || x.startsWith('Time is a ')) ||
    (options.preciseOnly && !eventQuality(e).precise);
  const rejected = pool.filter(reject);
  return { rows: pool.filter((e) => !reject(e)), duplicates: dedup.duplicates, rejected };
}
export function validateLinks(
  links,
  { independentOnly = true, robustOnly = false, excludeContradictions = true, requireMechanism = false } = {},
) {
  let lineageRemoved = 0,
    uncertaintyRemoved = 0,
    mechanismRemoved = 0;
  const kept = [];
  for (const m of links) {
    const qa = eventQuality(m.a),
      qb = eventQuality(m.b),
      shared = lineage(m.a) === lineage(m.b);
    if (independentOnly && shared) {
      lineageRemoved++;
      continue;
    }
    const maxDistance =
        qa.radius === null || qb.radius === null ? null : Math.min(20015, m.dist + qa.radius + qb.radius),
      minDistance = maxDistance === null ? null : Math.max(0, m.dist - qa.radius - qb.radius);
    const mechanism = mechanismEvidence(m.a, m.b);
    if (
      (excludeContradictions && mechanism.assessment === 'contradicts') ||
      (requireMechanism && mechanism.assessment !== 'supports')
    ) {
      mechanismRemoved++;
      continue;
    }
    const v = {
      ...m,
      mechanism,
      validation: {
        sharedLineage: shared,
        independence:
          m.a.sourceLineage?.independentlyVerified === true &&
          m.b.sourceLineage?.independentlyVerified === true &&
          !shared
            ? 'Source-declared independent observations; not audited'
            : 'Independence not verified',
        qa,
        qb,
        minDistance,
        maxDistance,
      },
    };
    if (robustOnly && (maxDistance === null || maxDistance > m.thresholdKm)) {
      uncertaintyRemoved++;
      continue;
    }
    kept.push(v);
  }
  return { links: kept, lineageRemoved, uncertaintyRemoved, mechanismRemoved };
}
export function validationSummary(g) {
  const issues = [...new Set(g.events.flatMap((e) => eventQuality(e).issues))],
    roots = new Set(g.events.map(lineage));
  return {
    roots: roots.size,
    issues,
    coverageKnown: g.events.every((e) => eventQuality(e).coverage === 'observed'),
    independent:
      g.events.every((e) => e.sourceLineage?.independentlyVerified === true) &&
      roots.size === g.events.length,
    mechanism: g.links.some((m) => m.mechanism?.assessment === 'contradicts')
      ? 'Source-attributed contradictory evidence is present; review each pair.'
      : g.links.some((m) => m.mechanism?.assessment === 'supports')
        ? 'At least one pair has source-attributed mechanism support; other links may be unassessed. This is not independent verification.'
        : 'Not assessed: proximity does not establish a physically plausible mechanism.',
  };
}
export function adjustBY(tests) {
  const m = tests.length,
    h = Array.from({ length: m }, (_, i) => 1 / (i + 1)).reduce((a, b) => a + b, 0),
    sorted = [...tests].sort((a, b) => a.p - b.p);
  let prior = 1;
  for (let i = m - 1; i >= 0; i--) {
    prior = Math.min(prior, (sorted[i].p * m * h) / (i + 1));
    sorted[i].q = Math.min(1, prior);
  }
  return tests;
}
function pairKey(a, b) {
  return [a.type, b.type].sort().join(' ↔ ');
}
function matchTimes(a, b, o) {
  const [a0, a1] = a,
    [b0, b1] = b;
  if (o.dayStart !== null && (a0 > o.dayEnd || a1 < o.dayStart || b0 > o.dayEnd || b1 < o.dayStart))
    return false;
  return o.sameDay
    ? Math.max(Math.floor(a0 / DAY), Math.floor(b0 / DAY)) <=
        Math.min(Math.floor(a1 / DAY), Math.floor(b1 / DAY))
    : Math.max(0, a0 - b1, b0 - a1) <= o.hours * 36e5;
}
// Exploratory conditional null, not a causal model or a calibrated confidence score.
// Shift each lineage stream by whole weeks within fixed 28-day blocks. Positions, counts,
// weekday, time of day and most within-stream clustering survive. Boundary wrapping and
// unobserved coverage changes remain limitations and are disclosed in the UI.
export function backgroundScreen(
  rows,
  {
    start,
    end,
    distance,
    hours,
    sameDay,
    day = '',
    includeSameSource = false,
    includeReportContext = false,
    includeMeasurementContext = false,
    includeConflictContext = false,
    independentOnly = true,
    robustOnly = false,
    excludeContradictions = true,
    requireMechanism = false,
    trials = 199,
    seed = 731,
  } = {},
) {
  const blocks = Math.floor((end - start + 1) / (28 * DAY));
  if (blocks < 2)
    return {
      available: false,
      reason:
        'Select at least 56 days for two complete 28-day background blocks. The optional focus day can stay selected.',
    };
  const finish = start + blocks * 28 * DAY - 1;
  if (day && (Date.parse(day) < start || Date.parse(day) > finish))
    return {
      available: false,
      reason:
        'Focus day is outside the complete 28-day background blocks. Expand the main range to cover it.',
    };
  let pool = rows.filter((e) => {
    const [a, b] = interval(e);
    return (
      eventQuality(e).precise &&
      a >= start &&
      b <= finish &&
      Math.floor((a - start) / (28 * DAY)) === Math.floor((b - start) / (28 * DAY)) &&
      Math.floor((a - start) / (7 * DAY)) === Math.floor((b - start) / (7 * DAY))
    );
  });
  pool = pool.filter((e) =>
    correlationEligible(e, { includeReportContext, includeMeasurementContext, includeConflictContext }),
  );
  if (pool.length > 500)
    return {
      available: false,
      reason:
        'Background check is limited to 500 precise eligible records. Narrow categories, region or source; proximity groups use the full eligible selection.',
    };
  if (pool.length < 4)
    return {
      available: false,
      reason:
        'Fewer than four records have explicit source/footprint locations, time precision, uncertainty and no failed quality flag for the background check.',
    };
  const pairs = [],
    tests = new Map();
  for (let i = 0; i < pool.length; i++)
    for (let j = i + 1; j < pool.length; j++) {
      const a = pool[i],
        b = pool[j];
      if (
        a.id === b.id ||
        (!includeSameSource && a.source === b.source) ||
        (independentOnly && lineage(a) === lineage(b))
      )
        continue;
      const mechanism = mechanismEvidence(a, b);
      if (
        (excludeContradictions && mechanism.assessment === 'contradicts') ||
        (requireMechanism && mechanism.assessment !== 'supports')
      )
        continue;
      const d = km(a, b),
        qa = eventQuality(a),
        qb = eventQuality(b);
      if (d > distance || (robustOnly && d + qa.radius + qb.radius > distance)) continue;
      const key = pairKey(a, b);
      pairs.push({ i, j, key });
      if (!tests.has(key)) tests.set(key, { key, observed: 0, expected: 0, exceed: 0 });
    }
  if (!pairs.length)
    return { available: false, reason: 'No eligible spatial pairs for the background comparison.' };
  const opt = {
      hours,
      sameDay,
      dayStart: day ? Date.parse(day) : null,
      dayEnd: day ? Date.parse(day) + DAY - 1 : null,
    },
    times = pool.map(interval);
  for (const p of pairs) if (matchTimes(times[p.i], times[p.j], opt)) tests.get(p.key).observed++;
  let state = seed >>> 0;
  const rand = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  for (let t = 0; t < trials; t++) {
    const shifts = new Map(),
      shifted = pool.map((e) => {
        const [a, b] = interval(e),
          block = Math.floor((a - start) / (28 * DAY)),
          key = lineage(e) + ':' + block;
        if (!shifts.has(key)) shifts.set(key, Math.floor(rand() * 4) * 7 * DAY);
        const base = start + block * 28 * DAY,
          offset = (a - base + shifts.get(key)) % (28 * DAY),
          time = base + offset;
        return [time, time + b - a];
      }),
      counts = new Map();
    for (const p of pairs)
      if (matchTimes(shifted[p.i], shifted[p.j], opt)) counts.set(p.key, (counts.get(p.key) || 0) + 1);
    for (const [key, test] of tests) {
      const n = counts.get(key) || 0;
      test.expected += n / trials;
      if (n >= test.observed) test.exceed++;
    }
  }
  const results = adjustBY([...tests.values()].map((t) => ({ ...t, p: (t.exceed + 1) / (trials + 1) })));
  return {
    available: true,
    poolSize: pool.length,
    excluded: rows.length - pool.length,
    blocks,
    trials,
    finish: new Date(finish).toISOString().slice(0, 10),
    tests: results,
    method:
      'Weekly circular shifts of each lineage within complete 28-day blocks; fixed locations and counts; 199 simulations; Benjamini–Yekutieli adjustment across tested category pairs in this run. Missing sensor coverage, wrap boundaries and shared external drivers can invalidate the null. Exploratory only; repeated runs/windows are not jointly corrected.',
  };
}
export function analyzeValidated(rows, distance, hours, options = {}) {
  const prepared = prepareValidation(rows, options),
    eligible = prepared.rows;
  const raw = correlate(eligible, distance, hours, options).map((m) => ({ ...m, thresholdKm: distance }));
  return { ...prepared, ...validateLinks(raw, options), rawCount: raw.length };
}
