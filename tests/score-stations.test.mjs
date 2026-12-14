import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadStations, nearestStation, stationMonths } from '../src/normals.js';
import { scoreMonth } from '../src/score.js';

const stations = loadStations(JSON.parse(readFileSync(new URL('../data/climate.json', import.meta.url), 'utf8')));
const months = (lat, lon) => stationMonths(nearestStation({ lat, lon }, stations).station);
const level = (ms, profile, month) => scoreMonth(ms[month - 1], profile, { rainDays: true }).level;

test('Maldives beach: Feb good, monsoon June not good', () => {
  const ms = months(4.19, 73.53);
  assert.equal(level(ms, 'praia', 2), 'bom');
  assert.equal(level(ms, 'praia', 3), 'bom');
  assert.notEqual(level(ms, 'praia', 6), 'bom');
  assert.equal(level(ms, 'praia', 10), 'evitar');
});

test('Phuket beach: Jan good, September avoid', () => {
  const ms = months(7.88, 98.39);
  assert.equal(level(ms, 'praia', 1), 'bom');
  assert.equal(level(ms, 'praia', 9), 'evitar');
});

test('Cancún beach: March good, September-October not good', () => {
  const ms = months(21.16, -86.85);
  assert.equal(level(ms, 'praia', 3), 'bom');
  for (const m of [9, 10]) assert.notEqual(level(ms, 'praia', m), 'bom', `month ${m}`);
});

test('Paris city: May, June, September good, January not', () => {
  const ms = months(48.86, 2.35);
  for (const m of [5, 6, 9]) assert.equal(level(ms, 'cidade', m), 'bom', `month ${m}`);
  assert.notEqual(level(ms, 'cidade', 1), 'bom');
});

test('Reykjavik nature: July good, January avoid', () => {
  const ms = months(64.13, -21.9);
  assert.equal(level(ms, 'natureza', 7), 'bom');
  assert.equal(level(ms, 'natureza', 1), 'evitar');
});

test('Lisbon beach: August good, January avoid', () => {
  const ms = months(38.72, -9.14);
  assert.equal(level(ms, 'praia', 8), 'bom');
  assert.equal(level(ms, 'praia', 1), 'evitar');
});

test('rainy days explain a bad month', () => {
  const r = scoreMonth(months(4.19, 73.53)[9], 'praia', { rainDays: true });
  assert.ok(r.notes.some(n => n.includes('dias')), String(r.notes));
});

test('Tokyo city: spring and November good, August not (October is typhoon-rainy in the normals)', () => {
  const ms = months(35.68, 139.69);
  for (const m of [4, 5, 11]) assert.equal(level(ms, 'cidade', m), 'bom', `month ${m}`);
  assert.notEqual(level(ms, 'cidade', 8), 'bom');
});

test('Cebu beach: Feb-May good, Sep-Oct moderate (not avoid)', () => {
  const ms = months(10.32, 123.89);
  for (const m of [2, 3, 4, 5]) assert.equal(level(ms, 'praia', m), 'bom', `month ${m}`);
  for (const m of [9, 10]) assert.equal(level(ms, 'praia', m), 'razoavel', `month ${m}`);
});
