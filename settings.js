const fs = require('fs');
const path = require('path');

const DEFAULT_REFRESH_MINUTES = 5;

// Reads the bot settings from environment variables. For older setups, a
// git-ignored config.js next to this file (exporting botToken and
// staticContentURL) still works when the variables are not set.
function loadSettings(env = process.env, legacyConfigPath = path.join(__dirname, 'config.js')) {
  let legacy = {};
  if (fs.existsSync(legacyConfigPath)) {
    legacy = require(legacyConfigPath);
  }

  const botToken = env.ACZ_BOT_TOKEN || legacy.botToken;
  const staticContentURL = env.ACZ_SHEET_URL || legacy.staticContentURL;
  const refreshMinutes = Number(env.ACZ_REFRESH_MINUTES) || DEFAULT_REFRESH_MINUTES;

  const missing = [];
  if (!botToken) missing.push('ACZ_BOT_TOKEN');
  if (!staticContentURL) missing.push('ACZ_SHEET_URL');
  if (missing.length > 0) {
    throw new Error(`Missing setting(s): ${missing.join(', ')}. Set them in .env.`);
  }

  return { botToken, staticContentURL, refreshMinutes };
}

module.exports = { loadSettings, DEFAULT_REFRESH_MINUTES };
