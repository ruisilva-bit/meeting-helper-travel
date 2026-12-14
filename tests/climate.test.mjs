import { test } from 'node:test';
import assert from 'node:assert/strict';
import { monthlyLandStats, monthlySeaTemps } from '../src/climate.js';

// Two years of daily data, generated per day by `fn(dateString, month, dayOfMonth)`.
function makeDaily(fn) {
  const d = { time: [], temperature_2m_max: [], temperature_2m_min: [], precipitation_sum: [], sunshine_duration: [], relative_humidity_2m_mean: [], wind_speed_10m_max: [] };
  for (let t = Date.UTC(2023, 0, 1); t < Date.UTC(2025, 0, 1); t += 86400e3) {
    const s = new Date(t).toISOString().slice(0, 10);
    const v = fn(s, Number(s.slice(5, 7)), Number(s.slice(8, 10)));
    d.time.push(s);
    for (const k of Object.keys(v)) d[k].push(v[k]);
  }
  return d;
}
const base = { temperature_2m_max: 20, temperature_2m_min: 10, precipitation_sum: 0, sunshine_duration: 36000, relative_humidity_2m_mean: 60, wind_speed_10m_max: 15 };

test('averages max temperature per month', () => {
  const s = monthlyLandStats(makeDaily((_, m) => ({ ...base, temperature_2m_max: m === 8 ? 30 : 20 })));
  assert.equal(s.length, 12);
  assert.equal(s[7].month, 8);
  assert.equal(s[7].tMax, 30);
  assert.equal(s[0].tMax, 20);
  assert.equal(s[0].tMin, 10);
  assert.equal(s[0].sea, null);
});

test('rain probability and monthly rain total', () => {
  const s = monthlyLandStats(makeDaily((_, m, day) => ({ ...base, precipitation_sum: m === 1 && day <= 10 ? 2 : 0 })));
  assert.equal(s[0].rainProb, 0.32);
  assert.equal(s[0].rainMm, 20);
  assert.equal(s[1].rainProb, 0);
});

test('sunshine hours, humidity and wind', () => {
  const s = monthlyLandStats(makeDaily(() => base));
  assert.equal(s[4].sunHours, 10);
  assert.equal(s[4].humidity, 60);
  assert.equal(s[4].windMax, 15);
});

test('null values are ignored, and an all-null month gives null not NaN', () => {
  const s = monthlyLandStats(makeDaily((_, m, day) => ({
    ...base,
    temperature_2m_max: m === 3 && day % 2 ? null : 20,
    sunshine_duration: m === 4 ? null : 36000,
  })));
  assert.equal(s[2].tMax, 20);
  assert.equal(s[3].sunHours, null);
});

test('monthlySeaTemps averages hourly values and leaves empty months null', () => {
  const hourly = { time: [], sea_surface_temperature: [] };
  for (let t = Date.UTC(2023, 1, 1); t < Date.UTC(2023, 2, 1); t += 3600e3) {
    hourly.time.push(new Date(t).toISOString().slice(0, 16));
    hourly.sea_surface_temperature.push(hourly.time.length % 5 ? 27 : null);
  }
  const sea = monthlySeaTemps(hourly);
  assert.equal(sea.length, 12);
  assert.equal(sea[1], 27);
  assert.equal(sea[0], null);
});
