'use strict';

const MAX_NAMES = 10;
const MAX_MESSAGE_LENGTH = 4096;

function keyOf(contact) {
  return JSON.stringify(contact.details);
}

/**
 * Compares two contact lists ({ name, details }) and returns the names that
 * were added, removed or changed. A contact whose name stays but whose
 * details differ counts as changed. Rows that are exact duplicates are
 * matched one for one.
 */
function diffContacts(before, after) {
  const remaining = new Map();
  for (const contact of before) {
    const key = keyOf(contact);
    remaining.set(key, [...(remaining.get(key) || []), contact]);
  }
  const added = [];
  for (const contact of after) {
    const key = keyOf(contact);
    const matches = remaining.get(key);
    if (matches && matches.length > 0) {
      matches.pop();
    } else {
      added.push(contact.name);
    }
  }
  const removed = [];
  for (const matches of remaining.values()) {
    for (const contact of matches) removed.push(contact.name);
  }

  const changed = [];
  const addedLeft = [...added];
  const removedLeft = [];
  for (const name of removed) {
    const index = addedLeft.indexOf(name);
    if (index >= 0) {
      addedLeft.splice(index, 1);
      changed.push(name);
    } else {
      removedLeft.push(name);
    }
  }
  return { added: addedLeft, removed: removedLeft, changed };
}

function hasChanges(diff) {
  return diff.added.length + diff.removed.length + diff.changed.length > 0;
}

function listNames(label, names) {
  if (names.length === 0) return null;
  const shown = names.slice(0, MAX_NAMES).join(', ');
  const more = names.length > MAX_NAMES ? ` and ${names.length - MAX_NAMES} more` : '';
  return `${label}: ${shown}${more}`;
}

/** The message sent to admins when a sheet sync finds new data. */
function changeMessage(diff, total) {
  const text = [
    `Contacts sheet updated: ${diff.added.length} added, ${diff.removed.length} removed, ${diff.changed.length} changed. Now ${total} contacts.`,
    listNames('Added', diff.added),
    listNames('Removed', diff.removed),
    listNames('Changed', diff.changed),
  ].filter(Boolean).join('\n');
  return text.length > MAX_MESSAGE_LENGTH ? `${text.slice(0, MAX_MESSAGE_LENGTH - 3)}...` : text;
}

module.exports = { diffContacts, hasChanges, changeMessage, MAX_NAMES };
