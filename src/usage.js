'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const KEEP_DAYS = 90;
const SAVE_EVERY_MS = 60 * 1000;

/** The calendar day (YYYY-MM-DD) of a date in a time zone. */
function dayKey(date, timeZone) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function emptyData() {
  return { version: 1, since: null, salt: crypto.randomBytes(16).toString('hex'), totalQueries: 0, users: {}, days: {} };
}

/**
 * Counts how many people use the bot and how often they search. It stores
 * only a salted hash of each Telegram user ID and per-day counts: never
 * names, usernames, IDs or what anyone searched for. Counts are saved to a
 * JSON file so they survive restarts.
 */
class UsageTracker {
  constructor({
    file,
    timeZone = 'Asia/Kolkata',
    now = () => new Date(),
    logger = console,
    saveEveryMs = SAVE_EVERY_MS,
  } = {}) {
    this.file = file;
    this.timeZone = timeZone;
    this.now = now;
    this.logger = logger;
    this.saveEveryMs = saveEveryMs;
    this.dirty = false;
    this.timer = null;
    this.data = this.load();
    if (!this.data.since) this.data.since = this.now().toISOString();
  }

  load() {
    if (!this.file || !fs.existsSync(this.file)) return emptyData();
    try {
      const data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (!data || typeof data !== 'object' || !data.users || !data.days || !data.salt) {
        throw new Error('unexpected format');
      }
      return data;
    } catch (err) {
      this.logger.error(`Could not read usage file, starting fresh counts: ${err.message}`);
      return emptyData();
    }
  }

  hash(userId) {
    return crypto.createHash('sha256').update(`${this.data.salt}:${userId}`).digest('hex').slice(0, 16);
  }

  /**
   * Records that a Telegram user used the bot. kind 'query' is an inline
   * search; anything else (a command, a private message) counts the person
   * but not as a search.
   */
  record(userId, kind = 'query') {
    if (userId === undefined || userId === null) return;
    const today = dayKey(this.now(), this.timeZone);
    const id = this.hash(userId);
    const isQuery = kind === 'query';

    const user = this.data.users[id] || { first: today, last: today, queries: 0 };
    user.last = today;
    if (isQuery) user.queries += 1;
    this.data.users[id] = user;

    const day = this.data.days[today] || { queries: 0, users: [] };
    if (!day.users.includes(id)) day.users.push(id);
    if (isQuery) day.queries += 1;
    this.data.days[today] = day;

    if (isQuery) this.data.totalQueries += 1;
    this.prune();
    this.dirty = true;
  }

  /** Keeps per-day counts for the last KEEP_DAYS days only. */
  prune() {
    const keys = Object.keys(this.data.days).sort();
    while (keys.length > KEEP_DAYS) {
      delete this.data.days[keys.shift()];
    }
  }

  /** Users and searches over the last `days` calendar days, today included. */
  window(days) {
    const today = this.now();
    const users = new Set();
    let queries = 0;
    for (let i = 0; i < days; i += 1) {
      const key = dayKey(new Date(today.getTime() - i * 24 * 60 * 60 * 1000), this.timeZone);
      const day = this.data.days[key];
      if (!day) continue;
      queries += day.queries;
      day.users.forEach(u => users.add(u));
    }
    return { users: users.size, queries };
  }

  summary() {
    return {
      since: this.data.since,
      today: this.window(1),
      last7: this.window(7),
      last30: this.window(30),
      allTime: { users: Object.keys(this.data.users).length, queries: this.data.totalQueries },
    };
  }

  /** Writes the counts to disk if they changed. Never throws. */
  save() {
    if (!this.file || !this.dirty) return;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data));
      fs.renameSync(tmp, this.file);
      this.dirty = false;
    } catch (err) {
      this.logger.error(`Could not save usage counts: ${err.message}`);
    }
  }

  start() {
    clearInterval(this.timer);
    this.timer = setInterval(() => this.save(), this.saveEveryMs);
    if (this.timer.unref) this.timer.unref();
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
    this.save();
  }
}

module.exports = { UsageTracker, dayKey, KEEP_DAYS };
