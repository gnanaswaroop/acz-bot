'use strict';

const path = require('path');
const { loadSettings } = require('./settings');
const { ContactStore } = require('./contacts');
const { UsageTracker } = require('./usage');
const { createBot, registerAdminCommands, notifyAdmins } = require('./bot');
const { changeMessage } = require('./changes');
const { createLogger } = require('./logger');
const { version } = require('../package.json');

async function main() {
  const logger = createLogger();

  let settings;
  try {
    settings = loadSettings();
  } catch (err) {
    logger.error(err.message);
    process.exitCode = 1;
    return;
  }

  // Set once the bot exists, so change alerts can use its Telegram client.
  let telegram = null;
  const contacts = new ContactStore({
    url: settings.sheetUrl,
    refreshMs: settings.refreshMinutes * 60 * 1000,
    logger,
    snapshotFile: path.join(settings.dataDir, 'contacts-snapshot.json'),
    onChange: async (diff, list) => {
      if (!telegram || settings.adminIds.length === 0) return;
      const sent = await notifyAdmins(telegram, settings.adminIds, changeMessage(diff, list.length), logger);
      logger.info(`Change alert sent to ${sent} of ${settings.adminIds.length} admins`);
    },
  });
  const usage = new UsageTracker({
    file: path.join(settings.dataDir, 'usage.json'),
    timeZone: settings.timeZone,
    logger,
  });
  const bot = createBot({
    token: settings.token,
    contacts,
    logger,
    usage,
    adminIds: settings.adminIds,
    version,
    timeZone: settings.timeZone,
    inlineCacheSeconds: settings.inlineCacheSeconds,
  });
  telegram = bot.telegram;

  const stopAll = () => {
    contacts.stop();
    usage.stop();
  };
  const shutdown = signal => {
    logger.info(`Received ${signal}, stopping`);
    stopAll();
    bot.stop(signal);
  };
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));

  contacts.start();
  usage.start();
  logger.info(`Starting ACZ Bot ${version}${settings.adminIds.length ? '' : ' (no admin set)'}`);
  await registerAdminCommands(bot.telegram, settings.adminIds, logger);
  try {
    await bot.launch();
  } catch (err) {
    logger.error(`Bot stopped: ${err.message}`);
    stopAll();
    process.exitCode = 1;
  }
}

main();
