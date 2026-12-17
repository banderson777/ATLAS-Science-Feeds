import assert from 'node:assert/strict';
import {
  reportRecords,
  historical,
  seasonal,
  recurring,
  stationExposure,
  pointInGeometry,
  awareness,
} from './public/reports-engine.mjs';
import { initReports } from './public/reports.mjs';
import { awarenessResponse } from './lib/awareness.mjs';
const make = (id, time, more = {}) => ({
  id,
  title: id,
  source: 'test',
  type: 'Seismic',
  time,
  frame: 'earth',
  lat: 0,
  lon: 0,
  status: 'Known source',
  ...more,
});
const rows = [
  make('a', '2026-01-01T12:00:00Z'),
  make('b', '2026-01-04T12:00:00Z'),
  make('c', '2026-01-07T12:00:00Z'),
  make('model', '2026-01-04T00:00:00Z', { evidenceKind: 'model estimate' }),
  make('b', '2026-01-04T12:00:00Z'),
];
const filtered = reportRecords(rows, { from: '2026-01-01', to: '2026-01-31' });
assert.equal(filtered.length, 3);
assert.equal(historical(filtered, '2026-01-01', '2026-01-31').bins.length, 3);
assert.equal(recurring(filtered).groups[0].medianGapDays, 3);
assert.equal(recurring(filtered).groups[0].days.length, 3);
assert.equal(seasonal(filtered).hasThreeReportingYears, false);
assert.equal(
  historical([make('offset', '2026-01-01T23:30:00-04:00')], '2026-01-01', '2026-01-31').bins[0].label,
  '2026-01-02',
);
const site = { id: 's', name: 'Station', provider: 'NASA', lat: 0, lon: 0.1, precision: 'published' },
  broad = { ...site, id: 'broad', precision: 'region' };
let exposure = stationExposure(filtered, [site, broad], 30);
assert.equal(exposure.total, 3);
assert.equal(exposure.excludedStations, 1);
assert(exposure.findings.every((f) => f.contextOnly));
assert.equal(
  stationExposure([make('uap', '2026-01-01T00:00:00Z', { type: 'UAP report' })], [site], 30).total,
  0,
);
assert.equal(
  stationExposure([make('war', '2026-01-01T00:00:00Z', { type: 'Conflict / war' })], [site], 30).total,
  0,
);
const polygon = {
  type: 'Polygon',
  coordinates: [
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
      [-1, -1],
    ],
    [
      [-0.05, -0.05],
      [0.05, -0.05],
      [0.05, 0.05],
      [-0.05, 0.05],
      [-0.05, -0.05],
    ],
  ],
};
assert(pointInGeometry(site, polygon));
assert(!pointInGeometry({ ...site, lon: 0 }, polygon));
assert(!pointInGeometry({ ...site, lon: 3 }, polygon));
const dateLine = {
  type: 'Polygon',
  coordinates: [
    [
      [179, -1],
      [-179, -1],
      [-179, 1],
      [179, 1],
      [179, -1],
    ],
  ],
};
assert(pointInGeometry({ ...site, lon: -179.5 }, dateLine));
assert(!pointInGeometry({ ...site, lon: 0 }, dateLine));
const now = Date.parse('2026-01-08T12:00:00Z'),
  bundle = {
    feeds: {
      earthquakes: { id: 'USGS', data: { features: [] }, retrievedAt: '2000-01-01T00:00:00Z', stale: true },
      swpc: {
        data: [{ product_id: 'a', issue_datetime: '2026-01-08 11:00:00', message: 'Test source bulletin' }],
        retrievedAt: '2026-01-08T12:00:00Z',
      },
      nws: {
        data: {
          features: [
            {
              geometry: polygon,
              properties: {
                event: 'Wind Warning',
                effective: '2026-01-08T00:00:00Z',
                expires: '2026-01-09T00:00:00Z',
              },
            },
            { geometry: null, properties: { event: 'No geometry', expires: '2026-01-09T00:00:00Z' } },
          ],
        },
        retrievedAt: '2026-01-08T12:00:00Z',
      },
    },
  };
const current = awareness(bundle, [], [site, broad], { now });
assert.equal(current.alertFindings.length, 1);
assert.equal(current.noGeometry, 1);
assert.equal(current.bulletins.length, 1);
assert(current.warnings.some((w) => w.source === 'USGS'));
const objects = new Map(),
  bucket = {
    async get(k) {
      return objects.has(k) ? { json: async () => JSON.parse(objects.get(k)) } : null;
    },
    async put(k, v) {
      objects.set(k, v);
    },
  };
let calls = 0;
const original = globalThis.fetch;
globalThis.fetch = async (url) => {
  calls++;
  if (String(url).includes('drap_global'))
    return new Response(
      '# Product Valid At : 2026-01-08 11:55 UTC\n' +
        Array.from({ length: 90 }, (_, i) => i * 4 - 178).join(' ') +
        '\n' +
        Array.from({ length: 90 }, (_, i) => 89 - i * 2 + ' | ' + Array(90).fill('0.0').join(' ')).join('\n'),
    );
  if (String(url).includes('earthquake')) return Response.json({ features: [] });
  if (String(url).includes('alerts.json')) return Response.json([]);
  if (String(url).includes('noaa-planetary'))
    return Response.json([
      ['time_tag', 'Kp'],
      ['2026-01-08 09:00:00', '3'],
    ]);
  return Response.json({ features: [] });
};
try {
  const [r1, r2] = await Promise.all([awarenessResponse(bucket), awarenessResponse(bucket)]);
  assert.equal(r1.status, 200);
  assert.equal(r2.status, 200);
  assert.equal(calls, 7);
  await awarenessResponse(bucket);
  assert.equal(calls, 7, 'cached awareness must not refetch');
  assert.equal((await awarenessResponse(bucket, 'not-a-station')).status, 400);
  const saved = JSON.parse(objects.get('awareness/earthquakes-week.json'));
  saved.retrievedAt = '2000-01-01T00:00:00Z';
  objects.set('awareness/earthquakes-week.json', JSON.stringify(saved));
  globalThis.fetch = async () => {
    throw Error('provider offline');
  };
  const stale = await (await awarenessResponse(bucket)).json();
  assert.equal(stale.feeds.earthquakes.stale, true);
  assert.deepEqual(stale.feeds.earthquakes.data, { features: [] });
} finally {
  globalThis.fetch = original;
}
console.log(
  'PASS report filtering, UTC trend bins, recurrence days, seasonal limits, station exposure separation, alert polygons/holes, stale awareness, API coalescing/cache and failure retention',
);
