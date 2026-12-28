'use strict';

const fs = require('fs');
const path = require('path');

const DEFAULT_REFRESH_MINUTES = 5;
const DEFAULT_TIME_ZONE = 'Asia/Kolkata';
const DEFAULT_INLINE_CACHE_SECONDS = 300;
const LEGACY_CONFIG_PATH = path.join(__dirname, '..', 'config.js');
const DEFAULT_DATA_DIR = path.join(__dirname, '..', 'data');

/** Parses a comma-separated list of Telegram user IDs, ignoring anything else. */
function parseIds(value) {
  return String(value || '')
    .split(',')
    .map(part => part.trim())
    .filter(part => /^\d+$/.test(part))
    .map(Number);
}

/**
 * Reads settings from environment variables. For older setups, a git-ignored
 * config.js in the project root (exporting botToken and staticContentURL)
 * still works when the variables are not set. Values are never logged.
 */
function loadSettings(env = process.env, legacyConfigPath = LEGACY_CONFIG_PATH) {
  const legacy = fs.existsSync(legacyConfigPath) ? require(legacyConfigPath) : {};

  const token = env.ACZ_BOT_TOKEN || legacy.botToken;
  const sheetUrl = env.ACZ_SHEET_URL || legacy.staticContentURL;
  const refreshMinutes = Number(env.ACZ_REFRESH_MINUTES) > 0
    ? Number(env.ACZ_REFRESH_MINUTES)
    : DEFAULT_REFRESH_MINUTES;

  const missing = [];
  if (!token) missing.push('ACZ_BOT_TOKEN');
  if (!sheetUrl) missing.push('ACZ_SHEET_URL');
  if (missing.length > 0) {
    throw new Error(`Missing setting(s): ${missing.join(', ')}. Set them in .env.`);
  }

  return {
    token,
    sheetUrl,
    refreshMinutes,
    adminIds: parseIds(env.ACZ_ADMIN_USER_ID),
    dataDir: env.ACZ_DATA_DIR || DEFAULT_DATA_DIR,
    timeZone: env.ACZ_TIME_ZONE || DEFAULT_TIME_ZONE,
    inlineCacheSeconds: /^\d+$/.test(String(env.ACZ_INLINE_CACHE_SECONDS || '').trim())
      ? Number(String(env.ACZ_INLINE_CACHE_SECONDS).trim())
      : DEFAULT_INLINE_CACHE_SECONDS,
  };
}

module.exports = {
  loadSettings,
  parseIds,
  DEFAULT_REFRESH_MINUTES,
  DEFAULT_TIME_ZONE,
  DEFAULT_DATA_DIR,
  DEFAULT_INLINE_CACHE_SECONDS,
};
