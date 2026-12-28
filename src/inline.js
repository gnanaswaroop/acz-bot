'use strict';

// Telegram accepts at most 50 inline results and 4096 characters per message.
const MAX_RESULTS = 50;
const MAX_MESSAGE_LENGTH = 4096;

/** One "Field: value" line per column. */
function formatDetails(details) {
  const text = Object.entries(details)
    .map(([key, value]) => `${key}: ${value}`)
    .join('\n');
  return text.length > MAX_MESSAGE_LENGTH ? text.slice(0, MAX_MESSAGE_LENGTH) : text;
}

/** The Contact column, else the first value, else a placeholder. */
function titleFor(details) {
  if (details.Contact) return String(details.Contact);
  const first = Object.values(details)[0];
  return first === undefined || first === null || first === '' ? 'Contact' : String(first);
}

/**
 * Builds inline query results. Each id is the result's position, so contacts
 * with the same name never clash and ids stay within Telegram's 64-byte limit.
 */
function buildInlineResults(contacts, limit = MAX_RESULTS) {
  return contacts.slice(0, limit).map((details, index) => ({
    type: 'article',
    id: String(index),
    title: titleFor(details),
    input_message_content: { message_text: formatDetails(details) },
  }));
}

module.exports = { buildInlineResults, formatDetails, titleFor, MAX_RESULTS, MAX_MESSAGE_LENGTH };
