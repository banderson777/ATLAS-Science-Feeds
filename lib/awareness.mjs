import { stationCatalog } from '../public/stations.mjs';
import { upstreamJSON } from './upstream.mjs';
import { weatherResponse } from './weather.mjs';
import { parseDrap, metAlerts, disasters, shakeMaps, aviationWeather } from './environment.mjs';
import { kpValue } from '../public/kp.mjs';
const pending = new Map();
export async function awarenessResponse(bucket, stationId = '', hours = 24, radius = 100) {
  if (
    !Number.isInteger(hours) ||
    hours < 1 ||
    hours > 72 ||
    !Number.isFinite(radius) ||
    radius < 1 ||
    radius > 5000
  )
    return Response.json({ error: 'Invalid awareness window or radius' }, { status: 400 });
  const requestKey = [stationId, hours, radius].join(':');
  let tasks = pending.get(bucket);
  if (!tasks) {
    tasks = new Map();
    pending.set(bucket, tasks);
  }
  if (tasks.has(requestKey)) return (await tasks.get(requestKey)).clone();
  const task = load(bucket, stationId, hours, radius);
  tasks.set(requestKey, task);
  try {
    return (await task).clone();
  } finally {
    tasks.delete(requestKey);
    if (!tasks.size) pending.delete(bucket);
  }
}
async function load(bucket, stationId, hours, radius) {
  const station = stationId ? stationCatalog.find((s) => s.id === stationId) : null;
  if (stationId && !station) return Response.json({ error: 'Unknown station reference' }, { status: 400 });
  const specs = [
    {
      id: 'NOAA D-RAP',
      key: 'drap',
      url: 'https://services.swpc.noaa.gov/text/drap_global_frequencies.txt',
      parse: parseDrap,
      scope: 'Global D-region absorption model, 2° latitude by 4° longitude.',
    },
    {
      id: 'MET Norway',
      key: 'norway',
      url: 'https://api.met.no/weatherapi/metalerts/2.0/current.json?lang=en',
      parse: metAlerts,
      scope: 'Norwegian warning polygons from MET Norway (CC BY 4.0).',
    },
    {
      id: 'GDACS',
      key: 'gdacs',
      url: 'https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?alertlevel=Orange%3BRed',
      parse: disasters,
      scope: 'International orange and red disaster reports. Regional context only.',
    },
    {
      id: 'USGS recent M2.5+ earthquakes',
      key: 'earthquakes',
      url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_week.geojson',
      validate: (d) => Array.isArray(d.features),
      scope:
        'Global M2.5+ reported earthquakes from the provider past-week summary; reporting completeness varies.',
    },
    {
      id: 'NOAA SWPC bulletins',
      key: 'swpc',
      url: 'https://services.swpc.noaa.gov/products/alerts.json',
      validate: Array.isArray,
      scope:
        'Recent provider bulletins; issue times are not event times. Bulletin validity must be read in its text.',
    },
    {
      id: 'NOAA SWPC provisional Kp',
      key: 'kp',
      url: 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json',
      validate: Array.isArray,
      scope:
        'Latest provider three-hour planetary index; global context, not a station-localized measurement.',
    },
  ];
  const feeds = {};
  await Promise.all(
    specs.map(async (s) => {
      const key = 'awareness/' + (s.key === 'earthquakes' ? 'earthquakes-week' : s.key) + '.json',
        object = await bucket.get(key),
        cached = object ? (object.json ? await object.json() : JSON.parse(await object.text())) : null;
      if (
        cached &&
        Date.now() - Date.parse(cached.retrievedAt) < 300000 &&
        Date.parse(cached.retrievedAt) <= Date.now()
      ) {
        feeds[s.key] = { ...cached, cached: true };
        return;
      }
      try {
        let data = await upstreamJSON(s.url, bucket, {
          format: s.key === 'drap' ? 'text' : 'json',
          timeout: 9000,
        });
        if (s.parse) data = s.parse(data);
        if (s.validate && !s.validate(data)) throw Error('Unexpected awareness source schema');
        if (s.key === 'kp') {
          const parsed = Array.isArray(data[0])
            ? data.slice(1).map((r) => Object.fromEntries(data[0].map((k, i) => [k, r[i]])))
            : data;
          data = {
            events: parsed
              .map((r) => ({
                time: String(r.time_tag || '')
                  .replace(' ', 'T')
                  .replace(/Z?$/, 'Z'),
                value: kpValue(r),
              }))
              .filter(
                (r) =>
                  Number.isFinite(Date.parse(r.time)) &&
                  Number.isFinite(r.value) &&
                  r.value >= 0 &&
                  r.value <= 9,
              ),
          };
          if (!data.events.length) throw Error('No usable Kp observations supplied');
        }
        const result = {
          ...s,
          validate: undefined,
          parse: undefined,
          data,
          retrievedAt: new Date().toISOString(),
          stale: false,
        };
        await bucket.put(key, JSON.stringify(result));
        feeds[s.key] = result;
      } catch (e) {
        feeds[s.key] = {
          ...(cached || { id: s.id, url: s.url, scope: s.scope, data: null, retrievedAt: null }),
          stale: true,
          error: String(e.message),
          retryAt: e.retryAt || null,
        };
      }
    }),
  );
  let nws;
  try {
    const r = await weatherResponse(new URL('https://atlas.invalid/?kind=alerts'), bucket);
    nws = await r.json();
    if (!r.ok) nws = { ...nws, stale: true };
  } catch (e) {
    nws = { stale: true, error: String(e.message), data: null };
  }
  feeds.nws = {
    id: 'NOAA/NWS active US alerts',
    url: 'https://api.weather.gov/alerts/active?status=actual',
    scope: 'US alert polygons only. Alerts without geometry are not assigned invented coordinates.',
    ...nws,
  };
  const kpObject = await bucket.get('snapshots/live-kp.json');
  const kp = kpObject ? (kpObject.json ? await kpObject.json() : JSON.parse(await kpObject.text())) : null;
  if (!feeds.kp?.data)
    feeds.kp = {
      error: feeds.kp?.error || 'Live Kp unavailable; using stored reference where present.',
      retryAt: feeds.kp?.retryAt || null,
      id: 'NOAA SWPC stored Kp fallback',
      url: 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json',
      scope:
        'Global provisional three-hour index from the scheduled science snapshot; not station-localized.',
      data: kp,
      retrievedAt: kp?.retrievedAt || null,
      stale: true,
    };
  let shaking = null;
  if (station && !['locality', 'region'].includes(station.precision)) {
    [shaking, feeds.aviation] = await Promise.all([
      shakeMaps(bucket, feeds.earthquakes.data?.features || [], station, hours, radius),
      aviationWeather(bucket, station),
    ]);
    const key = 'awareness/site-weather-v2-' + station.id + '.json',
      object = await bucket.get(key),
      cached = object ? (object.json ? await object.json() : JSON.parse(await object.text())) : null;
    if (
      cached &&
      Date.parse(cached.retrievedAt) <= Date.now() &&
      Date.now() - Date.parse(cached.retrievedAt) < 1800000
    )
      feeds.siteWeather = { ...cached, cached: true };
    else {
      const url =
        'https://api.open-meteo.com/v1/forecast?' +
        new URLSearchParams({
          latitude: String(station.lat),
          longitude: String(station.lon),
          current: 'temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,wind_gusts_10m',
          wind_speed_unit: 'ms',
          timezone: 'GMT',
          hourly: 'precipitation,weather_code,lightning_potential',
          forecast_hours: '7',
        });
      try {
        const data = await upstreamJSON(url, bucket);
        if (!data.current) throw Error('Unexpected local model schema');
        const result = {
          id: 'Open-Meteo station-area model',
          url: 'https://open-meteo.com/',
          scope:
            'Model estimate at the selected station reference, not a site sensor or a forecast of link loss.',
          stationId: station.id,
          data,
          retrievedAt: new Date().toISOString(),
          stale: false,
        };
        await bucket.put(key, JSON.stringify(result));
        feeds.siteWeather = result;
      } catch (e) {
        feeds.siteWeather = {
          ...(cached || {
            id: 'Open-Meteo station-area model',
            data: null,
            retrievedAt: null,
            scope: 'Selected station-area modeled weather',
          }),
          stale: true,
          error: String(e.message),
          retryAt: e.retryAt || null,
        };
      }
    }
  }
  return Response.json(
    { generatedAt: new Date().toISOString(), stationId, feeds, shaking, refreshMinutes: 10 },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
