// Firebase mode. When دفتري is opened from GitHub Pages (docs/index.html), the page sets window.DAFTARI_FIREBASE and
// loads the Firebase compat SDK. This file signs the owner in (email + password, sign-up is off in the console) and
// provides the small part of window.claude the app uses (db, downloads) on top of Cloud Firestore.
// Every document lives under users/{uid}/…, the only path the security rules allow:
//   users/{uid}/ledger/profile   users/{uid}/ledger/debts   users/{uid}/months/{YYYY-MM}
// Firestore keeps its own offline copy (IndexedDB), so changes show at once and reach the server when online.

let active = false;
let fs = null;
let uidNow = '';
let pending = 0;
let auth = { state: 'checking', email: '' };
let snap = { status: 'loading', pending: 0 };
const authSubs = new Set();
const statusSubs = new Set();

export const isFirebase = () => active;
export const firebaseAuth = () => auth;
export function onFirebaseAuth(fn) { authSubs.add(fn); return () => authSubs.delete(fn); }
export const firebaseStatus = () => snap;
export function onFirebaseStatus(fn) { statusSubs.add(fn); return () => statusSubs.delete(fn); }

function setAuth(next) { auth = next; authSubs.forEach((f) => { try { f(); } catch (e) { /* ignore */ } }); }
function setStatus(status) {
  if (snap.status === status && snap.pending === pending) return;
  snap = { status, pending };
  statusSubs.forEach((f) => { try { f(); } catch (e) { /* ignore */ } });
}
function refreshStatus() {
  const online = typeof navigator === 'undefined' || navigator.onLine !== false;
  setStatus(pending ? (online ? 'saving' : 'offline') : 'saved');
}

/** Firestore error codes use dashes; the store expects the claude db codes. */
function mapErr(e) {
  const c = String((e && e.code) || '');
  const code = c === 'permission-denied' || c === 'unauthenticated' ? 'not_granted'
    : c === 'resource-exhausted' ? 'quota_exceeded'
      : c === 'invalid-argument' ? 'invalid_argument'
        : 'unavailable';
  return { code, message: (e && e.message) || c };
}

function track(p) {
  pending++;
  refreshStatus();
  return p.then(
    (v) => { pending--; refreshStatus(); return v; },
    (e) => { pending--; refreshStatus(); throw mapErr(e); },
  );
}

const full = (path) => 'users/' + uidNow + '/' + path;
const wrapDoc = (s) => ({ id: s.id, exists: !!s.exists, data: () => s.data() });

function docRef(path) {
  const ref = fs.doc(full(path));
  return {
    id: path.split('/').pop(),
    path,
    onSnapshot(next, error) {
      return ref.onSnapshot((s) => next(wrapDoc(s)), (e) => { if (error) error(mapErr(e)); });
    },
    async get() { return wrapDoc(await ref.get()); },
    // A local write lands in Firestore's offline copy and the listeners at once; the promise waits for the server.
    set(data) { return track(ref.set(data)); },
    // The store's update merges nested objects (deepMerge); set with merge does the same in Firestore,
    // and also works when the document isn't there yet.
    update(patch) { return track(ref.set(patch, { merge: true })); },
    delete() { return track(ref.delete()); },
  };
}

function colRef(path) {
  const ref = fs.collection(full(path));
  return {
    onSnapshot(next, error) {
      return ref.onSnapshot((qs) => {
        const docs = qs.docs.map(wrapDoc);
        next({ docs, size: docs.length, empty: !docs.length });
      }, (e) => { if (error) error(mapErr(e)); });
    },
  };
}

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

/** The page carries the config; Apps Script and Claude pages don't. */
export function firebaseWanted() {
  try { return !!(window.DAFTARI_FIREBASE && window.firebase && typeof window.firebase.initializeApp === 'function'); } catch (e) { return false; }
}

/**
 * Starts Firebase mode: shows the sign-in screen until the owner is signed in, then hands the db to the app and calls
 * start() once. Returns false (and does nothing) when the page isn't a Firebase page.
 */
export function startFirebase(start) {
  if (!firebaseWanted()) return false;
  const fb = window.firebase;
  if (!fb.apps.length) fb.initializeApp(window.DAFTARI_FIREBASE);
  active = true;
  fs = fb.firestore();
  try { fs.settings({ ignoreUndefinedProperties: true, merge: true }); } catch (e) { /* settings already applied */ }
  // Offline copy shared by all open tabs. If the browser refuses (private mode), Firestore still works online.
  const ready = fs.enablePersistence({ synchronizeTabs: true }).catch(() => null);
  window.addEventListener('online', refreshStatus);
  window.addEventListener('offline', refreshStatus);
  let started = false;
  fb.auth().onAuthStateChanged((user) => {
    if (!user) {
      if (started) { location.reload(); return; } // signed out elsewhere: start clean
      setAuth({ state: 'out', email: '' });
      return;
    }
    // Another account than the one this browser last used: never show that one's cached ledger.
    try {
      const last = localStorage.getItem('daftari.fb.uid');
      if (last && last !== user.uid) localStorage.removeItem('daftari.v1');
      localStorage.setItem('daftari.fb.uid', user.uid);
    } catch (e) { /* storage blocked: fine */ }
    uidNow = user.uid;
    setAuth({ state: 'in', email: user.email || '' });
    if (started) return;
    started = true;
    const db = { doc: docRef, collection: colRef };
    const downloads = { save: async ({ filename, data }) => saveFile(filename, data) };
    window.claude = {
      use: async (name) => {
        if (name === 'db') return db;
        if (name === 'downloads') return downloads;
        return null; // no advisor chat here yet (it needs a server for the key)
      },
    };
    refreshStatus();
    ready.then(() => start());
  });
  return true;
}

function authMsg(e) {
  const c = String((e && e.code) || '');
  if (/invalid-credential|wrong-password|user-not-found|invalid-login/.test(c)) return 'الإيميل أو كلمة السر غلط.';
  if (/invalid-email/.test(c)) return 'اكتب الإيميل صح.';
  if (/too-many-requests/.test(c)) return 'محاولات هواية. انتظر شوية وجرب مرة ثانية.';
  if (/network/.test(c)) return 'ماكو إنترنت. تأكد من الاتصال وجرب مرة ثانية.';
  if (/user-disabled/.test(c)) return 'هذا الحساب موقوف.';
  return 'ما گدرنا ندخل. جرب مرة ثانية.';
}

export async function signIn(email, password) {
  try { await window.firebase.auth().signInWithEmailAndPassword(String(email).trim(), password); return null; }
  catch (e) { return authMsg(e); }
}

export async function resetPassword(email) {
  try { await window.firebase.auth().sendPasswordResetEmail(String(email).trim()); return null; }
  catch (e) { return authMsg(e); }
}

/** Signs out and forgets this browser's copy of the ledger. */
export async function signOut() {
  try { localStorage.removeItem('daftari.v1'); } catch (e) { /* ignore */ }
  try { await fs.terminate(); await fs.clearPersistence(); } catch (e) { /* the offline copy stays; rules still guard the server */ }
  try { await window.firebase.auth().signOut(); } catch (e) { /* ignore */ }
  location.reload();
}
