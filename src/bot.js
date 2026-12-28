'use strict';

const { Telegraf } = require('telegraf');
const { buildInlineResults, MAX_RESULTS } = require('./inline');
const { statsMessage, syncMessage, logsMessage } = require('./admin');

const HELP_MESSAGE = 'Bot programmed to be inline. Please start a message with @aczbot';
const ADMIN_WORDS = /^\/?(stats|update|logs)(@\w+)?$/i;
const ADMIN_COMMANDS = [
  { command: 'stats', description: 'How many people use the bot' },
  { command: 'update', description: 'Reload the contacts sheet now' },
  { command: 'logs', description: 'Recent errors and log lines' },
];

/**
 * Builds the Telegram bot. It answers inline queries from the contact store
 * and replies to /start and /help. Search text is never logged or stored.
 *
 * Admin words (stats, update, logs, with or without a leading slash) are
 * answered only in a private chat with a user listed in adminIds: stats shows
 * usage, update reloads the sheet and replies once that has finished, and
 * logs shows recent log lines. Everywhere else, and when no admin is set, the
 * bot does not reply to them, and logs a warning naming the user ID and chat
 * type. They are never offered inline.
 */
function createBot({
  token,
  contacts,
  logger,
  usage,
  adminIds = [],
  version = 'unknown',
  startedAt = new Date(),
  timeZone = 'Asia/Kolkata',
  telegrafOptions,
} = {}) {
  const bot = new Telegraf(token, telegrafOptions);
  const admins = new Set(adminIds.map(Number));

  bot.use((ctx, next) => {
    if (usage && ctx.from && !ctx.from.is_bot) {
      usage.record(ctx.from.id, ctx.updateType === 'inline_query' ? 'query' : 'message');
    }
    return next();
  });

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

  bot.hears(ADMIN_WORDS, async ctx => {
    const word = ctx.match[1].toLowerCase();
    const chatType = ctx.chat ? ctx.chat.type : 'unknown';
    const userId = ctx.from ? ctx.from.id : 'unknown';
    if (chatType !== 'private' || !admins.has(userId)) {
      const why = admins.size === 0 ? 'no admin is set' : 'not an admin in a private chat';
      logger.warn(`Refused admin command "${word}" from user ${userId} in a ${chatType} chat (${why})`);
      return undefined;
    }

    if (word === 'logs') return ctx.reply(logsMessage({ logger, timeZone }));
    if (word === 'update') {
      logger.info('Sheet sync started by the admin');
      const result = await contacts.refresh();
      return ctx.reply(syncMessage({ result, contacts, timeZone }));
    }
    return ctx.reply(statsMessage({ usage, contacts, logger, version, startedAt, timeZone }));
  });

  // Any other private message from someone who isn't an admin is ignored,
  // and logged without its content.
  bot.on('message', ctx => {
    if (!ctx.chat || ctx.chat.type !== 'private' || !ctx.from || admins.has(ctx.from.id)) return;
    logger.warn(`Ignored a private message from user ${ctx.from.id} (not an admin)`);
  });

  bot.catch((err, ctx) => {
    logger.error(`Error while handling ${ctx ? ctx.updateType : 'an update'}: ${err.message}`);
  });

  return bot;
}

/**
 * Shows /stats, /update and /logs in the command menu of each admin's private
 * chat only, so nobody else sees them. Does nothing when no admin is set.
 * Failures are logged, never thrown.
 */
async function registerAdminCommands(telegram, adminIds, logger) {
  for (const chatId of adminIds) {
    try {
      await telegram.setMyCommands(ADMIN_COMMANDS, { scope: { type: 'chat', chat_id: chatId } });
    } catch (err) {
      logger.warn(`Could not add the admin command menu for user ${chatId}: ${err.message}`);
    }
  }
}

module.exports = { createBot, registerAdminCommands, HELP_MESSAGE, ADMIN_WORDS, ADMIN_COMMANDS };
