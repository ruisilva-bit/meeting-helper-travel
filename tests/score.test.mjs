import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scoreMonth, PROFILES } from '../src/score.js';

const fixture = slug => JSON.parse(readFileSync(new URL(`./fixtures/${slug}.json`, import.meta.url), 'utf8')).months;
const level = (slug, profile, month) => scoreMonth(fixture(slug)[month - 1], profile).level;

test('profiles are labelled in Portuguese', () => {
  assert.deepEqual(PROFILES, { praia: '🏖 Praia', cidade: '🏙 Cidade/cultura', natureza: '🥾 Natureza/aventura' });
});

test('Bali beach: dry season is good, wet season to avoid', () => {
  for (const m of [6, 7, 8]) assert.equal(level('bali', 'praia', m), 'bom', `month ${m}`);
  for (const m of [1, 2]) assert.equal(level('bali', 'praia', m), 'evitar', `month ${m}`);
});

test('Phuket beach: Jan-Feb good, September not', () => {
  for (const m of [1, 2]) assert.equal(level('phuket', 'praia', m), 'bom', `month ${m}`);
  assert.notEqual(level('phuket', 'praia', 9), 'bom');
});

test('Cancún beach: March good, hurricane season not', () => {
  assert.equal(level('cancun', 'praia', 3), 'bom');
  for (const m of [9, 10]) assert.notEqual(level('cancun', 'praia', m), 'bom', `month ${m}`);
});

test('Paris city: May, June, September good, January not', () => {
  for (const m of [5, 6, 9]) assert.equal(level('paris', 'cidade', m), 'bom', `month ${m}`);
  assert.notEqual(level('paris', 'cidade', 1), 'bom');
});

test('Reykjavik nature: July good, January to avoid', () => {
  assert.equal(level('reykjavik', 'natureza', 7), 'bom');
  assert.equal(level('reykjavik', 'natureza', 1), 'evitar');
});

test('inland beach scoring ignores the sea', () => {
  for (const m of fixture('madrid')) {
    const r = scoreMonth(m, 'praia');
    assert.ok(!r.notes.some(n => n.includes('mar')), `month ${m.month}: ${r.notes}`);
  }
});

test('cold months explain why', () => {
  const r = scoreMonth(fixture('paris')[0], 'cidade');
  assert.ok(r.notes.some(n => n.includes('frio')), String(r.notes));
});

test('all-null stats do not throw', () => {
  const r = scoreMonth({ month: 1, tMax: null, tMin: null, rainProb: null, rainMm: null, sunHours: null, humidity: null, windMax: null, sea: null }, 'praia');
  assert.equal(typeof r.score, 'number');
  assert.ok(!Number.isNaN(r.score));
});
