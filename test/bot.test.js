const test = require('node:test');
const assert = require('node:assert');
const { Telegram } = require('telegraf');
const StaticNumbers = require('../StaticNumbers');
const { createBot, HELP_MESSAGE } = require('../index');

const quiet = { log() {}, error() {} };

function setup(t, { failApi = false } = {}) {
  const calls = [];
  const original = Telegram.prototype.callApi;
  Telegram.prototype.callApi = async function (method, payload) {
    calls.push({ method, payload });
    if (failApi) throw new Error('api down');
    return true;
  };
  t.after(() => { Telegram.prototype.callApi = original; });

  const contacts = new StaticNumbers({ autoStart: false, logger: quiet });
  const errors = [];
  const bot = createBot({ botToken: '123:abc', contacts, logger: { log() {}, error: m => errors.push(m) } });
  bot.botInfo = { id: 1, is_bot: true, first_name: 'ACZ', username: 'aczbot' };
  return { bot, contacts, calls, errors };
}

let nextId = 1;
const from = { id: 42, is_bot: false, first_name: 'Tester' };
const inlineUpdate = query => ({ update_id: nextId++, inline_query: { id: `q${nextId}`, from, query, offset: '' } });

test('answers an inline query before the sheet loads with no results', async t => {
  const { bot, calls, errors } = setup(t);
  await bot.handleUpdate(inlineUpdate('ravi'));
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].method, 'answerInlineQuery');
  assert.deepStrictEqual(calls[0].payload.results, []);
  assert.deepStrictEqual(errors, []);
});

test('answers matching contacts with cache_time 0', async t => {
  const { bot, contacts, calls } = setup(t);
  contacts.contacts = StaticNumbers.parseEntries([
    { Contact: 'Ravi Plumber', Phone: '111' },
    { Contact: 'Asha Electrician', Phone: '333' },
  ]);
  await bot.handleUpdate(inlineUpdate('ravi'));
  const { payload } = calls[0];
  assert.strictEqual(payload.cache_time, 0);
  assert.strictEqual(payload.results.length, 1);
  assert.strictEqual(payload.results[0].title, 'Ravi Plumber');
  assert.strictEqual(payload.results[0].input_message_content.message_text, 'Contact: Ravi Plumber\nPhone: 111');
});

test('a regex-looking query does not break the answer', async t => {
  const { bot, contacts, calls, errors } = setup(t);
  contacts.contacts = StaticNumbers.parseEntries([{ Contact: 'Gate (Main)', Phone: '1' }]);
  await bot.handleUpdate(inlineUpdate('(main'));
  assert.strictEqual(calls[0].payload.results.length, 1);
  assert.deepStrictEqual(errors, []);
});

test('an API failure is logged instead of crashing', async t => {
  const { bot, errors } = setup(t, { failApi: true });
  await bot.handleUpdate(inlineUpdate(''));
  assert.strictEqual(errors.length, 1);
  assert.match(errors[0], /inline_query/);
});

test('/help replies with the help text', async t => {
  const { bot, calls } = setup(t);
  await bot.handleUpdate({
    update_id: nextId++,
    message: {
      message_id: 1, date: 0, from, chat: { id: 42, type: 'private' },
      text: '/help', entities: [{ type: 'bot_command', offset: 0, length: 5 }],
    },
  });
  const sent = calls.find(c => c.method === 'sendMessage');
  assert.ok(sent);
  assert.strictEqual(sent.payload.text, HELP_MESSAGE);
  assert.strictEqual(sent.payload.parse_mode, 'HTML');
});
