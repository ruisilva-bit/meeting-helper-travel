// Seasonal weather hazard and catastrophe advisories across all global basins and climate extremes.

const CYCLONE_BASINS = [
  {
    id: 'pacifico-noroeste',
    name: 'tufões',
    // Philippines, Taiwan, S/E China, Vietnam, Japan, Korea, Micronesia
    match: (lat, lon) => lat >= 5 && lat <= 45 && lon >= 105 && lon <= 180,
    active: [5, 6, 7, 8, 9, 10, 11],
    peak: [7, 8, 9, 10],
    extra: (lat, lon, m) => lat <= 16 && lon >= 105 && lon <= 128 && (m === 11 || m === 12),
    window: 'mai–nov',
    peakWindow: 'jul–out',
  },
  {
    id: 'atlantico-norte',
    name: 'furacões',
    // Caribbean, Gulf of Mexico, Bahamas, US East/Gulf Coast, Bermuda, Cape Verde
    match: (lat, lon) =>
      (lat >= 8 && lat <= 45 && lon >= -100 && lon <= -45) ||
      (lat >= 12 && lat <= 19 && lon >= -26 && lon <= -22),
    active: [6, 7, 8, 9, 10, 11],
    peak: [8, 9, 10],
    window: 'jun–nov',
    peakWindow: 'ago–out',
  },
  {
    id: 'pacifico-nordeste',
    name: 'furacões',
    // Pacific Mexico & Central America
    match: (lat, lon) => lat >= 8 && lat <= 30 && lon >= -140 && lon < -100,
    active: [5, 6, 7, 8, 9, 10, 11],
    peak: [7, 8, 9, 10],
    window: 'mai–nov',
    peakWindow: 'jul–out',
  },
  {
    id: 'pacifico-central',
    name: 'furacões',
    // Hawaii & Central Pacific
    match: (lat, lon) => lat >= 8 && lat <= 30 && lon >= -180 && lon < -140,
    active: [6, 7, 8, 9, 10, 11],
    peak: [8, 9, 10],
    window: 'jun–nov',
    peakWindow: 'ago–out',
  },
  {
    id: 'indico-norte',
    name: 'ciclones',
    // Bay of Bengal & Arabian Sea (India, Sri Lanka, Bangladesh, Myanmar, Oman)
    match: (lat, lon) => lat >= 5 && lat <= 25 && lon >= 52 && lon <= 98,
    active: [4, 5, 6, 10, 11, 12],
    peak: [5, 10, 11],
    window: 'abr–jun e out–dez',
    peakWindow: 'mai, out–nov',
  },
  {
    id: 'indico-sudoeste',
    name: 'ciclones',
    // Madagascar, Mauritius, Réunion, Mozambique, Comoros
    match: (lat, lon) => lat >= -30 && lat <= -8 && lon >= 32 && lon <= 75,
    active: [11, 12, 1, 2, 3, 4],
    peak: [1, 2, 3],
    window: 'nov–abr',
    peakWindow: 'jan–mar',
  },
  {
    id: 'pacifico-sul-australia',
    name: 'ciclones',
    // Northern/Eastern Australia, Fiji, Vanuatu, Samoa, Tonga, New Caledonia, French Polynesia
    match: (lat, lon) =>
      lat >= -32 && lat <= -8 && ((lon >= 110 && lon <= 180) || (lon >= -180 && lon <= -135)),
    active: [11, 12, 1, 2, 3, 4],
    peak: [1, 2, 3],
    window: 'nov–abr',
    peakWindow: 'jan–mar',
  },
];

const has = v => typeof v === 'number' && Number.isFinite(v);

export function getMonthHazards(place, month, stats = null) {
  const hazards = [];
  if (place && has(place.lat) && has(place.lon)) {
    for (const b of CYCLONE_BASINS) {
      if (!b.match(place.lat, place.lon)) continue;
      const isPeak = b.peak.includes(month);
      const isActive = b.active.includes(month) || (b.extra && b.extra(place.lat, place.lon, month));
      if (!isActive) continue;
      hazards.push({
        id: `cyclone-${b.id}`,
        isCyclone: true,
        isSevere: true,
        severity: isPeak ? 'peak' : 'warning',
        label: isPeak ? `Pico de ${b.name}` : `Época de ${b.name}`,
        detail: isPeak ? `pico ${b.peakWindow} (época ${b.window})` : `época ${b.window}`,
      });
      break;
    }
  }

  if (stats) {
    if (has(stats.rainMm) && stats.rainMm >= 250) {
      const monsoonLat = place && has(place.lat) && Math.abs(place.lat) <= 30;
      hazards.push({
        id: 'heavy-rain',
        isCyclone: false,
        isSevere: true,
        severity: stats.rainMm >= 350 ? 'peak' : 'warning',
        label: monsoonLat ? 'Monção / risco de cheias' : 'Chuvas intensas / cheias',
        detail: `${Math.round(stats.rainMm)} mm/mês`,
      });
    }
    if (has(stats.windMax) && stats.windMax >= 38) {
      hazards.push({
        id: 'severe-wind',
        isCyclone: false,
        isSevere: true,
        severity: stats.windMax >= 48 ? 'peak' : 'warning',
        label: 'Ventos fortes / tempestades',
        detail: `rajadas até ${Math.round(stats.windMax)} km/h`,
      });
    }
    if (has(stats.tMax) && stats.tMax >= 38) {
      hazards.push({
        id: 'extreme-heat',
        isCyclone: false,
        isSevere: true,
        severity: stats.tMax >= 42 ? 'peak' : 'warning',
        label: 'Calor extremo',
        detail: `máx. ${Math.round(stats.tMax)} °C`,
      });
    }
    if ((has(stats.tMin) && stats.tMin <= -5) || (has(stats.tMax) && stats.tMax <= 2)) {
      hazards.push({
        id: 'extreme-cold',
        isCyclone: false,
        isSevere: true,
        severity: (has(stats.tMin) && stats.tMin <= -12) || (has(stats.tMax) && stats.tMax <= -2) ? 'peak' : 'warning',
        label: 'Frio intenso',
        detail: has(stats.tMin) ? `mín. ${Math.round(stats.tMin)} °C` : `máx. ${Math.round(stats.tMax)} °C`,
      });
    }
    if (place && has(place.elevation) && place.elevation >= 1500 && has(stats.tMin) && stats.tMin <= 0 && has(stats.rainMm) && stats.rainMm >= 50) {
      hazards.push({
        id: 'snow-avalanche',
        isCyclone: false,
        isSevere: true,
        severity: 'warning',
        label: 'Neve / risco de avalanches',
        detail: `${Math.round(place.elevation)} m · mín. ${Math.round(stats.tMin)} °C`,
      });
    }
    if (has(stats.tMax) && stats.tMax >= 30 && has(stats.rainMm) && stats.rainMm <= 15) {
      hazards.push({
        id: 'wildfire-risk',
        isCyclone: false,
        isSevere: false,
        severity: stats.tMax >= 35 && stats.rainMm <= 5 ? 'peak' : 'warning',
        label: 'Seca / risco de incêndios',
        detail: `${Math.round(stats.tMax)} °C · ${Math.round(stats.rainMm)} mm/mês`,
      });
    }
    if (has(stats.daylight) && stats.daylight <= 5) {
      hazards.push({
        id: 'short-daylight',
        isCyclone: false,
        isSevere: stats.daylight <= 2,
        severity: stats.daylight <= 2 ? 'peak' : 'warning',
        label: 'Dias muito curtos',
        detail: `~${stats.daylight} h de luz`,
      });
    }
    if (has(stats.daylight) && stats.daylight >= 20) {
      hazards.push({
        id: 'midnight-sun',
        isCyclone: false,
        isSevere: false,
        severity: 'warning',
        label: 'Sol da meia-noite',
        detail: `~${stats.daylight} h de luz`,
      });
    }
  }

  return hazards;
}
