'use strict';

const https = require('https');

const FETCH_TIMEOUT_MS = 30 * 1000;
const MAX_REDIRECTS = 3;

/**
 * Fetches a URL over HTTPS and resolves with the body as text. Follows up to
 * MAX_REDIRECTS redirects. Rejects on any other non-200 status, a network
 * error or a timeout.
 */
function fetchText(url, { timeoutMs = FETCH_TIMEOUT_MS, get = https.get, redirectsLeft = MAX_REDIRECTS } = {}) {
  return new Promise((resolve, reject) => {
    const req = get(url, res => {
      const { statusCode } = res;
      if (statusCode >= 300 && statusCode < 400 && res.headers && res.headers.location) {
        res.resume();
        if (redirectsLeft <= 0) {
          reject(new Error('Too many redirects'));
          return;
        }
        const next = new URL(res.headers.location, url).toString();
        resolve(fetchText(next, { timeoutMs, get, redirectsLeft: redirectsLeft - 1 }));
        return;
      }
      if (statusCode !== 200) {
        res.resume();
        reject(new Error(`Unexpected status ${statusCode}`));
        return;
      }
      let body = '';
      res.setEncoding('utf8');
      res.on('data', chunk => {
        body += chunk;
      });
      res.on('end', () => resolve(body));
      res.on('error', reject);
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error(`Timed out after ${timeoutMs} ms`)));
    req.on('error', reject);
  });
}

/** The text a Google Visualization cell shows: its formatted value if any, else its raw value. */
function cellText(cell) {
  if (!cell) return '';
  if (cell.f !== undefined && cell.f !== null) return String(cell.f);
  if (cell.v === undefined || cell.v === null) return '';
  return String(cell.v);
}

/**
 * Converts a Google Visualization table ({ cols, rows }) into row objects
 * keyed by column label. When the sheet has no header labels, the first row
 * is used as the headers.
 */
function tableToRows(table) {
  if (!table || !Array.isArray(table.cols) || !Array.isArray(table.rows)) {
    throw new Error('Sheet response has no table');
  }
  let headers = table.cols.map(col => (col && col.label ? String(col.label).trim() : ''));
  let rows = table.rows.map(row => (row && Array.isArray(row.c) ? row.c.map(cellText) : []));

  if (headers.every(label => label === '') && rows.length > 0) {
    headers = rows[0].map(text => text.trim());
    rows = rows.slice(1);
  }

  return rows.map(cells => {
    const row = {};
    headers.forEach((header, index) => {
      row[header] = cells[index] === undefined ? '' : cells[index];
    });
    return row;
  });
}

/**
 * Reads a sheet response. Accepts a plain JSON list of row objects (as from
 * OpenSheet) or Google's own "gviz/tq?tqx=out:json" response, which wraps the
 * table in google.visualization.Query.setResponse(...).
 */
function parseSheetResponse(text) {
  const trimmed = String(text).trim();
  const wrapped = /setResponse\(([\s\S]*)\)\s*;?\s*$/.exec(trimmed);
  let data;
  try {
    data = JSON.parse(wrapped ? wrapped[1] : trimmed);
  } catch (err) {
    throw new Error(`Sheet response is not valid JSON: ${err.message}`);
  }

  if (Array.isArray(data)) return data;

  if (data && data.status === 'error') {
    const reason = (data.errors || []).map(e => e.detailed_message || e.message || e.reason).join('; ');
    throw new Error(`Google Sheets returned an error${reason ? `: ${reason}` : ''}`);
  }
  if (data && data.table) return tableToRows(data.table);

  throw new Error('Sheet response is neither a list of rows nor a Google Sheets table');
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
    const [firstKey] = Object.keys(row);
    if (firstKey === undefined || firstKey === '' || isBlank(row[firstKey])) continue;
    const cells = Object.entries(row).filter(([key, value]) => key !== '' && !isBlank(value));
    contacts.push({ name: String(row[firstKey]), details: Object.fromEntries(cells) });
  }
  return contacts;
}

/** Fetches the sheet and returns its rows as objects keyed by column header. */
async function fetchSheetRows(url, options) {
  return parseSheetResponse(await fetchText(url, options));
}

module.exports = {
  fetchText,
  fetchSheetRows,
  parseSheetResponse,
  tableToRows,
  cellText,
  parseRows,
  FETCH_TIMEOUT_MS,
  MAX_REDIRECTS,
};
