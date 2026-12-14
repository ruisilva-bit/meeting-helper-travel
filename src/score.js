// Best-time scoring. Rain is judged by monthly millimetres rather than by
// rainy-day share: reanalysis data overstates drizzle days in the tropics.

export const PROFILES = { praia: '🏖 Praia', cidade: '🏙 Cidade/cultura', natureza: '🥾 Natureza/aventura' };

const clamp01 = x => Math.max(0, Math.min(1, x));
// 1 inside [lo, hi], falling linearly to 0 at loZero / hiZero.
const band = (v, loZero, lo, hi, hiZero) => (v < lo ? clamp01((v - loZero) / (lo - loZero)) : v > hi ? clamp01((hiZero - v) / (hiZero - hi)) : 1);
const atLeast = (v, zero, full) => clamp01((v - zero) / (full - zero));
const atMost = (v, full, zero) => clamp01((zero - v) / (zero - full));

const RULES = {
  praia: {
    temp: [19, 25, 33, 38],
    sea: [20, 24],
    sun: [4, 9],
    wind: [25, 45],
    rain: [40, 220],
    rainDays: [0.25, 0.55],
    rainFloor: 0.38,
    weights: { temp: 0.35, sea: 0.3, sun: 0.25, wind: 0.1 },
  },
  cidade: {
    temp: [5, 16, 27, 35],
    sun: [2, 6],
    wind: [25, 45],
    rain: [60, 250],
    rainDays: [0.3, 0.55],
    rainFloor: 0.6,
    weights: { temp: 0.6, sun: 0.25, wind: 0.15 },
    muggy: { humidity: 75, tMax: 28, factor: 0.85 },
  },
  natureza: {
    temp: [0, 12, 26, 34],
    sun: [2, 8],
    wind: [25, 45],
    rain: [60, 200],
    rainDays: [0.3, 0.55],
    rainFloor: 0.3,
    weights: { temp: 0.5, sun: 0.3, wind: 0.2 },
  },
};

const has = v => typeof v === 'number' && Number.isFinite(v);

// options.rainDays: use the rainy-day share too (only for measured station
// data; model data overstates drizzle days).
export function scoreMonth(stats, profile, { rainDays = false } = {}) {
  const r = RULES[profile];
  const parts = {};
  const notes = [];

  if (has(stats.tMax)) {
    parts.temp = band(stats.tMax, ...r.temp);
    if (parts.temp < 0.5) notes.push(stats.tMax < r.temp[1] ? `frio (máx. ${Math.round(stats.tMax)} °C)` : `calor (máx. ${Math.round(stats.tMax)} °C)`);
  }
  if (r.sea && has(stats.sea)) {
    parts.sea = atLeast(stats.sea, ...r.sea);
    if (parts.sea < 0.5) notes.push(`mar frio (${Math.round(stats.sea)} °C)`);
  }
  if (has(stats.sunHours)) {
    parts.sun = atLeast(stats.sunHours, ...r.sun);
    if (parts.sun < 0.5) notes.push(`pouco sol (${Math.round(stats.sunHours)} h/dia)`);
  }
  if (has(stats.windMax)) {
    parts.wind = atMost(stats.windMax, ...r.wind);
    if (parts.wind < 0.5) notes.push(`vento forte (até ${Math.round(stats.windMax)} km/h)`);
  }

  let weightSum = 0;
  let comfort = 0;
  for (const [k, v] of Object.entries(parts)) {
    comfort += v * r.weights[k];
    weightSum += r.weights[k];
  }
  comfort = weightSum ? comfort / weightSum : 0.5;

  let rain = null;
  if (has(stats.rainMm)) {
    rain = atMost(stats.rainMm, ...r.rain);
    if (rain < 0.5) notes.push(`chuvoso (${Math.round(stats.rainMm)} mm/mês)`);
  }
  if (rainDays && has(stats.rainProb)) {
    const byDays = atMost(stats.rainProb, ...r.rainDays);
    if (byDays < 0.5) notes.push(`chuva em ${Math.round(stats.rainProb * 100)}% dos dias`);
    rain = rain === null ? byDays : Math.min(rain, byDays);
  }
  const rainFactor = rain === null ? 1 : r.rainFloor + (1 - r.rainFloor) * rain;

  let score = comfort * rainFactor;
  if (r.muggy && has(stats.humidity) && has(stats.tMax) && stats.humidity > r.muggy.humidity && stats.tMax > r.muggy.tMax) {
    score *= r.muggy.factor;
    notes.push(`abafado (humidade ${Math.round(stats.humidity)}%)`);
  }

  score = Math.round(score * 100);
  const level = score >= 70 ? 'bom' : score >= 40 ? 'razoavel' : 'evitar';
  return { score, level, notes };
}
