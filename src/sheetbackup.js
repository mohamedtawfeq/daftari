// Firebase version only: after changes, send a full copy to the owner's Google Sheet («نظام حساباتي»),
// so there is always a readable backup in tables. The link code is "<deployment id>.<secret>" and lives
// in the profile (Firestore, private); it is never sent to the sheet itself.
import { subscribe, getState, exportData } from './store.js';
import { isFirebase } from './firebase.js';
import { toast } from './ui.jsx';

const KEY = 'daftari.sheetBackup';
const WAIT = 20000;
let timer = 0;
let lastSent = '';
let busy = false;
const subs = new Set();

export function backupStatus() {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; }
}
function setStatus(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* private mode */ }
  subs.forEach((fn) => { try { fn(s); } catch (e) { /* ignore */ } });
}
export function onBackupStatus(fn) { subs.add(fn); return () => subs.delete(fn); }

export function parseLink(code) {
  // Tolerant: the owner may paste the whole log line (Arabic text, timestamp,
  // hidden RTL marks, line breaks). Keep printable ASCII only, then find the code.
  const s = String(code || '').replace(/[^\x21-\x7E]/g, '');
  const m = /(?:^|[^A-Za-z0-9_-])([A-Za-z0-9_-]{20,120})\.([0-9a-f]{32,128})(?![0-9a-f])/.exec(s);
  return m ? { dep: m[1], token: m[2] } : null;
}

function payload() {
  const d = exportData();
  if (d.profile && d.profile.sheetBackup) { d.profile = Object.assign({}, d.profile); delete d.profile.sheetBackup; }
  return d;
}

/** Send now. force = overwrite even if the copy is much smaller than what the sheet has. */
export async function backupNow(force) {
  const st = getState();
  const link = parseLink(st.profile && st.profile.sheetBackup && st.profile.sheetBackup.link);
  if (!link || busy) return null;
  busy = true;
  const data = payload();
  const body = JSON.stringify({ token: link.token, data, force: !!force });
  try {
    const res = await fetch('https://script.google.com/macros/s/' + link.dep + '/exec', {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body, redirect: 'follow',
    });
    const out = await res.json();
    if (out.ok) {
      lastSent = JSON.stringify(data.months) + JSON.stringify(data.debts) + JSON.stringify(data.profile);
      setStatus({ at: out.at || new Date().toISOString(), tx: out.tx });
    } else if (out.code === 'shrink') {
      setStatus(Object.assign(backupStatus(), { err: 'shrink' }));
      toast('بياناتك نقصت كلش عن آخر نسخة بالشيت، فما كتبنا فوقها.', { icon: 'alert', tone: 'warn', ms: 12000, action: 'اكتب فوقها', run: () => backupNow(true) });
    } else {
      setStatus(Object.assign(backupStatus(), { err: out.code || 'error' }));
      if (out.code === 'auth') toast('رمز ربط الشيت غلط. صلّحه من الملف الشخصي.', { icon: 'alert', tone: 'warn' });
    }
    return out;
  } catch (e) {
    setStatus(Object.assign(backupStatus(), { err: 'net' }));
    return null;
  } finally {
    busy = false;
  }
}

/** Watch the store and send a copy 20 s after the last change. */
export function startSheetBackup() {
  subscribe(() => {
    if (!isFirebase()) return;
    const st = getState();
    if (!st.profile || !(st.profile.sheetBackup && st.profile.sheetBackup.link)) return;
    const d = payload();
    const sig = JSON.stringify(d.months) + JSON.stringify(d.debts) + JSON.stringify(d.profile);
    if (sig === lastSent) return;
    clearTimeout(timer);
    timer = setTimeout(() => backupNow(false), WAIT);
  });
}
