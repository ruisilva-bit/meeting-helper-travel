// Builds data/climate.json from measured station normals:
//  1. WMO Climatological Standard Normals 1991-2020 (NOAA NCEI accession 0253808)
//  2. GHCN-Daily stations (NOAA) where no WMO station is near, normals computed here
// Raw downloads are cached in data/raw/ (git-ignored). Re-run safe.
import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseWmoRow, ghcnMonthlyNormals } from '../src/normals-build.js';
import { parseCsv } from '../src/csv.js';
import { haversineKm } from '../src/geo.js';

const ROOT = resolve(import.meta.dirname, '..');
const RAW = resolve(ROOT, 'data/raw');
const OUT = resolve(ROOT, 'data/climate.json');
const WMO_URL = 'https://www.nodc.noaa.gov/archive/arc0216/0253808/3.3/data/0-data/data-composite-primary-parameters/wmo_normals_9120_';
const GHCN = 'https://www.ncei.noaa.gov/pub/data/ghcn/daily/';
const GHCN_ACCESS = 'https://www.ncei.noaa.gov/data/global-historical-climatology-network-daily/access/';
const WMO_NEAR_KM = 50; // GHCN only fills gaps farther than this from a WMO station
const AIRPORT_KM = 30; // ...and close to an airport (where travellers go)
const THIN_KM = 50; // ...and at most one GHCN station per 50 km
const CONCURRENCY = 6;

const exists = p => access(p).then(() => true, () => false);

async function cached(url, file) {
  const path = resolve(RAW, file);
  if (!(await exists(path))) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    await writeFile(path, Buffer.from(await res.arrayBuffer()));
  }
  return readFile(path, 'utf8');
}

const DAYS = [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const r1 = v => (v == null ? null : Math.round(v * 10) / 10);
const r0 = v => (v == null ? null : Math.round(v));
const known = xs => xs.filter(v => v != null).length;

async function wmoStations() {
  const byId = new Map();
  for (const elem of ['PRCP', 'DP01', 'TMAX', 'TMIN', 'TSUN']) {
    const text = await cached(`${WMO_URL}${elem}.csv`, `wmo_${elem}.csv`);
    for (const line of text.split(/\r?\n/)) {
      const row = parseWmoRow(line, { clampNegative: elem !== 'TMAX' && elem !== 'TMIN' });
      if (!row) continue;
      let s = byId.get(row.id);
      if (!s) byId.set(row.id, (s = { name: row.name, country: row.country, lat: row.lat, lon: row.lon, elev: row.elev, src: 'W' }));
      s[elem] = row.values;
    }
  }
  const out = [];
  for (const s of byId.values()) {
    if (!s.PRCP || !(s.TMAX || s.TMIN)) continue;
    out.push({
      ...s,
      tMax: (s.TMAX || Array(12).fill(null)).map(r1),
      tMin: (s.TMIN || Array(12).fill(null)).map(r1),
      rainMm: s.PRCP.map(r0),
      rainDays: (s.DP01 || Array(12).fill(null)).map(r1),
      sunH: (s.TSUN || Array(12).fill(null)).map((v, i) => r1(v == null ? null : v / DAYS[i])),
    });
  }
  return out;
}

async function ghcnCandidates(wmo, airports) {
  const coverage = new Map();
  for (const l of (await cached(`${GHCN}ghcnd-inventory.txt`, 'ghcnd-inventory.txt')).split('\n')) {
    const el = l.slice(31, 35);
    if (el !== 'PRCP' && el !== 'TMAX') continue;
    const years = Math.min(Number(l.slice(41, 45)), 2020) - Math.max(Number(l.slice(36, 40)), 1991) + 1;
    const id = l.slice(0, 11);
    const c = coverage.get(id) || {};
    c[el] = Math.max(c[el] || 0, years);
    coverage.set(id, c);
  }
  const list = [];
  for (const l of (await cached(`${GHCN}ghcnd-stations.txt`, 'ghcnd-stations.txt')).split('\n')) {
    const id = l.slice(0, 11);
    const c = coverage.get(id);
    if (!c || !(c.PRCP >= 10) || !(c.TMAX >= 10)) continue;
    const p = { id, lat: Number(l.slice(12, 20)), lon: Number(l.slice(21, 30)), elev: Number(l.slice(31, 37)), name: l.slice(41, 71).trim(), years: Math.min(c.PRCP, c.TMAX) };
    if (wmo.some(w => haversineKm(w, p) < WMO_NEAR_KM)) continue;
    if (!airports.some(a => haversineKm(a, p) < AIRPORT_KM)) continue;
    list.push(p);
  }
  list.sort((a, b) => b.years - a.years);
  const chosen = [];
  for (const p of list) if (!chosen.some(q => haversineKm(q, p) < THIN_KM)) chosen.push(p);
  return chosen;
}

async function ghcnStation(p, countries) {
  const text = await cached(`${GHCN_ACCESS}${p.id}.csv`, `ghcn/${p.id}.csv`);
  const [header, ...rows] = parseCsv(text);
  const col = Object.fromEntries(header.map((h, i) => [h, i]));
  const tenths = (r, k) => (col[k] === undefined || r[col[k]] == null || r[col[k]].trim() === '' ? null : Number(r[col[k]]) / 10);
  // *_ATTRIBUTES is "measurement,quality,source[,time]"; a quality flag means it failed QC.
  const bad = (r, k) => col[`${k}_ATTRIBUTES`] !== undefined && Boolean((r[col[`${k}_ATTRIBUTES`]] || '').split(',')[1]);
  const n = ghcnMonthlyNormals(rows.map(r => ({ date: r[col.DATE], prcp: tenths(r, 'PRCP'), tmax: tenths(r, 'TMAX'), tmin: tenths(r, 'TMIN'), prcpBad: bad(r, 'PRCP'), tmaxBad: bad(r, 'TMAX'), tminBad: bad(r, 'TMIN') })));
  if (known(n.tMax) < 10 || known(n.rainMm) < 10) return null;
  const name = p.name.replace(/\b\w+/g, w => w[0] + w.slice(1).toLowerCase());
  return { name, country: countries.get(p.id.slice(0, 2)) || p.id.slice(0, 2), lat: p.lat, lon: p.lon, elev: p.elev > -999 ? p.elev : null, src: 'G', tMax: n.tMax.map(r1), tMin: n.tMin.map(r1), rainMm: n.rainMm.map(r0), rainDays: n.rainDays.map(r1), sunH: Array(12).fill(null) };
}

async function pool(items, worker) {
  const results = [];
  let next = 0;
  let done = 0;
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (next < items.length) {
      const item = items[next++];
      try { results.push(await worker(item)); } catch (e) { console.warn(`skip ${item.id}: ${e.message}`); }
      if (++done % 25 === 0) console.log(`  ghcn ${done}/${items.length}`);
    }
  }));
  return results.filter(Boolean);
}

await mkdir(resolve(RAW, 'ghcn'), { recursive: true });
const wmo = await wmoStations();
console.log(`WMO stations: ${wmo.length}`);
const airports = JSON.parse(await readFile(resolve(ROOT, 'data/airports.json'), 'utf8')).map(a => ({ lat: a[4], lon: a[5] }));
const countries = new Map((await cached(`${GHCN}ghcnd-countries.txt`, 'ghcnd-countries.txt')).split('\n').filter(Boolean).map(l => [l.slice(0, 2), l.slice(3).trim()]));
const candidates = await ghcnCandidates(wmo, airports);
console.log(`GHCN candidates: ${candidates.length}`);
const ghcn = await pool(candidates, p => ghcnStation(p, countries));
console.log(`GHCN stations kept: ${ghcn.length}`);

const rows = [...wmo, ...ghcn].map(s => [s.name, s.country, s.lat, s.lon, s.elev, s.src, s.tMax, s.tMin, s.rainMm, s.rainDays, s.sunH]);
await writeFile(OUT, JSON.stringify(rows));
console.log(`${rows.length} stations → ${OUT}`);
