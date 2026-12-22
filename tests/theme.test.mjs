import assert from 'node:assert/strict';
import { test } from 'node:test';

import { THEME_KEY, nextTheme, readTheme, resolveTheme, saveTheme } from '../js/theme.js';

const memoryStorage = () => {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
    data,
  };
};

const brokenStorage = {
  getItem() { throw new Error('SecurityError'); },
  setItem() { throw new Error('QuotaExceededError'); },
  removeItem() { throw new Error('SecurityError'); },
};

test('theme cycles auto -> light -> dark -> auto', () => {
  assert.equal(nextTheme('auto'), 'light');
  assert.equal(nextTheme('light'), 'dark');
  assert.equal(nextTheme('dark'), 'auto');
  assert.equal(nextTheme('bogus'), 'auto');
});

test('auto follows the system, forced themes do not', () => {
  assert.equal(resolveTheme('auto', true), 'dark');
  assert.equal(resolveTheme('auto', false), 'light');
  assert.equal(resolveTheme('light', true), 'light');
  assert.equal(resolveTheme('dark', false), 'dark');
});

test('preference is saved, read back and cleared for auto', () => {
  const storage = memoryStorage();
  assert.equal(readTheme(storage), 'auto');
  assert.equal(saveTheme(storage, 'dark'), true);
  assert.equal(storage.data.get(THEME_KEY), 'dark');
  assert.equal(readTheme(storage), 'dark');
  saveTheme(storage, 'auto');
  assert.equal(storage.data.has(THEME_KEY), false);
  storage.setItem(THEME_KEY, 'neon');
  assert.equal(readTheme(storage), 'auto');
});

test('unavailable storage never breaks the page', () => {
  assert.equal(readTheme(brokenStorage), 'auto');
  assert.equal(saveTheme(brokenStorage, 'dark'), false);
  assert.equal(readTheme(null), 'auto');
  assert.equal(saveTheme(undefined, 'dark'), true);
});
