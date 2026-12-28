'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { createLogger } = require('../src/logger');

function silentOut() {
  const printed = [];
  return { printed, log: l => printed.push(l), warn: l => printed.push(l), error: l => printed.push(l) };
}

test('prints leveled lines and keeps them in memory', () => {
  const out = silentOut();
  const logger = createLogger({ out });
  logger.info('one');
  logger.warn('two');
  logger.error('three');
  assert.deepStrictEqual(out.printed, ['[info] one', '[warn] two', '[error] three']);
  assert.deepStrictEqual(logger.recent().map(e => e.message), ['one', 'two', 'three']);
  assert.deepStrictEqual(logger.recentProblems().map(e => e.level), ['warn', 'error']);
  assert.deepStrictEqual(logger.counts(), { info: 1, warn: 1, error: 1 });
});

test('keeps only the most recent lines', () => {
  const logger = createLogger({ out: silentOut(), keep: 3 });
  for (let i = 1; i <= 5; i += 1) logger.info(`line ${i}`);
  assert.deepStrictEqual(logger.recent().map(e => e.message), ['line 3', 'line 4', 'line 5']);
  assert.deepStrictEqual(logger.recent(2).map(e => e.message), ['line 4', 'line 5']);
  assert.strictEqual(logger.counts().info, 5, 'counts cover every line');
});
