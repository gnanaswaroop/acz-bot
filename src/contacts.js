'use strict';

const { fetchSheetRows, parseRows } = require('./sheet');

const DEFAULT_REFRESH_MS = 5 * 60 * 1000;

/**
 * Keeps the contact list from the sheet in memory and reloads it on a timer.
 * A failed or empty load keeps the last good list, and the next load is
 * always scheduled.
 */
class ContactStore {
  constructor({ url, load = fetchSheetRows, refreshMs = DEFAULT_REFRESH_MS, logger = console } = {}) {
    this.url = url;
    this.load = load;
    this.refreshMs = refreshMs;
    this.logger = logger;
    this.contacts = [];
    this.loadedAt = null;
    this.lastError = null;
    this.inFlight = null;
    this.timer = null;
    this.stopped = false;
  }

  get isLoaded() {
    return this.loadedAt !== null;
  }

  /** Loads once now, then keeps reloading every refreshMs until stop(). */
  start() {
    this.stopped = false;
    return this.refresh();
  }

  /**
   * Loads the sheet now and resolves with { ok, count, error }. A refresh
   * already in progress is shared rather than started twice.
   */
  refresh() {
    if (!this.inFlight) {
      this.inFlight = this.loadOnce().finally(() => {
        this.inFlight = null;
      });
    }
    return this.inFlight;
  }

  async loadOnce() {
    try {
      const contacts = parseRows(await this.load(this.url));
      if (contacts.length === 0) {
        const error = 'No contacts found in the sheet, keeping the previous list';
        this.lastError = error;
        this.logger.warn(error);
        return { ok: false, count: this.contacts.length, error };
      }
      this.contacts = contacts;
      this.loadedAt = new Date();
      this.lastError = null;
      this.logger.info(`Loaded ${contacts.length} contacts`);
      return { ok: true, count: contacts.length, error: null };
    } catch (err) {
      this.lastError = err.message;
      this.logger.error(`Could not load the contacts sheet: ${err.message}`);
      return { ok: false, count: this.contacts.length, error: err.message };
    } finally {
      this.scheduleNext();
    }
  }

  scheduleNext() {
    if (this.stopped) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.refresh(), this.refreshMs);
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    this.timer = null;
  }

  /** Case-insensitive plain-text match on the name. A blank query returns everyone. */
  search(query) {
    const needle = String(query || '').trim().toLowerCase();
    return this.contacts
      .filter(contact => !needle || contact.name.toLowerCase().includes(needle))
      .map(contact => contact.details);
  }
}

module.exports = { ContactStore, DEFAULT_REFRESH_MS };
