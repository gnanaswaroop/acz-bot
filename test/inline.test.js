const test = require('node:test');
const assert = require('node:assert');
const { buildInlineResults, formatEntry, titleFor, MAX_RESULTS } = require('../inline');

test('formats every field on its own line', () => {
  assert.strictEqual(formatEntry({ Contact: 'Ravi', Phone: '111' }), 'Contact: Ravi\nPhone: 111');
});

test('caps the message at 4096 characters', () => {
  assert.strictEqual(formatEntry({ Contact: 'x'.repeat(5000) }).length, 4096);
});

test('title uses Contact, else the first value', () => {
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
  assert.strictEqual(buildInlineResults(entries).length, MAX_RESULTS);
  assert.strictEqual(MAX_RESULTS, 50);
  assert.strictEqual(buildInlineResults(entries.slice(0, 50)).length, 50);
});
