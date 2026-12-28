'use strict';

const MAX_MESSAGE_LENGTH = 4096;
const LOG_LINES = 15;
const PROBLEM_LINES = 10;

function formatDuration(ms) {
  const minutes = Math.floor(ms / 60000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

function formatTime(date, timeZone) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

function clip(text) {
  return text.length > MAX_MESSAGE_LENGTH ? `${text.slice(0, MAX_MESSAGE_LENGTH - 3)}...` : text;
}

/** The reply to "stats" or "update". */
function statsMessage({ usage, contacts, logger, version, startedAt, now = new Date(), timeZone }) {
  const s = usage.summary();
  const counts = logger.counts();
  const loaded = contacts.loadedAt ? formatTime(contacts.loadedAt, timeZone) : 'not yet';
  return clip([
    `ACZ Bot ${version}, up ${formatDuration(now - startedAt)}`,
    `Contacts: ${contacts.contacts.length} (sheet loaded ${loaded})`,
    '',
    'People / searches',
    `Today: ${s.today.users} / ${s.today.queries}`,
    `Last 7 days: ${s.last7.users} / ${s.last7.queries}`,
    `Last 30 days: ${s.last30.users} / ${s.last30.queries}`,
    `All time: ${s.allTime.users} / ${s.allTime.queries} (since ${formatTime(new Date(s.since), timeZone)})`,
    '',
    `Since start: ${counts.error} errors, ${counts.warn} warnings`,
  ].join('\n'));
}

/** The reply to "update", once the sheet sync it started has finished. */
function syncMessage({ result, contacts, timeZone }) {
  if (result.ok) {
    return `Sheet synced. ${result.count} contacts, last updated ${formatTime(contacts.loadedAt, timeZone)}.`;
  }
  const kept = contacts.loadedAt
    ? `Still using ${contacts.contacts.length} contacts from ${formatTime(contacts.loadedAt, timeZone)}.`
    : 'No contacts are loaded yet.';
  return clip(`Sheet sync failed: ${result.error}\n${kept}`);
}

/** The reply to "logs": recent warnings and errors first, then the latest lines. */
function logsMessage({ logger, timeZone }) {
  const line = e => `${formatTime(e.at, timeZone)} [${e.level}] ${e.message}`;
  const problems = logger.recentProblems(PROBLEM_LINES);
  const latest = logger.recent(LOG_LINES);
  return clip([
    `Errors and warnings (last ${PROBLEM_LINES}):`,
    problems.length ? problems.map(line).join('\n') : 'none since start',
    '',
    `Latest ${LOG_LINES} lines:`,
    latest.length ? latest.map(line).join('\n') : 'none',
  ].join('\n'));
}

module.exports = { statsMessage, syncMessage, logsMessage, formatDuration, formatTime };
