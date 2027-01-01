/** @jsx h */
/** @jsxFrag Fragment */
const { createElement: h, Fragment, useState, useEffect, useMemo, useRef, useSyncExternalStore } = React;
import { AppCtx } from './appctx.js';
import { LOGO } from './logo.js';
import { init, preloadCache, subscribe, getState, replaceAll, markSeen, seenNow, autoPostJams } from './store.js';
import { compute, alerts as buildAlerts } from './calc.js';
import { setDigits, todayISO, fmt, digits } from './util.js';
import { ToastHost, toast } from './ui.jsx';
import { Sidebar, TabBar, NAV, Ambient, useSwipeTabs } from './shell.jsx';
import { AddSheet, AlertsSheet, EditSheet } from './sheets.jsx';
import { PhotoSheet } from './photo.jsx';
import { CalcSheet } from './calculator.jsx';
import { whenGoogleReady } from './google.js';
import { startFirebase, isFirebase, firebaseAuth, onFirebaseAuth } from './firebase.js';
import { Login } from './login.jsx';
import { startSheetBackup } from './sheetbackup.js';
import { Onboarding } from './onboarding.jsx';
import { Home } from './screens/home.jsx';
import { Activity } from './screens/activity.jsx';
import { Income } from './screens/income.jsx';
import { Expenses } from './screens/expenses.jsx';
import { Savings } from './screens/savings.jsx';
import { Advisor } from './screens/advisor.jsx';
import { Debts } from './screens/debts.jsx';
import { Profile } from './screens/profile.jsx';

const ROUTES = NAV.map((n) => n.id);
const ORDER = Object.fromEntries(ROUTES.map((r, i) => [r, i]));
const routeFromHash = () => { const r = (location.hash || '').replace('#', ''); return ROUTES.includes(r) ? r : 'home'; };

function Boot() {
  return (
    <div className="boot" aria-busy="true" aria-label="يحمّل دفترك">
      <div className="boot-orb">
        <svg viewBox="0 0 112 112" aria-hidden="true">
          <defs><linearGradient id="bootg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#FFB27A" /><stop offset="1" stopColor="#FF6B2C" /></linearGradient></defs>
          <circle className="trk" cx="56" cy="56" r="52" /><circle className="arc" cx="56" cy="56" r="52" />
        </svg>
        <img src={LOGO} alt="" />
      </div>
      <div className="boot-name">دفتري</div>
      <div className="boot-dots"><i /><i /><i /></div>
    </div>
  );
}

function App() {
  const st = useSyncExternalStore(subscribe, getState);
  const fbAuth = useSyncExternalStore(onFirebaseAuth, firebaseAuth);
  const [route, setRoute] = useState(routeFromHash());
  const [params, setParams] = useState({});
  const [sheet, setSheet] = useState(null);
  const [hide, setHide] = useState(false);
  const [day, setDay] = useState(todayISO());
  const [enter, setEnter] = useState({ dir: 'same', vt: false });
  const routeRef = useRef(route);
  routeRef.current = route;
  const pending = useRef(null); // the route a running transition is heading to
  const hideInit = useRef(false);
  const toldAlert = useRef(false);

  useEffect(() => {
    const onHash = () => { const r = routeFromHash(); if (r !== routeRef.current && r !== pending.current) go(r, {}); };
    window.addEventListener('hashchange', onHash);
    const t = setInterval(() => { const d = todayISO(); setDay((old) => (old === d ? old : d)); }, 60000);
    const onFocus = () => setDay(todayISO());
    window.addEventListener('focus', onFocus);
    const onErr = (e) => { const c = e.detail; toast(c === 'quota_exceeded' ? 'وصلت حد التخزين. صدّر نسخة احتياطية وامسح أشهر قديمة.' : 'ما انحفظ آخر تغيير. تأكد من الاتصال وجرب مرة ثانية.', { icon: 'alert', tone: 'warn' }); };
    window.addEventListener('daftari:error', onErr);
    let toldSheet = 0;
    const onSheet = (e) => {
      const n = Number(e.detail) || 0;
      if (!n || n === toldSheet) return;
      toldSheet = n;
      toast(n === 1 ? 'فيه سطر بملف الشيت ما گدرت أقراه. صحح تاريخه أو مبلغه أو نوعه.' : 'فيه ' + digits(String(n)) + ' أسطر بملف الشيت ما گدرت أقراها. صحح التاريخ أو المبلغ أو النوع.', { icon: 'alert', tone: 'warn' });
    };
    window.addEventListener('daftari:sheet-invalid', onSheet);
    return () => { window.removeEventListener('hashchange', onHash); clearInterval(t); window.removeEventListener('focus', onFocus); window.removeEventListener('daftari:error', onErr); window.removeEventListener('daftari:sheet-invalid', onSheet); };
  }, []);

  if (st.profile) setDigits(st.profile.digits);
  const ctx = useMemo(() => (st.profile && st.profile.onboarded !== false ? compute(st, day) : null), [st.profile, st.months, st.debts, day]);
  const alertList = useMemo(() => (ctx ? buildAlerts(ctx) : []), [ctx]);
  const seen = ctx ? seenNow(ctx.p) : {};
  const unseen = alertList.filter((a) => !seen[a.id]).length;

  useEffect(() => {
    if (ctx && !hideInit.current) { hideInit.current = true; if (ctx.p.hideOnOpen) setHide(true); }
  }, [ctx]);

  // جمعية shares are taken from the salary on their day: post them without asking, once per month.
  const jamKey = ctx ? ctx.jams.map((j) => j.id + ':' + j.paidCount + ':' + (j.auto ? 1 : 0) + ':' + j.from).join('|') + '|' + day : '';
  useEffect(() => {
    if (!ctx || !st.ready || st.mode === 'cache' || st.mode === 'boot') return;
    const posted = autoPostJams(ctx.jams, ctx.today);
    if (!posted.length) return;
    const last = posted[posted.length - 1].j;
    toast('انستقطع قسط «' + (last.name || 'الجمعية') + '» ' + fmt(last.amount) + ' د.ع' + (posted.length > 1 ? ' (' + digits(String(posted.length)) + ' أقساط)' : ''), { icon: 'jamiya' });
  }, [jamKey, st.ready, st.mode]);
  useEffect(() => {
    if (!ctx || toldAlert.current || !st.ready || st.mode === 'cache' || st.mode === 'boot') return;
    toldAlert.current = true;
    let shown = false;
    try { shown = sessionStorage.getItem('daftari.toast') === day; } catch (e) { shown = false; }
    const first = alertList.find((a) => !seen[a.id] && a.tone !== 'good') || alertList.find((a) => !seen[a.id]);
    if (first && !shown) {
      setTimeout(() => toast(first.title, { icon: first.icon, tone: first.tone === 'warn' ? 'warn' : null, ms: 6000, action: 'التفاصيل', run: () => { markSeen(first.id); nav(first.route); } }), 900);
      try { sessionStorage.setItem('daftari.toast', day); } catch (e) { /* ignore */ }
    }
  }, [ctx, st.mode, st.ready]);

  const navRef = useRef(null);
  navRef.current = (r) => nav(r);
  useSwipeTabs(routeRef, navRef);

  useEffect(() => {
    const onKey = (e) => {
      const tag = (e.target && e.target.tagName) || '';
      if (sheet || tag === 'INPUT' || tag === 'TEXTAREA' || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'n' || e.key === '+' || e.key === 'ى') { e.preventDefault(); openAdd(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  // Page changes: one short CSS slide-in on the new page only (no full-page snapshot), so a tap answers at once.
  function go(r, p) {
    const cur = routeRef.current;
    const dir = ORDER[r] === ORDER[cur] ? 'same' : ORDER[r] > ORDER[cur] ? 'fwd' : 'back';
    pending.current = null;
    window.scrollTo(0, 0);
    setEnter({ dir, vt: false }); setParams(p || {}); setRoute(r);
  }
  function nav(r, p) {
    if (location.hash.replace('#', '') !== r) { try { location.hash = r; } catch (e) { /* ignore */ } }
    go(r, p);
  }
  function openAdd(preset) { setSheet({ kind: 'add', preset: preset || {}, n: Date.now() }); }
  function openTx(tx) { setSheet({ kind: 'add', edit: tx, n: Date.now() }); }
  function openEdit(what, id, value, extra) { setSheet(Object.assign({ kind: 'edit', what, id, value, n: Date.now() }, extra || {})); }
  function openSheet(s) { setSheet(Object.assign({ n: Date.now() }, s)); }
  function closeSheet() { setSheet(null); }
  function startFresh() { setSheet(null); replaceAll({ profile: null, months: {}, debts: {} }); try { location.hash = 'home'; } catch (e) { /* ignore */ } }

  if (isFirebase() && fbAuth.state === 'out') return <><Ambient /><Login /><ToastHost /></>;
  if (!st.ready) return <Boot />;
  if (st.ready && (!st.profile || st.profile.onboarded === false)) return <><Ambient /><Onboarding /><ToastHost /></>;
  if (!ctx) return <Boot />;

  const app = { st, ctx, route, params, nav, sheet, openAdd, openTx, openEdit, openSheet, closeSheet, hide, setHide, alerts: alertList, seen, unseen, startFresh };
  const Screen = { home: Home, activity: Activity, income: Income, expenses: Expenses, savings: Savings, advisor: Advisor, debts: Debts, profile: Profile }[route] || Home;
  return (
    <AppCtx.Provider value={app}>
      <Ambient />
      {st.mode === 'cache' ? <div className="sync-line" aria-hidden="true" /> : null}
      <div className={'app' + (hide ? ' is-hidden' : '')}>
        <Sidebar />
        <main className="main" id="main">
          <div className="screen" data-dir={enter.dir} key={route + JSON.stringify(params)}>
            <Screen />
          </div>
        </main>
        <TabBar />
        <AddSheet />
        <EditSheet />
        <AlertsSheet />
        <PhotoSheet />
        <CalcSheet />
        <ToastHost />
      </div>
    </AppCtx.Provider>
  );
}

try { document.documentElement.lang = 'ar'; document.documentElement.dir = 'rtl'; } catch (e) { /* ignore */ }
const root = document.getElementById('root');
ReactDOM.createRoot(root).render(<App />);
if (window.DAFTARI_FIREBASE) {
  // Firebase page: its SDK loads deferred, so the last saved ledger paints first (for an owner who signed in before).
  try { if (localStorage.getItem('daftari.fb.uid')) preloadCache(); } catch (e) { /* storage blocked */ }
  const go = () => { if (!startFirebase(init)) init(); };
  if (window.firebase || document.readyState !== 'loading') go(); else document.addEventListener('DOMContentLoaded', go, { once: true });
} else if (!startFirebase(init)) whenGoogleReady(init);
startSheetBackup();
