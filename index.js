const { Telegraf } = require('telegraf');
const { loadSettings } = require('./settings');
const StaticNumbers = require('./StaticNumbers');
const { buildInlineResults, MAX_RESULTS } = require('./inline');

const HELP_MESSAGE = 'Bot programmed to be inline. Please start a message with @aczbot';

function createBot({ botToken, contacts, logger = console }) {
  const bot = new Telegraf(botToken);

  bot.help(ctx => ctx.replyWithHTML(HELP_MESSAGE));

  bot.on('message', () => {
    logger.log('Message received');
  });

  bot.on('inline_query', async ctx => {
    const matches = contacts.search(ctx.inlineQuery.query);
    if (matches.length > MAX_RESULTS) {
      logger.log(`${matches.length} matches, sending the first ${MAX_RESULTS}`);
    }
    await ctx.answerInlineQuery(buildInlineResults(matches), { cache_time: 0 });
  });

  bot.catch((err, ctx) => {
    logger.error(`Error while handling ${ctx && ctx.updateType}: ${err.message}`);
  });

  return bot;
}

function main() {
  let settings;
  try {
    settings = loadSettings();
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }

  const contacts = new StaticNumbers({
    url: settings.staticContentURL,
    refreshMs: settings.refreshMinutes * 60 * 1000,
  });
  const bot = createBot({ botToken: settings.botToken, contacts });

  const shutdown = signal => {
    console.log(`Received ${signal}, stopping`);
    contacts.stop();
    bot.stop(signal);
  };
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));

  console.log('Starting the bot');
  bot.launch().catch(err => {
    console.error(`Bot stopped: ${err.message}`);
    contacts.stop();
    process.exit(1);
  });
}

if (require.main === module) {
  main();
}

module.exports = { createBot, HELP_MESSAGE };
