// All Open-Meteo access lives here. To move to the paid plan, add `apikey`
// to the URLs below (and switch hosts to the customer-* variants).
import { cacheGet, cacheSet } from './cache.js';
import { monthlyLandStats, monthlySeaTemps } from './climate.js';

const GEO_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const ARCHIVE_URL = 'https://archive-api.open-meteo.com/v1/archive';
const MARINE_URL = 'https://marine-api.open-meteo.com/v1/marine';
const LAND_VARS = 'temperature_2m_max,temperature_2m_min,precipitation_sum,sunshine_duration,relative_humidity_2m_mean,wind_speed_10m_max';
// Open-Meteo weighs calls by volume (each ~2 weeks of data counts as a call,
// 600 calls/minute on the free plan), so history windows are kept short.
const LAND_YEARS = 5;
const SEA_YEARS = 2;
const CACHE_DAYS = 30;

export class ClimateUnavailable extends Error {
  constructor(cause) {
    super('clima indisponível');
    this.name = 'ClimateUnavailable';
    this.cause = cause;
  }
}

async function getJson(fetchFn, url) {
  const res = await fetchFn(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const qs = params => new URLSearchParams(params).toString();

export async function geocode(query, { fetchFn = fetch } = {}) {
  const q = query.trim();
  if (q.length < 2) return [];
  const data = await getJson(fetchFn, `${GEO_URL}?${qs({ name: q, count: 6, language: 'pt', format: 'json' })}`);
  return [...(data.results || [])]
    .sort((a, b) => (b.population || 0) - (a.population || 0))
    .map(r => ({ name: r.name, country: r.country ?? '', countryCode: r.country_code ?? '', admin1: r.admin1 ?? '', lat: r.latitude, lon: r.longitude, elevation: r.elevation ?? null, area: Boolean(r.feature_code) && !r.feature_code.startsWith('PPL') }));
}

const DIRECTIONS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const ring = (p, step) => DIRECTIONS.map(([dy, dx]) => ({ lat: p.lat + dy * step, lon: p.lon + dx * step }));

class SeaRequestFailed extends Error {}

async function hasSea(fetchFn, point, day) {
  try {
    const data = await getJson(fetchFn, `${MARINE_URL}?${qs({ latitude: point.lat, longitude: point.lon, start_date: day, end_date: day, hourly: 'sea_surface_temperature' })}`);
    return (data.hourly?.sea_surface_temperature || []).some(v => typeof v === 'number');
  } catch {
    return null; // unknown: request failed
  }
}

async function findSeaPoint(fetchFn, place, day) {
  // All probes in one round trip (they are tiny); nearest candidate wins.
  const candidates = [place, ...ring(place, 0.2), ...ring(place, 0.4)];
  const found = await Promise.all(candidates.map(p => hasSea(fetchFn, p, day)));
  const i = found.indexOf(true);
  if (i >= 0) return candidates[i];
  if (found.includes(null)) throw new SeaRequestFailed(); // can't tell inland from rate-limited
  return null;
}

async function seaTemps(fetchFn, place, lastYear) {
  try {
    const point = await findSeaPoint(fetchFn, place, `${lastYear}-07-01`);
    if (!point) return null;
    const data = await getJson(fetchFn, `${MARINE_URL}?${qs({ latitude: point.lat, longitude: point.lon, start_date: `${lastYear - SEA_YEARS + 1}-01-01`, end_date: `${lastYear}-12-31`, hourly: 'sea_surface_temperature' })}`);
    const temps = monthlySeaTemps(data.hourly);
    return temps.some(t => t !== null) ? temps : null;
  } catch {
    // Sea data is optional: never break the climate block, but don't let a
    // failed request be remembered as "inland".
    return undefined;
  }
}

async function fetchLand(fetchFn, place, year) {
  try {
    const url = `${ARCHIVE_URL}?${qs({ latitude: place.lat, longitude: place.lon, start_date: `${year - LAND_YEARS}-01-01`, end_date: `${year - 1}-12-31`, daily: LAND_VARS, timezone: 'auto' })}`;
    const data = await getJson(fetchFn, url);
    return monthlyLandStats(data.daily);
  } catch (e) {
    throw new ClimateUnavailable(e);
  }
}

export async function fetchClimate(place, { fetchFn = fetch, storage = globalThis.localStorage, now = new Date() } = {}) {
  const key = `climate:${place.lat.toFixed(2)},${place.lon.toFixed(2)}`;
  const cached = cacheGet(key, storage, now.getTime());
  if (cached) return cached;

  const year = now.getFullYear();
  const [months, sea] = await Promise.all([fetchLand(fetchFn, place, year), seaTemps(fetchFn, place, year - 1)]);
  const result = {
    coastal: Boolean(sea),
    months: months.map((m, i) => ({ ...m, sea: sea ? sea[i] : null })),
  };
  if (sea !== undefined) cacheSet(key, result, CACHE_DAYS, storage, now.getTime());
  return result;
}

const key = (kind, p) => `${kind}:${p.lat.toFixed(2)},${p.lon.toFixed(2)}`;

// Monthly sea temperatures, or null when inland or unavailable.
// Only a confirmed "inland" answer is cached; failures retry next time.
export async function fetchSea(place, { fetchFn = fetch, storage = globalThis.localStorage, now = new Date() } = {}) {
  const k = key('sea', place);
  const cached = cacheGet(k, storage, now.getTime());
  if (cached) return cached.temps;
  const temps = await seaTemps(fetchFn, place, now.getFullYear() - 1);
  if (temps === undefined) return null;
  cacheSet(k, { temps }, CACHE_DAYS, storage, now.getTime());
  return temps;
}

const EXTRA_VARS = 'relative_humidity_2m_mean,wind_speed_10m_max,sunshine_duration';
const EXTRA_YEARS = 2;

// Humidity, wind and sunshine (model data, last 2 years), or null on failure.
export async function fetchExtras(place, { fetchFn = fetch, storage = globalThis.localStorage, now = new Date() } = {}) {
  const k = key('extras', place);
  const cached = cacheGet(k, storage, now.getTime());
  if (cached) return cached;
  const year = now.getFullYear();
  try {
    const data = await getJson(fetchFn, `${ARCHIVE_URL}?${qs({ latitude: place.lat, longitude: place.lon, start_date: `${year - EXTRA_YEARS}-01-01`, end_date: `${year - 1}-12-31`, daily: EXTRA_VARS, timezone: 'auto' })}`);
    const extras = monthlyLandStats(data.daily).map(m => ({ humidity: m.humidity, windMax: m.windMax, sunHours: m.sunHours }));
    cacheSet(k, extras, CACHE_DAYS, storage, now.getTime());
    return extras;
  } catch {
    return null;
  }
}

const HOLIDAY_URL = 'https://date.nager.at/api/v3/PublicHolidays';

// Public holidays for a country and year (Nager.Date), or null when unavailable.
export async function fetchHolidays(countryCode, year, { fetchFn = fetch, storage = globalThis.localStorage, now = new Date() } = {}) {
  if (!countryCode || !/^[A-Za-z]{2}$/.test(countryCode)) return null;
  const code = countryCode.toUpperCase();
  const k = `holidays:${code}:${year}`;
  const cached = cacheGet(k, storage, now.getTime());
  if (cached) return cached;
  try {
    const list = await getJson(fetchFn, `${HOLIDAY_URL}/${year}/${code}`);
    const holidays = Array.isArray(list) ? list.map(h => ({ date: h.date, name: h.localName || h.name })).filter(h => h.date && h.name) : null;
    if (holidays) cacheSet(k, holidays, CACHE_DAYS, storage, now.getTime());
    return holidays;
  } catch {
    return null;
  }
}
