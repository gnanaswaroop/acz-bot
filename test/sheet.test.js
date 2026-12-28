'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('events');
const { fetchText, fetchSheetRows, parseSheetResponse, tableToRows, cellText, parseRows } = require('../src/sheet');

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

const GVIZ = `/*O_o*/
google.visualization.Query.setResponse({"version":"0.6","reqId":"0","status":"ok","sig":"1","table":{"cols":[{"id":"A","label":"Contact","type":"string"},{"id":"B","label":"Phone","type":"number","pattern":"General"},{"id":"C","label":"Note","type":"string"}],"rows":[{"c":[{"v":"Ravi Plumber"},{"v":9.876543210E9,"f":"9876543210"},null]},{"c":[{"v":"Asha Electrician"},{"v":1234.0,"f":"1234"},{"v":"Evenings only"}]},{"c":[null,{"v":1.0,"f":"1"},null]}],"parsedNumHeaders":1}});`;

test('parseSheetResponse reads Google Sheets gviz responses', () => {
  assert.deepStrictEqual(parseSheetResponse(GVIZ), [
    { Contact: 'Ravi Plumber', Phone: '9876543210', Note: '' },
    { Contact: 'Asha Electrician', Phone: '1234', Note: 'Evenings only' },
    { Contact: '', Phone: '1', Note: '' },
  ]);
  const contacts = parseRows(parseSheetResponse(GVIZ));
  assert.deepStrictEqual(contacts.map(c => c.name), ['Ravi Plumber', 'Asha Electrician']);
  assert.deepStrictEqual(contacts[0].details, { Contact: 'Ravi Plumber', Phone: '9876543210' });
});

test('parseSheetResponse reads a plain JSON list (OpenSheet)', () => {
  assert.deepStrictEqual(parseSheetResponse('[{"Contact":"A","Phone":"1"}]'), [{ Contact: 'A', Phone: '1' }]);
});

test('parseSheetResponse reports Google errors and bad data', () => {
  const error = 'google.visualization.Query.setResponse({"status":"error","errors":[{"reason":"invalid_query","detailed_message":"Invalid sheet name"}]});';
  assert.throws(() => parseSheetResponse(error), /Google Sheets returned an error: Invalid sheet name/);
  assert.throws(() => parseSheetResponse('<html>sign in</html>'), /not valid JSON/);
  assert.throws(() => parseSheetResponse('{"hello":1}'), /neither a list of rows nor a Google Sheets table/);
});

test('tableToRows uses the first row as headers when the sheet has no labels', () => {
  const rows = tableToRows({
    cols: [{ id: 'A', label: '' }, { id: 'B', label: '' }],
    rows: [{ c: [{ v: 'Contact' }, { v: 'Phone' }] }, { c: [{ v: 'Ravi' }, { v: 5, f: '5' }] }],
  });
  assert.deepStrictEqual(rows, [{ Contact: 'Ravi', Phone: '5' }]);
});

test('cellText prefers the formatted value', () => {
  assert.strictEqual(cellText({ v: 9.87e9, f: '9876543210' }), '9876543210');
  assert.strictEqual(cellText({ v: 'x' }), 'x');
  assert.strictEqual(cellText({ v: null }), '');
  assert.strictEqual(cellText(null), '');
});

function fakeGet(routes) {
  return (url, onResponse) => {
    const route = routes[url] || {};
    const req = new EventEmitter();
    req.setTimeout = (ms, onTimeout) => {
      if (route.hang) process.nextTick(onTimeout);
    };
    req.destroy = err => req.emit('error', err);
    process.nextTick(() => {
      if (route.fail) return req.emit('error', new Error(route.fail));
      if (route.hang) return undefined;
      const res = new EventEmitter();
      res.statusCode = route.statusCode || 200;
      res.headers = route.location ? { location: route.location } : {};
      res.setEncoding = () => {};
      res.resume = () => {};
      onResponse(res);
      res.emit('data', route.body || '');
      res.emit('end');
      return undefined;
    });
    return req;
  };
}

test('fetchText resolves the body and follows redirects', async () => {
  const get = fakeGet({
    'https://a.example/start': { statusCode: 302, location: '/next' },
    'https://a.example/next': { body: 'hello' },
  });
  assert.strictEqual(await fetchText('https://a.example/start', { get }), 'hello');
});

test('fetchText rejects a bad status, endless redirects, a network error and a timeout', async () => {
  const loop = fakeGet({ 'https://a.example/x': { statusCode: 301, location: 'https://a.example/x' } });
  await assert.rejects(fetchText('u', { get: fakeGet({ u: { statusCode: 500 } }) }), /Unexpected status 500/);
  await assert.rejects(fetchText('https://a.example/x', { get: loop }), /Too many redirects/);
  await assert.rejects(fetchText('u', { get: fakeGet({ u: { fail: 'ENOTFOUND' } }) }), /ENOTFOUND/);
  await assert.rejects(fetchText('u', { get: fakeGet({ u: { hang: true } }), timeoutMs: 5 }), /Timed out after 5 ms/);
});

test('fetchSheetRows fetches and parses in one step', async () => {
  const rows = await fetchSheetRows('https://s.example/gviz', { get: fakeGet({ 'https://s.example/gviz': { body: GVIZ } }) });
  assert.strictEqual(rows.length, 3);
});
