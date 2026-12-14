import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { loadAirports } from '../src/airports.js';

const FILE = new URL('../data/airports.json', import.meta.url);

test('airports dataset contains key airports and stays small', () => {
  const airports = loadAirports(JSON.parse(readFileSync(FILE, 'utf8')));
  const byCode = Object.fromEntries(airports.map(a => [a.iata, a]));
  for (const code of ['LIS', 'OPO', 'JFK', 'DPS', 'NRT']) assert.ok(byCode[code], `missing ${code}`);
  assert.equal(byCode.LIS.large, true);
  assert.equal(byCode.DPS.large, true);
  assert.ok(statSync(FILE).size < 600 * 1024);
});
