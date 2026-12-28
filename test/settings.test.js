'use strict';

const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { loadSettings, parseIds, DEFAULT_REFRESH_MINUTES, DEFAULT_TIME_ZONE, DEFAULT_INLINE_CACHE_SECONDS } = require('../src/settings');

const NO_LEGACY = path.join(__dirname, 'does-not-exist.js');
const LEGACY = path.join(__dirname, 'fixtures', 'legacy-config.js');

test('reads settings from environment variables', () => {
  const s = loadSettings({ ACZ_BOT_TOKEN: 't', ACZ_SHEET_URL: 'https://x/y', ACZ_REFRESH_MINUTES: '10' }, NO_LEGACY);
  assert.strictEqual(s.token, 't');
  assert.strictEqual(s.sheetUrl, 'https://x/y');
  assert.strictEqual(s.refreshMinutes, 10);
  assert.deepStrictEqual(s.adminIds, []);
  assert.strictEqual(s.timeZone, DEFAULT_TIME_ZONE);
  assert.match(s.dataDir, /data$/);
});

test('uses the default refresh when it is unset or not a positive number', () => {
  for (const value of [undefined, '', 'abc', '0', '-3']) {
    const s = loadSettings({ ACZ_BOT_TOKEN: 't', ACZ_SHEET_URL: 'u', ACZ_REFRESH_MINUTES: value }, NO_LEGACY);
    assert.strictEqual(s.refreshMinutes, DEFAULT_REFRESH_MINUTES, `value ${value}`);
  }
});

test('names every missing setting without showing values', () => {
  assert.throws(() => loadSettings({}, NO_LEGACY), /ACZ_BOT_TOKEN, ACZ_SHEET_URL/);
  assert.throws(() => loadSettings({ ACZ_BOT_TOKEN: 'secret' }, NO_LEGACY), err => {
    assert.match(err.message, /ACZ_SHEET_URL/);
    assert.doesNotMatch(err.message, /secret/);
    return true;
  });
});

test('falls back to a legacy config.js, with environment variables winning', () => {
  const s = loadSettings({}, LEGACY);
  assert.strictEqual(s.token, 'legacy-token');
  assert.strictEqual(s.sheetUrl, 'https://example.com/legacy');
  assert.strictEqual(loadSettings({ ACZ_BOT_TOKEN: 'env-token' }, LEGACY).token, 'env-token');
});

test('reads admin user IDs, data folder and time zone', () => {
  const s = loadSettings({
    ACZ_BOT_TOKEN: 't',
    ACZ_SHEET_URL: 'u',
    ACZ_ADMIN_USER_ID: '1001, 2002',
    ACZ_DATA_DIR: '/tmp/acz',
    ACZ_TIME_ZONE: 'UTC',
  }, NO_LEGACY);
  assert.deepStrictEqual(s.adminIds, [1001, 2002]);
  assert.strictEqual(s.dataDir, '/tmp/acz');
  assert.strictEqual(s.timeZone, 'UTC');
});

test('parseIds keeps only whole numbers', () => {
  assert.deepStrictEqual(parseIds(''), []);
  assert.deepStrictEqual(parseIds(undefined), []);
  assert.deepStrictEqual(parseIds('1001,abc, 2002 ,-5,3.5'), [1001, 2002]);
});

test('reads the inline cache time, keeping 0 and ignoring bad values', () => {
  const base = { ACZ_BOT_TOKEN: 't', ACZ_SHEET_URL: 'u' };
  assert.strictEqual(loadSettings(base, NO_LEGACY).inlineCacheSeconds, DEFAULT_INLINE_CACHE_SECONDS);
  assert.strictEqual(DEFAULT_INLINE_CACHE_SECONDS, 300);
  assert.strictEqual(loadSettings({ ...base, ACZ_INLINE_CACHE_SECONDS: '0' }, NO_LEGACY).inlineCacheSeconds, 0);
  assert.strictEqual(loadSettings({ ...base, ACZ_INLINE_CACHE_SECONDS: '60' }, NO_LEGACY).inlineCacheSeconds, 60);
  assert.strictEqual(loadSettings({ ...base, ACZ_INLINE_CACHE_SECONDS: '-5' }, NO_LEGACY).inlineCacheSeconds, 300);
  assert.strictEqual(loadSettings({ ...base, ACZ_INLINE_CACHE_SECONDS: 'abc' }, NO_LEGACY).inlineCacheSeconds, 300);
});
