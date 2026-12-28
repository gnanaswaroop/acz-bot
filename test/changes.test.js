'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { diffContacts, hasChanges, changeMessage, MAX_NAMES } = require('../src/changes');

const c = (name, phone) => ({ name, details: { Contact: name, Phone: phone } });

test('no difference between identical lists', () => {
  const diff = diffContacts([c('A', '1'), c('B', '2')], [c('B', '2'), c('A', '1')]);
  assert.deepStrictEqual(diff, { added: [], removed: [], changed: [] });
  assert.strictEqual(hasChanges(diff), false);
});

test('finds added, removed and changed contacts', () => {
  const before = [c('A', '1'), c('B', '2'), c('C', '3')];
  const after = [c('A', '1'), c('B', '22'), c('D', '4')];
  const diff = diffContacts(before, after);
  assert.deepStrictEqual(diff, { added: ['D'], removed: ['C'], changed: ['B'] });
  assert.strictEqual(hasChanges(diff), true);
});

test('matches exact duplicate rows one for one', () => {
  assert.deepStrictEqual(diffContacts([c('A', '1')], [c('A', '1'), c('A', '1')]), { added: ['A'], removed: [], changed: [] });
  assert.deepStrictEqual(diffContacts([c('A', '1'), c('A', '1')], [c('A', '1')]), { added: [], removed: ['A'], changed: [] });
});

test('a new column value counts as a change', () => {
  const before = [{ name: 'A', details: { Contact: 'A' } }];
  const after = [{ name: 'A', details: { Contact: 'A', Email: 'a@example.com' } }];
  assert.deepStrictEqual(diffContacts(before, after).changed, ['A']);
});

test('changeMessage lists counts and names', () => {
  const text = changeMessage({ added: ['D'], removed: ['C'], changed: ['B'] }, 121);
  assert.strictEqual(text, [
    'Contacts sheet updated: 1 added, 1 removed, 1 changed. Now 121 contacts.',
    'Added: D',
    'Removed: C',
    'Changed: B',
  ].join('\n'));
});

test('changeMessage leaves out empty lists and shortens long ones', () => {
  const names = Array.from({ length: MAX_NAMES + 5 }, (_, i) => `N${i}`);
  const text = changeMessage({ added: names, removed: [], changed: [] }, 200);
  assert.doesNotMatch(text, /Removed|Changed:/);
  assert.match(text, /Added: N0, .*N9 and 5 more$/);
});

test('changeMessage stays within Telegram\'s message limit', () => {
  const names = Array.from({ length: 10 }, () => 'x'.repeat(1000));
  assert.ok(changeMessage({ added: names, removed: names, changed: names }, 1).length <= 4096);
});
