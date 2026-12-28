'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { ContactStore } = require('../src/contacts');
const { recordingLogger } = require('./helpers');

const ROWS = [
  { Contact: 'Ravi Plumber', Phone: '111' },
  { Contact: 'Ravi Plumber', Phone: '222' },
  { Contact: 'Asha Electrician', Phone: '333' },
  { Contact: '(Gate [Security]', Phone: '555' },
];

function store(t, options = {}) {
  const logger = recordingLogger();
  const s = new ContactStore({ url: 'https://example.com', logger, refreshMs: 60 * 60 * 1000, ...options });
  t.after(() => s.stop());
  return { s, logger };
}

test('search before the sheet loads returns nothing instead of throwing', t => {
  const { s } = store(t);
  assert.strictEqual(s.isLoaded, false);
  assert.deepStrictEqual(s.search('ravi'), []);
  assert.deepStrictEqual(s.search(''), []);
});

test('search is a case-insensitive plain-text match on the name', async t => {
  const { s, logger } = store(t, { load: async () => ROWS });
  await s.start();
  assert.strictEqual(s.isLoaded, true);
  assert.deepStrictEqual(logger.lines.info, ['Loaded 4 contacts']);
  assert.strictEqual(s.search('RAVI').length, 2);
  assert.strictEqual(s.search('  asha ').length, 1);
  assert.strictEqual(s.search('').length, 4);
  assert.strictEqual(s.search(undefined).length, 4);
  assert.strictEqual(s.search('[security]').length, 1, 'regex characters match literally');
  assert.strictEqual(s.search('(a+)+$').length, 0);
  assert.strictEqual(s.search('nobody').length, 0);
});

test('a failed load keeps the last list, logs it and schedules the next load', async t => {
  let calls = 0;
  const { s, logger } = store(t, {
    load: async () => {
      calls += 1;
      if (calls === 1) return ROWS;
      throw new Error('network down');
    },
  });
  await s.start();
  await s.refresh();
  assert.strictEqual(s.search('').length, 4);
  assert.deepStrictEqual(logger.lines.error, ['Could not load the contacts sheet: network down']);
  assert.ok(s.timer, 'next load scheduled after the failure');
});

test('an empty sheet keeps the previous list with a warning', async t => {
  let rows = ROWS;
  const { s, logger } = store(t, { load: async () => rows });
  await s.start();
  rows = [];
  await s.refresh();
  assert.strictEqual(s.search('').length, 4);
  assert.strictEqual(logger.lines.warn.length, 1);
});

test('keeps reloading on the timer after failures', async t => {
  let calls = 0;
  const { s } = store(t, {
    refreshMs: 5,
    load: async () => {
      calls += 1;
      if (calls < 3) throw new Error('flaky');
      return ROWS;
    },
  });
  await s.start();
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.ok(calls >= 3);
  assert.strictEqual(s.search('').length, 4);
});

test('stop prevents further loads', async t => {
  let calls = 0;
  const { s } = store(t, { refreshMs: 5, load: async () => { calls += 1; return ROWS; } });
  await s.start();
  s.stop();
  const after = calls;
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.strictEqual(calls, after);
  assert.strictEqual(s.timer, null);
});

test('refresh reports how the load went', async t => {
  let fail = false;
  const { s } = store(t, {
    load: async () => {
      if (fail) throw new Error('down');
      return ROWS;
    },
  });
  assert.deepStrictEqual(await s.refresh(), { ok: true, count: 4, error: null });
  assert.strictEqual(s.lastError, null);
  fail = true;
  assert.deepStrictEqual(await s.refresh(), { ok: false, count: 4, error: 'down' });
  assert.strictEqual(s.lastError, 'down');
});

test('an empty sheet is reported as a failed refresh', async t => {
  const { s } = store(t, { load: async () => [] });
  const result = await s.refresh();
  assert.strictEqual(result.ok, false);
  assert.match(result.error, /No contacts found/);
});

test('refreshes asked for at the same time share one load', async t => {
  let loads = 0;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const { s } = store(t, {
    load: async () => {
      loads += 1;
      await gate;
      return ROWS;
    },
  });
  const first = s.refresh();
  const second = s.refresh();
  release();
  const [a, b] = await Promise.all([first, second]);
  assert.strictEqual(loads, 1);
  assert.deepStrictEqual(a, b);
  await s.refresh();
  assert.strictEqual(loads, 2, 'a later refresh loads again');
});

const fs = require('fs');
const os = require('os');
const path = require('path');

function snapshotPath(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acz-snap-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, 'data', 'contacts-snapshot.json');
}

const tick = () => new Promise(resolve => setImmediate(resolve));

test('calls onChange when a reload differs, and stays quiet otherwise', async t => {
  let rows = ROWS;
  const changes = [];
  const { s } = store(t, { load: async () => rows, onChange: diff => changes.push(diff) });
  await s.refresh();
  await tick();
  assert.deepStrictEqual(changes, [], 'first load has nothing to compare with');
  await s.refresh();
  await tick();
  assert.deepStrictEqual(changes, [], 'same data');
  rows = [...ROWS.slice(1), { Contact: 'New Person', Phone: '999' }];
  await s.refresh();
  await tick();
  assert.deepStrictEqual(changes, [{ added: ['New Person'], removed: ['Ravi Plumber'], changed: [] }]);
});

test('a failed reload does not count as a change', async t => {
  let fail = false;
  const changes = [];
  const { s } = store(t, {
    load: async () => {
      if (fail) throw new Error('down');
      return ROWS;
    },
    onChange: diff => changes.push(diff),
  });
  await s.refresh();
  fail = true;
  await s.refresh();
  await tick();
  assert.deepStrictEqual(changes, []);
});

test('the snapshot lets changes made while stopped be noticed after a restart', async t => {
  const snapshotFile = snapshotPath(t);
  const first = store(t, { load: async () => ROWS, snapshotFile }).s;
  await first.refresh();
  first.stop();
  assert.ok(fs.existsSync(snapshotFile));

  const changes = [];
  const updated = ROWS.map(r => (r.Contact === 'Asha Electrician' ? { ...r, Phone: '444' } : r));
  const second = store(t, { load: async () => updated, snapshotFile, onChange: diff => changes.push(diff) }).s;
  await second.refresh();
  await tick();
  assert.deepStrictEqual(changes, [{ added: [], removed: [], changed: ['Asha Electrician'] }]);

  const third = store(t, { load: async () => updated, snapshotFile, onChange: diff => changes.push(diff) }).s;
  await third.refresh();
  await tick();
  assert.strictEqual(changes.length, 1, 'no alert again after a restart with the same data');
});

test('a corrupt snapshot is logged and treated as no snapshot', async t => {
  const snapshotFile = snapshotPath(t);
  fs.mkdirSync(path.dirname(snapshotFile), { recursive: true });
  fs.writeFileSync(snapshotFile, '{oops');
  const changes = [];
  const { s, logger } = store(t, { load: async () => ROWS, snapshotFile, onChange: diff => changes.push(diff) });
  await s.refresh();
  await tick();
  assert.match(logger.lines.error[0], /Could not read the contacts snapshot/);
  assert.deepStrictEqual(changes, []);
});

test('an onChange failure is logged, not thrown', async t => {
  let rows = ROWS;
  const { s, logger } = store(t, {
    load: async () => rows,
    onChange: async () => {
      throw new Error('telegram down');
    },
  });
  await s.refresh();
  rows = ROWS.slice(1);
  await s.refresh();
  await tick();
  await tick();
  assert.ok(logger.lines.error.includes('Change alert failed: telegram down'));
});
