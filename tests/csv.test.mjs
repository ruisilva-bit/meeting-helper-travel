import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv } from '../src/csv.js';
import { loadAirports } from '../src/airports.js';

test('parseCsv handles quotes, commas and escaped quotes', () => {
  assert.deepEqual(parseCsv('a,"b,c","d ""e"""\n1,2,3'), [['a', 'b,c', 'd "e"'], ['1', '2', '3']]);
});

test('parseCsv ignores trailing empty line and CRLF', () => {
  assert.deepEqual(parseCsv('a,b\r\n1,2\r\n'), [['a', 'b'], ['1', '2']]);
});

test('loadAirports expands compact rows', () => {
  assert.deepEqual(loadAirports([['LIS', 'Humberto Delgado', 'Lisbon', 'PT', 38.78, -9.13, 1]]), [
    { iata: 'LIS', name: 'Humberto Delgado', city: 'Lisbon', country: 'PT', lat: 38.78, lon: -9.13, large: true },
  ]);
});
