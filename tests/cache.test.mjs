import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cacheGet, cacheSet } from '../src/cache.js';

const DAY = 86400e3;
function fakeStorage() {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
}
const throwing = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); }, removeItem() { throw new Error('x'); } };

test('returns stored value before expiry', () => {
  const s = fakeStorage();
  cacheSet('k', { a: 1 }, 30, s, 0);
  assert.deepEqual(cacheGet('k', s, 29 * DAY), { a: 1 });
});

test('returns null after expiry', () => {
  const s = fakeStorage();
  cacheSet('k', { a: 1 }, 30, s, 0);
  assert.equal(cacheGet('k', s, 31 * DAY), null);
});

test('tolerates missing or throwing storage', () => {
  assert.equal(cacheGet('k', undefined), null);
  assert.doesNotThrow(() => cacheSet('k', 1, 30, throwing));
  assert.equal(cacheGet('k', throwing), null);
});
