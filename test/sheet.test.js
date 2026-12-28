'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('events');
const { fetchJson, parseRows } = require('../src/sheet');

test('parseRows drops blank cells and rows with no name, keeps duplicate names', () => {
  const contacts = parseRows([
    { Contact: 'Ravi Plumber', Phone: '111', Note: '' },
    { Contact: 'Ravi Plumber', Phone: '222' },
    { Contact: '', Phone: '444' },
    { Contact: null, Phone: '555' },
    null,
    {},
  ]);
  assert.deepStrictEqual(contacts, [
    { name: 'Ravi Plumber', details: { Contact: 'Ravi Plumber', Phone: '111' } },
    { name: 'Ravi Plumber', details: { Contact: 'Ravi Plumber', Phone: '222' } },
  ]);
});

test('parseRows uses the first column as the name, whatever its header', () => {
  assert.strictEqual(parseRows([{ Name: 'Asha', Phone: '1' }])[0].name, 'Asha');
  assert.strictEqual(parseRows([{ Id: 7 }])[0].name, '7');
});

test('parseRows rejects data that is not a list', () => {
  assert.throws(() => parseRows({ error: 'nope' }), /not a list/);
});

function fakeGet({ statusCode = 200, body = '', fail, hang } = {}) {
  return (url, onResponse) => {
    const req = new EventEmitter();
    req.setTimeout = (ms, onTimeout) => {
      if (hang) process.nextTick(onTimeout);
    };
    req.destroy = err => req.emit('error', err);
    process.nextTick(() => {
      if (fail) return req.emit('error', new Error(fail));
      if (hang) return undefined;
      const res = new EventEmitter();
      res.statusCode = statusCode;
      res.setEncoding = () => {};
      res.resume = () => {};
      onResponse(res);
      res.emit('data', body);
      res.emit('end');
      return undefined;
    });
    return req;
  };
}

test('fetchJson resolves the parsed body', async () => {
  const data = await fetchJson('https://example.com', { get: fakeGet({ body: '[{"Contact":"A"}]' }) });
  assert.deepStrictEqual(data, [{ Contact: 'A' }]);
});

test('fetchJson rejects a bad status, bad JSON, a network error and a timeout', async () => {
  await assert.rejects(fetchJson('u', { get: fakeGet({ statusCode: 500 }) }), /Unexpected status 500/);
  await assert.rejects(fetchJson('u', { get: fakeGet({ body: '<html>' }) }), /not valid JSON/);
  await assert.rejects(fetchJson('u', { get: fakeGet({ fail: 'ENOTFOUND' }) }), /ENOTFOUND/);
  await assert.rejects(fetchJson('u', { get: fakeGet({ hang: true }), timeoutMs: 5 }), /Timed out after 5 ms/);
});
