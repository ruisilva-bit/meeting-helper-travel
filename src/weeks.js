// Expand 12 monthly climate normals into 52 weekly estimates via periodic interpolation.

// 13 weeks per quarter (4 + 4 + 5) = 52 weeks per year.
export const WEEKS_PER_MONTH = [4, 4, 5, 4, 4, 5, 4, 4, 5, 4, 4, 5];

export const WEEK_MONTH = WEEKS_PER_MONTH.flatMap((count, idx) => Array(count).fill(idx + 1));

const has = v => typeof v === 'number' && Number.isFinite(v);

function lerpField(a, b, t, decimals = 1) {
  if (has(a) && has(b)) {
    const f = 10 ** decimals;
    return Math.round((a + (b - a) * t) * f) / f;
  }
  return has(a) ? a : has(b) ? b : null;
}

export function firstWeekOfMonth(month) {
  return WEEK_MONTH.indexOf(month) + 1;
}

export function interpolateWeeks(months) {
  return WEEK_MONTH.map((month, idx) => {
    const week = idx + 1;
    // Map week midpoint onto [0, 12) where month i sits at i + 0.5.
    const pos = ((idx + 0.5) / 52) * 12;
    const shifted = (pos - 0.5 + 12) % 12;
    const i0 = Math.floor(shifted);
    const i1 = (i0 + 1) % 12;
    const t = shifted - i0;
    const m0 = months[i0];
    const m1 = months[i1];

    return {
      week,
      month,
      tMax: lerpField(m0.tMax, m1.tMax, t, 1),
      tMin: lerpField(m0.tMin, m1.tMin, t, 1),
      rainProb: lerpField(m0.rainProb, m1.rainProb, t, 2),
      rainDays: lerpField(m0.rainDays, m1.rainDays, t, 1),
      rainMm: lerpField(m0.rainMm, m1.rainMm, t, 0),
      sunHours: lerpField(m0.sunHours, m1.sunHours, t, 1),
      humidity: lerpField(m0.humidity, m1.humidity, t, 0),
      windMax: lerpField(m0.windMax, m1.windMax, t, 0),
      sea: lerpField(m0.sea, m1.sea, t, 1),
    };
  });
}
