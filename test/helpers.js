'use strict';

/** Logger that records lines instead of printing them. */
function recordingLogger() {
  const lines = { info: [], warn: [], error: [] };
  return {
    lines,
    info: m => lines.info.push(m),
    warn: m => lines.warn.push(m),
    error: m => lines.error.push(m),
  };
}

module.exports = { recordingLogger };
