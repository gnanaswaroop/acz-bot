'use strict';

const https = require('https');

const FETCH_TIMEOUT_MS = 30 * 1000;

/**
 * Fetches a URL over HTTPS and resolves with the parsed JSON body.
 * Rejects on a non-200 status, a network error, a timeout or invalid JSON.
 */
function fetchJson(url, { timeoutMs = FETCH_TIMEOUT_MS, get = https.get } = {}) {
  return new Promise((resolve, reject) => {
    const req = get(url, res => {
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`Unexpected status ${res.statusCode}`));
        return;
      }
      let body = '';
      res.setEncoding('utf8');
      res.on('data', chunk => {
        body += chunk;
      });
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

function isBlank(value) {
  return value === '' || value === null || value === undefined;
}

/**
 * Turns sheet rows (objects keyed by column header) into contacts:
 * { name, details }, where name is the row's first column. Blank cells are
 * dropped, rows whose first column is blank are skipped, and rows that share
 * a name are all kept.
 */
function parseRows(rows) {
  if (!Array.isArray(rows)) {
    throw new Error('Sheet data is not a list of rows');
  }
  const contacts = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const cells = Object.entries(row).filter(([key, value]) => key !== '' && !isBlank(value));
    const [firstKey] = Object.keys(row);
    if (firstKey === undefined || firstKey === '' || isBlank(row[firstKey])) continue;
    contacts.push({ name: String(row[firstKey]), details: Object.fromEntries(cells) });
  }
  return contacts;
}

module.exports = { fetchJson, parseRows, FETCH_TIMEOUT_MS };
