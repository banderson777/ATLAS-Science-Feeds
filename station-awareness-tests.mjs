import assert from 'node:assert/strict';
import { correlate } from './public/core.mjs';
import { awareness, stationExposure } from './public/reports-engine.mjs';
import { initReports } from './public/reports.mjs';
import { kpEvents } from './lib/observatory.mjs';
import { stationIntensity, metAlerts } from './lib/environment.mjs';
import { stationCatalog } from './public/stations.mjs';
import { awarenessResponse } from './lib/awareness.mjs';

const site = stationCatalog.find((s) => s.id === 'nasa-goldstone');
const now = Date.now(),
  stamp = (offset) => new Date(now + offset * 3600000).toISOString();
const quake = {
  id: 'quake',
  title: 'Test event',
  type: 'Seismic',
  source: 'USGS',
  time: stamp(-1),
  retrievedAt: stamp(0),
  lat: site.lat,
  lon: site.lon,
  frame: 'earth',
};
for (const extra of [
  { coordinateRole: 'detector' },
  { coordinateRole: 'spacecraft' },
  { qualityPass: false },
  { spatialCorrelationEligible: false },
]) {
  assert.equal(stationExposure([{ ...quake, ...extra }], [site], 100).total, 0);
}
assert.deepEqual(
  kpEvents([
    ['time_tag', 'Kp'],
    ['2026-01-01 00:00:00', ' '],
    ['2026-01-01 03:00:00', '0'],
  ]).map((e) => e.value),
  [0],
);
const many = Array.from({ length: 2001 }, (_, i) => ({ ...quake, id: String(i), time: stamp(-i - 100) }));
assert.equal(
  correlate(
    [...many, { ...quake, lon: 179.99 }, { ...quake, id: 'second', source: 'Independent', lon: -179.99 }],
    10,
    1,
  ).length,
  1,
);
assert.equal((await awarenessResponse({}, '', 73)).status, 400);
const grid = {
  domain: { axes: { x: { start: -117, stop: -116, num: 2 }, y: { start: 35, stop: 36, num: 2 } } },
  ranges: { MMI: { axisNames: ['y', 'x'], shape: [2, 2], values: [2.1, 3, 4, 5] } },
};
assert.equal(stationIntensity(grid, site), 2.1);
assert.equal(stationIntensity(grid, { lat: 36, lon: -116 }), 5);
assert.equal(stationIntensity(grid, { lat: 56, lon: -116 }), null);
const geometry = {
  type: 'Polygon',
  coordinates: [
    [
      [-118, 34],
      [-115, 34],
      [-115, 37],
      [-118, 37],
      [-118, 34],
    ],
  ],
};
const alert = { properties: { onset: stamp(-3), ends: stamp(-1), expires: stamp(2) }, geometry };
const feed = (data) => ({ data, retrievedAt: stamp(0) });
const bundle = {
  feeds: {
    nws: feed({ features: [alert] }),
    norway: feed(
      metAlerts({
        features: [
          {
            geometry,
            when: { interval: [stamp(1), stamp(2)] },
            properties: { status: 'Actual', event: 'Wind' },
          },
        ],
      }),
    ),
    aviation: feed([
      { airport: 'TEST', distance: 9, time: stamp(-1), raw: 'METAR TEST VCTS' },
      { airport: 'TEST', distance: 9, time: stamp(-1), raw: 'METAR TEST RMK OCNL LTGIC' },
      { time: stamp(-3), raw: 'METAR TEST TSRA' },
    ]),
    siteWeather: feed({
      hourly: {
        time: [stamp(1).slice(0, 16)],
        precipitation: [0],
        lightning_potential: [null],
        weather_code: [95],
      },
    }),
  },
};
const report = awareness(bundle, [quake], [site], { now });
assert.equal(report.alertFindings.length, 1);
assert.equal(report.alertFindings[0].timeStatus, 'Upcoming within 24 hours');
assert.equal(report.storms.length, 2);
assert.equal(report.outlook[0].lightningPotential, null);
assert.equal(report.outlook[0].precipitation, 0);
assert.equal(report.outlook[0].thunderstorm, true);

const fields = {},
  el = (id) => (fields[id] ??= { value: '', checked: false, addEventListener() {} });
globalThis.document = { getElementById: el, querySelector: el };
for (const [id, value] of Object.entries({ reportType: 'awareness', reportHours: '72', reportRadius: '100' }))
  el(id).value = value;
let calls = 0,
  focused;
globalThis.fetch = async (url) => {
  calls++;
  assert.match(url, /hours=72&radius=100&station=nasa-goldstone/);
  return Response.json(bundle);
};
const ui = initReports({
  getEvents: () => [quake],
  getVisible: () => [quake],
  getHealth: () => [],
  stations: stationCatalog,
  focus: (rows) => (focused = rows),
});
try {
  el('reportStation').value = site.id;
  await el('reportGenerate').onclick();
  assert.equal(calls, 0);
  el('reportApproxSites').checked = true;
  await el('reportGenerate').onclick();
  await el('reportGenerate').onclick();
  assert.equal(calls, 2);
  assert.match(el('reportOutput').innerHTML, /Lightning reported/);
  globalThis.fetch = async () => {
    throw Error('offline');
  };
  await el('reportGenerate').onclick();
  assert.match(el('reportStatus').textContent, /offline/);
  el('reportOutput').onclick({
    target: { closest: (s) => (s === '[data-report-focus]' ? { dataset: { reportFocus: 0 } } : null) },
  });
  assert.equal(focused[0].id, quake.id);
} finally {
  ui.destroy();
}
console.log(
  'PASS station filters, valid intervals, outage recovery, grid sampling, weather gaps, Kp and full-selection associations',
);
