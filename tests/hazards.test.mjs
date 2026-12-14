import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getMonthHazards } from '../src/hazards.js';

const hasId = (list, id) => list.some(h => h.id === id);

test('Philippines (Manila & Cebu): typhoon peak in Sep/Oct, clear in Feb/Mar', () => {
  const cebu = { lat: 10.32, lon: 123.89 };
  for (const m of [9, 10]) {
    const hs = getMonthHazards(cebu, m);
    assert.ok(hasId(hs, 'cyclone-pacifico-noroeste'), `month ${m}`);
    assert.equal(hs[0].severity, 'peak');
    assert.ok(hs[0].label.includes('tufões'));
  }
  assert.equal(getMonthHazards(cebu, 2).length, 0);
  assert.equal(getMonthHazards(cebu, 3).length, 0);
});

test('Cancún: hurricane season Jun-Nov, peak Aug-Oct, clear in Mar', () => {
  const cancun = { lat: 21.16, lon: -86.85 };
  assert.ok(hasId(getMonthHazards(cancun, 9), 'cyclone-atlantico-norte'));
  assert.equal(getMonthHazards(cancun, 9)[0].severity, 'peak');
  assert.equal(getMonthHazards(cancun, 6)[0].severity, 'warning');
  assert.equal(getMonthHazards(cancun, 3).length, 0);
});

test('Mauritius & Fiji: Southern Hemisphere cyclone season Jan-Mar', () => {
  const mauritius = { lat: -20.16, lon: 57.50 };
  const fiji = { lat: -17.71, lon: 178.07 };
  assert.ok(hasId(getMonthHazards(mauritius, 2), 'cyclone-indico-sudoeste'));
  assert.ok(hasId(getMonthHazards(fiji, 2), 'cyclone-pacifico-sul-australia'));
  assert.equal(getMonthHazards(mauritius, 8).length, 0);
});

test('Bay of Bengal: bimodal cyclone season in May and Oct/Nov', () => {
  const chennai = { lat: 13.08, lon: 80.27 };
  assert.ok(hasId(getMonthHazards(chennai, 5), 'cyclone-indico-norte'));
  assert.ok(hasId(getMonthHazards(chennai, 11), 'cyclone-indico-norte'));
  assert.equal(getMonthHazards(chennai, 2).length, 0);
});

test('Europe (Paris & Lisbon): no tropical cyclone warnings', () => {
  assert.equal(getMonthHazards({ lat: 48.86, lon: 2.35 }, 9).length, 0);
  assert.equal(getMonthHazards({ lat: 38.72, lon: -9.14 }, 10).length, 0);
});

test('stats-based hazards: heavy monsoon rain, extreme heat, extreme cold', () => {
  const rain = getMonthHazards({ lat: 14.6, lon: 121.0 }, 8, { rainMm: 390, tMax: 31, tMin: 25 });
  assert.ok(hasId(rain, 'heavy-rain'));
  assert.ok(rain.some(h => h.label.includes('Monção')));

  const heat = getMonthHazards({ lat: 25.2, lon: 55.3 }, 7, { rainMm: 0, tMax: 41, tMin: 30 });
  assert.ok(hasId(heat, 'extreme-heat'));

  const cold = getMonthHazards({ lat: 55.75, lon: 37.62 }, 1, { rainMm: 40, tMax: -4, tMin: -10 });
  assert.ok(hasId(cold, 'extreme-cold'));

  const shortDay = getMonthHazards({ lat: 64.13, lon: -21.9 }, 12, { daylight: 4.2 });
  assert.ok(hasId(shortDay, 'short-daylight'));

  const midnightSun = getMonthHazards({ lat: 69.65, lon: 18.96 }, 6, { daylight: 24 });
  assert.ok(hasId(midnightSun, 'midnight-sun'));
});

test('Hawaii & Australia: Central and South Pacific cyclone basins covered', () => {
  const honolulu = { lat: 21.31, lon: -157.86 };
  assert.ok(hasId(getMonthHazards(honolulu, 9), 'cyclone-pacifico-central'));
  assert.equal(getMonthHazards(honolulu, 3).length, 0);

  const brisbane = { lat: -27.47, lon: 153.02 };
  assert.ok(hasId(getMonthHazards(brisbane, 2), 'cyclone-pacifico-sul-australia'));
});

test('wind storms, wildfire/drought, and mountain snow/avalanche hazards', () => {
  const wind = getMonthHazards({ lat: -50.3, lon: -72.2 }, 1, { windMax: 44, tMax: 15, rainMm: 20 });
  assert.ok(hasId(wind, 'severe-wind'));

  const fire = getMonthHazards({ lat: 37.98, lon: 23.72 }, 8, { tMax: 34, rainMm: 4 });
  assert.ok(hasId(fire, 'wildfire-risk'));

  const snow = getMonthHazards({ lat: 46.02, lon: 7.75, elevation: 1800 }, 1, { tMin: -6, tMax: 1, rainMm: 80 });
  assert.ok(hasId(snow, 'snow-avalanche'));
});
