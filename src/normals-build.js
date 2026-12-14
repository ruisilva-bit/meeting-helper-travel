// Pure helpers used by scripts/build-climate.mjs to build data/climate.json.

const MISSING_AT_OR_BELOW = -99; // files use -99.9 / -9999 for "no data"

// clampNegative: for amounts (rain, rainy days, sunshine) small negatives
// such as -0.1 mark trace values. Never for temperatures.
function wmoValue(text, clampNegative) {
  const v = Number(text);
  if (!Number.isFinite(v) || v <= MISSING_AT_OR_BELOW) return null;
  return clampNegative && v < 0 ? 0 : v;
}

// Columns: Elem,Rgn,ID,WIGOS_ID,Lat,Lon,Elev,Country,Station...,Jan..Dec,Annual.
// Station names may contain commas, so months are read from the end.
export function parseWmoRow(line, { clampNegative = false } = {}) {
  const c = line.split(',').map(s => s.trim());
  if (c.length < 22) return null;
  const lat = Number(c[4]);
  const lon = Number(c[5]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || c[4] === '') return null;
  const months = c.slice(c.length - 13, c.length - 1);
  return {
    id: c[2],
    lat,
    lon,
    elev: wmoValue(c[6], false),
    country: c[7],
    name: c.slice(8, c.length - 13).join(','),
    values: months.map(v => wmoValue(v, clampNegative)),
  };
}

const FIRST_YEAR = 1991;
const LAST_YEAR = 2020;
const MIN_DAYS = 20;
// Rain needs (almost) complete months: stations that skip reports tend to
// skip the wet days, so scaling up partial months biases totals low.
const MIN_RAIN_DAYS = 28;
const MIN_YEARS = 10;
const RAIN_DAY_MM = 1;

const isNum = v => typeof v === 'number' && Number.isFinite(v);
const daysIn = (year, month) => new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
const meanOrNull = xs => (xs.length >= MIN_YEARS ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

// rows: [{ date: 'YYYY-MM-DD', prcp (mm), tmax (°C), tmin (°C), prcpBad?, tmaxBad?, tminBad? }];
// values may be null; *Bad marks values that failed NOAA quality control.
export function ghcnMonthlyNormals(rows) {
  const buckets = new Map(); // "year-month" -> { tmax: [], tmin: [], prcp: [] }
  for (const r of rows) {
    const year = Number(r.date.slice(0, 4));
    if (year < FIRST_YEAR || year > LAST_YEAR) continue;
    const key = r.date.slice(0, 7);
    let b = buckets.get(key);
    if (!b) buckets.set(key, (b = { year, month: Number(r.date.slice(5, 7)) - 1, tmax: [], tmin: [], prcp: [] }));
    if (isNum(r.tmax) && !r.tmaxBad) b.tmax.push(r.tmax);
    if (isNum(r.tmin) && !r.tminBad) b.tmin.push(r.tmin);
    if (isNum(r.prcp) && !r.prcpBad) b.prcp.push(r.prcp);
  }
  const per = Array.from({ length: 12 }, () => ({ tMax: [], tMin: [], rainMm: [], rainDays: [] }));
  for (const b of buckets.values()) {
    const p = per[b.month];
    const avg = xs => xs.reduce((a, v) => a + v, 0) / xs.length;
    if (b.tmax.length >= MIN_DAYS) p.tMax.push(avg(b.tmax));
    if (b.tmin.length >= MIN_DAYS) p.tMin.push(avg(b.tmin));
    if (b.prcp.length >= Math.min(MIN_RAIN_DAYS, daysIn(b.year, b.month))) {
      const scale = daysIn(b.year, b.month) / b.prcp.length; // fill a few missing days
      p.rainMm.push(b.prcp.reduce((a, v) => a + v, 0) * scale);
      p.rainDays.push(b.prcp.filter(v => v >= RAIN_DAY_MM).length * scale);
    }
  }
  const out = { tMax: [], tMin: [], rainMm: [], rainDays: [] };
  for (const p of per) for (const k of Object.keys(out)) out[k].push(meanOrNull(p[k]));
  return out;
}
