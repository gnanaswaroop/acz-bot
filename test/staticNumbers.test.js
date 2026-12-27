const test = require('node:test');
const assert = require('node:assert');
const https = require('https');
const { EventEmitter } = require('events');
const StaticNumbers = require('../StaticNumbers');
const { parseEntries, httpsGetJson } = StaticNumbers;

const quiet = { log() {}, error() {} };
const ROWS = [
  { Contact: 'Ravi Plumber', Phone: '111', Note: '' },
  { Contact: 'Ravi Plumber', Phone: '222' },
  { Contact: 'Asha Electrician', Phone: '333' },
  { Contact: '', Phone: '444' },
  { Contact: '(Gate [Security]', Phone: '555' },
];

function cache(options = {}) {
  return new StaticNumbers({ url: 'https://example.com', autoStart: false, logger: quiet, ...options });
}

test('parseEntries drops blank cells and rows with no name, keeps duplicate names', () => {
  const contacts = parseEntries(ROWS);
  assert.strictEqual(contacts.length, 4);
  assert.deepStrictEqual(contacts[0], { name: 'Ravi Plumber', entry: { Contact: 'Ravi Plumber', Phone: '111' } });
  assert.strictEqual(contacts.filter(c => c.name === 'Ravi Plumber').length, 2);
});

test('parseEntries rejects data that is not a list', () => {
  assert.throws(() => parseEntries({ error: 'nope' }), /not a list/);
});

test('search before the sheet loads returns nothing instead of throwing', () => {
  const c = cache();
  assert.deepStrictEqual(c.search('ravi'), []);
  assert.deepStrictEqual(c.search(''), []);
});

test('search is a case-insensitive plain-text match on the name', async () => {
  const c = cache({ fetchJson: async () => ROWS });
  await c.refresh();
  c.stop();
  assert.strictEqual(c.search('RAVI').length, 2);
  assert.strictEqual(c.search('  asha ').length, 1);
  assert.strictEqual(c.search('').length, 4);
  assert.strictEqual(c.search('[security]').length, 1, 'regex characters are matched literally');
  assert.strictEqual(c.search('(a+)+$').length, 0);
  assert.strictEqual(c.search('nobody').length, 0);
});

test('a failed refresh keeps the last list and still schedules the next one', async () => {
  let calls = 0;
  const c = cache({
    refreshMs: 60 * 60 * 1000,
    fetchJson: async () => {
      calls += 1;
      if (calls === 1) return ROWS;
      throw new Error('network down');
    },
  });
  await c.refresh();
  assert.strictEqual(c.search('').length, 4);
  c.timer = clearTimeout(c.timer);
  await c.refresh();
  assert.strictEqual(c.search('').length, 4, 'old list kept');
  assert.ok(c.timer, 'next refresh scheduled after the failure');
  c.stop();
});

test('an empty sheet keeps the previous list', async () => {
  let rows = ROWS;
  const c = cache({ fetchJson: async () => rows });
  await c.refresh();
  rows = [];
  await c.refresh();
  c.stop();
  assert.strictEqual(c.search('').length, 4);
});

test('refreshes again on the timer after a failure', async () => {
  let calls = 0;
  const c = cache({
    refreshMs: 10,
    fetchJson: async () => {
      calls += 1;
      if (calls < 3) throw new Error('flaky');
      return ROWS;
    },
  });
  await c.refresh();
  await new Promise(resolve => setTimeout(resolve, 100));
  c.stop();
  assert.ok(calls >= 3);
  assert.strictEqual(c.search('').length, 4);
});

test('stop prevents further refreshes', async () => {
  const c = cache({ fetchJson: async () => ROWS, refreshMs: 10 });
  c.stop();
  await c.refresh();
  assert.strictEqual(c.timer, null);
});

function fakeGet(statusCode, body) {
  return (url, onResponse) => {
    const req = new EventEmitter();
    req.setTimeout = () => {};
    req.destroy = err => req.emit('error', err);
    process.nextTick(() => {
      const res = new EventEmitter();
      res.statusCode = statusCode;
      res.setEncoding = () => {};
      res.resume = () => {};
      onResponse(res);
      res.emit('data', body);
      res.emit('end');
    });
    return req;
  };
}

test('httpsGetJson resolves parsed JSON and rejects bad status or bad JSON', async t => {
  const original = https.get;
  t.after(() => { https.get = original; });

  https.get = fakeGet(200, '[{"Contact":"A"}]');
  assert.deepStrictEqual(await httpsGetJson('https://example.com'), [{ Contact: 'A' }]);

  https.get = fakeGet(500, 'oops');
  await assert.rejects(httpsGetJson('https://example.com'), /Unexpected status 500/);

  https.get = fakeGet(200, '<html>');
  await assert.rejects(httpsGetJson('https://example.com'), /not valid JSON/);
});
