import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadStations, nearestStation, stationMonths } from '../src/normals.js';

const twelve = v => Array(12).fill(v);
const row = (name, lat, lon, elev, extra = {}) => [name, 'X', lat, lon, elev, 'W',
  extra.tMax ?? twelve(30), extra.tMin ?? twelve(20), extra.rainMm ?? twelve(100), extra.rainDays ?? twelve(10), extra.sunH ?? twelve(null)];

test('loadStations expands compact rows', () => {
  const [s] = loadStations([row('Hulhule', 4.194, 73.531, 1.7)]);
  assert.equal(s.name, 'Hulhule');
  assert.equal(s.src, 'W');
  assert.equal(s.lat, 4.194);
  assert.equal(s.rainMm.length, 12);
});

test('nearestStation returns the closest station within 50 km', () => {
  const stations = loadStations([row('Far', 1, 0, 10), row('Near', 0.2, 0, 10)]);
  const r = nearestStation({ lat: 0, lon: 0 }, stations);
  assert.equal(r.station.name, 'Near');
  assert.ok(Math.abs(r.distanceKm - 22) < 1);
});

test('nearestStation returns null beyond 50 km', () => {
  assert.equal(nearestStation({ lat: 0, lon: 0 }, loadStations([row('Far', 1, 0, 10)])), null);
});

test('nearestStation skips stations with more than 500 m height difference', () => {
  const stations = loadStations([row('Valley', 0.1, 0, 50), row('Mountain', 0.2, 0, 1500)]);
  assert.equal(nearestStation({ lat: 0.2, lon: 0, elevation: 1400 }, stations).station.name, 'Mountain');
  assert.equal(nearestStation({ lat: 0.1, lon: 0, elevation: 2500 }, stations), null);
  // unknown elevation on either side: distance only
  assert.equal(nearestStation({ lat: 0.1, lon: 0 }, stations).station.name, 'Valley');
});

test('stationMonths builds MonthStats with rain probability from rainy days', () => {
  const [s] = loadStations([row('S', 0, 0, 1, { rainDays: [3.1, ...twelve(15).slice(1)], sunH: [8.5, ...twelve(null).slice(1)] })]);
  const m = stationMonths(s);
  assert.equal(m.length, 12);
  assert.equal(m[0].month, 1);
  assert.equal(m[0].rainProb, 0.1);
  assert.equal(m[5].rainProb, 0.5);
  assert.equal(m[0].sunHours, 8.5);
  assert.equal(m[1].sunHours, null);
  assert.equal(m[0].tMax, 30);
  assert.equal(m[0].rainMm, 100);
  assert.equal(m[0].humidity, null);
  assert.equal(m[0].sea, null);
});

test('stationMonths leaves rainProb null when rainy days are unknown', () => {
  const [s] = loadStations([row('S', 0, 0, 1, { rainDays: twelve(null) })]);
  assert.equal(stationMonths(s)[0].rainProb, null);
});
