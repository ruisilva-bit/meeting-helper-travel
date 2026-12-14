import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseCsv } from '../src/csv.js';

const URL_CSV = 'https://davidmegginson.github.io/ourairports-data/airports.csv';
const OUT = resolve(import.meta.dirname, '../data/airports.json');

const res = await fetch(URL_CSV);
if (!res.ok) throw new Error(`download failed: ${res.status}`);
const [header, ...rows] = parseCsv(await res.text());
const col = Object.fromEntries(header.map((h, i) => [h, i]));
const round4 = n => Math.round(Number(n) * 1e4) / 1e4;

const out = rows
  .filter(r => (r[col.type] === 'large_airport' || r[col.type] === 'medium_airport') && r[col.iata_code] && r[col.scheduled_service] === 'yes')
  .map(r => [r[col.iata_code], r[col.name], r[col.municipality], r[col.iso_country], round4(r[col.latitude_deg]), round4(r[col.longitude_deg]), r[col.type] === 'large_airport' ? 1 : 0]);

await writeFile(OUT, JSON.stringify(out));
console.log(`${out.length} airports → ${OUT}`);
