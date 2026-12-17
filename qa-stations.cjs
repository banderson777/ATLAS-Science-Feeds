const {
  chromium,
} = require('C:/Users/bande/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
(async () => {
  const { stationCatalog } = await import('./public/stations.mjs');
  const positions = (rows) => new Set(rows.map((s) => s.lat + ',' + s.lon)).size;
  const b = await chromium.launch({ headless: true, channel: 'msedge' });
  try {
    const p = await b.newPage({ viewport: { width: 1500, height: 1000 } }),
      errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.route(
      /^https:\/\/(earthquake\.usgs\.gov|eonet\.gsfc\.nasa\.gov|ccmc\.gsfc\.nasa\.gov|ssd-api\.jpl\.nasa\.gov)\//,
      (r) => r.abort(),
    );
    await p.goto('http://localhost:8080');
    await p.waitForFunction(
      () =>
        document.querySelector('#feedStatus').textContent.includes('Fetch complete') &&
        document.querySelector('#conflictCoverage').textContent.includes('16,633'),
      {},
      { timeout: 90000 },
    );
    const count = await p.locator('#count').innerText();
    if (await p.locator('.station-marker').count()) throw Error('Stations enabled by default');
    await p.locator('#stationControls > summary').click();
    await p.locator('#showStations').check();
    if ((await p.locator('.station-marker').count()) !== positions(stationCatalog))
      throw Error('Not all station triangles rendered');
    if ((await p.locator('#count').innerText()) !== count) throw Error('Stations altered event count');
    await p.locator('#stationCategory').selectOption('commercial');
    if (
      (await p.locator('.station-marker').count()) !==
        positions(stationCatalog.filter((s) => s.category === 'commercial')) ||
      (await p.locator('.station-agency').count())
    )
      throw Error('Commercial category filter failed');
    if (
      (await p
        .locator('.station-commercial')
        .first()
        .evaluate((x) => getComputedStyle(x).color)) !== 'rgb(255, 180, 94)'
    )
      throw Error('Commercial triangle color wrong');
    await p.locator('#stationCategory').selectOption('agency');
    if (
      (await p.locator('.station-marker').count()) !==
        positions(stationCatalog.filter((s) => s.category === 'agency')) ||
      (await p.locator('.station-commercial').count())
    )
      throw Error('Agency category filter failed');
    if (
      (await p
        .locator('.station-agency')
        .first()
        .evaluate((x) => getComputedStyle(x).color)) !== 'rgb(168, 240, 255)'
    )
      throw Error('Agency triangle color wrong');
    await p.locator('#stationCategory').selectOption('academic');
    if (
      (await p.locator('.station-academic').count()) !==
        positions(stationCatalog.filter((s) => s.category === 'academic')) ||
      (await p.locator('.station-marker').count()) !==
        positions(stationCatalog.filter((s) => s.category === 'academic'))
    )
      throw Error('Academic category filter failed');
    await p.locator('#stationCategory').selectOption('');
    if (
      !(await p.locator('[data-station-provider="Viasat"]').isVisible()) ||
      !(await p.locator('[data-station-provider="Amazon / AWS"]').isVisible()) ||
      !(await p.locator('[data-station-provider="SpaceX / Starlink"]').isVisible())
    )
      throw Error('Requested providers missing');
    await p.locator('#stationNone').click();
    await p.locator('[data-station-provider="NASA"]').check();
    if (
      (await p.locator('.station-marker').count()) !==
      positions(stationCatalog.filter((s) => s.provider === 'NASA'))
    )
      throw Error('NASA filter failed');
    await p.locator('#stationAll').click();
    await p.locator('#stationApproximate').uncheck();
    if (
      (await p.locator('.station-marker').count()) !==
        positions(stationCatalog.filter((s) => s.precision === 'published')) ||
      (await p.locator('.station-approximate').count())
    )
      throw Error('Precision exclusion failed');
    await p.locator('#stationApproximate').check();
    await p.locator('#stationSearch').fill('Misasa');
    if ((await p.locator('.station-marker').count()) !== 1) throw Error('Station search failed');
    await p.locator('#stationControls details > summary').click();
    await p.locator('[data-station-id="jaxa-misasa"]').click();
    const popup = await p.locator('.leaflet-popup').innerText();
    if (
      !popup.includes('Misasa') ||
      !popup.includes('Approximate') ||
      !popup.includes('Official station / network source')
    )
      throw Error('Station provenance absent');
    await p.locator('.leaflet-popup-close-button').click();
    await p.locator('#stationSearch').fill('');
    await p.locator('#from').fill('1980-01-01');
    await p.locator('#from').press('Tab');
    if ((await p.locator('.station-marker').count()) !== positions(stationCatalog))
      throw Error('Station layer affected by event date filter');
    await p.locator('#showStations').uncheck();
    if (await p.locator('.station-marker').count()) throw Error('Station layer not removed');
    await p.setViewportSize({ width: 390, height: 844 });
    if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 5))
      throw Error('Mobile overflow');
    if (errors.length) throw Error(errors.join(';'));
    console.log(
      'PASS ' +
        stationCatalog.length +
        ' station references, ' +
        positions(stationCatalog) +
        ' triangle positions, commercial/agency colors and category filters, provider/search/precision filters, provenance popup, unchanged event counts, independent dates, layer removal, mobile and no JS errors',
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
