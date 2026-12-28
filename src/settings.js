'use strict';

const fs = require('fs');
const path = require('path');

const DEFAULT_REFRESH_MINUTES = 5;
const LEGACY_CONFIG_PATH = path.join(__dirname, '..', 'config.js');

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

  return { token, sheetUrl, refreshMinutes };
}

module.exports = { loadSettings, DEFAULT_REFRESH_MINUTES };
