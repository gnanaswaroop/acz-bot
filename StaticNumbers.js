const https = require('https');

const FETCH_TIMEOUT_MS = 30 * 1000;

// Fetches a URL and resolves with the parsed JSON body. Rejects on a non-200
// status, a network error, a timeout or a body that is not valid JSON.
function httpsGetJson(url, timeoutMs = FETCH_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, res => {
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`Unexpected status ${res.statusCode}`));
        return;
      }
      let body = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => {
        try {
          resolve(JSON.parse(body));
        } catch (err) {
          reject(new Error(`Response is not valid JSON: ${err.message}`));
        }
      });
      res.on('error', reject);
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error(`Timed out after ${timeoutMs} ms`)));
    req.on('error', reject);
  });
}

// Turns the sheet rows into a list of { name, entry }, where name is the
// row's first column. Blank cells are dropped, and rows whose first column is
// blank are skipped. Rows that share a name are all kept.
function parseEntries(rows) {
  if (!Array.isArray(rows)) {
    throw new Error('Sheet data is not a list of rows');
  }
  const contacts = [];
  rows.forEach(row => {
    if (!row || typeof row !== 'object') return;
    const cells = Object.entries(row);
    if (cells.length === 0) return;
    const [firstKey, firstValue] = cells[0];
    if (firstKey === '' || firstValue === '' || firstValue == null) return;

    const entry = {};
    cells.forEach(([key, value]) => {
      if (key === '' || value === '' || value == null) return;
      entry[key] = value;
    });
    contacts.push({ name: String(firstValue), entry });
  });
  return contacts;
}

class StaticNumbers {
  constructor({
    url,
    fetchJson = httpsGetJson,
    refreshMs = 5 * 60 * 1000,
    logger = console,
    autoStart = true,
  } = {}) {
    this.url = url;
    this.fetchJson = fetchJson;
    this.refreshMs = refreshMs;
    this.logger = logger;
    this.contacts = [];
    this.isCacheInitialized = false;
    this.lastCachedInitializedAt = null;
    this.timer = null;
    this.stopped = false;

    if (autoStart) {
      this.refresh();
    }
  }

  // Loads the sheet once and always schedules the next load, whether or not
  // this one worked. A failed load keeps the last good list.
  async refresh() {
    try {
      const rows = await this.fetchJson(this.url);
      const contacts = parseEntries(rows);
      const count = contacts.length;
      if (count === 0) {
        this.logger.log('No contacts found in the sheet, keeping the previous list');
      } else {
        this.contacts = contacts;
        this.isCacheInitialized = true;
        this.lastCachedInitializedAt = new Date();
        this.logger.log(`Loaded ${count} contacts at ${this.lastCachedInitializedAt.toISOString()}`);
      }
    } catch (err) {
      this.logger.error(`Could not load the contacts sheet: ${err.message}`);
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

  // Case-insensitive plain-text match on the first column. A blank query
  // returns every contact.
  search(queryString) {
    const query = (queryString || '').trim().toLowerCase();
    return this.contacts
      .filter(contact => !query || contact.name.toLowerCase().includes(query))
      .map(contact => contact.entry);
  }
}

module.exports = StaticNumbers;
module.exports.parseEntries = parseEntries;
module.exports.httpsGetJson = httpsGetJson;
