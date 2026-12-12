// Google mode. When دفتري runs as a Google Apps Script web app there is no window.claude, so this provides the small
// part of it the app uses (db, downloads and, if the owner added a Claude key, sample) on top of google.script.run.
// Every change shows on screen at once, waits in a queue that survives reloads, and reaches the Google Sheet in order.
// The sheet is read again whenever the app comes back to the foreground, so rows edited in Sheets show up too.
import { deepMerge } from './store.js';
import { toast } from './ui.jsx';

const QKEY = 'daftari.google.queue';
const docs = new Map();
const subs = new Set();
const statusSubs = new Set();
const waiters = [];
let active = false;
let loaded = false;
let queue = [];
let inFlight = 0;
let sending = false;
let loading = false;
let reloadAfter = false;
let fails = 0;
let flushTimer = 0;
let writeSeq = 0;
let lastLoad = 0;
let meta = { url: '', invalid: 0, ai: false };
let snap = { status: 'loading', pending: 0 };

export const isGoogle = () => active;
export const googleMeta = () => meta;
export const googleStatus = () => snap;
export function onGoogleStatus(fn) { statusSubs.add(fn); return () => statusSubs.delete(fn); }
function setStatus(status) {
  if (snap.status === status && snap.pending === queue.length) return;
  snap = { status, pending: queue.length };
  statusSubs.forEach((f) => { try { f(); } catch (e) { /* ignore */ } });
}

function call(fn, arg) {
  return new Promise((resolve, reject) => {
    try {
      const run = window.google.script.run.withSuccessHandler(resolve).withFailureHandler(reject);
      if (arg === undefined) run[fn](); else run[fn](arg);
    } catch (e) { reject(e); }
  });
}

const clone = (o) => (o == null ? o : JSON.parse(JSON.stringify(o)));
const parentOf = (p) => p.split('/').slice(0, -1).join('/');
const snapDoc = (path) => { const v = docs.get(path); return { id: path.split('/').pop(), exists: v != null, data: () => clone(v) }; };
function snapCol(cp) {
  const out = [...docs.keys()].filter((p) => parentOf(p) === cp && docs.get(p) != null).sort().map(snapDoc);
  return { docs: out, size: out.length, empty: !out.length };
}
let emitTimer = 0;
function emit() {
  if (!loaded) return;
  clearTimeout(emitTimer);
  emitTimer = setTimeout(() => {
    subs.forEach((s) => { try { s.next(s.kind === 'doc' ? snapDoc(s.path) : snapCol(s.path)); } catch (e) { /* ignore */ } });
  }, 0);
}

/* ── the queue ── */
function saveQueue() { try { if (queue.length) localStorage.setItem(QKEY, JSON.stringify(queue)); else localStorage.removeItem(QKEY); } catch (e) { /* ignore */ } }
function readQueue() { try { const q = JSON.parse(localStorage.getItem(QKEY) || '[]'); return Array.isArray(q) ? q : []; } catch (e) { return []; } }

function enqueue(ops) {
  if (!ops.length) return;
  writeSeq++;
  ops.forEach((op) => {
    // Only the newest copy of the profile matters; drop older ones that aren't already on their way.
    if (op.o === 'profile') queue = queue.filter((q, i) => i < inFlight || q.o !== 'profile');
    queue.push(op);
  });
  saveQueue();
  setStatus('saving');
  schedule(200);
}
function schedule(ms) { clearTimeout(flushTimer); flushTimer = setTimeout(flush, ms); }

async function flush() {
  if (sending) return;
  if (!queue.length) { if (reloadAfter) { reloadAfter = false; load(); } return; }
  sending = true;
  inFlight = Math.min(queue.length, 50);
  const batch = queue.slice(0, inFlight);
  setStatus('saving');
  try {
    const res = JSON.parse(await call('api_apply', JSON.stringify(batch)));
    queue = queue.slice(batch.length);
    inFlight = 0;
    fails = 0;
    saveQueue();
    if (res && typeof res.invalid === 'number') meta = Object.assign({}, meta, { invalid: res.invalid });
    if (res && res.archive && res.archive.name) toast('بياناتك القديمة انحفظت بملف «' + res.archive.name + '» بـ Google Drive', { icon: 'check' });
    sending = false;
    setStatus(queue.length ? 'saving' : 'saved');
    if (queue.length) flush();
    else if (reloadAfter) { reloadAfter = false; load(); }
  } catch (e) {
    inFlight = 0;
    sending = false;
    fails++;
    setStatus('offline');
    // A server-side error (not a dropped connection) won't fix itself by waiting: say so once.
    const msg = String((e && e.message) || e || '');
    if (fails === 2 && msg && !/network|NetworkError|Failed to fetch|timeout|انقطع/i.test(msg)) {
      toast(/إذن|permission/i.test(msg) ? 'Google رافض الحفظ بالشيت. غالباً مساحة تخزين حسابك بـ Google مليانة: فضّي مساحة من one.google.com/storage' : 'ما گدرنا نحفظ بالشيت: ' + msg.slice(0, 120), { icon: 'alert', tone: 'warn', ms: 12000 });
    }
    schedule(Math.min(30000, 1000 * Math.pow(2, Math.min(fails, 5))));
  }
}

/* ── reading the sheet ── */
async function load() {
  if (loading) return;
  if (queue.length) { reloadAfter = true; flush(); return; }
  loading = true;
  const seq = writeSeq;
  try {
    const data = JSON.parse(await call('api_load'));
    lastLoad = Date.now();
    if (seq !== writeSeq || queue.length) { reloadAfter = true; if (!queue.length) setTimeout(load, 0); return; }
    docs.clear();
    if (data.profile) docs.set('ledger/profile', data.profile);
    if (data.debts) docs.set('ledger/debts', data.debts);
    Object.keys(data.months || {}).forEach((ym) => docs.set('months/' + ym, data.months[ym]));
    meta = Object.assign({}, meta, data.meta || {});
    loaded = true;
    fails = 0;
    setStatus('saved');
    waiters.splice(0).forEach((f) => f());
    emit();
    if (meta.invalid > 0) {
      try { window.dispatchEvent(new CustomEvent('daftari:sheet-invalid', { detail: meta.invalid })); } catch (e) { /* ignore */ }
    }
  } catch (e) {
    fails++;
    setStatus(loaded ? 'offline' : 'loading');
    setTimeout(load, Math.min(20000, 1500 * Math.pow(2, Math.min(fails, 4))));
  } finally {
    loading = false;
  }
}
export function refreshGoogle() { if (active) load(); }

function firstLoad() {
  return new Promise((resolve) => {
    if (loaded) { resolve(); return; }
    waiters.push(resolve);
    setTimeout(resolve, 20000);
  });
}

/* ── the db surface the store uses ── */
function merged(path, cur, patch) {
  if (path === 'ledger/profile') return deepMerge(cur || {}, patch);
  const out = Object.assign({}, cur || {});
  Object.keys(patch || {}).forEach((k) => {
    if ((k === 'tx' || k === 'plan' || k === 'items') && patch[k] && typeof patch[k] === 'object') out[k] = Object.assign({}, out[k] || {}, clone(patch[k]));
    else out[k] = deepMerge(out[k], patch[k]);
  });
  return out;
}

function opsFor(path, kind, data, had) {
  if (path === 'ledger/profile') return [{ o: 'profile', p: kind === 'delete' ? null : clone(data) }];
  if (path === 'ledger/debts') {
    if (kind === 'delete') return [{ o: 'debts', items: null }];
    if (kind === 'set') return [{ o: 'debts', items: clone((data && data.items) || {}) }];
    const items = (data && data.items) || {};
    return Object.keys(items).map((id) => ({ o: 'debt', id, d: clone(items[id]) }));
  }
  const m = /^months\/(\d{4}-\d{2})$/.exec(path);
  if (!m) return [];
  const ym = m[1];
  if (kind === 'delete') return [{ o: 'month', ym, doc: null }];
  if (kind === 'set') return [{ o: 'month', ym, doc: clone(data), replace: had }];
  const ops = [];
  Object.keys((data && data.tx) || {}).forEach((id) => ops.push({ o: 'tx', ym, id, tx: clone(data.tx[id]) }));
  Object.keys((data && data.plan) || {}).forEach((src) => ops.push({ o: 'plan', ym, src, v: data.plan[src] }));
  return ops;
}

function docRef(path) {
  return {
    id: path.split('/').pop(),
    path,
    onSnapshot(next, error) {
      const s = { kind: 'doc', path, next, error };
      subs.add(s);
      if (loaded) setTimeout(() => next(snapDoc(path)), 0);
      return () => subs.delete(s);
    },
    async get() { await firstLoad(); return snapDoc(path); },
    async set(data) {
      const had = docs.get(path) != null;
      docs.set(path, clone(data));
      enqueue(opsFor(path, 'set', data, had));
      emit();
    },
    async update(patch) {
      const next = merged(path, docs.get(path), patch);
      docs.set(path, next);
      enqueue(opsFor(path, 'update', path === 'ledger/profile' ? next : patch, true));
      emit();
    },
    async delete() {
      docs.delete(path);
      enqueue(opsFor(path, 'delete'));
      emit();
    },
  };
}

/* ── downloads and the optional advisor ── */
function saveFile(filename, data) {
  const type = /\.json$/i.test(filename) ? 'application/json' : /\.csv$/i.test(filename) ? 'text/csv' : 'text/plain';
  const blob = data instanceof Blob ? data : new Blob([data], { type: type + ';charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function looseJSON(s) {
  try { return JSON.parse(s); } catch (e) { /* try the outermost object */ }
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(s.slice(a, b + 1)); } catch (e) { /* fall through */ } }
  return undefined;
}

function makeSample() {
  const ask = (input, opts, json) => new Promise((resolve, reject) => {
    const signal = opts && opts.signal;
    if (signal && signal.aborted) { reject({ code: 'cancelled' }); return; }
    let done = false;
    if (signal) signal.addEventListener('abort', () => { if (!done) { done = true; reject({ code: 'cancelled' }); } });
    call('api_ai', JSON.stringify({ input, json: !!json })).then((raw) => {
      if (done) return;
      done = true;
      let r = {};
      try { r = JSON.parse(raw) || {}; } catch (e) { r = {}; }
      const text = String(r.text || '');
      if (opts && typeof opts.onText === 'function') { try { opts.onText({ text, delta: text }); } catch (e) { /* ignore */ } }
      if (!json) { resolve({ text, truncated: !!r.truncated }); return; }
      const v = looseJSON(text);
      if (v === undefined) reject({ code: 'invalid_json', message: 'not JSON', text });
      else resolve(v);
    }, (e) => {
      if (done) return;
      done = true;
      const msg = String((e && e.message) || e || '');
      reject({ code: /rate_limited/.test(msg) ? 'rate_limited' : /no_key/.test(msg) ? 'not_granted' : 'unavailable', message: msg });
    });
  });
  const sample = (input, opts) => ask(input, opts, false);
  sample.json = (input, opts) => ask(input, opts, true);
  sample.limits = async () => ({ images: false });
  return sample;
}

/** Turns Google mode on when the page is served by Apps Script. Returns whether it did. */
export function installGoogle() {
  if (active) return true;
  let run = null;
  try { run = window.google && window.google.script && window.google.script.run; } catch (e) { run = null; }
  if (!run || (window.claude && typeof window.claude.use === 'function')) return false;
  active = true;
  queue = readQueue();
  const db = {
    doc: docRef,
    collection: (cp) => ({
      onSnapshot(next, error) {
        const s = { kind: 'col', path: cp, next, error };
        subs.add(s);
        if (loaded) setTimeout(() => next(snapCol(cp)), 0);
        return () => subs.delete(s);
      },
    }),
  };
  const downloads = { save: async ({ filename, data }) => saveFile(filename, data) };
  const sample = makeSample();
  window.claude = {
    use: async (name) => {
      if (name === 'db') return db;
      if (name === 'downloads') return downloads;
      if (name === 'sample') { await firstLoad(); return meta.ai ? sample : null; }
      return null;
    },
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - lastLoad > 15000) load(); });
  window.addEventListener('online', () => { if (queue.length) flush(); else load(); });
  setInterval(() => { if (!document.hidden && Date.now() - lastLoad > 120000) load(); }, 30000);
  load();
  return true;
}

/** Apps Script adds google.script.run to the page itself; on its domain, wait a moment for it before starting. */
export function whenGoogleReady(start) {
  if (installGoogle()) { start(); return; }
  const host = (location && location.hostname) || '';
  if (!/googleusercontent\.com$|script\.google\.com$/.test(host)) { start(); return; }
  let tries = 0;
  const t = setInterval(() => {
    tries++;
    if (installGoogle() || tries > 60) { clearInterval(t); start(); }
  }, 50);
}

if (typeof window !== 'undefined') window.__daftariRefresh = refreshGoogle;
