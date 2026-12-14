// Approximate astronomical daylight duration (hours) for a latitude and week (1..52).

const RAD = Math.PI / 180;

export function daylightHours(lat, week) {
  if (typeof lat !== 'number' || !Number.isFinite(lat)) return null;
  const doy = ((week - 0.5) / 52) * 365;
  const decl = 23.44 * RAD * Math.sin((2 * Math.PI / 365) * (doy - 81));
  const cosH = -Math.tan(lat * RAD) * Math.tan(decl);
  if (cosH <= -1) return 24;
  if (cosH >= 1) return 0;
  const hours = (2 * Math.acos(cosH)) / (15 * RAD);
  return Math.round(hours * 10) / 10;
}
