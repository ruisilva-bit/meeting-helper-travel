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

export function nearestAirport(point, airports) {
  let best = null;
  let bestLarge = null;
  for (const airport of airports) {
    const distanceKm = haversineKm(point, airport);
    if (!best || distanceKm < best.distanceKm) best = { airport, distanceKm };
    if (airport.large && (!bestLarge || distanceKm < bestLarge.distanceKm)) bestLarge = { airport, distanceKm };
  }
  if (!best) return best;
  if (bestLarge && bestLarge.distanceKm <= HUB_KM) return bestLarge;
  if (best.distanceKm <= OWN_AIRPORT_KM) return best;
  if (bestLarge && bestLarge.distanceKm <= LARGE_PREFERENCE_KM) return bestLarge;
  return best;
}

const AREA_AIRPORT_KM = 150;
const COUNTRY_LARGE_KM = 250;
// For whole-country searches, the geographic centroid can sit near an atypical
// regional airport (e.g. Legazpi on the wet Pacific coast for the Philippines).
const COUNTRY_GATEWAY = {
  PH: 'MNL',
  ID: 'DPS',
  TH: 'BKK',
  VN: 'SGN',
  MY: 'KUL',
  JP: 'HND',
  MX: 'CUN',
  BR: 'GIG',
  AU: 'SYD',
};

// Islands and regions geocode to their centre (often inland or in the
// mountains); their nearest airport is closer to where visitors stay.
// For a whole country (!place.admin1), prefer its main gateway airport.
export function climatePoint(place, airports) {
  if (place.area) {
    if (!place.admin1 && place.countryCode && COUNTRY_GATEWAY[place.countryCode]) {
      const gw = airports.find(a => a.iata === COUNTRY_GATEWAY[place.countryCode]);
      if (gw) return { lat: gw.lat, lon: gw.lon };
    }
    const near = nearestAirport(place, airports);
    if (!place.admin1 && (!near || near.distanceKm > OWN_AIRPORT_KM)) {
      const large = nearestAirport(place, airports.filter(a => a.large));
      if (large && large.distanceKm <= COUNTRY_LARGE_KM) return { lat: large.airport.lat, lon: large.airport.lon };
    }
    if (near && near.distanceKm <= AREA_AIRPORT_KM) return { lat: near.airport.lat, lon: near.airport.lon };
  }
  return { lat: place.lat, lon: place.lon };
}
