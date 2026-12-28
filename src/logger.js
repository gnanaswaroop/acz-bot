'use strict';

const DEFAULT_KEEP = 200;

/**
 * Small leveled logger. Docker adds timestamps to its own log, so printed
 * lines stay plain. It also keeps the most recent lines in memory, with their
 * time, so the bot can show them to its admin.
 */
function createLogger({ out = console, keep = DEFAULT_KEEP, now = () => new Date() } = {}) {
  const recent = [];
  const counts = { info: 0, warn: 0, error: 0 };

  function write(level, message, print) {
    counts[level] += 1;
    recent.push({ level, message: String(message), at: now() });
    if (recent.length > keep) recent.shift();
    print(`[${level}] ${message}`);
  }

  return {
    info: message => write('info', message, line => out.log(line)),
    warn: message => write('warn', message, line => out.warn(line)),
    error: message => write('error', message, line => out.error(line)),
    /** The last n lines, oldest first. */
    recent: (n = keep) => recent.slice(-n),
    /** The last n warnings and errors, oldest first. */
    recentProblems: (n = keep) => recent.filter(e => e.level !== 'info').slice(-n),
    counts: () => ({ ...counts }),
  };
}

module.exports = { createLogger, DEFAULT_KEEP };
