const R = 6371;
const rad = d => (d * Math.PI) / 180;

export function haversineKm(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

const LARGE_PREFERENCE_KM = 150;

export function nearestAirport(point, airports) {
  let best = null;
  let bestLarge = null;
  for (const airport of airports) {
    const distanceKm = haversineKm(point, airport);
    if (!best || distanceKm < best.distanceKm) best = { airport, distanceKm };
    if (airport.large && (!bestLarge || distanceKm < bestLarge.distanceKm)) bestLarge = { airport, distanceKm };
  }
  if (bestLarge && bestLarge.distanceKm <= LARGE_PREFERENCE_KM) return bestLarge;
  return best;
}
