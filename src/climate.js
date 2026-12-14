const round = (n, digits = 0) => (n == null ? null : Math.round(n * 10 ** digits) / 10 ** digits);
const isNum = v => typeof v === 'number' && Number.isFinite(v);

function mean(values) {
  const nums = values.filter(isNum);
  return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
}

const monthOf = time => Number(time.slice(5, 7)) - 1;

export function monthlyLandStats(daily) {
  const col = name => daily[name] || [];
  const [tMaxS, tMinS, sunS, humS, windS, rainS] = ['temperature_2m_max', 'temperature_2m_min', 'sunshine_duration', 'relative_humidity_2m_mean', 'wind_speed_10m_max', 'precipitation_sum'].map(col);
  const months = Array.from({ length: 12 }, () => ({ tMax: [], tMin: [], rain: [], sun: [], hum: [], wind: [], rainByYear: new Map() }));
  daily.time.forEach((time, i) => {
    const m = months[monthOf(time)];
    m.tMax.push(tMaxS[i]);
    m.tMin.push(tMinS[i]);
    m.sun.push(isNum(sunS[i]) ? sunS[i] / 3600 : null);
    m.hum.push(humS[i]);
    m.wind.push(windS[i]);
    const p = rainS[i];
    m.rain.push(p);
    if (isNum(p)) {
      const year = time.slice(0, 4);
      m.rainByYear.set(year, (m.rainByYear.get(year) || 0) + p);
    }
  });
  return months.map((m, i) => {
    const rainDays = m.rain.filter(isNum);
    return {
      month: i + 1,
      tMax: round(mean(m.tMax), 1),
      tMin: round(mean(m.tMin), 1),
      rainProb: rainDays.length ? round(rainDays.filter(p => p >= 1).length / rainDays.length, 2) : null,
      rainMm: round(mean([...m.rainByYear.values()])),
      sunHours: round(mean(m.sun), 1),
      humidity: round(mean(m.hum)),
      windMax: round(mean(m.wind)),
      sea: null,
    };
  });
}

export function monthlySeaTemps(hourly) {
  const buckets = Array.from({ length: 12 }, () => []);
  hourly.time.forEach((time, i) => buckets[monthOf(time)].push(hourly.sea_surface_temperature[i]));
  return buckets.map(values => round(mean(values), 1));
}
