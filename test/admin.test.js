'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { statsMessage, syncMessage, logsMessage, formatDuration } = require('../src/admin');
const { createLogger } = require('../src/logger');
const { UsageTracker } = require('../src/usage');

const quietOut = { log() {}, warn() {}, error() {} };

test('formatDuration', () => {
  assert.strictEqual(formatDuration(5 * 60000), '5m');
  assert.strictEqual(formatDuration(125 * 60000), '2h 5m');
  assert.strictEqual(formatDuration((2 * 1440 + 3 * 60) * 60000), '2d 3h');
});

test('statsMessage shows version, uptime, contacts, people and searches', () => {
  const usage = new UsageTracker({ logger: createLogger({ out: quietOut }) });
  usage.record(1001);
  usage.record(2002);
  usage.record(2002, 'message');
  const logger = createLogger({ out: quietOut });
  logger.error('boom');
  const contacts = { contacts: new Array(117), loadedAt: new Date('2026-12-28T04:00:00Z') };
  const text = statsMessage({
    usage,
    contacts,
    logger,
    version: '1.2.0',
    startedAt: new Date(Date.now() - 90 * 60000),
    timeZone: 'Asia/Kolkata',
  });
  assert.match(text, /ACZ Bot 1\.2\.0, up 1h 30m/);
  assert.match(text, /Contacts: 117 \(sheet loaded 28 Dec, 09:30\)/);
  assert.match(text, /Today: 2 \/ 2/);
  assert.match(text, /All time: 2 \/ 2/);
  assert.match(text, /1 errors, 0 warnings/);
});

test('statsMessage says when the sheet has not loaded', () => {
  const text = statsMessage({
    usage: new UsageTracker({ logger: createLogger({ out: quietOut }) }),
    contacts: { contacts: [], loadedAt: null },
    logger: createLogger({ out: quietOut }),
    version: 'x',
    startedAt: new Date(),
    timeZone: 'UTC',
  });
  assert.match(text, /Contacts: 0 \(sheet loaded not yet\)/);
});

test('logsMessage puts warnings and errors first, then the latest lines', () => {
  const logger = createLogger({ out: quietOut, now: () => new Date('2026-12-28T04:00:00Z') });
  logger.info('started');
  logger.error('sheet failed');
  logger.info('loaded');
  const text = logsMessage({ logger, timeZone: 'UTC' });
  const [problems, latest] = text.split('\n\n');
  assert.match(problems, /28 Dec, 04:00 \[error\] sheet failed/);
  assert.doesNotMatch(problems, /started/);
  assert.match(latest, /\[info\] started[\s\S]*\[error\] sheet failed[\s\S]*\[info\] loaded/);
});

test('logsMessage stays within Telegram\'s message limit', () => {
  const logger = createLogger({ out: quietOut });
  for (let i = 0; i < 30; i += 1) logger.error('x'.repeat(500));
  assert.ok(logsMessage({ logger, timeZone: 'UTC' }).length <= 4096);
});

test('syncMessage shows the count and last updated time, or the error', () => {
  const contacts = { contacts: new Array(117), loadedAt: new Date('2026-12-28T04:27:00Z') };
  assert.strictEqual(
    syncMessage({ result: { ok: true, count: 117, error: null }, contacts, timeZone: 'Asia/Kolkata' }),
    'Sheet synced. 117 contacts, last updated 28 Dec, 09:57.',
  );
  assert.strictEqual(
    syncMessage({ result: { ok: false, count: 117, error: 'Timed out' }, contacts, timeZone: 'Asia/Kolkata' }),
    'Sheet sync failed: Timed out\nStill using 117 contacts from 28 Dec, 09:57.',
  );
  assert.strictEqual(
    syncMessage({ result: { ok: false, count: 0, error: 'down' }, contacts: { contacts: [], loadedAt: null }, timeZone: 'UTC' }),
    'Sheet sync failed: down\nNo contacts are loaded yet.',
  );
});
