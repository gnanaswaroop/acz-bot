'use strict';

const { loadSettings } = require('./settings');
const { ContactStore } = require('./contacts');
const { createBot } = require('./bot');
const { createLogger } = require('./logger');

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

  const contacts = new ContactStore({
    url: settings.sheetUrl,
    refreshMs: settings.refreshMinutes * 60 * 1000,
    logger,
  });
  const bot = createBot({ token: settings.token, contacts, logger });

  const shutdown = signal => {
    logger.info(`Received ${signal}, stopping`);
    contacts.stop();
    bot.stop(signal);
  };
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));

  contacts.start();
  logger.info('Starting the bot');
  try {
    await bot.launch();
  } catch (err) {
    logger.error(`Bot stopped: ${err.message}`);
    contacts.stop();
    process.exitCode = 1;
  }
}

main();
