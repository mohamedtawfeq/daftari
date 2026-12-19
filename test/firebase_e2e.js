// Firebase mode (docs/index.html, the GitHub Pages copy) against an in-memory stand-in for the Firebase compat SDK.
// Checks: sign-in screen first, wrong password message, sign in, restore a backup on the first screen, data lands
// under users/{uid}/…, adding a movement merges into its month, sign-out row. Run: REACT_LIB=… node test/firebase_e2e.js
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const APP = path.resolve(__dirname, '..');
const LIB = process.env.REACT_LIB || path.resolve(APP, '../ds/project/components/lib');
const NOW = process.env.DAFTARI_NOW || '2026-11-06T12:00:00+03:00';
const seed = JSON.parse(fs.readFileSync(path.join(APP, 'seed/all.json'), 'utf8'));

// A small fake of firebase.auth() + firebase.firestore() (compat API), enough for src/firebase.js.
const FAKE = `(() => {
  const UID = 'u_test_1';
  const store = new Map();
  const subs = new Set();
  let user = null;
  const authSubs = [];
  const clone = (o) => (o == null ? o : JSON.parse(JSON.stringify(o)));
  const merge = (a, b) => { const out = Object.assign({}, a || {}); for (const k of Object.keys(b)) { const v = b[k]; out[k] = v && typeof v === 'object' && !Array.isArray(v) ? merge(out[k], v) : v; } return out; };
  const parent = (p) => p.split('/').slice(0, -1).join('/');
  const allowed = (p) => user && p.startsWith('users/' + user.uid + '/');
  const denied = () => Object.assign(new Error('denied'), { code: 'permission-denied' });
  const dsnap = (p) => ({ id: p.split('/').pop(), exists: store.has(p), data: () => clone(store.get(p)) });
  const emit = () => setTimeout(() => subs.forEach((s) => s.fire()), 0);
  window.__fb = { store, writes: [] };
  window.firebase = {
    apps: [],
    initializeApp(cfg) { this.apps.push(cfg); window.__fb.cfg = cfg; return {}; },
    auth() { return {
      onAuthStateChanged(fn) { authSubs.push(fn); setTimeout(() => fn(user), 50); },
      async signInWithEmailAndPassword(e, p) {
        if (e !== 'me@example.com' || p !== 'secret123') throw Object.assign(new Error('x'), { code: 'auth/invalid-credential' });
        user = { uid: UID, email: e }; authSubs.forEach((f) => f(user));
      },
      async sendPasswordResetEmail() {},
      async signOut() { user = null; authSubs.forEach((f) => f(null)); },
    }; },
    firestore() { return {
      settings() {}, async enablePersistence() {}, async terminate() {}, async clearPersistence() {},
      doc(p) { return {
        onSnapshot(next, err) { const s = { fire: () => (allowed(p) ? next(dsnap(p)) : err && err(denied())) }; subs.add(s); setTimeout(s.fire, 0); return () => subs.delete(s); },
        async get() { return dsnap(p); },
        async set(d, o) { if (!allowed(p)) throw denied(); window.__fb.writes.push({ p, merge: !!(o && o.merge), d: clone(d) }); store.set(p, o && o.merge ? merge(store.get(p), clone(d)) : clone(d)); emit(); },
        async delete() { if (!allowed(p)) throw denied(); store.delete(p); emit(); },
      }; },
      collection(cp) { return {
        onSnapshot(next, err) { const s = { fire: () => { if (!allowed(cp)) { if (err) err(denied()); return; } const docs = [...store.keys()].filter((k) => parent(k) === cp).sort().map(dsnap); next({ docs }); } }; subs.add(s); setTimeout(s.fire, 0); return () => subs.delete(s); },
      }; },
    }; },
  };
})();`;

let failed = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) failed++; };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-IQ', timezoneId: 'Asia/Baghdad' });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date(NOW));
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  if (process.env.DEBUG) page.on('console', (m) => console.log('  [console]', m.type(), m.text().slice(0, 300)));
  if (process.env.DEBUG) page.on('pageerror', (e) => console.log('  [pageerror]', e.message));
  const js = (body) => ({ status: 200, contentType: 'application/javascript', body });
  await page.route('**/*', async (r) => {
    const u = r.request().url();
    if (u.startsWith('https://mohamedtawfeq.github.io/daftari/') && !/\.(png|webmanifest)/.test(u)) return r.fulfill({ status: 200, contentType: 'text/html', body: fs.readFileSync(path.join(APP, 'docs/index.html'), 'utf8') });
    if (u.includes('firebase-app-compat.js')) return r.fulfill(js(FAKE));
    if (u.includes('firebasejs/')) return r.fulfill(js(''));
    if (u.includes('react-dom.production.min.js')) return r.fulfill(js(fs.readFileSync(path.join(LIB, 'react-dom.production.min.js'))));
    if (u.includes('react.production.min.js')) return r.fulfill(js(fs.readFileSync(path.join(LIB, 'react.production.min.js'))));
    return r.abort();
  });

  console.log('\n[1] an old home-screen link still opens, and the first screen is sign-in');
  await page.goto('https://mohamedtawfeq.github.io/daftari/?app=AKfycbTESTtestTESTtestTESTtest123&go=1');
  await page.waitForSelector('#li-email', { timeout: 8000 });
  ok(true, 'sign-in screen');
  if (process.env.SHOTS) { fs.mkdirSync(path.join(APP, 'shots'), { recursive: true }); await page.waitForTimeout(600); await page.screenshot({ path: path.join(APP, 'shots/fb-login.png') }); }
  ok(new URL(page.url()).search === '', 'address tidied: ' + page.url());
  ok((await page.evaluate(() => localStorage.getItem('daftari.oldApp'))) === 'AKfycbTESTtestTESTtestTESTtest123', 'old app id kept on this device');
  ok((await page.evaluate(() => window.__fb.cfg.projectId)) === 'daftari-4a62a', 'config for project daftari-4a62a');

  console.log('\n[2] wrong password, then the right one');
  await page.fill('#li-email', 'me@example.com');
  await page.fill('#li-pass', 'nope');
  await page.click('button[type=submit]');
  await page.waitForSelector('.login-err');
  ok((await page.locator('.login-err').innerText()).includes('غلط'), 'wrong password message');
  await page.fill('#li-pass', 'secret123');
  await page.click('button[type=submit]');
  await page.waitForSelector('.onb-restore', { timeout: 8000 });
  ok(true, 'signed in → first-time screen with restore');
  if (process.env.SHOTS) { await page.waitForTimeout(600); await page.screenshot({ path: path.join(APP, 'shots/fb-onboarding.png'), fullPage: true }); }
  ok((await page.locator('.onb-restore a').count()) === 1, 'link back to the old Sheets version');

  console.log('\n[3] restore a backup made by the old version');
  const backup = path.join(require('os').tmpdir(), 'daftari-backup-test.json');
  fs.writeFileSync(backup, JSON.stringify(Object.assign({ app: 'daftari', v: 1, exportedAt: NOW }, seed)));
  await page.setInputFiles('#onb-import', backup);
  await page.waitForSelector('.page-home', { timeout: 10000 });
  ok(true, 'home screen after restore');
  const keys = await page.evaluate(() => [...window.__fb.store.keys()].sort());
  ok(keys.length && keys.every((k) => k.startsWith('users/u_test_1/')), 'every document under users/{uid}/ (' + keys.length + ')');
  ok(keys.includes('users/u_test_1/ledger/profile') && keys.includes('users/u_test_1/ledger/debts'), 'profile and debts');
  ok(Object.keys(seed.months).every((ym) => keys.includes('users/u_test_1/months/' + ym)), 'all ' + Object.keys(seed.months).length + ' months');
  ok((await page.locator('.sync').first().innerText()).includes('محفوظ'), 'sync badge: ' + (await page.locator('.sync').first().innerText()));

  console.log('\n[4] a change merges into its month instead of replacing it');
  const before = await page.evaluate(() => Object.keys(window.__fb.store.get('users/u_test_1/months/2026-11').tx).length);
  await page.evaluate(() => window.__fb.writes.splice(0));
  await page.evaluate(async () => { const db = await window.claude.use('db'); await db.doc('months/2026-11').update({ tx: { t_new: { k: 'exp', a: 5000, c: 'IQD', cat: 'daily', d: '2026-11-06', t: '10:00', at: 1 } } }); });
  await page.waitForTimeout(200);
  const after = await page.evaluate(() => Object.keys(window.__fb.store.get('users/u_test_1/months/2026-11').tx).length);
  ok(after === before + 1, 'month kept its ' + before + ' movements and got one more');
  ok((await page.evaluate(() => window.__fb.writes[0])).merge === true, 'update is written as set(…, {merge: true})');

  console.log('\n[5] profile shows the account and sign-out');
  await page.evaluate(() => { location.hash = 'profile'; });
  await page.waitForTimeout(700);
  const prof = await page.locator('.page-profile, .screen').first().innerText();
  ok(prof.includes('me@example.com'), 'signed-in email shown');
  ok(prof.includes('تسجيل الخروج'), 'sign-out row');
  await page.locator('button.row', { hasText: 'تسجيل الخروج' }).click();
  await page.waitForSelector('#li-email', { timeout: 8000 });
  ok((await page.evaluate(() => localStorage.getItem('daftari.v1'))) === null, 'signed out → sign-in screen, local copy cleared');
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));

  console.log('\n[6] reopening: the saved copy paints before the Firebase SDK has even loaded');
  {
    const c2 = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-IQ', timezoneId: 'Asia/Baghdad' });
    const p2 = await c2.newPage();
    await p2.clock.setFixedTime(new Date(NOW));
    const errs = [];
    p2.on('pageerror', (e) => errs.push(e.message));
    const cache = JSON.stringify({ profile: seed.profile, months: seed.months, debts: seed.debts || {}, at: 1 });
    await p2.addInitScript((c) => { if (!sessionStorage.getItem('x')) { sessionStorage.setItem('x', 1); localStorage.setItem('daftari.fb.uid', 'u_test_1'); localStorage.setItem('daftari.v1', c); } }, cache);
    const js2 = (body) => ({ status: 200, contentType: 'application/javascript', body });
    await p2.route('**/*', async (r) => {
      const u = r.request().url();
      if (u.startsWith('https://mohamedtawfeq.github.io/daftari/') && !/\.(png|webmanifest)/.test(u)) return r.fulfill({ status: 200, contentType: 'text/html', body: fs.readFileSync(path.join(APP, 'docs/index.html'), 'utf8') });
      if (u.includes('firebasejs/')) { await new Promise((res) => setTimeout(res, 2500)); return r.fulfill(js2(u.includes('app-compat') ? FAKE : '')); }
      if (u.includes('react-dom.production.min.js')) return r.fulfill(js2(fs.readFileSync(path.join(LIB, 'react-dom.production.min.js'))));
      if (u.includes('react.production.min.js')) return r.fulfill(js2(fs.readFileSync(path.join(LIB, 'react.production.min.js'))));
      return r.abort();
    });
    const t0 = Date.now();
    await p2.goto('https://mohamedtawfeq.github.io/daftari/', { waitUntil: 'commit' });
    await p2.waitForSelector('.onx-hero', { timeout: 2400 }).catch(() => null);
    const ms = Date.now() - t0;
    ok(ms < 2400 && (await p2.locator('.onx-hero').count()) === 1, 'home from the saved copy in ' + ms + 'ms (SDK still loading)');
    await p2.waitForSelector('#li-email', { timeout: 6000 }).catch(() => null);
    ok((await p2.locator('#li-email').count()) === 1, 'then the real check runs: not signed in here → sign-in screen');
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
    await c2.close();
  }

  await browser.close();
  console.log(failed ? '\n' + failed + ' FAILED' : '\nALL PASSED');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
