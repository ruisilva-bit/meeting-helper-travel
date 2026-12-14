export function loadAirports(json) {
  return json.map(([iata, name, city, country, lat, lon, large]) => ({ iata, name, city, country, lat, lon, large: Boolean(large) }));
}
