// Fetches real climate data for calibration destinations into tests/fixtures/.
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { geocode, fetchClimate } from '../src/api.js';

const DESTINATIONS = { bali: 'Bali', phuket: 'Phuket', cancun: 'Cancún', paris: 'Paris', reykjavik: 'Reykjavik', madrid: 'Madrid' };

const pause = ms => new Promise(r => setTimeout(r, ms));

for (const [slug, query] of Object.entries(DESTINATIONS)) {
  await pause(20000); // stay under the per-minute rate limit
  const [place] = await geocode(query);
  const { coastal, months } = await fetchClimate(place, { storage: undefined });
  await writeFile(resolve(import.meta.dirname, `../tests/fixtures/${slug}.json`), JSON.stringify({ name: `${place.name}, ${place.country}`, coastal, months }, null, 1));
  console.log(slug, place.name, place.country, 'coastal', coastal);
}
