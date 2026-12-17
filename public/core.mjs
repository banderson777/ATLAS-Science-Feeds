import { isViolenceEvent, validTerrorismClassification } from './violence.mjs';
export function validEvent(e) {
  return (
    e &&
    typeof e.id === 'string' &&
    typeof e.source === 'string' &&
    typeof e.type === 'string' &&
    typeof e.title === 'string' &&
    (e.type !== 'Terrorist attack' || validTerrorismClassification(e.terrorismClassification)) &&
    Number.isFinite(Date.parse(e.time)) &&
    ['earth', 'sky', 'space', 'unknown'].includes(e.frame) &&
    ['Known source', 'Unknown source', 'Insufficient data'].includes(e.status) &&
    ((e.lat == null && e.lon == null) ||
      (e.frame === 'earth' &&
        Number.isFinite(e.lat) &&
        Math.abs(e.lat) <= 90 &&
        Number.isFinite(e.lon) &&
        Math.abs(e.lon) <= 180))
  );
}
export function km(a, b) {
  const r = Math.PI / 180,
    dlat = (b.lat - a.lat) * r,
    dlon = (b.lon - a.lon) * r;
  const q = Math.sin(dlat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dlon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, q)));
}
export function correlationEligible(
  x,
  { includeReportContext = false, includeMeasurementContext = false, includeConflictContext = false } = {},
) {
  return (
    x.frame === 'earth' &&
    Number.isFinite(x.lat) &&
    Number.isFinite(x.lon) &&
    !['spacecraft', 'orbital_reference', 'detector'].includes(x.coordinateRole) &&
    (includeConflictContext || !isViolenceEvent(x)) &&
    (includeReportContext ||
      !(
        x.type === 'UAP report' &&
        (x.temporalCorrelationEligible !== true || x.spatialCorrelationEligible !== true)
      )) &&
    (includeMeasurementContext || x.analysisRole !== 'environmental context')
  );
}
export function correlate(
  events,
  distance,
  hours,
  {
    includeReportContext = false,
    includeMeasurementContext = false,
    includeConflictContext = false,
    sameDay = false,
    day = '',
    includeSameSource = false,
  } = {},
) {
  const context = (e) =>
    e.type === 'UAP report' &&
    (e.temporalCorrelationEligible !== true || e.spatialCorrelationEligible !== true);
  const measurement = (x) => x.analysisRole === 'environmental context';
  const dayStart = day ? Date.parse(day + 'T00:00:00Z') : null,
    dayEnd = dayStart === null ? null : dayStart + 864e5 - 1; // Sweep chronologically. A latitude band is a conservative geographic index
  // even when a search crosses the antimeridian or includes a pole.
  const bandWidth = Math.max(distance / 111, 0.001);
  const candidates = [];
  for (const [index, event] of events.entries()) {
    if (dayStart !== null && !inTimeWindow(event, dayStart, dayEnd)) continue;
    if (
      !correlationEligible(event, { includeReportContext, includeMeasurementContext, includeConflictContext })
    )
      continue;
    const start = Date.parse(event.time),
      end = Date.parse(event.intervalEnd);
    candidates.push({
      event,
      index,
      start,
      end: end >= start ? end : start,
      band: Math.floor(event.lat / bandWidth),
    });
  }
  candidates.sort((a, b) => a.start - b.start);
  const bands = new Map(),
    out = [];
  for (const row of candidates) {
    const earliest = Math.max(
      row.start - hours * 36e5,
      sameDay ? Math.floor(row.start / 864e5) * 864e5 : -Infinity,
    );
    for (let k = row.band - 1; k <= row.band + 1; k++) {
      const bucket = bands.get(k);
      if (!bucket) continue;
      for (const prev of bucket) {
        if (prev.end < earliest) {
          bucket.delete(prev);
          continue;
        }
        const [a, b] = prev.index < row.index ? [prev.event, row.event] : [row.event, prev.event];
        if (a.id === b.id || (!includeSameSource && a.source === b.source)) continue;
        const dist = km(a, b);
        if (dist > distance) continue;
        if (out.length >= 100000)
          throw Error(
            'Over 100,000 matching pairs. Narrow the time, distance or source selection before rerunning.',
          );
        const gap = Math.max(0, row.start - prev.end) / 36e5;
        const sharedDay = sameDay
          ? new Date(Math.max(row.start, dayStart ?? -Infinity)).toISOString().slice(0, 10)
          : null;
        out.push({
          a,
          b,
          gap,
          dist,
          sharedDay,
          contextOnly:
            context(a) ||
            context(b) ||
            measurement(a) ||
            measurement(b) ||
            isViolenceEvent(a) ||
            isViolenceEvent(b),
        });
      }
    }
    if (!bands.has(row.band)) bands.set(row.band, new Set());
    bands.get(row.band).add(row);
  }
  return out.sort((a, b) => a.gap - b.gap);
}

export function inTimeWindow(e, start, end) {
  const first = Date.parse(e.time),
    last = e.intervalEnd ? Date.parse(e.intervalEnd) : first;
  return first <= end && (Number.isFinite(last) && last >= first ? last : first) >= start;
}

// Reserve room for each represented category while preserving the input order.
export function limitByCategory(records, limit, category = (record) => record.type) {
  if (records.length <= limit) return records;

  const groups = new Map();
  records.forEach((record, index) => {
    const key = category(record);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(index);
  });

  const chosen = [];
  for (let offset = 0; chosen.length < limit; offset++) {
    for (const group of groups.values()) {
      if (offset < group.length) chosen.push(group[offset]);
      if (chosen.length === limit) break;
    }
  }

  return chosen.sort((a, b) => a - b).map((index) => records[index]);
}
