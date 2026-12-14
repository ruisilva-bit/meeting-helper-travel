const R = 6371;
const rad = d => (d * Math.PI) / 180;

export function haversineKm(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

const LARGE_PREFERENCE_KM = 150;
const HUB_KM = 50; // a large airport this close always wins (London: LHR over LCY)
const OWN_AIRPORT_KM = 20; // otherwise an airport this close is the place's own (Mykonos: JMK, not Santorini)

export function nearestAirport(point, airports, { preferLarge = true } = {}) {
  let best = null;
  let bestLarge = null;
  for (const airport of airports) {
    const distanceKm = haversineKm(point, airport);
    if (!best || distanceKm < best.distanceKm) best = { airport, distanceKm };
    if (airport.large && (!bestLarge || distanceKm < bestLarge.distanceKm)) bestLarge = { airport, distanceKm };
  }
  if (!preferLarge || !best) return best;
  if (bestLarge && bestLarge.distanceKm <= HUB_KM) return bestLarge;
  if (best.distanceKm <= OWN_AIRPORT_KM) return best;
  if (bestLarge && bestLarge.distanceKm <= LARGE_PREFERENCE_KM) return bestLarge;
  return best;
}

const AREA_AIRPORT_KM = 150;

// Islands and regions geocode to their centre (often inland or in the
// mountains); their nearest airport is closer to where visitors stay.
export function climatePoint(place, airports) {
  if (place.area) {
    const near = nearestAirport(place, airports, { preferLarge: false });
    if (near && near.distanceKm <= AREA_AIRPORT_KM) return { lat: near.airport.lat, lon: near.airport.lon };
  }
  return { lat: place.lat, lon: place.lon };
}
