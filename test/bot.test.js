'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { Telegram } = require('telegraf');
const { ContactStore } = require('../src/contacts');
const { parseRows } = require('../src/sheet');
const { createBot, HELP_MESSAGE } = require('../src/bot');
const { recordingLogger } = require('./helpers');

function setup(t, { failApi = false } = {}) {
  const calls = [];
  const original = Telegram.prototype.callApi;
  Telegram.prototype.callApi = async function callApi(method, payload) {
    calls.push({ method, payload });
    if (failApi) throw new Error('api down');
    return true;
  };
  t.after(() => {
    Telegram.prototype.callApi = original;
  });

  const logger = recordingLogger();
  const contacts = new ContactStore({ logger });
  const bot = createBot({ token: '123:abc', contacts, logger });
  bot.botInfo = { id: 1, is_bot: true, first_name: 'ACZ', username: 'aczbot' };
  return { bot, contacts, calls, logger };
}

let nextId = 1;
const from = { id: 42, is_bot: false, first_name: 'Tester' };
const inlineUpdate = query => {
  nextId += 1;
  return { update_id: nextId, inline_query: { id: `q${nextId}`, from, query, offset: '' } };
};
const commandUpdate = command => {
  nextId += 1;
  return {
    update_id: nextId,
    message: {
      message_id: nextId,
      date: 0,
      from,
      chat: { id: 42, type: 'private' },
      text: command,
      entities: [{ type: 'bot_command', offset: 0, length: command.length }],
    },
  };
};

test('answers an inline query before the sheet loads with no results', async t => {
  const { bot, calls, logger } = setup(t);
  await bot.handleUpdate(inlineUpdate('ravi'));
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].method, 'answerInlineQuery');
  assert.deepStrictEqual(calls[0].payload.results, []);
  assert.deepStrictEqual(logger.lines.error, []);
});

test('answers matching contacts with cache_time 0 and never logs the search text', async t => {
  const { bot, contacts, calls, logger } = setup(t);
  contacts.contacts = parseRows([
    { Contact: 'Ravi Plumber', Phone: '111' },
    { Contact: 'Asha Electrician', Phone: '333' },
  ]);
  await bot.handleUpdate(inlineUpdate('ravi'));
  const { payload } = calls[0];
  assert.strictEqual(payload.cache_time, 0);
  assert.strictEqual(payload.results.length, 1);
  assert.strictEqual(payload.results[0].title, 'Ravi Plumber');
  assert.strictEqual(payload.results[0].input_message_content.message_text, 'Contact: Ravi Plumber\nPhone: 111');
  const allLines = [...logger.lines.info, ...logger.lines.warn, ...logger.lines.error].join('\n');
  assert.doesNotMatch(allLines, /ravi/i);
});

test('logs when there are more than 50 matches and sends 50', async t => {
  const { bot, contacts, calls, logger } = setup(t);
  contacts.contacts = parseRows(Array.from({ length: 60 }, (_, i) => ({ Contact: `Name ${i}` })));
  await bot.handleUpdate(inlineUpdate(''));
  assert.strictEqual(calls[0].payload.results.length, 50);
  assert.deepStrictEqual(logger.lines.info, ['60 matches, sending the first 50']);
});

test('a regex-looking query does not break the answer', async t => {
  const { bot, contacts, calls, logger } = setup(t);
  contacts.contacts = parseRows([{ Contact: 'Gate (Main)', Phone: '1' }]);
  await bot.handleUpdate(inlineUpdate('(main'));
  assert.strictEqual(calls[0].payload.results.length, 1);
  assert.deepStrictEqual(logger.lines.error, []);
});

test('an API failure is logged instead of crashing', async t => {
  const { bot, logger } = setup(t, { failApi: true });
  await bot.handleUpdate(inlineUpdate(''));
  assert.strictEqual(logger.lines.error.length, 1);
  assert.match(logger.lines.error[0], /inline_query/);
});

for (const command of ['/start', '/help']) {
  test(`${command} replies with the help text`, async t => {
    const { bot, calls } = setup(t);
    await bot.handleUpdate(commandUpdate(command));
    const sent = calls.find(c => c.method === 'sendMessage');
    assert.ok(sent);
    assert.strictEqual(sent.payload.text, HELP_MESSAGE);
    assert.strictEqual(sent.payload.parse_mode, 'HTML');
  });
}
