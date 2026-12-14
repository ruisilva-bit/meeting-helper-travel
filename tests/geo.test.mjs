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
  const med = ap('MED', 0.225, 0, false); // ~25 km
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

test('nearestAirport keeps an airport right next to the place (island case)', () => {
  // Mykonos: own medium airport ~5 km away, large Santorini airport ~117 km away
  const p = { lat: 37.45, lon: 25.35 };
  const jmk = ap('JMK', 37.435, 25.348, false);
  const jtr = ap('JTR', 36.399, 25.479);
  assert.equal(nearestAirport(p, [jtr, jmk]).airport.iata, 'JMK');
});

test('climatePoint uses the main airport for a country or atoll centre (Maldives case)', () => {
  const p = { lat: 3.2, lon: 73, area: true };
  const mle = ap('MLE', 4.19, 73.53); // ~125 km, large
  const small = ap('GAN', 2.7, 73.2, false); // ~60 km, small
  assert.deepEqual(climatePoint(p, [small, mle]), { lat: 4.19, lon: 73.53 });
});

test("climatePoint keeps an island's own airport (Mykonos case)", () => {
  const p = { lat: 37.45, lon: 25.35, area: true };
  assert.deepEqual(climatePoint(p, [ap('JTR', 36.399, 25.479), ap('JMK', 37.435, 25.348, false)]), { lat: 37.435, lon: 25.348 });
});

test('nearestAirport prefers a large hub within 50 km over a closer small airport (London case)', () => {
  const p = { lat: 51.507, lon: -0.128 };
  const lcy = ap('LCY', 51.505, 0.055, false); // ~13 km
  const lhr = ap('LHR', 51.47, -0.4543); // ~23 km
  assert.equal(nearestAirport(p, [lcy, lhr]).airport.iata, 'LHR');
});

test('climatePoint uses the main large airport for a country centre (Philippines case)', () => {
  const p = { lat: 13.41, lon: 122.56, countryCode: 'PH', admin1: '', area: true };
  const drp = ap('DRP', 13.11, 123.68, true); // ~125 km, closer regional airport
  const mnl = ap('MNL', 14.51, 121.02, true); // ~207 km, main gateway
  assert.deepEqual(climatePoint(p, [drp, mnl]), { lat: 14.51, lon: 121.02 });
});
