// Measured climate normals (1991-2020) from data/climate.json.
import { haversineKm } from './geo.js';

const MAX_KM = 50;
const MAX_HEIGHT_DIFF_M = 500;
const DAYS = [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function loadStations(json) {
  return json.map(([name, country, lat, lon, elev, src, tMax, tMin, rainMm, rainDays, sunH]) => ({ name, country, lat, lon, elev, src, tMax, tMin, rainMm, rainDays, sunH }));
}

const known = v => typeof v === 'number' && Number.isFinite(v);

export function nearestStation(place, stations) {
  let best = null;
  for (const station of stations) {
    if (known(place.elevation) && known(station.elev) && Math.abs(place.elevation - station.elev) > MAX_HEIGHT_DIFF_M) continue;
    const distanceKm = haversineKm(place, station);
    if (distanceKm <= MAX_KM && (!best || distanceKm < best.distanceKm)) best = { station, distanceKm };
  }
  return best;
}

export function stationMonths(s) {
  return DAYS.map((days, i) => ({
    month: i + 1,
    tMax: s.tMax[i],
    tMin: s.tMin[i],
    rainProb: known(s.rainDays[i]) ? Math.round((s.rainDays[i] / days) * 100) / 100 : null,
    rainDays: s.rainDays[i],
    rainMm: s.rainMm[i],
    sunHours: s.sunH[i],
    humidity: null,
    windMax: null,
    sea: null,
  }));
}
