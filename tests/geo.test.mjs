import { test } from 'node:test';
import assert from 'node:assert/strict';
import { haversineKm, nearestAirport, climatePoint } from '../src/geo.js';

const ap = (iata, lat, lon, large = true) => ({ iata, name: iata, city: iata, country: 'XX', lat, lon, large });
const LIS = ap('LIS', 38.7813, -9.1359);
const JFK = ap('JFK', 40.6398, -73.7789);

test('haversine LIS-JFK is about 5400 km', () => {
  const d = haversineKm(LIS, JFK);
  assert.ok(d > 5360 && d < 5460, `got ${d}`);
});

test('nearestAirport reports distance to a far airport', () => {
  // 300 km north of LIS ≈ 2.698° latitude
  const r = nearestAirport({ lat: 38.7813 + 2.698, lon: -9.1359 }, [LIS]);
  assert.equal(r.airport.iata, 'LIS');
  assert.ok(Math.abs(r.distanceKm - 300) < 5, `got ${r.distanceKm}`);
});

test('nearestAirport prefers a large airport within 150 km over a closer medium one', () => {
  const p = { lat: 0, lon: 0 };
  const big = ap('BIG', 0.36, 0); // ~40 km
  const med = ap('MED', 0.09, 0, false); // ~10 km
  assert.equal(nearestAirport(p, [med, big]).airport.iata, 'BIG');
});

test('nearestAirport picks a closer medium airport when no large one within 150 km', () => {
  const p = { lat: 0, lon: 0 };
  const big = ap('BIG', 1.8, 0); // ~200 km
  const med = ap('MED', 0.09, 0, false);
  assert.equal(nearestAirport(p, [big, med]).airport.iata, 'MED');
});

test('climatePoint uses the city itself for populated places', () => {
  const p = { lat: 10, lon: 10, area: false };
  assert.deepEqual(climatePoint(p, [ap('NEAR', 10.1, 10)]), { lat: 10, lon: 10 });
});

test('climatePoint uses the nearest airport for islands and regions', () => {
  const p = { lat: -8.33, lon: 115, area: true };
  assert.deepEqual(climatePoint(p, [ap('DPS', -8.7482, 115.1672), LIS]), { lat: -8.7482, lon: 115.1672 });
});

test('climatePoint keeps the area centre when no airport within 150 km', () => {
  const p = { lat: 0, lon: 0, area: true };
  assert.deepEqual(climatePoint(p, [ap('FAR', 3, 0)]), { lat: 0, lon: 0 });
});
