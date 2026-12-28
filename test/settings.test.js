'use strict';

const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { loadSettings, DEFAULT_REFRESH_MINUTES } = require('../src/settings');

const NO_LEGACY = path.join(__dirname, 'does-not-exist.js');
const LEGACY = path.join(__dirname, 'fixtures', 'legacy-config.js');

test('reads settings from environment variables', () => {
  const s = loadSettings({ ACZ_BOT_TOKEN: 't', ACZ_SHEET_URL: 'https://x/y', ACZ_REFRESH_MINUTES: '10' }, NO_LEGACY);
  assert.deepStrictEqual(s, { token: 't', sheetUrl: 'https://x/y', refreshMinutes: 10 });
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
