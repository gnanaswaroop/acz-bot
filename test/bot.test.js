'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { Telegram } = require('telegraf');
const { ContactStore } = require('../src/contacts');
const { UsageTracker } = require('../src/usage');
const { parseRows } = require('../src/sheet');
const { createLogger } = require('../src/logger');
const { createBot, registerAdminCommands, notifyAdmins, describeUser, quoteQuery, HELP_MESSAGE, ADMIN_COMMANDS } = require('../src/bot');

const ADMIN = 1001;
const STRANGER = 2002;
const quietOut = { log() {}, warn() {}, error() {} };

function stubApi(t, { failApi = false } = {}) {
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
  return calls;
}

function setup(t, { failApi = false, adminIds = [ADMIN] } = {}) {
  const calls = stubApi(t, { failApi });
  const logger = createLogger({ out: quietOut });
  const contacts = new ContactStore({ logger });
  const usage = new UsageTracker({ logger });
  const bot = createBot({ token: '123:abc', contacts, logger, usage, adminIds, version: '9.9.9', timeZone: 'UTC' });
  bot.botInfo = { id: 1, is_bot: true, first_name: 'ACZ', username: 'aczbot' };
  const lines = level => logger.recent().filter(e => e.level === level).map(e => e.message);
  return { bot, contacts, usage, calls, logger, lines };
}

let nextId = 1;
const user = id => ({ id, is_bot: false, first_name: 'Tester', username: `tester${id}` });
const inlineUpdate = (query, from = STRANGER) => {
  nextId += 1;
  return { update_id: nextId, inline_query: { id: `q${nextId}`, from: user(from), query, offset: '' } };
};
const textUpdate = (text, { from = ADMIN, chatType = 'private' } = {}) => {
  nextId += 1;
  const isCommand = text.startsWith('/');
  return {
    update_id: nextId,
    message: {
      message_id: nextId,
      date: 0,
      from: user(from),
      chat: chatType === 'private' ? { id: from, type: 'private' } : { id: -500, type: chatType, title: 'g' },
      text,
      ...(isCommand ? { entities: [{ type: 'bot_command', offset: 0, length: text.split(' ')[0].length }] } : {}),
    },
  };
};
const sent = calls => calls.filter(c => c.method === 'sendMessage');

test('answers an inline query before the sheet loads with no results', async t => {
  const { bot, calls, lines } = setup(t);
  await bot.handleUpdate(inlineUpdate('ravi'));
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].method, 'answerInlineQuery');
  assert.deepStrictEqual(calls[0].payload.results, []);
  assert.deepStrictEqual(lines('error'), []);
});

test('answers matching contacts with the cache time and logs who searched for what', async t => {
  const { bot, contacts, calls, lines } = setup(t);
  contacts.contacts = parseRows([
    { Contact: 'Ravi Plumber', Phone: '111' },
    { Contact: 'Asha Electrician', Phone: '333' },
  ]);
  await bot.handleUpdate(inlineUpdate('ravi'));
  const { payload } = calls[0];
  assert.strictEqual(payload.cache_time, 300);
  assert.strictEqual(payload.is_personal, false);
  assert.strictEqual(payload.results.length, 1);
  assert.strictEqual(payload.results[0].title, 'Ravi Plumber');
  assert.strictEqual(lines('info').length, 1);
  assert.match(lines('info')[0], new RegExp(
    `^Search by Tester \\(@tester${STRANGER}, id ${STRANGER}\\): "ravi", 1 matches, sent 1 in \\d+ ms \\(Telegram \\d+ ms\\)$`,
  ));
});

test('the inline cache time can be changed', async t => {
  const calls = stubApi(t);
  const logger = createLogger({ out: quietOut });
  const bot = createBot({ token: '123:abc', contacts: new ContactStore({ logger }), logger, inlineCacheSeconds: 0 });
  bot.botInfo = { id: 1, is_bot: true, first_name: 'ACZ', username: 'aczbot' };
  await bot.handleUpdate(inlineUpdate('x'));
  assert.strictEqual(calls[0].payload.cache_time, 0);
});

test('logs which contact a user picked', async t => {
  const { bot, contacts, lines } = setup(t);
  contacts.contacts = parseRows([
    { Contact: 'Ravi Plumber', Phone: '111' },
    { Contact: 'Ravi Painter', Phone: '222' },
  ]);
  nextId += 1;
  await bot.handleUpdate({
    update_id: nextId,
    chosen_inline_result: { result_id: '1', from: user(STRANGER), query: 'ravi' },
  });
  assert.deepStrictEqual(lines('info'), [
    `Picked by Tester (@tester${STRANGER}, id ${STRANGER}): "Ravi Painter" from search "ravi"`,
  ]);
});

test('a pick that no longer matches the sheet is still logged', async t => {
  const { bot, lines } = setup(t);
  nextId += 1;
  await bot.handleUpdate({
    update_id: nextId,
    chosen_inline_result: { result_id: '7', from: user(STRANGER), query: 'gone' },
  });
  assert.match(lines('info')[0], /result 7 \(no longer in the sheet\) from search "gone"/);
});

test('describeUser and quoteQuery format log details', () => {
  assert.strictEqual(describeUser({ id: 5, first_name: 'Asha', last_name: 'K', username: 'asha' }), 'Asha K (@asha, id 5)');
  assert.strictEqual(describeUser({ id: 6, first_name: 'Ravi' }), 'Ravi (id 6)');
  assert.strictEqual(describeUser(undefined), 'unknown user');
  assert.strictEqual(quoteQuery('  two\nlines  '), '"two lines"');
  assert.strictEqual(quoteQuery('x'.repeat(150)), `"${'x'.repeat(100)}..."`);
  assert.strictEqual(quoteQuery(''), '""');
});

test('admin commands are never offered as inline results', async t => {
  const { bot, contacts, calls } = setup(t);
  contacts.contacts = parseRows([{ Contact: 'Ravi', Phone: '1' }]);
  await bot.handleUpdate(inlineUpdate('stats', ADMIN));
  await bot.handleUpdate(inlineUpdate('logs', ADMIN));
  assert.ok(calls.every(c => c.method === 'answerInlineQuery'));
  assert.ok(calls.every(c => c.payload.results.length === 0));
});

test('sends at most 50 results and logs how many matched', async t => {
  const { bot, contacts, calls, lines } = setup(t);
  contacts.contacts = parseRows(Array.from({ length: 60 }, (_, i) => ({ Contact: `Name ${i}` })));
  await bot.handleUpdate(inlineUpdate(''));
  assert.strictEqual(calls[0].payload.results.length, 50);
  assert.match(lines('info')[0], /: "", 60 matches, sent 50 in \d+ ms/);
});

test('an API failure is logged instead of crashing', async t => {
  const { bot, lines } = setup(t, { failApi: true });
  await bot.handleUpdate(inlineUpdate(''));
  assert.strictEqual(lines('error').length, 1);
  assert.match(lines('error')[0], /inline_query/);
});

for (const command of ['/start', '/help']) {
  test(`${command} replies with the help text`, async t => {
    const { bot, calls } = setup(t);
    await bot.handleUpdate(textUpdate(command, { from: STRANGER }));
    assert.strictEqual(sent(calls)[0].payload.text, HELP_MESSAGE);
    assert.strictEqual(sent(calls)[0].payload.parse_mode, 'HTML');
  });
}

test('counts people and searches, but not as searches for commands', async t => {
  const { bot, usage } = setup(t);
  await bot.handleUpdate(inlineUpdate('a', STRANGER));
  await bot.handleUpdate(inlineUpdate('b', STRANGER));
  await bot.handleUpdate(textUpdate('/start', { from: 3003 }));
  assert.deepStrictEqual(usage.summary().allTime, { users: 2, queries: 2 });
});

for (const word of ['stats', '/stats', 'Stats', '/stats@aczbot']) {
  test(`admin "${word}" in a private chat gets the stats`, async t => {
    const { bot, calls } = setup(t);
    await bot.handleUpdate(inlineUpdate('x', STRANGER));
    await bot.handleUpdate(textUpdate(word));
    const reply = sent(calls)[0];
    assert.strictEqual(reply.payload.chat_id, ADMIN);
    assert.match(reply.payload.text, /ACZ Bot 9\.9\.9/);
    assert.match(reply.payload.text, /Today: 2 \/ 1/);
  });
}

for (const word of ['update', '/update', 'UPDATE']) {
  test(`admin "${word}" reloads the sheet and replies once it has finished`, async t => {
    const { bot, contacts, calls, lines } = setup(t);
    let loads = 0;
    contacts.load = async () => {
      loads += 1;
      return [{ Contact: 'Ravi', Phone: '1' }, { Contact: 'Asha', Phone: '2' }];
    };
    await bot.handleUpdate(textUpdate(word));
    contacts.stop();
    assert.strictEqual(loads, 1);
    const replies = sent(calls);
    assert.strictEqual(replies.length, 1);
    assert.match(replies[0].payload.text, /^Sheet synced\. 2 contacts, last updated \d{2} \w{3}, \d{2}:\d{2}\.$/);
    assert.ok(lines('info').includes('Sheet sync started by the admin'));
  });
}

test('admin update reports a failed sync and keeps the old contacts', async t => {
  const { bot, contacts, calls } = setup(t);
  contacts.load = async () => [{ Contact: 'Ravi', Phone: '1' }];
  await contacts.refresh();
  contacts.load = async () => {
    throw new Error('Unexpected status 500');
  };
  await bot.handleUpdate(textUpdate('/update'));
  contacts.stop();
  const text = sent(calls)[0].payload.text;
  assert.match(text, /^Sheet sync failed: Unexpected status 500\nStill using 1 contacts from /);
  assert.strictEqual(contacts.search('').length, 1);
});

test('a stranger sending update does not trigger a sync', async t => {
  const { bot, contacts, calls } = setup(t);
  let loads = 0;
  contacts.load = async () => {
    loads += 1;
    return [];
  };
  await bot.handleUpdate(textUpdate('/update', { from: STRANGER }));
  assert.strictEqual(loads, 0);
  assert.deepStrictEqual(sent(calls), []);
});

for (const word of ['logs', '/logs']) {
  test(`admin "${word}" in a private chat gets recent problems and lines`, async t => {
    const { bot, calls, logger } = setup(t);
    logger.error('sheet failed');
    await bot.handleUpdate(textUpdate(word));
    const text = sent(calls)[0].payload.text;
    assert.match(text, /Errors and warnings/);
    assert.match(text, /\[error\] sheet failed/);
  });
}

test('a stranger gets no reply to admin commands, and the attempt is logged', async t => {
  const { bot, calls, lines } = setup(t);
  await bot.handleUpdate(textUpdate('/stats', { from: STRANGER }));
  await bot.handleUpdate(textUpdate('logs', { from: STRANGER }));
  assert.deepStrictEqual(sent(calls), []);
  assert.deepStrictEqual(lines('warn'), [
    `Refused admin command "stats" from user ${STRANGER} in a private chat (not an admin in a private chat)`,
    `Refused admin command "logs" from user ${STRANGER} in a private chat (not an admin in a private chat)`,
  ]);
});

test('the admin gets no reply in a group, and the attempt is logged', async t => {
  const { bot, calls, lines } = setup(t);
  await bot.handleUpdate(textUpdate('/stats', { from: ADMIN, chatType: 'group' }));
  assert.deepStrictEqual(sent(calls), []);
  assert.match(lines('warn')[0], new RegExp(`user ${ADMIN} in a group chat`));
});

test('with no admin set, nobody gets a reply to admin commands', async t => {
  const { bot, calls, lines } = setup(t, { adminIds: [] });
  await bot.handleUpdate(textUpdate('/stats', { from: ADMIN }));
  assert.deepStrictEqual(sent(calls), []);
  assert.match(lines('warn')[0], /no admin is set/);
});

test('other private messages from strangers are ignored and logged without their text', async t => {
  const { bot, calls, lines, logger } = setup(t);
  await bot.handleUpdate(textUpdate('hello there secret words', { from: STRANGER }));
  assert.deepStrictEqual(sent(calls), []);
  assert.deepStrictEqual(lines('warn'), [`Ignored a private message from user ${STRANGER} (not an admin)`]);
  assert.doesNotMatch(logger.recent().map(e => e.message).join('\n'), /secret/);
});

test('registerAdminCommands adds the menu only to each admin\'s private chat', async t => {
  const calls = stubApi(t);
  const logger = createLogger({ out: quietOut });
  const telegram = new Telegram('123:abc');
  await registerAdminCommands(telegram, [ADMIN], logger);
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].method, 'setMyCommands');
  assert.deepStrictEqual(calls[0].payload.scope, { type: 'chat', chat_id: ADMIN });
  assert.deepStrictEqual(calls[0].payload.commands.map(c => c.command), ADMIN_COMMANDS.map(c => c.command));
});

test('registerAdminCommands does nothing with no admin and logs failures', async t => {
  const calls = stubApi(t, { failApi: true });
  const logger = createLogger({ out: quietOut });
  const telegram = new Telegram('123:abc');
  await registerAdminCommands(telegram, [], logger);
  assert.strictEqual(calls.length, 0);
  await registerAdminCommands(telegram, [ADMIN], logger);
  assert.match(logger.recentProblems()[0].message, /Could not add the admin command menu/);
});

test('notifyAdmins messages every admin and logs the ones it cannot reach', async t => {
  const calls = [];
  const original = Telegram.prototype.callApi;
  Telegram.prototype.callApi = async function callApi(method, payload) {
    calls.push({ method, payload });
    if (payload.chat_id === STRANGER) throw new Error('403: Forbidden: bot can\'t initiate conversation with a user');
    return true;
  };
  t.after(() => {
    Telegram.prototype.callApi = original;
  });
  const logger = createLogger({ out: quietOut });
  const delivered = await notifyAdmins(new Telegram('123:abc'), [ADMIN, STRANGER], 'Sheet changed', logger);
  assert.strictEqual(delivered, 1);
  assert.deepStrictEqual(calls.map(c => [c.method, c.payload.chat_id, c.payload.text]), [
    ['sendMessage', ADMIN, 'Sheet changed'],
    ['sendMessage', STRANGER, 'Sheet changed'],
  ]);
  assert.match(logger.recentProblems()[0].message, new RegExp(`Could not message admin ${STRANGER}: 403`));
});

test('admin commands work for each of several admins', async t => {
  const { bot, calls } = setup(t, { adminIds: [ADMIN, 3003] });
  await bot.handleUpdate(textUpdate('/stats', { from: ADMIN }));
  await bot.handleUpdate(textUpdate('/stats', { from: 3003 }));
  assert.deepStrictEqual(sent(calls).map(c => c.payload.chat_id), [ADMIN, 3003]);
});
