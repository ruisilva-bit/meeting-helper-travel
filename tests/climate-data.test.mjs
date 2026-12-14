import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { loadStations, nearestStation } from '../src/normals.js';

const FILE = new URL('../data/climate.json', import.meta.url);
const stations = loadStations(JSON.parse(readFileSync(FILE, 'utf8')));
const at = (lat, lon) => nearestStation({ lat, lon }, stations)?.station;

test('dataset has thousands of stations and stays under 2.5 MB', () => {
  assert.ok(stations.length > 4500, String(stations.length));
  assert.ok(statSync(FILE).size < 2.5 * 1024 * 1024);
});

test('Maldives (Hulhulé) June matches the official 1991-2020 normal', () => {
  const s = at(4.19, 73.53);
  assert.equal(s.name, 'Hulhule');
  assert.equal(s.src, 'W');
  assert.equal(s.rainMm[5], 146);
  assert.equal(s.rainDays[5], 12.9);
});

test('Lisbon is covered from GHCN-Daily with a dry summer', () => {
  const s = at(38.72, -9.14);
  assert.equal(s.src, 'G');
  assert.ok(s.rainMm[6] < 15, String(s.rainMm[6]));
  assert.ok(s.tMax[7] > 26 && s.tMax[7] < 31, String(s.tMax[7]));
});

test('no NaN values anywhere', () => {
  for (const s of stations) for (const k of ['tMax', 'tMin', 'rainMm', 'rainDays', 'sunH']) {
    assert.equal(s[k].length, 12);
    for (const v of s[k]) assert.ok(v === null || Number.isFinite(v), `${s.name} ${k}`);
  }
});

test('sub-zero temperatures survive (Moscow January)', () => {
  const s = at(55.83, 37.62);
  assert.equal(s.tMax[0], -3.9);
  assert.equal(s.tMin[0], -8.7);
});
