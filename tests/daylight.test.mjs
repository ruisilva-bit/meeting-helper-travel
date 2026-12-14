import { test } from 'node:test';
import assert from 'node:assert/strict';
import { daylightHours } from '../src/daylight.js';

test('equator stays near 12 hours year-round', () => {
  for (const w of [1, 13, 26, 39, 52]) {
    const h = daylightHours(0, w);
    assert.ok(Math.abs(h - 12) <= 0.1, `week ${w}: ${h}`);
  }
});

test('Reykjavik has long summer days and short winter days', () => {
  assert.ok(daylightHours(64.13, 25) >= 20);
  assert.ok(daylightHours(64.13, 51) <= 5);
});
