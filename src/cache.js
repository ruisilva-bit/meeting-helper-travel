const PREFIX = 'mh:';
const DAY = 86400e3;

export function cacheGet(key, storage = globalThis.localStorage, now = Date.now()) {
  try {
    if (!storage) return null;
    const raw = storage.getItem(PREFIX + key);
    if (raw == null) return null;
    const { v, exp } = JSON.parse(raw);
    if (now > exp) {
      storage.removeItem(PREFIX + key);
      return null;
    }
    return v;
  } catch {
    return null;
  }
}

export function cacheSet(key, value, ttlDays = 30, storage = globalThis.localStorage, now = Date.now()) {
  try {
    if (!storage) return;
    storage.setItem(PREFIX + key, JSON.stringify({ v: value, exp: now + ttlDays * DAY }));
  } catch {
    /* storage full or unavailable: cache is best-effort */
  }
}
