// D-RAP cell centers are spaced at 2° latitude and 4° longitude.
export function absorption(grid, stations) {
  if (!grid?.rows?.length) return [];
  return stations.map((station) => {
    const row = grid.rows.find((row) => Math.abs(row.lat - station.lat) <= 1);
    const col = grid.columns.findIndex((lon) => Math.abs(lon - station.lon) <= 2);
    const mhz = row?.values[col];
    return { station: station.name, mhz: Number.isFinite(mhz) && mhz >= 0 ? mhz : null, valid: grid.time };
  });
}

export function weatherOutlook(feed, now) {
  const h = feed?.data?.hourly;
  if (!Array.isArray(h?.time)) return [];
  const values = [];
  for (const [i, t] of h.time.entries()) {
    const time = t + 'Z',
      end = Date.parse(time);
    if (!(end > now && end <= now + 6 * 3600000)) continue;
    const rain = h.precipitation?.[i],
      potential = h.lightning_potential?.[i],
      code = h.weather_code?.[i];
    values.push({
      time,
      precipitation: Number.isFinite(rain) && rain >= 0 ? rain : null,
      lightningPotential: Number.isFinite(potential) && potential >= 0 ? potential : null,
      thunderstorm: Number.isFinite(code) ? [95, 96, 99].includes(code) : null,
    });
  }
  return values;
}
