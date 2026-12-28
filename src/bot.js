'use strict';

const { Telegraf } = require('telegraf');
const { buildInlineResults, MAX_RESULTS } = require('./inline');

const HELP_MESSAGE = 'Bot programmed to be inline. Please start a message with @aczbot';

/**
 * Builds the Telegram bot. It answers inline queries from the contact store
 * and replies to /start and /help. Search text is never logged.
 */
function createBot({ token, contacts, logger, telegrafOptions } = {}) {
  const bot = new Telegraf(token, telegrafOptions);

  const sendHelp = ctx => ctx.replyWithHTML(HELP_MESSAGE);
  bot.start(sendHelp);
  bot.help(sendHelp);

  bot.on('inline_query', async ctx => {
    const matches = contacts.search(ctx.inlineQuery.query);
    if (matches.length > MAX_RESULTS) {
      logger.info(`${matches.length} matches, sending the first ${MAX_RESULTS}`);
    }
    await ctx.answerInlineQuery(buildInlineResults(matches), { cache_time: 0 });
  });

  bot.catch((err, ctx) => {
    logger.error(`Error while handling ${ctx ? ctx.updateType : 'an update'}: ${err.message}`);
  });

  return bot;
}

module.exports = { createBot, HELP_MESSAGE };
