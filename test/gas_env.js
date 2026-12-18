// A small stand-in for the Apps Script services Code.gs uses, so the backend runs in Node against an in-memory
// spreadsheet. setValues parses strings the way Sheets does (dates, months, times, numbers) unless the column is
// plain text ('@'), which is what catches format mistakes.
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const OFFSET = 3 * 3600 * 1000; // Asia/Baghdad, no DST

function chain(target = {}) {
  return new Proxy(target, { get(t, k) { if (k in t) return t[k]; if (k === 'then') return undefined; return () => chain(); } });
}

function page(t) {
  const p = new Proxy(t, { get(o, k) { if (k in o) return o[k]; if (k === 'then') return undefined; return () => p; } });
  return p;
}

function a1(ref) {
  const m = /^([A-Z]+)(\d+)?(?::([A-Z]+)(\d+)?)?$/.exec(ref);
  if (!m) throw new Error('bad A1 ' + ref);
  const col = (s) => s.split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
  const c1 = col(m[1]); const r1 = m[2] ? +m[2] : 1;
  const c2 = m[3] ? col(m[3]) : c1; const r2 = m[4] ? +m[4] : m[3] ? null : r1;
  return { r1, c1, c2, r2 };
}

function makeEnv(opts = {}) {
  const props = Object.assign({}, opts.props || {});
  const calls = { fetch: [] };
  const cache = {};
  const toDate = (y, m, d, hh = 0, mm = 0) => new Date(Date.UTC(y, m - 1, d, hh, mm) - OFFSET);

  class Range {
    constructor(sh, r, c, nr, nc) { Object.assign(this, { sh, r, c, nr, nc }); }
    getValues() {
      const out = [];
      for (let i = 0; i < this.nr; i++) {
        const row = [];
        for (let j = 0; j < this.nc; j++) { const v = (this.sh.cells[this.r - 1 + i] || [])[this.c - 1 + j]; row.push(v === undefined ? '' : v); }
        out.push(row);
      }
      return out;
    }
    setValues(vals) {
      if (vals.length !== this.nr || vals.some((r) => r.length !== this.nc)) throw new Error(`setValues: data ${vals.length}x${vals[0] && vals[0].length} vs range ${this.nr}x${this.nc} on ${this.sh.name}`);
      if (this.r - 1 + this.nr > this.sh.maxRows) throw new Error('setValues past the last row of ' + this.sh.name);
      for (let i = 0; i < this.nr; i++) {
        const row = this.sh.cells[this.r - 1 + i] || (this.sh.cells[this.r - 1 + i] = []);
        for (let j = 0; j < this.nc; j++) row[this.c - 1 + j] = this.sh.parse(vals[i][j], this.c + j, this.r + i);
      }
      return this;
    }
    setValue(v) { return this.setValues([[v]]); }
    clearContent() { for (let i = 0; i < this.nr; i++) { const row = this.sh.cells[this.r - 1 + i]; if (row) for (let j = 0; j < this.nc; j++) row[this.c - 1 + j] = ''; } return this; }
    setNumberFormat(f) { for (let j = 0; j < this.nc; j++) for (let i = 0; i < this.nr; i++) this.sh.fmt[(this.r + i) + ':' + (this.c + j)] = f; return this; }
    setDataValidation() { return this; }
    applyRowBanding() { const b = chain({ setRange: () => b }); this.sh.bands.push(b); return b; }
    getNumRows() { return this.nr; }
  }
  for (const m of ['setFontWeight', 'setBackground', 'setFontColor', 'setHorizontalAlignment', 'setVerticalAlignment', 'setWrap', 'setFontSize']) Range.prototype[m] = function () { return this; };

  class Sheet {
    constructor(ss, name) { Object.assign(this, { ss, name, cells: [], maxRows: 1000, maxCols: 26, fmt: {}, bands: [], hidden: false, frozen: 0, hiddenCols: [] }); }
    parse(v, col, row) {
      if (v === null || v === undefined) return '';
      if (typeof v !== 'string') return v;
      const f = this.fmt[row + ':' + col];
      if (f === '@') return v;
      let m;
      if ((m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v))) return toDate(+m[1], +m[2], +m[3]);
      if ((m = /^(\d{4})-(\d{2})$/.exec(v))) return toDate(+m[1], +m[2], 1);
      if ((m = /^(\d{1,2}):(\d{2})$/.exec(v))) return toDate(1899, 12, 30, +m[1], +m[2]);
      if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
      if (/^=/.test(v)) throw new Error('formula written on ' + this.name + ': ' + v.slice(0, 40));
      return v;
    }
    getName() { return this.name; }
    getLastRow() { for (let r = this.cells.length - 1; r >= 0; r--) if ((this.cells[r] || []).some((v) => v !== '' && v != null)) return r + 1; return 0; }
    getLastColumn() { let m = 0; this.cells.forEach((row) => (row || []).forEach((v, c) => { if (v !== '' && v != null) m = Math.max(m, c + 1); })); return m; }
    getMaxRows() { return this.maxRows; }
    getMaxColumns() { return this.maxCols; }
    getRange(a, b, c, d) {
      if (typeof a === 'string') { const x = a1(a); return new Range(this, x.r1, x.c1, (x.r2 || this.maxRows) - x.r1 + 1, x.c2 - x.c1 + 1); }
      return new Range(this, a, b, c || 1, d || 1);
    }
    getRangeList(refs) { const rs = refs.map((r) => this.getRange(r)); return { setNumberFormat: (f) => { rs.forEach((r) => r.setNumberFormat(f)); } }; }
    insertRowsAfter(after, n) { this.maxRows += n; return this; }
    insertColumnsAfter(after, n) { this.maxCols += n; return this; }
    deleteColumns(start, n) { this.maxCols -= n; this.cells.forEach((r) => r && r.splice(start - 1, n)); return this; }
    clear() { this.cells = []; this.fmt = {}; return this; }
    getBandings() { return this.bands; }
    hideSheet() { this.hidden = true; return this; }
    hideColumns(c) { this.hiddenCols.push(c); return this; }
    setFrozenRows(n) { this.frozen = n; return this; }
    protect() { return chain(); }
    // values as a plain table, for assertions
    table() { const out = []; for (let r = 1; r < this.getLastRow(); r++) out.push((this.cells[r] || []).slice()); return out; }
  }
  for (const m of ['setRightToLeft', 'setRowHeight', 'setColumnWidth', 'setTabColor']) Sheet.prototype[m] = function () { return this; };

  const ss = {
    sheets: [],
    getSheets() { return this.sheets.slice(); },
    getSheetByName(n) { return this.sheets.find((s) => s.name === n) || null; },
    insertSheet(name, idx) { const s = new Sheet(this, name); if (idx == null) this.sheets.push(s); else this.sheets.splice(idx, 0, s); return s; },
    deleteSheet(s) { this.sheets = this.sheets.filter((x) => x !== s); },
    getSpreadsheetTimeZone() { return 'Asia/Baghdad'; },
    name: 'دفتري', getName() { return this.name; }, rename(n) { this.name = n; },
    getUrl() { return 'https://docs.google.com/spreadsheets/d/TEST/edit'; },
    copies: [],
    copy(name) {
      if (opts.copyFails) throw new Error('no permission');
      const snap = {}; this.sheets.forEach((sh) => { snap[sh.name] = JSON.parse(JSON.stringify(sh.cells)); });
      this.copies.push({ name, snap });
      return { getUrl: () => 'https://docs.google.com/spreadsheets/d/COPY' + this.copies.length + '/edit' };
    },
    setActiveSheet() {}, toast() {},
    getUi() { return chain(); },
  };
  ss.insertSheet(opts.firstSheet || 'Sheet1');

  const fmtDate = (date, tz, f) => {
    const ms = date.getTime() + (tz === 'UTC' ? 0 : OFFSET);
    const d = new Date(ms);
    const p = (n) => String(n).padStart(2, '0');
    return f.replace('yyyy', d.getUTCFullYear()).replace('MM', p(d.getUTCMonth() + 1)).replace('dd', p(d.getUTCDate())).replace('HH', p(d.getUTCHours())).replace('mm', p(d.getUTCMinutes()));
  };

  const ctx = {
    console: { log() {}, warn: (...a) => (opts.verbose ? console.warn(...a) : null), error: console.error },
    JSON, Math, Date, Number, String, Object, Array, isFinite, isNaN, RegExp, Error, parseInt, parseFloat,
    SpreadsheetApp: {
      getActive: () => ss, getActiveSpreadsheet: () => ss, flush() {},
      getUi: () => chain(),
      BandingTheme: { LIGHT_GREY: 'LIGHT_GREY' },
      newDataValidation: () => chain({ build: () => ({}) }),
    },
    HtmlService: { createHtmlOutputFromFile: (f) => page({ file: f }), createHtmlOutput: (html) => page({ html }) },
    CacheService: { getScriptCache: () => ({
      get: (k) => (k in cache ? cache[k] : null),
      getAll: (ks) => { const o = {}; ks.forEach((k) => { if (k in cache) o[k] = cache[k]; }); return o; },
      put: (k, v) => { cache[k] = v; },
      putAll: (o) => { Object.assign(cache, o); },
    }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ text: t, setMimeType() { return this; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, tryLock: () => true, releaseLock() {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = v; } }) },
    Utilities: {
      formatDate: fmtDate,
      parseDate: (s, tz, f) => { const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(s); if (!m) throw new Error('parseDate ' + s); return toDate(+m[1], +m[2], +m[3], +m[4], +m[5]); },
      getUuid: () => crypto.randomUUID(),
    },
    UrlFetchApp: {
      fetch: (url, o) => {
        calls.fetch.push({ url, o });
        const r = opts.fetch ? opts.fetch(url, o) : { code: 200, body: { content: [{ type: 'text', text: 'تمام' }], stop_reason: 'end_turn' } };
        return { getResponseCode: () => r.code, getContentText: () => ('text' in r ? r.text : JSON.stringify(r.body)), getHeaders: () => r.headers || {} };
      },
    },
  };
  vm.createContext(ctx);
  const dir = path.join(__dirname, '..', 'gas');
  const files = ['Code.gs'].concat(opts.ai === false ? [] : ['AI.gs']);
  vm.runInContext(files.map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n;\n'), ctx, { filename: 'gas' });
  const run = (fn, ...args) => {
    if (typeof ctx[fn] !== 'function') throw new Error('Script function not found: ' + fn);
    return ctx[fn](...args);
  };
  return { ctx, ss, props, calls, cache, run, sheet: (n) => ss.getSheetByName(n), toDate };
}

module.exports = { makeEnv };
