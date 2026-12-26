// SPDX-License-Identifier: Apache-2.0
import { softwareLicense } from './license.mjs';
import { isViolenceEvent, violenceProfile } from './violence.mjs';
import { correlate } from './core.mjs';
import { associationGroups } from './associations.mjs';
import {
  reportRecords,
  historical,
  seasonal,
  recurring,
  stationExposure,
  awareness,
  reportMethods,
  isBroadStation,
} from './reports-engine.mjs';
const esc = (x) =>
  String(x ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const safe = (u) => {
  try {
    const url = new URL(u);
    return url.protocol === 'https:' ? url.href : '#';
  } catch {
    return '#';
  }
};
const titles = {
  history: 'Historical Trends',
  exposure: 'Threats to Space Ground Stations',
  seasonal: 'Seasonal Event Trends',
  recurring: 'Recurring Event Patterns',
  associations: 'Cross-source Event Associations',
  awareness: 'Current Communications Awareness',
  coverage: 'Data Coverage & Freshness',
};
export function initReports({
  getEvents,
  getVisible,
  getHealth,
  stations,
  focus,
  inspect,
  openCorrelations,
}) {
  const $ = (id) => document.getElementById(id);
  let last = null,
    busy = false,
    revision = 0,
    lastRefresh = 0,
    activeEvidence = new Map(),
    activeFocus = [],
    timer;
  const table = (headers, rows) =>
    `<div class="report-table-wrap"><table class="report-table"><thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((v) => `<td>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const chart = (rows, label) => {
    const max = Math.max(1, ...rows.map((r) => r.count)),
      slice = rows.slice(-120);
    return `<svg viewBox="0 0 960 210" class="report-chart" role="img" aria-label="${esc(label)}"><text x="10" y="18">${max} records · peak bin</text>${slice.map((r, i) => `<rect x="${30 + (i * 900) / slice.length}" y="${170 - (r.count / max) * 130}" width="${Math.max(1, 900 / slice.length - 2)}" height="${Math.max(1, (r.count / max) * 130)}"><title>${esc(r.label)}: ${r.count} records</title></rect>`).join('')}<text x="30" y="200">${esc(slice[0]?.label || 'No records')}</text><text x="790" y="200">${esc(slice.at(-1)?.label || '')}</text></svg>${rows.length > 120 ? '<p>Chart shows last 120 bins; the table and export retain all bins.</p>' : ''}`;
  };
  function options() {
    const rows = getEvents();
    for (const [id, values, label] of [
      ['reportCategory', [...new Set(rows.map((e) => e.type))].sort(), 'All categories'],
      ['reportSource', [...new Set(rows.map((e) => e.source))].sort(), 'All sources'],
    ]) {
      const old = $(id).value;
      $(id).innerHTML =
        `<option value="">${label}</option>` +
        values.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join('');
      if (values.includes(old)) $(id).value = old;
    }
  }
  const providers = [...new Set(stations.map((s) => s.provider))].sort();
  $('reportProvider').innerHTML =
    '<option value="">All providers</option>' + providers.map((p) => `<option>${esc(p)}</option>`).join('');
  function stationOptions() {
    const provider = $('reportProvider').value,
      old = $('reportStation').value;
    const rows = stations.filter((s) => !provider || s.provider === provider);
    $('reportStation').innerHTML =
      '<option value="">All matching station references</option>' +
      rows.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
    if (rows.some((s) => s.id === old)) $('reportStation').value = old;
  }
  function selectedStations() {
    return stations.filter(
      (s) =>
        (!$('reportProvider').value || s.provider === $('reportProvider').value) &&
        (!$('reportStation').value || s.id === $('reportStation').value) &&
        ($('reportApproxSites').checked || s.precision === 'published'),
    );
  }
  function controls() {
    revision++;
    const current = $('reportType').value === 'awareness';
    for (const id of [
      'reportFrom',
      'reportTo',
      'reportScope',
      'reportCategory',
      'reportSource',
      'reportContext',
    ])
      $(id).disabled = current;
    $('reportCurrentNote').hidden = !current;
    $('reportLiveControls').hidden = !current;
    $('reportStatus').textContent = 'Choose report settings, then Generate report.';
    options();
  }
  function evidenceButton(e, evidence) {
    evidence.set(e.id, e);
    return `<button class="report-link" data-report-event="${esc(e.id)}">${isViolenceEvent(e) ? esc(e.type) + ' · ' + esc(violenceProfile(e).label) + ' · ' : ''}${esc(e.title)}</button>`;
  }
  function exposureCards(data, evidence) {
    return (
      `<p>${data.total} event–station proximity pairs · ${data.excludedStations} locality/region-only references excluded. ${esc(data.note)}</p>` +
      data.findings
        .slice(0, 100)
        .map(
          (f, i) =>
            `<article class="source"><div class="row"><h3>${esc(f.station.name)}</h3><span class="pill">${f.stale ? 'Freshness check required' : 'Potential exposure · verify'}</span></div><p>${evidenceButton(f.event, evidence)} · ${esc(f.event.type)}${isViolenceEvent(f.event) ? ' · ' + esc(violenceProfile(f.event).label) : ''}<br>${esc(f.event.time)}${f.event.intervalEnd ? ' through ' + esc(f.event.intervalEnd) : ''} · ${f.distance.toFixed(1)} km between reported coordinates${intensity(f.event)}<br>${esc(f.station.locationNote)}</p><p>${esc(f.reason)}</p><p><b>Suggested check:</b> ${esc(f.suggestion)}</p><button data-report-focus="${i}">Show event and station on map</button> <a href="${safe(f.event.url)}" target="_blank" rel="noopener">Event source ↗</a></article>`,
        )
        .join('') +
      (data.total > 100
        ? '<p>First 100 pairs shown; up to 500 are retained in the report export. Narrow the period, radius or station for a smaller report.</p>'
        : '') +
      (!data.total
        ? '<p>No matching exposure records in this selection. Missing records, unknown coordinates or delayed feeds prevent an all-clear conclusion.</p>'
        : '')
    );
  }
  function recordCoverage(rows) {
    const grouped = new Map();
    for (const e of rows) {
      const s = grouped.get(e.source) || {
        source: e.source,
        count: 0,
        start: e.time,
        end: e.intervalEnd || e.time,
        retrievedAt: null,
        versions: new Set(),
      };
      s.count++;
      s.versions.add(String(e.version || 'Not retained'));
      if (Date.parse(e.time) < Date.parse(s.start)) s.start = e.time;
      if (Date.parse(e.intervalEnd || e.time) > Date.parse(s.end)) s.end = e.intervalEnd || e.time;
      if (e.retrievedAt && (!s.retrievedAt || Date.parse(e.retrievedAt) > Date.parse(s.retrievedAt)))
        s.retrievedAt = e.retrievedAt;
      grouped.set(e.source, s);
    }
    return [...grouped.values()]
      .map((s) => ({ ...s, versions: [...s.versions] }))
      .sort((a, b) => a.source.localeCompare(b.source));
  }
  function siteWeather(bundle, cfg) {
    const feed = bundle.feeds.siteWeather,
      c = feed?.data?.current;
    if (!cfg.station)
      return '<section class="source"><h3>Station-area modeled weather</h3><p>Select one station to request local modeled wind, gusts, precipitation and temperature. Broad regional/locality-only references are excluded. Global overlays are too coarse to estimate conditions at a specific antenna.</p></section>';
    if (!c)
      return '<section class="source"><h3>Station-area modeled weather unavailable</h3><p>The station is a broad locality/region reference, or the model feed is unavailable. No site weather clearance inferred.</p></section>';
    const units = feed.data.current_units || {},
      checks = [];
    if (Number(c.precipitation) > 0)
      checks.push(
        'Modeled precipitation is present. Check operator link-margin information and current local observations, especially for rain-sensitive higher-frequency paths. No attenuation or outage is calculated.',
      );
    if (Number(c.wind_gusts_10m) >= 15)
      checks.push(
        'Modeled gusts meet the analyst screening threshold of 15 m/s. Compare with the actual antenna wind/stow limits; this is not an equipment limit or confirmed exceedance.',
      );
    if (Number.isFinite(c.temperature_2m) && (c.temperature_2m >= 40 || c.temperature_2m <= -20))
      checks.push(
        'Compare modeled temperature with site-specific design limits; climatic extremes alone do not establish abnormal operation.',
      );
    return (
      '<section class="source"><h3>Station-area modeled weather</h3><p>' +
      esc(c.time) +
      ' UTC · fetched ' +
      esc(feed.retrievedAt) +
      (feed.stale ? ' · STALE — verify conditions' : '') +
      '</p>' +
      table(
        ['Quantity', 'Model value'],
        [
          [
            'Temperature at 2 m',
            esc(c.temperature_2m ?? 'Unknown') + ' ' + esc(units.temperature_2m || '°C'),
          ],
          [
            '10 m wind / gust',
            esc(c.wind_speed_10m ?? 'Unknown') +
              ' / ' +
              esc(c.wind_gusts_10m ?? 'Unknown') +
              ' ' +
              esc(units.wind_speed_10m || 'm/s'),
          ],
          [
            'Precipitation in provider interval',
            esc(c.precipitation ?? 'Unknown') +
              ' ' +
              esc(units.precipitation || 'mm') +
              ' over ' +
              esc(c.interval || 'unknown') +
              ' seconds',
          ],
          ['Relative humidity at 2 m', esc(c.relative_humidity_2m ?? 'Unknown') + ' %'],
        ],
      ) +
      checks.map((t) => '<p><b>Suggested check:</b> ' + esc(t) + '</p>').join('') +
      '<p>Model estimate at a station reference, not a measurement at the antenna. These screening checks do not predict disruption. ' +
      esc(reportMethods.weather.text) +
      '</p><a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo · CC BY 4.0 ↗</a></section>'
    );
  }
  function intensity(e) {
    if (!Number.isFinite(e.maximumMMI)) return '';
    const estimate = e.stationMMI;
    const local = Number.isFinite(estimate?.mmi)
      ? `<a href="${safe(estimate.url)}" target="_blank" rel="noopener">Station grid MMI ${estimate.mmi.toFixed(1)} ↗</a>`
      : 'Station grid estimate unavailable';
    return `<br>USGS ShakeMap · event maximum MMI ${e.maximumMMI.toFixed(1)} · ${local}`;
  }
  function conditions(result, bundle) {
    const { outlook, absorption, disasters, shaking } = result;
    const status = (key) => (bundle.feeds[key]?.stale ? ' · stale or unavailable' : '');
    const forecast = outlook.length
      ? table(
          ['Hour ending (UTC)', 'Precipitation (mm)', 'Lightning potential (J/kg)', 'Thunderstorm code'],
          outlook.map((r) => [
            esc(r.time),
            r.precipitation ?? 'Unknown',
            r.lightningPotential ?? 'Unknown',
            r.thunderstorm === null ? 'Unknown' : r.thunderstorm ? 'Forecast' : 'Absent',
          ]),
        )
      : '<p>Hourly forecast unavailable. Select one eligible station for local weather.</p>';
    const radio = absorption.length
      ? table(
          ['Station', 'Frequency (MHz)', 'Model time (UTC)'],
          absorption.map((r) => [esc(r.station), r.mhz ?? 'Unknown', esc(r.valid)]),
        )
      : '<p>Absorption data unavailable.</p>';
    const lightning = bundle.feeds.aviation
      ? `<h3>Nearby airport observations${status('aviation')}</h3><p><a href="${safe(bundle.feeds.aviation.url)}" target="_blank" rel="noopener">NOAA aviation reports ↗</a> · ${result.airportReports} reports within 100 km in the last two hours. Distances locate reporting airports. A missing lightning or thunderstorm report cannot establish safe conditions.</p>` +
        result.storms
          .map(
            (r) =>
              `<details><summary>${esc(r.airport)} · ${r.distance.toFixed(1)} km · ${esc(r.time)} · ${/\bLTG[A-Z]*\b/.test(r.raw) ? 'Lightning reported' : 'Thunderstorm reported'}</summary><p>${esc(r.raw)}</p></details>`,
          )
          .join('')
      : '';
    const notices = disasters
      .slice(0, 12)
      .map(
        (d) =>
          `<p><b>${esc(d.level)}</b> · <a href="${safe(d.url)}" target="_blank" rel="noopener">${esc(d.title)} ↗</a> · ${esc(d.updated)} UTC</p>`,
      )
      .join('');
    return `<section class="source"><h3>Lightning and precipitation · next six hours${status('siteWeather')}</h3>
 <p>Open-Meteo estimates for each hour. Lightning potential is a model indicator. Confirm strikes and operating limits locally. Precipitation covers the preceding hour.</p>${forecast}${lightning}</section>
 <section class="source"><h3>Ionospheric absorption${status('drap')}</h3><p><a href="https://www.swpc.noaa.gov/products/d-region-absorption-predictions-d-rap" target="_blank" rel="noopener">NOAA D-RAP ↗</a> · Highest modeled frequency reaching 1 dB absorption in the nearest grid cell. Applies to HF propagation. Satellite link performance requires separate path analysis.</p>
 ${result.modelWarnings.map((w) => '<p>' + esc(w) + '</p>').join('')}${radio}</section>
 <section class="source"><h3>International disaster reports${status('gdacs')}</h3><p>GDACS orange and red updates in the last 72 hours, up to 12 shown. Regional reports may have ended. They are independent of station location.</p>${notices || '<p>No recent reports available.</p>'}</section>
 <p>ShakeMap uses the nearest low-resolution grid cell for a single selected station. MMI is modeled shaking intensity. ${shaking ? 'Checked ' + shaking.estimates.length + ' of ' + shaking.eligible + ' nearby ShakeMaps, up to three by highest event maximum.' : 'Select one station for local estimates.'}</p>`;
  }

  function params() {
    const radius = Number($('reportRadius').value),
      hours = Number($('reportHours').value);
    if (!(radius >= 1 && radius <= 5000 && Number.isInteger(hours) && hours >= 1 && hours <= 72))
      throw Error('Use a screening radius from 1–5,000 km and a lookback from 1–72 hours.');
    return {
      from: $('reportFrom').value,
      to: $('reportTo').value,
      type: $('reportCategory').value,
      source: $('reportSource').value,
      includeContext: $('reportContext').checked,
      includeConflict: $('reportConflict').checked,
      radius,
      hours,
      scope: $('reportScope').value,
      provider: $('reportProvider').value,
      station: $('reportStation').value,
      approximateSites: $('reportApproxSites').checked,
    };
  }
  function footer() {
    return `<section class="source"><h3>Interpretation and methods</h3><p>These are transparent screening rules, not verified threat, outage, statistical-significance or common-cause findings. Reporting coverage, repeated observations and source definitions affect trends. Infrastructure inventory is current-reference context and does not establish operation on historical dates. No station RF telemetry, link margin, antenna pointing, power/backhaul telemetry or confirmed outage feed is connected.</p><p><a href="${reportMethods.space.url}" target="_blank" rel="noopener">NOAA communications guidance ↗</a> · <a href="${reportMethods.weather.url}" target="_blank" rel="noopener">ITU Earth–space propagation methods ↗</a></p><p>EARTH ATLAS software · <a href="${softwareLicense.url}" rel="license" target="_blank">Apache License 2.0</a>. Data and third-party material retain their own terms.</p></section>`;
  }
  async function generate() {
    if (busy) return;
    busy = true;
    $('reportGenerate').disabled = true;
    $('reportLiveRefresh').disabled = true;
    $('reportStatus').textContent = 'Building report from available evidence…';
    try {
      const requestedRevision = revision,
        cfg = params(),
        kind = $('reportType').value,
        selected = selectedStations(),
        generatedAt = new Date().toISOString();
      let body = '',
        result,
        rows = [],
        currentBundle,
        focusRows = [];
      const evidence = new Map();
      if (kind === 'awareness') {
        if (!selected.length || selected.every(isBroadStation))
          throw Error(
            'Choose an eligible station or enable approximate site references. Broad localities cannot be screened.',
          );
        const response = await fetch(
          '/api/observatory/awareness?hours=' +
            cfg.hours +
            '&radius=' +
            cfg.radius +
            (cfg.station ? '&station=' + encodeURIComponent(cfg.station) : ''),
          { signal: AbortSignal.timeout(120000) },
        );
        const data = await response.json();
        if (!response.ok) throw Error(data.error || 'Awareness feeds unavailable');
        currentBundle = data;
        result = awareness(currentBundle, getEvents(), selected, cfg);
        rows = [];
        body =
          `<div class="report-metrics"><article><b>${result.exposure.total}</b><span>Nearby hazard records to review</span></article><article><b>${result.alertFindings.length}</b><span>Station references inside alert polygons</span></article><article><b>${result.warnings.length}</b><span>Missing / overdue feed checks</span></article></div><p>${esc(result.coverage)}</p>${result.warnings.length ? '<div class="report-warning"><b>Coverage or freshness needs review</b>' + result.warnings.map((w) => `<p>${esc(w.source)}: ${esc(w.message)}</p>`).join('') + '</div>' : ''}<h3>Space-weather awareness</h3><p>${esc(reportMethods.space.text)} HF guidance primarily concerns 3–30 MHz; it is not a blanket S/X/Ka-band outage warning. For satellite links, use operator-specific path, frequency and solar-interference information.</p>${result.kp ? `<p>Latest available provisional Kp within six hours: <b>${result.kp.value}</b> at ${esc(result.kp.time)}. ${result.kp.value >= 5 ? 'Elevated index: review SWPC geomagnetic guidance and navigation/timing logs.' : 'A lower global index does not rule out other communications issues.'}</p>` : '<p>No recent Kp sample available. Check official space-weather products; no clearance inferred.</p>'}<p>Up to 12 latest product messages issued within seven days are shown below. They are source messages, not automatically validated active warnings. Read each message’s valid period, supersession and affected services.</p>` +
          result.bulletins
            .map(
              (b) =>
                `<details class="source"><summary>${esc(b.product_id)} · issued ${esc(b.issuedAt)}</summary><pre class="report-bulletin">${esc(b.message)}</pre><p><b>Suggested check:</b> Read NOAA’s current valid periods and affected systems; compare with operator notices and link/navigation logs.</p><a href="https://www.spaceweather.gov/products/alerts-watches-and-warnings" target="_blank" rel="noopener">NOAA current products ↗</a></details>`,
            )
            .join('') +
          (!result.bulletins.length
            ? '<p>No recent bulletins in the loaded response. This is not an all-clear finding.</p>'
            : '') +
          siteWeather(currentBundle, cfg) +
          conditions(result, currentBundle) +
          '<h3>Local hazard screening</h3>' +
          exposureCards(result.exposure, evidence) +
          '<h3>US and Norwegian alerts covering station references</h3>' +
          result.alertFindings
            .slice(0, 100)
            .map(
              (f) =>
                `<article class="source"><h3>${esc(f.station.name)} · ${esc(f.event)} · ${esc(f.source)}</h3><p>${f.stale ? 'STALE SOURCE — verify current validity. ' : ''}${esc(f.timeStatus)} · ${esc(f.severity)} · begins ${esc(f.starts)} · hazard end ${esc(f.ends || 'unspecified')} · message expires ${esc(f.expires)}<br>${esc(f.headline)}<br>${esc(f.station.locationNote)}</p><p>${esc(f.instruction || 'Consult the official alert instructions.')}</p><p><b>Suggested check:</b> ${esc(f.suggestion)}</p><a href="${safe(f.url)}" target="_blank" rel="noopener">Alert source ↗</a></article>`,
            )
            .join('') +
          (result.alertFindings.length > 100
            ? '<p>First 100 matches shown. Download JSON for every match.</p>'
            : !result.alertFindings.length
              ? '<p>No matching polygons in the available US and Norwegian feeds. Coverage is limited.</p>'
              : '') +
          `<p>${result.noGeometry} active alerts have no supplied geometry and were not assigned a location.</p><h3>Current feed status</h3>` +
          table(
            ['Feed', 'Retrieved (UTC)', 'State', 'Coverage'],
            Object.values(currentBundle.feeds).map((f) => [
              esc(f.id),
              esc(f.retrievedAt || 'Unavailable'),
              esc(f.stale || f.error ? 'Retained / needs verification' : 'Retrieved; check observation time'),
              esc(f.scope),
            ]),
          );
      } else {
        rows = reportRecords(cfg.scope === 'visible' ? getVisible() : getEvents(), cfg);
        if (kind === 'history') {
          result = historical(rows, cfg.from, cfg.to);
          body =
            `<p>${rows.length.toLocaleString()} matching records. ${esc(result.datedBy)} Counts describe records, not independent anomalies, incident rates or activity corrected for sensor coverage.</p>` +
            chart(result.bins, 'Historical record counts') +
            table(
              [`UTC ${result.unit}`, 'Records'],
              result.bins.map((r) => [esc(r.label), r.count]),
            ) +
            '<h3>Category composition</h3>' +
            table(
              ['Category', 'Records'],
              result.categories.map((r) => [esc(r.label), r.count]),
            );
        } else if (kind === 'seasonal') {
          result = seasonal(rows);
          body =
            `<p>${esc(result.note)}</p>${!result.hasThreeReportingYears ? '<p class="report-warning">Fewer than three distinct years contain records. Evidence is insufficient to assess repeatable seasonal behavior.</p>' : ''}` +
            chart(result.months, 'Records by calendar month') +
            table(
              ['UTC calendar month', 'Records', 'Years with records (not verified full coverage)'],
              result.months.map((r) => [esc(r.label), r.count, esc(r.years.join(', ') || 'None')]),
            );
        } else if (kind === 'recurring') {
          result = recurring(rows);
          body =
            `<p>${esc(result.note)} ${result.excluded} records were excluded for missing Earth locations, broad time intervals or approximate UAP timing/location.</p>` +
            result.groups
              .map(
                (g, i) =>
                  `<article class="source"><h3>${esc(g.type)} · ${esc(g.source)}</h3><p>0.5° cell starts at ${g.cell.join(', ')} · ${g.days.length} distinct reported days · ${g.events.length} records<br>Median observed gap: ${g.medianGapDays} days · median absolute gap deviation: ${g.spreadDays} days</p><p>Dates: ${esc(g.days.slice(0, 40).join(', '))}${g.days.length > 40 ? ' …' : ''}</p><p>Descriptive recurrence candidate; station measurements, repeated reporting and coverage differences can create patterns. No periodic forecast or common source inferred.</p>${g.events
                    .slice(0, 8)
                    .map((e) => evidenceButton(e, evidence))
                    .join(' ')}</article>`,
              )
              .join('') +
            (!result.groups.length
              ? '<p>No cells have reports on at least three distinct days under these filters. This does not establish absence of recurrence.</p>'
              : '') +
            '<button data-report-correlations>Explore cross-source time/location groups</button>';
        } else if (kind === 'associations') {
          const matches = correlate(rows, cfg.radius, 24, {
              sameDay: true,
              includeConflictContext: cfg.includeConflict,
            }),
            groups = associationGroups(matches);
          result = {
            groups,
            totalPairs: matches.length,
            scope:
              'All eligible located records; same UTC day; different sources; UAP/measurement context remains excluded. Connected groups do not imply every member is within the threshold of every other member.',
          };
          focusRows = groups.map((g) => ({ events: g.events }));
          body =
            `<p>${groups.length} candidate groups · ${matches.length} qualifying links within ${cfg.radius} km. ${esc(result.scope)} Shared dates and coordinates do not establish statistical significance, causality or a common source.</p>` +
            groups
              .slice(0, 100)
              .map(
                (g, i) =>
                  `<article class="source"><h3>${esc(g.day)} · ${g.events.length} records · ${g.links.length} links</h3><p>${g.contextOnly ? 'Context-only association.' : 'Candidate proximity association.'} Original source and localization checks are required.</p>${g.events
                    .slice(0, 10)
                    .map((e) => evidenceButton(e, evidence))
                    .join(' ')}<button data-report-focus="${i}">Show group on map</button></article>`,
              )
              .join('') +
            (!groups.length
              ? '<p>No eligible cross-source groups under these filters. Missing observations and source exclusions are not evidence of no relationship.</p>'
              : '') +
            (groups.length > 100
              ? '<p>First 100 groups listed; the report export contains all groups. Narrow the report period for a smaller review set.</p>'
              : '');
        } else if (kind === 'exposure') {
          result = stationExposure(rows, selected, cfg.radius, cfg);
          body =
            '<p>Potential infrastructure exposure over the selected period. These are nearby source records, not confirmed threats or communications outages.</p>' +
            exposureCards(result, evidence);
        } else {
          result = { sources: recordCoverage(rows), health: getHealth() };
          body =
            table(
              [
                'Loaded source',
                'Matching records',
                'Earliest reference',
                'Latest reference',
                'Latest retrieval on records',
              ],
              result.sources.map((r) => [
                esc(r.source),
                r.count,
                esc(r.start),
                esc(r.end),
                esc(r.retrievedAt || 'Unknown'),
              ]),
            ) +
            '<h3>Persistent source registry (independent of report filters)</h3>' +
            table(
              ['Stored source', 'State', 'Last successful retrieval', 'Observation dates'],
              result.health.map((r) => [
                esc(r.id),
                esc(r.state),
                esc(r.last_success || 'Never'),
                esc((r.data_start || '?') + ' → ' + (r.data_end || '?')),
              ]),
            );
        }
        body +=
          '<h3>Coverage behind this report</h3>' +
          table(
            ['Source', 'Matching records', 'Reference dates'],
            recordCoverage(rows).map((r) => [
              esc(r.source),
              r.count,
              esc(r.start.slice(0, 10) + ' → ' + r.end.slice(0, 10)),
            ]),
          );
        if (!rows.length)
          body =
            '<p class="report-warning">No records match the report period and filters. Source availability is not evidence that a full historical record is loaded.</p>' +
            body;
      }
      if (requestedRevision !== revision) {
        $('reportStatus').textContent =
          'Settings or data changed while the report was building. Click Generate report to use the current selection.';
        return;
      }
      activeEvidence = evidence;
      activeFocus =
        kind === 'awareness' ? result.exposure.findings : kind === 'exposure' ? result.findings : focusRows;
      last = {
        softwareLicense,
        title: titles[kind],
        kind,
        generatedAt,
        config: cfg,
        stationIds: selected.map((s) => s.id),
        result,
        recordIds: rows.map((e) => e.id),
        methodVersion: 'EARTH ATLAS screening 2',
        sourceFeeds:
          kind === 'awareness'
            ? Object.values(currentBundle.feeds).map((f) => ({
                id: f.id,
                url: f.url,
                scope: f.scope,
                retrievedAt: f.retrievedAt,
                stale: !!f.stale,
                error: f.error || null,
              }))
            : recordCoverage(rows),
        siteWeather: kind === 'awareness' ? currentBundle.feeds.siteWeather || null : null,
        limitations:
          'Screening only; no causal/statistical or operational impact determination. Source coverage and coordinate/time precision must be reviewed.',
      };
      $('reportOutput').innerHTML =
        `<div class="report-heading"><span class="eyebrow">ATLAS EVIDENCE REPORT</span><h2>${esc(titles[kind])}</h2><p>Generated ${generatedAt} UTC · ${kind === 'awareness' ? 'Current clock; ' + cfg.hours + ' hour event lookback' : esc(cfg.from + ' through ' + cfg.to + ' UTC')} · ${['exposure', 'awareness'].includes(kind) ? selected.length + ' selected station references' : esc(cfg.scope === 'visible' ? 'Current dashboard selection' : 'All loaded records')}</p></div>` +
        body +
        footer();
      $('reportStatus').textContent =
        `Report generated ${generatedAt}. ${kind === 'awareness' ? 'Refresh is cached and rate-limited; no continuously connected station telemetry.' : 'Loaded records only; regenerate after changing data or filters.'}`;
      $('reportDownload').disabled = false;
      $('reportPrint').disabled = false;
    } catch (e) {
      $('reportStatus').textContent =
        'Report unavailable: ' + e.message + ' · previous report remains available where present.';
    } finally {
      busy = false;
      $('reportGenerate').disabled = false;
      $('reportLiveRefresh').disabled = false;
    }
  }
  function dirty() {
    revision++;
    $('reportStatus').textContent =
      'Report settings or loaded data changed. Generate report to update the analysis.';
  }
  $('reportProvider').onchange = () => {
    stationOptions();
    dirty();
  };
  $('reportType').onchange = controls;
  for (const id of [
    'reportFrom',
    'reportTo',
    'reportScope',
    'reportCategory',
    'reportSource',
    'reportContext',
    'reportConflict',
    'reportRadius',
    'reportHours',
    'reportStation',
    'reportApproxSites',
  ])
    $(id).onchange = dirty;
  $('reportGenerate').onclick = () => generate();
  $('reportUseMain').onclick = () => {
    $('reportFrom').value = $('from').value;
    $('reportTo').value = $('to').value;
    dirty();
  };
  $('reportFullArchive').onclick = () => {
    const rows = getEvents();
    if (!rows.length) return;
    $('reportFrom').value = new Date(Math.min(...rows.map((e) => Date.parse(e.time))))
      .toISOString()
      .slice(0, 10);
    $('reportTo').value = new Date(Math.max(...rows.map((e) => Date.parse(e.intervalEnd || e.time))))
      .toISOString()
      .slice(0, 10);
    dirty();
  };
  $('reportCards').onclick = (e) => {
    const b = e.target.closest('[data-report-kind]');
    if (b) {
      $('reportType').value = b.dataset.reportKind;
      controls();
      generate();
    }
  };
  $('reportLiveRefresh').onclick = () => {
    if (Date.now() - lastRefresh < 30000) {
      $('reportStatus').textContent = 'Please wait 30 seconds between current-feed refreshes.';
      return;
    }
    lastRefresh = Date.now();
    generate();
  };
  $('reportDownload').onclick = () => {
    if (!last) return;
    const blob = new Blob([JSON.stringify(last, null, 2)], { type: 'application/json' }),
      url = URL.createObjectURL(blob),
      a = document.createElement('a');
    a.href = url;
    a.download = 'atlas-report-' + last.kind + '-' + last.generatedAt.slice(0, 10) + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  $('reportPrint').onclick = () => window.print();
  $('reportOutput').onclick = (e) => {
    const event = e.target.closest('[data-report-event]'),
      show = e.target.closest('[data-report-focus]');
    if (event && activeEvidence.has(event.dataset.reportEvent))
      inspect(activeEvidence.get(event.dataset.reportEvent));
    else if (show) {
      const row = activeFocus[Number(show.dataset.reportFocus)];
      if (!row) return;
      focus(row.events || [row.event], row.station);
    } else if (e.target.closest('[data-report-correlations]'))
      openCorrelations($('reportFrom').value, $('reportTo').value);
  };
  $('reportFrom').value = $('from').value;
  $('reportTo').value = $('to').value;
  stationOptions();
  options();
  controls();
  document.querySelector('nav [data-tab="reports"]').addEventListener('click', () => {
    options();
    if (!last || ($('reportType').value === 'awareness' && $('reportAuto').checked)) generate();
  });
  timer = setInterval(() => {
    if (
      !document.hidden &&
      !$('reports').hidden &&
      $('reportType').value === 'awareness' &&
      $('reportAuto').checked
    )
      generate();
  }, 600000);
  return {
    invalidate() {
      if (last) dirty();
    },
    destroy() {
      clearInterval(timer);
    },
  };
}
