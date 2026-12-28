'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { UsageTracker, dayKey, KEEP_DAYS } = require('../src/usage');
const { recordingLogger } = require('./helpers');

const DAY = 24 * 60 * 60 * 1000;

function tmpFile(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acz-usage-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, 'data', 'usage.json');
}

function clock(start = '2026-12-28T06:00:00Z') {
  let now = new Date(start).getTime();
  return { now: () => new Date(now), advance: ms => { now += ms; } };
}

test('dayKey uses the configured time zone', () => {
  const late = new Date('2026-12-27T20:00:00Z');
  assert.strictEqual(dayKey(late, 'UTC'), '2026-12-27');
  assert.strictEqual(dayKey(late, 'Asia/Kolkata'), '2026-12-28');
});

test('counts distinct people and searches by window', t => {
  const c = clock();
  const u = new UsageTracker({ now: c.now, logger: recordingLogger() });
  t.after(() => u.stop());
  u.record(1001);
  u.record(1001);
  u.record(2002, 'message');
  c.advance(3 * DAY);
  u.record(3003);
  c.advance(10 * DAY);
  u.record(1001);

  const s = u.summary();
  assert.deepStrictEqual(s.today, { users: 1, queries: 1 });
  assert.deepStrictEqual(s.last7, { users: 1, queries: 1 });
  assert.deepStrictEqual(s.last30, { users: 3, queries: 4 });
  assert.deepStrictEqual(s.allTime, { users: 3, queries: 4 });
});

test('ignores updates without a user', t => {
  const u = new UsageTracker({ logger: recordingLogger() });
  t.after(() => u.stop());
  u.record(undefined);
  u.record(null);
  assert.deepStrictEqual(u.summary().allTime, { users: 0, queries: 0 });
});

test('stores only salted hashes, never raw user IDs', t => {
  const file = tmpFile(t);
  const u = new UsageTracker({ file, logger: recordingLogger() });
  u.record(123456789);
  u.stop();
  const saved = fs.readFileSync(file, 'utf8');
  assert.doesNotMatch(saved, /123456789/);
  const other = new UsageTracker({ logger: recordingLogger() });
  assert.notStrictEqual(other.hash(123456789), u.hash(123456789), 'salt differs per data file');
});

test('saves counts and reloads them after a restart', t => {
  const file = tmpFile(t);
  const c = clock();
  const first = new UsageTracker({ file, now: c.now, logger: recordingLogger() });
  first.record(1001);
  first.record(2002);
  first.stop();

  const second = new UsageTracker({ file, now: c.now, logger: recordingLogger() });
  t.after(() => second.stop());
  second.record(1001);
  assert.deepStrictEqual(second.summary().allTime, { users: 2, queries: 3 });
  assert.deepStrictEqual(second.summary().today, { users: 2, queries: 3 });
});

test('a corrupt usage file starts fresh with an error logged', t => {
  const file = tmpFile(t);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, 'not json');
  const logger = recordingLogger();
  const u = new UsageTracker({ file, logger });
  t.after(() => u.stop());
  assert.strictEqual(u.summary().allTime.users, 0);
  assert.match(logger.lines.error[0], /Could not read usage file/);
});

test('a save failure is logged, not thrown', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acz-usage-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const blocker = path.join(dir, 'blocker');
  fs.writeFileSync(blocker, 'a file where a folder should be');
  const logger = recordingLogger();
  const u = new UsageTracker({ file: path.join(blocker, 'usage.json'), logger });
  u.record(1001);
  assert.doesNotThrow(() => u.stop());
  assert.match(logger.lines.error[0], /Could not save usage counts/);
});

test(`keeps per-day counts for ${KEEP_DAYS} days only`, t => {
  const c = clock();
  const u = new UsageTracker({ now: c.now, logger: recordingLogger() });
  t.after(() => u.stop());
  for (let i = 0; i < KEEP_DAYS + 10; i += 1) {
    u.record(1001);
    c.advance(DAY);
  }
  assert.strictEqual(Object.keys(u.data.days).length, KEEP_DAYS);
  assert.strictEqual(u.summary().allTime.queries, KEEP_DAYS + 10);
});
