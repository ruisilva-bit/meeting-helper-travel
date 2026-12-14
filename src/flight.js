import { haversineKm } from './geo.js';

const CRUISE_KMH = 800;
const FIXED_MIN = 30;
const SAME_AIRPORT_KM = 50;
const DETOUR = 1.08;
const LAYOVER_MIN = 90;
const LAYOVER_MAX = 240;

function autoStops(distanceKm, from, to) {
  if (distanceKm < 7000) return from.large && to.large ? 0 : 1;
  if (distanceKm < 14000) return 1;
  return 2;
}

export function estimateLeg(from, to, stops = 'auto') {
  const distanceKm = haversineKm(from, to);
  if (from.iata === to.iata || distanceKm < SAME_AIRPORT_KM) return { sameAirport: true };
  const airMin = Math.round((distanceKm / CRUISE_KMH) * 60 + FIXED_MIN);
  const n = stops === 'auto' ? autoStops(distanceKm, from, to) : stops;
  const doorMinMin = n === 0 ? airMin : Math.round(airMin * DETOUR + n * LAYOVER_MIN);
  const doorMaxMin = n === 0 ? airMin : Math.round(airMin * DETOUR + n * LAYOVER_MAX);
  return { sameAirport: false, distanceKm: Math.round(distanceKm), airMin, stops: n, doorMinMin, doorMaxMin };
}

export function sumLegs(legs) {
  let minMin = 0;
  let maxMin = 0;
  for (const l of legs) {
    if (!l || l.sameAirport) continue;
    minMin += l.doorMinMin;
    maxMin += l.doorMaxMin;
  }
  return { minMin, maxMin };
}

export function formatDuration(min) {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return `${h}h${String(m).padStart(2, '0')}`;
}

export function formatRange(minMin, maxMin) {
  if (minMin === maxMin) return `~${formatDuration(minMin)}`;
  return `~${Math.floor(minMin / 60)}-${Math.ceil(maxMin / 60)}h`;
}
