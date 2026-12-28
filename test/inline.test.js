'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { buildInlineResults, formatDetails, titleFor, MAX_RESULTS, MAX_MESSAGE_LENGTH } = require('../src/inline');

test('formats every field on its own line', () => {
  assert.strictEqual(formatDetails({ Contact: 'Ravi', Phone: '111' }), 'Contact: Ravi\nPhone: 111');
});

test('caps the message at Telegram\'s limit', () => {
  assert.strictEqual(formatDetails({ Contact: 'x'.repeat(5000) }).length, MAX_MESSAGE_LENGTH);
});

test('title uses Contact, else the first value, else a placeholder', () => {
  assert.strictEqual(titleFor({ Contact: 'Ravi', Phone: '1' }), 'Ravi');
  assert.strictEqual(titleFor({ Name: 'Asha', Phone: '1' }), 'Asha');
  assert.strictEqual(titleFor({}), 'Contact');
});

test('gives duplicate names distinct short ids', () => {
  const longName = 'N'.repeat(200);
  const results = buildInlineResults([{ Contact: longName }, { Contact: longName }]);
  assert.deepStrictEqual(results.map(r => r.id), ['0', '1']);
  assert.ok(results.every(r => Buffer.byteLength(r.id) <= 64));
  assert.strictEqual(results[0].type, 'article');
  assert.strictEqual(results[0].title, longName);
});

test('returns at most 50 results', () => {
  const entries = Array.from({ length: 80 }, (_, i) => ({ Contact: `Name ${i}` }));
  assert.strictEqual(MAX_RESULTS, 50);
  assert.strictEqual(buildInlineResults(entries).length, 50);
  assert.strictEqual(buildInlineResults(entries.slice(0, 3)).length, 3);
});
