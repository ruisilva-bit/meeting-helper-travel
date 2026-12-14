import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateLeg, sumLegs, formatDuration, formatRange } from '../src/flight.js';

const ap = (iata, lat, lon, large = true) => ({ iata, name: iata, city: iata, country: 'XX', lat, lon, large });
const LIS = ap('LIS', 38.7813, -9.1359);
const JFK = ap('JFK', 40.6398, -73.7789);
const FNC = ap('FNC', 32.6979, -16.7745);
const DPS = ap('DPS', -8.7482, 115.1672);
const SIN = ap('XSN', 38.80, -9.38); // ~21 km from LIS

test('LIS-JFK is direct, about 7h15 in the air', () => {
  const l = estimateLeg(LIS, JFK);
  assert.equal(l.sameAirport, false);
  assert.equal(l.stops, 0);
  assert.ok(l.airMin >= 420 && l.airMin <= 450, `got ${l.airMin}`);
  assert.equal(l.doorMinMin, l.airMin);
  assert.equal(l.doorMaxMin, l.airMin);
});

test('LIS-FNC is about 1h40', () => {
  const l = estimateLeg(LIS, FNC);
  assert.ok(l.airMin >= 95 && l.airMin <= 115, `got ${l.airMin}`);
});

test('LIS-DPS assumes 1 stop and a 20-23h door-to-door range', () => {
  const l = estimateLeg(LIS, DPS);
  assert.equal(l.stops, 1);
  assert.ok(l.distanceKm > 13500 && l.distanceKm < 13620, `got ${l.distanceKm}`);
  assert.equal(formatRange(l.doorMinMin, l.doorMaxMin), '~20-23h');
});

test('stops override is respected', () => {
  assert.equal(estimateLeg(LIS, JFK, 2).stops, 2);
  assert.equal(estimateLeg(LIS, DPS, 0).stops, 0);
});

test('same or nearby airport returns sameAirport', () => {
  assert.deepEqual(estimateLeg(LIS, LIS), { sameAirport: true });
  assert.deepEqual(estimateLeg(LIS, SIN), { sameAirport: true });
});

test('sumLegs adds ranges and ignores sameAirport legs', () => {
  const legs = [
    { sameAirport: false, doorMinMin: 420, doorMaxMin: 420 },
    { sameAirport: true },
    { sameAirport: false, doorMinMin: 1171, doorMaxMin: 1321 },
  ];
  assert.deepEqual(sumLegs(legs), { minMin: 1591, maxMin: 1741 });
});

test('formatDuration and formatRange', () => {
  assert.equal(formatDuration(435), '7h15');
  assert.equal(formatDuration(60), '1h00');
  assert.equal(formatDuration(45), '0h45');
  assert.equal(formatRange(435, 435), '~7h15');
  assert.equal(formatRange(1221, 1371), '~20-23h');
});
