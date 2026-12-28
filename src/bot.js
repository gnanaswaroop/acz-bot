'use strict';

const { Telegraf } = require('telegraf');
const { buildInlineResults } = require('./inline');
const { statsMessage, syncMessage, logsMessage } = require('./admin');

const HELP_MESSAGE = 'Bot programmed to be inline. Please start a message with @aczbot';
const ADMIN_WORDS = /^\/?(stats|update|logs)(@\w+)?$/i;
const MAX_LOGGED_QUERY = 100;

/** "First Last (@username, id 123)" for log lines. */
function describeUser(from) {
  if (!from) return 'unknown user';
  const name = [from.first_name, from.last_name].filter(Boolean).join(' ') || 'no name';
  const handle = from.username ? `@${from.username}, ` : '';
  return `${name} (${handle}id ${from.id})`;
}

/** Search text on one line, quoted and shortened for log lines. */
function quoteQuery(query) {
  const oneLine = String(query || '').replace(/\s+/g, ' ').trim();
  const short = oneLine.length > MAX_LOGGED_QUERY ? `${oneLine.slice(0, MAX_LOGGED_QUERY)}...` : oneLine;
  return `"${short}"`;
}

const ADMIN_COMMANDS = [
  { command: 'stats', description: 'How many people use the bot' },
  { command: 'update', description: 'Reload the contacts sheet now' },
  { command: 'logs', description: 'Recent errors and log lines' },
];

/**
 * Builds the Telegram bot. It answers inline queries from the contact store
 * and replies to /start and /help. Each search is logged with who made it,
 * what they typed and how many contacts matched, and each picked result with
 * who picked which contact (Telegram sends picks only when inline feedback
 * is turned on in @BotFather).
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
  inlineCacheSeconds = 300,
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

  // Telegram caches each answer for inlineCacheSeconds, so people typing the
  // same text again get results straight from Telegram without waiting for
  // this bot. The default matches the sheet's 5-minute reload.
  bot.on('inline_query', async ctx => {
    const started = Date.now();
    const { query } = ctx.inlineQuery;
    const matches = contacts.search(query);
    const results = buildInlineResults(matches);
    const built = Date.now();
    await ctx.answerInlineQuery(results, { cache_time: inlineCacheSeconds, is_personal: false });
    const done = Date.now();
    logger.info(
      `Search by ${describeUser(ctx.from)}: ${quoteQuery(query)}, ${matches.length} matches, sent ${results.length}`
      + ` in ${done - started} ms (Telegram ${done - built} ms)`,
    );
  });

  bot.on('chosen_inline_result', ctx => {
    const { result_id: resultId, query } = ctx.chosenInlineResult;
    const results = buildInlineResults(contacts.search(query));
    const picked = results.find(r => r.id === resultId);
    const what = picked ? `"${picked.title}"` : `result ${resultId} (no longer in the sheet)`;
    logger.info(`Picked by ${describeUser(ctx.from)}: ${what} from search ${quoteQuery(query)}`);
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

/**
 * Sends a private message to each admin. Telegram only allows this once the
 * admin has started a chat with the bot, so failures are logged, not thrown.
 * Resolves with how many messages were delivered.
 */
async function notifyAdmins(telegram, adminIds, text, logger) {
  let delivered = 0;
  for (const chatId of adminIds) {
    try {
      await telegram.sendMessage(chatId, text);
      delivered += 1;
    } catch (err) {
      logger.warn(`Could not message admin ${chatId}: ${err.message}`);
    }
  }
  return delivered;
}

module.exports = { createBot, registerAdminCommands, notifyAdmins, describeUser, quoteQuery, HELP_MESSAGE, ADMIN_WORDS, ADMIN_COMMANDS };
