// The ledger store. Source of truth: the artifact's db (shared by the owner's phone and laptop).
// Fallback when db is unavailable: this browser's storage. Writes are optimistic: state changes first, then the store.
import { todayISO, uid, ymOf, ymAdd, dayOf, daysInMonth } from './util.js';

export const DEFAULT_CATEGORIES = {
  daily: { name: 'مصاريف يومية', icon: 'cup', kind: 'want', order: 1 },
  'bills-personal': { name: 'فواتير شخصية', icon: 'receipt', kind: 'need', order: 2 },
  'bills-home': { name: 'فواتير البيت', icon: 'house-bolt', kind: 'need', order: 3 },
  car: { name: 'السيارة', icon: 'car', kind: 'need', order: 4 },
  clothes: { name: 'ملابس', icon: 'shirt', kind: 'want', order: 5 },
  fun: { name: 'ترفيه', icon: 'ticket', kind: 'want', order: 6 },
  groceries: { name: 'مشتريات البيت', icon: 'basket', kind: 'need', order: 7 },
  health: { name: 'صحة', icon: 'pill', kind: 'need', order: 8 },
  work: { name: 'شغل ومعدات', icon: 'camera', kind: 'need', order: 9 },
  occasions: { name: 'مناسبات وهدايا', icon: 'gift', kind: 'want', order: 10 },
  family: { name: 'العائلة', icon: 'people', kind: 'need', order: 11 },
  travel: { name: 'سفر', icon: 'suitcase', kind: 'want', order: 12 },
  charity: { name: 'صدقات', icon: 'heart', kind: 'need', order: 13 },
  other: { name: 'أخرى', icon: 'dots', kind: 'want', order: 14 },
};

export function defaultProfile() {
  return {
    v: 1, onboarded: false, demo: false,
    name: '', title: '', since: todayISO(),
    savingsTarget: 20, budget: 0, usdPer100: 145000, rateLog: {},
    monthStart: 1, digits: 'latn', hideOnOpen: false, opening: 0,
    split: { needs: 50, wants: 30 },
    sources: {},
    categories: DEFAULT_CATEGORIES,
    jars: { emergency: { name: 'صندوق الطوارئ', icon: 'shield', cur: 'IQD', target: 0, order: 1 } },
    bills: {},
    jamiyas: {},
    alertsSeen: {},
    advisorNotes: '',
    notify: { income: true, spending: true, budget: true, savings: true, records: true, debts: true, bills: true, rate: true },
  };
}

const CACHE_KEY = 'daftari.v1';
let DB = null;
let state = { ready: false, mode: 'boot', profile: null, months: {}, debts: {}, lastError: null };
const listeners = new Set();

export function getState() { return state; }
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function setState(patch) {
  state = Object.assign({}, state, patch);
  listeners.forEach((f) => f());
  saveCache();
}
let cacheTimer = null;
function saveCache() {
  clearTimeout(cacheTimer);
  cacheTimer = setTimeout(() => {
    try {
      if (!state.profile) return;
      localStorage.setItem(CACHE_KEY, JSON.stringify({ profile: state.profile, months: state.months, debts: state.debts, at: Date.now() }));
    } catch (e) { /* storage blocked: fine */ }
  }, 250);
}
function loadCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw);
    return v && v.profile ? v : null;
  } catch (e) { return null; }
}
function fail(e) {
  const code = (e && e.code) || 'unavailable';
  setState({ lastError: code });
  try { window.dispatchEvent(new CustomEvent('daftari:error', { detail: code })); } catch (x) { /* ignore */ }
}

// db.update merges nested objects; mirror that locally so the screen matches what the store will hold.
export function deepMerge(base, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return patch;
  const out = Object.assign({}, base && typeof base === 'object' && !Array.isArray(base) ? base : {});
  for (const k of Object.keys(patch)) {
    const v = patch[k];
    out[k] = v && typeof v === 'object' && !Array.isArray(v) ? deepMerge(out[k], v) : v;
  }
  return out;
}

/** Shows the last saved ledger at once (before sign-in or the database answers); the live data replaces it. */
export function preloadCache() {
  if (state.ready) return;
  const cached = loadCache();
  if (cached) setState({ profile: cached.profile, months: cached.months || {}, debts: cached.debts || {}, ready: true, mode: 'cache' });
}

export async function init() {
  const cached = state.mode === 'cache' ? null : loadCache();
  if (cached) setState({ profile: cached.profile, months: cached.months || {}, debts: cached.debts || {}, ready: true, mode: 'cache' });
  let db = null;
  try { db = window.claude && typeof window.claude.use === 'function' ? await window.claude.use('db') : null; } catch (e) { db = null; }
  if (db) startDb(db);
  else setState({ ready: true, mode: 'local' });
}

function startDb(db) {
  DB = db;
  // Changes made while the cached copy was showing go out first, so the live snapshot already holds them.
  const q = queued.splice(0);
  q.forEach((fn) => { write(fn); });
  const got = { profile: false, months: false, debts: false };
  const done = () => { if (got.profile && got.months && got.debts) setState({ ready: true, mode: 'db' }); };
  const onErr = (e) => { fail(e); if (e && (e.code === 'revoked' || e.code === 'not_granted')) setState({ mode: 'local', ready: true }); };
  db.doc('ledger/profile').onSnapshot((s) => { got.profile = true; setState({ profile: s.exists ? s.data() : null }); done(); }, onErr);
  db.collection('months').onSnapshot((qs) => {
    got.months = true;
    const months = {};
    qs.docs.forEach((d) => { if (d.exists) months[d.id] = d.data(); });
    setState({ months });
    done();
  }, onErr);
  db.doc('ledger/debts').onSnapshot((s) => { got.debts = true; const d = s.exists ? s.data() : null; setState({ debts: (d && d.items) || {} }); done(); }, onErr);
}

const queued = [];
async function write(fn) {
  if (!DB) { if (state.mode === 'cache') queued.push(fn); return; }
  try { await fn(); }
  catch (e) {
    if (e && e.code === 'unavailable') {
      await new Promise((r) => setTimeout(r, 400 + Math.random() * 600));
      try { await fn(); } catch (e2) { fail(e2); }
    } else fail(e);
  }
}

export function patchProfile(patch) {
  const cur = state.profile;
  const next = deepMerge(cur || defaultProfile(), patch);
  setState({ profile: next });
  return write(() => (cur ? DB.doc('ledger/profile').update(patch) : DB.doc('ledger/profile').set(next)));
}
/** Alerts the owner has seen, kept per month; the month before last is dropped so the profile never grows. */
export function markSeen(ids) {
  const ym = ymOf(todayISO());
  const add = {};
  (Array.isArray(ids) ? ids : [ids]).forEach((id) => { add[id] = true; });
  return patchProfile({ alertsSeen: { [ym]: add, [ymAdd(ym, -2)]: null } });
}
export function seenNow(p) { const all = (p && p.alertsSeen) || {}; return all[ymOf(todayISO())] || {}; }

export function setProfile(full) {
  setState({ profile: full });
  return write(() => DB.doc('ledger/profile').set(full));
}

function planSnapshot() {
  const p = state.profile || {};
  const plan = {};
  for (const [id, s] of Object.entries(p.sources || {})) if (s && !s.archived) plan[id] = s.expected || 0;
  return plan;
}

/** Add, change (same id) or delete (tx = null) one transaction. */
export function putTx(ym, id, tx) {
  const doc = state.months[ym];
  const base = doc || { ym, plan: planSnapshot(), tx: {} };
  const nextDoc = Object.assign({}, base, { tx: Object.assign({}, base.tx || {}, { [id]: tx }) });
  setState({ months: Object.assign({}, state.months, { [ym]: nextDoc }) });
  return write(async () => {
    if (doc) {
      try { await DB.doc('months/' + ym).update({ tx: { [id]: tx } }); }
      catch (e) { if (e && e.code === 'invalid_argument') await DB.doc('months/' + ym).set(nextDoc); else throw e; }
    } else await DB.doc('months/' + ym).set(nextDoc);
  });
}
export function addTx(tx) {
  const id = uid();
  const full = Object.assign({ at: Date.now() }, tx);
  return putTx(ymOf(full.d), id, full).then(() => id);
}
export function moveTx(oldYm, id, tx) {
  const ym = ymOf(tx.d);
  if (ym === oldYm) return putTx(ym, id, tx);
  return Promise.all([putTx(oldYm, id, null), putTx(ym, id, tx)]);
}

/**
 * Post each جمعية share on its day, once per month. The id is fixed per month (jm-<id>-<YYYY-MM>), so two devices
 * opening the app on the same day write the same row, and a month the owner deleted stays deleted (its id remains,
 * empty). Returns what was posted.
 */
export function autoPostJams(jams, today) {
  const ym = ymOf(today);
  const day = dayOf(today);
  const posted = [];
  for (const j of jams || []) {
    if (!j.auto || !(j.amount > 0) || j.archived) continue;
    let count = j.paidCount;
    for (let m = j.from; m <= ym && m <= j.end && count < j.N; m = ymAdd(m, 1)) {
      const dd = Math.min(Math.max(1, Math.round(j.day || 1)), daysInMonth(m));
      if (m === ym && day < dd) break;
      const id = 'jm-' + j.id + '-' + m;
      const tx = (state.months[m] && state.months[m].tx) || {};
      if (Object.prototype.hasOwnProperty.call(tx, id)) continue;
      if (Object.values(tx).some((t) => t && t.k === 'jam' && t.jam === j.id)) continue;
      const d = m + '-' + String(dd).padStart(2, '0');
      putTx(m, id, { k: 'jam', a: j.amount, c: 'IQD', jam: j.id, d, t: '08:00', at: new Date(d + 'T08:00:00').getTime(), auto: true });
      count++;
      posted.push({ j, ym: m });
    }
  }
  return posted;
}

/** Expected amount from one income source for one month. */
export function setPlan(ym, sourceId, amount) {
  const doc = state.months[ym];
  const base = doc || { ym, plan: planSnapshot(), tx: {} };
  const nextDoc = Object.assign({}, base, { plan: Object.assign({}, base.plan || {}, { [sourceId]: amount }) });
  setState({ months: Object.assign({}, state.months, { [ym]: nextDoc }) });
  return write(async () => {
    if (doc) await DB.doc('months/' + ym).update({ plan: { [sourceId]: amount } });
    else await DB.doc('months/' + ym).set(nextDoc);
  });
}

export function putDebt(id, debt) {
  const had = Object.keys(state.debts || {}).length > 0;
  const next = Object.assign({}, state.debts, { [id]: debt });
  setState({ debts: next });
  return write(async () => {
    if (had) {
      try { await DB.doc('ledger/debts').update({ items: { [id]: debt } }); }
      catch (e) { if (e && e.code === 'invalid_argument') await DB.doc('ledger/debts').set({ items: next }); else throw e; }
    } else await DB.doc('ledger/debts').set({ items: next });
  });
}

/** Replace everything (import, or starting over). */
export async function replaceAll(data) {
  const old = Object.keys(state.months || {});
  const months = data.months || {};
  setState({ profile: data.profile, months, debts: data.debts || {} });
  if (!DB) return;
  try {
    for (const ym of old) if (!months[ym]) await DB.doc('months/' + ym).delete();
    for (const [ym, doc] of Object.entries(months)) await DB.doc('months/' + ym).set(doc);
    if (data.debts && Object.keys(data.debts).length) await DB.doc('ledger/debts').set({ items: data.debts });
    else await DB.doc('ledger/debts').delete();
    if (data.profile) await DB.doc('ledger/profile').set(data.profile);
    else await DB.doc('ledger/profile').delete();
  } catch (e) { fail(e); }
}

export function exportData() {
  return { app: 'daftari', v: 1, exportedAt: new Date().toISOString(), profile: state.profile, months: state.months, debts: state.debts };
}
