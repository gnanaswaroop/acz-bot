'use strict';

/** Small leveled logger. Docker adds timestamps, so lines stay plain. */
function createLogger(out = console) {
  return {
    info: message => out.log(`[info] ${message}`),
    warn: message => out.warn(`[warn] ${message}`),
    error: message => out.error(`[error] ${message}`),
  };
}

module.exports = { createLogger };
