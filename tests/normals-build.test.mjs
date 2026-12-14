import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseWmoRow, ghcnMonthlyNormals } from '../src/normals-build.js';

const HEADER = 'Elem,Rgn,ID,      WIGOS_ID        ,Latitude,Longitude,Elevation,   Country,                 Station                        , Jan  , Feb   , Mar   , Apr   , May   , Jun   , Jul   , Aug   , Sep   , Oct   , Nov   , Dec   , Annual';

test('parseWmoRow reads a normal row', () => {
  const r = parseWmoRow('001,2,00043555,0-20000-0-43555     ,   4.194,  73.531,    1.7,Maldives                      ,Hulhule                       ,   86.80,   37.90,   48.60,  127.20,  238.20,  146.10,  198.10,  193.20,  213.70,  245.40,  235.60,  212.20, 1983.00');
  assert.equal(r.id, '00043555');
  assert.equal(r.name, 'Hulhule');
  assert.equal(r.country, 'Maldives');
  assert.equal(r.lat, 4.194);
  assert.equal(r.elev, 1.7);
  assert.equal(r.values[5], 146.1);
  assert.equal(r.values.length, 12);
});

test('parseWmoRow handles commas inside station names', () => {
  const r = parseWmoRow('001,2,00045005,0-20000-0-45005     ,  22.302, 114.174,   32.0,Hong_Kong                     ,Hong,Kong,Observatory             ,   33.20,   34.90,   67.50,  158.70,  294.70,  461.80,  376.50,  432.50,  327.60,  108.70,   37.40,   26.80, 2360.30');
  assert.equal(r.name, 'Hong,Kong,Observatory');
  assert.equal(r.values[0], 33.2);
  assert.equal(r.values[11], 26.8);
});

test('parseWmoRow maps missing to null and trace to 0', () => {
  const r = parseWmoRow('001,1,00000001,                    ,   1.000,   2.000,  -99.9,X                             ,Y                             ,  -99.90,   -0.10,    1.00,    1.00,    1.00,    1.00,    1.00,    1.00,    1.00,    1.00,    1.00,    1.00,   10.00', { clampNegative: true });
  assert.equal(r.values[0], null);
  assert.equal(r.values[1], 0);
  assert.equal(r.elev, null);
});

test('parseWmoRow ignores the header and blank lines', () => {
  assert.equal(parseWmoRow(HEADER), null);
  assert.equal(parseWmoRow(''), null);
});

// rows: one per day, values already in mm / °C
function days(fromYear, toYear, fn) {
  const rows = [];
  for (let t = Date.UTC(fromYear, 0, 1); t < Date.UTC(toYear + 1, 0, 1); t += 86400e3) {
    const date = new Date(t).toISOString().slice(0, 10);
    rows.push({ date, ...fn(date, Number(date.slice(5, 7)), Number(date.slice(8, 10))) });
  }
  return rows;
}

test('ghcnMonthlyNormals averages 1991-2020 and counts rainy days', () => {
  const rows = days(1989, 2020, (date, m, d) => ({
    prcp: m === 6 && d <= 10 ? 3 : 0,
    tmax: date < '1991' ? 99 : 25,
    tmin: 15,
  }));
  const n = ghcnMonthlyNormals(rows);
  assert.equal(n.tMax[0], 25); // years before 1991 ignored
  assert.equal(n.tMin[0], 15);
  assert.equal(n.rainDays[5], 10);
  assert.equal(n.rainMm[5], 30);
  assert.equal(n.rainMm[0], 0);
});

test('ghcnMonthlyNormals needs >= 20 days per month-year and >= 10 years', () => {
  const short = days(2012, 2020, () => ({ prcp: 1, tmax: 20, tmin: 10 })); // 9 years
  assert.equal(ghcnMonthlyNormals(short).tMax[0], null);
  const gappy = days(1991, 2020, (date, m, d) => ({ prcp: 0, tmax: m === 3 && d > 15 ? null : 20, tmin: 10 }));
  const n = ghcnMonthlyNormals(gappy);
  assert.equal(n.tMax[2], null); // March has only 15 days with tmax each year
  assert.equal(n.tMax[3], 20);
});

test('parseWmoRow keeps negative temperatures and only drops the -99.9 marker', () => {
  const r = parseWmoRow('003,6,00027612,0-20000-0-27612     ,  55.833,  37.617,  -20.0,Russian_Federation            ,Moskva                        ,   -3.90,  -32.40,  -99.90,    1.00,    1.00,    1.00,    1.00,    1.00,    1.00,    1.00,    1.00,    1.00,   10.00', { clampNegative: false });
  assert.equal(r.values[0], -3.9);
  assert.equal(r.values[1], -32.4);
  assert.equal(r.values[2], null);
  assert.equal(r.elev, -20);
});

test('ghcnMonthlyNormals needs >= 28 reported days for rain, and skips failed quality checks', () => {
  // every month reports rain on 25 days only -> rain normals unknown, temperatures fine
  const rows = days(1991, 2020, (date, m, d) => ({ prcp: d <= 25 ? 0 : null, tmax: 20, tmin: 10 }));
  const n = ghcnMonthlyNormals(rows);
  assert.equal(n.rainMm[0], null);
  assert.equal(n.tMax[0], 20);
  const flagged = days(1991, 2020, () => ({ prcp: 0, tmax: 20, tmin: 10, tmaxBad: true }));
  assert.equal(ghcnMonthlyNormals(flagged).tMax[0], null);
});
