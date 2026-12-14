import { test } from 'node:test';
import assert from 'node:assert/strict';
import { interpolateWeeks, firstWeekOfMonth, WEEKS_PER_MONTH } from '../src/weeks.js';

test('WEEKS_PER_MONTH sums to 52 weeks', () => {
  assert.equal(WEEKS_PER_MONTH.reduce((a, b) => a + b, 0), 52);
  assert.equal(firstWeekOfMonth(1), 1);
  assert.equal(firstWeekOfMonth(12), 48);
});

test('interpolateWeeks produces 52 weeks with smooth periodic transitions', () => {
  const months = Array.from({ length: 12 }, (_, i) => ({
    month: i + 1,
    tMax: i === 0 ? 10 : i === 11 ? 10 : 20,
    tMin: 5,
    rainProb: 0.2,
    rainDays: 6,
    rainMm: (i + 1) * 10,
    sunHours: 6,
    humidity: null,
    windMax: null,
    sea: null,
  }));

  const weeks = interpolateWeeks(months);
  assert.equal(weeks.length, 52);
  assert.equal(weeks[0].week, 1);
  assert.equal(weeks[0].month, 1);
  assert.equal(weeks[51].week, 52);
  assert.equal(weeks[51].month, 12);
  assert.equal(weeks[0].humidity, null);
  // Dec-Jan boundary stays near 10 C
  assert.equal(weeks[0].tMax, 10);
  assert.equal(weeks[51].tMax, 10);
});
