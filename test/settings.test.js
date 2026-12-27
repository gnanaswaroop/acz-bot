const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { loadSettings, DEFAULT_REFRESH_MINUTES } = require('../settings');

const NO_LEGACY = path.join(__dirname, 'does-not-exist.js');

test('reads settings from environment variables', () => {
  const s = loadSettings({ ACZ_BOT_TOKEN: 't', ACZ_SHEET_URL: 'https://x/y', ACZ_REFRESH_MINUTES: '10' }, NO_LEGACY);
  assert.deepStrictEqual(s, { botToken: 't', staticContentURL: 'https://x/y', refreshMinutes: 10 });
});

test('uses the default refresh when none or a bad value is set', () => {
  assert.strictEqual(loadSettings({ ACZ_BOT_TOKEN: 't', ACZ_SHEET_URL: 'u' }, NO_LEGACY).refreshMinutes, DEFAULT_REFRESH_MINUTES);
  assert.strictEqual(loadSettings({ ACZ_BOT_TOKEN: 't', ACZ_SHEET_URL: 'u', ACZ_REFRESH_MINUTES: 'abc' }, NO_LEGACY).refreshMinutes, DEFAULT_REFRESH_MINUTES);
});

test('names every missing setting without showing values', () => {
  assert.throws(() => loadSettings({}, NO_LEGACY), /ACZ_BOT_TOKEN, ACZ_SHEET_URL/);
  assert.throws(() => loadSettings({ ACZ_BOT_TOKEN: 'secret' }, NO_LEGACY), err => {
    assert.match(err.message, /ACZ_SHEET_URL/);
    assert.doesNotMatch(err.message, /secret/);
    return true;
  });
});

test('falls back to a legacy config.js', () => {
  const legacy = path.join(__dirname, 'fixtures', 'legacy-config.js');
  const s = loadSettings({}, legacy);
  assert.strictEqual(s.botToken, 'legacy-token');
  assert.strictEqual(s.staticContentURL, 'https://example.com/legacy');
  const overridden = loadSettings({ ACZ_BOT_TOKEN: 'env-token' }, legacy);
  assert.strictEqual(overridden.botToken, 'env-token');
});
