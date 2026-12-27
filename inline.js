// Telegram accepts at most 50 inline results and 4096 characters per message.
const MAX_RESULTS = 50;
const MAX_MESSAGE_LENGTH = 4096;

function formatEntry(entry) {
  const text = Object.keys(entry)
    .map(key => `${key}: ${entry[key]}`)
    .join('\n');
  return text.length > MAX_MESSAGE_LENGTH ? text.slice(0, MAX_MESSAGE_LENGTH) : text;
}

function titleFor(entry) {
  if (entry.Contact) return String(entry.Contact);
  const first = Object.values(entry)[0];
  return first != null && first !== '' ? String(first) : 'Contact';
}

// Builds inline query results. Each result id is its position, so contacts
// with the same name never clash and ids stay within Telegram's 64-byte limit.
function buildInlineResults(entries, limit = MAX_RESULTS) {
  return entries.slice(0, limit).map((entry, index) => ({
    type: 'article',
    id: String(index),
    title: titleFor(entry),
    input_message_content: {
      message_text: formatEntry(entry),
    },
  }));
}

module.exports = { buildInlineResults, formatEntry, titleFor, MAX_RESULTS };
