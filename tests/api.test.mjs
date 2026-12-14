import { test } from 'node:test';
import assert from 'node:assert/strict';
import { geocode, fetchClimate, ClimateUnavailable } from '../src/api.js';

const NOW = new Date('2026-12-14T12:00:00Z');
const place = { name: 'Bali', country: 'Indonésia', admin1: '', lat: -8.65, lon: 115.22 };

function fakeStorage() {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
}
const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });

function landDaily() {
  const d = { time: [], temperature_2m_max: [], temperature_2m_min: [], precipitation_sum: [], sunshine_duration: [], relative_humidity_2m_mean: [], wind_speed_10m_max: [] };
  for (let m = 1; m <= 12; m++) {
    d.time.push(`2020-${String(m).padStart(2, '0')}-15`);
    d.temperature_2m_max.push(30); d.temperature_2m_min.push(22); d.precipitation_sum.push(0);
    d.sunshine_duration.push(36000); d.relative_humidity_2m_mean.push(80); d.wind_speed_10m_max.push(20);
  }
  return d;
}
function seaHourly(value) {
  const h = { time: [], sea_surface_temperature: [] };
  for (let m = 1; m <= 12; m++) { h.time.push(`2023-${String(m).padStart(2, '0')}-15T00:00`); h.sea_surface_temperature.push(value); }
  return h;
}

// seaAt(lat, lon) -> number|null decides whether a marine point has water.
function fakeFetch({ landStatus = 200, seaAt = () => 27, seaStatus = 200, geo } = {}) {
  const calls = [];
  const fn = async url => {
    calls.push(url);
    const u = new URL(url);
    if (u.host.startsWith('geocoding')) return json(geo ?? {});
    if (u.host.startsWith('archive')) return landStatus === 200 ? json({ daily: landDaily() }) : json({}, landStatus);
    if (u.host.startsWith('marine')) return seaStatus !== 200 ? json({}, seaStatus) : json({ hourly: seaHourly(seaAt(Number(u.searchParams.get('latitude')), Number(u.searchParams.get('longitude')))) });
    throw new Error('unexpected ' + url);
  };
  return { fn, calls };
}

test('geocode maps results to places', async () => {
  const { fn } = fakeFetch({ geo: { results: [{ name: 'Lisboa', country: 'Portugal', admin1: 'Lisboa', latitude: 38.72, longitude: -9.14 }] } });
  assert.deepEqual(await geocode('lis', { fetchFn: fn }), [{ name: 'Lisboa', country: 'Portugal', admin1: 'Lisboa', lat: 38.72, lon: -9.14, area: false }]);
});

test('geocode with no results returns empty list', async () => {
  const { fn } = fakeFetch({ geo: { generationtime_ms: 0.1 } });
  assert.deepEqual(await geocode('xyzq', { fetchFn: fn }), []);
});

test('geocode with a 1-character query makes no request', async () => {
  const { fn, calls } = fakeFetch();
  assert.deepEqual(await geocode('l', { fetchFn: fn }), []);
  assert.equal(calls.length, 0);
});

test('fetchClimate returns land stats plus sea temps for a coastal point', async () => {
  const { fn, calls } = fakeFetch();
  const c = await fetchClimate(place, { fetchFn: fn, storage: fakeStorage(), now: NOW });
  assert.equal(c.coastal, true);
  assert.equal(c.months.length, 12);
  assert.equal(c.months[7].tMax, 30);
  assert.equal(c.months[7].sea, 27);
  const land = calls.find(u => u.includes('archive'));
  assert.match(land, /start_date=2021-01-01/);
  assert.match(land, /end_date=2025-12-31/);
});

test('fetchClimate searches the 0.4° ring when closer points are land', async () => {
  const seaAt = (lat, lon) => (Math.abs(lat - place.lat) > 0.3 || Math.abs(lon - place.lon) > 0.3 ? 26 : null);
  const { fn } = fakeFetch({ seaAt });
  const c = await fetchClimate(place, { fetchFn: fn, storage: fakeStorage(), now: NOW });
  assert.equal(c.coastal, true);
  assert.equal(c.months[0].sea, 26);
});

test('fetchClimate marks inland places as not coastal', async () => {
  const { fn } = fakeFetch({ seaAt: () => null });
  const c = await fetchClimate(place, { fetchFn: fn, storage: fakeStorage(), now: NOW });
  assert.equal(c.coastal, false);
  assert.ok(c.months.every(m => m.sea === null));
});

test('fetchClimate rejects with ClimateUnavailable when land data fails', async () => {
  const { fn } = fakeFetch({ landStatus: 500 });
  await assert.rejects(fetchClimate(place, { fetchFn: fn, storage: fakeStorage(), now: NOW }), ClimateUnavailable);
});

test('fetchClimate rejects with ClimateUnavailable on network error', async () => {
  const fn = async () => { throw new TypeError('fetch failed'); };
  await assert.rejects(fetchClimate(place, { fetchFn: fn, storage: fakeStorage(), now: NOW }), ClimateUnavailable);
});

test('fetchClimate uses the cache on a second call', async () => {
  const storage = fakeStorage();
  const { fn, calls } = fakeFetch();
  await fetchClimate(place, { fetchFn: fn, storage, now: NOW });
  const before = calls.length;
  await fetchClimate(place, { fetchFn: fn, storage, now: NOW });
  assert.equal(calls.length, before);
});

test('geocode ranks results by population so famous places come first', async () => {
  const { fn } = fakeFetch({ geo: { results: [
    { name: 'Bāli', country: 'Índia', admin1: 'Bengala Ocidental', latitude: 22.6, longitude: 88.3, population: 296973 },
    { name: 'Bali', country: 'Indonésia', admin1: 'Bali', latitude: -8.3, longitude: 115, population: 4225384 },
    { name: 'Sem população', country: 'X', latitude: 1, longitude: 1 },
  ] } });
  assert.deepEqual((await geocode('bali', { fetchFn: fn })).map(p => p.country), ['Indonésia', 'Índia', 'X']);
});

test('fetchClimate asks for only 2 years of sea history to stay under the rate limit', async () => {
  const { fn, calls } = fakeFetch();
  await fetchClimate(place, { fetchFn: fn, storage: fakeStorage(), now: NOW });
  const full = calls.filter(u => u.includes('marine')).find(u => !/start_date=2025-07-01/.test(u));
  assert.match(full, /start_date=2024-01-01/);
  assert.match(full, /end_date=2025-12-31/);
});

test('geocode flags islands and regions as areas', async () => {
  const { fn } = fakeFetch({ geo: { results: [
    { name: 'Bali', country: 'Indonésia', latitude: -8.3, longitude: 115, feature_code: 'ISL', population: 4 },
    { name: 'Kuta', country: 'Indonésia', latitude: -8.7, longitude: 115.2, feature_code: 'PPL', population: 3 },
    { name: 'Sem código', country: 'X', latitude: 1, longitude: 1, population: 1 },
  ] } });
  assert.deepEqual((await geocode('bali', { fetchFn: fn })).map(p => p.area), [true, false, false]);
});

test('a rate-limited sea request is not cached as inland', async () => {
  const storage = fakeStorage();
  const limited = fakeFetch({ seaStatus: 429 });
  const first = await fetchClimate(place, { fetchFn: limited.fn, storage, now: NOW });
  assert.equal(first.coastal, false);
  const ok = fakeFetch();
  const second = await fetchClimate(place, { fetchFn: ok.fn, storage, now: NOW });
  assert.ok(ok.calls.length > 0, 'expected a fresh request');
  assert.equal(second.coastal, true);
});
