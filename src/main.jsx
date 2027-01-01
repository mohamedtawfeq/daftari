/** @jsx h */
/** @jsxFrag Fragment */
const { createElement: h, Fragment, useState, useEffect, useMemo, useRef, useSyncExternalStore } = React;
import { AppCtx } from './appctx.js';
import { LOGO } from './logo.js';
import { init, preloadCache, subscribe, getState, replaceAll, markSeen, seenNow, autoPostJams } from './store.js';
import { compute, alerts as buildAlerts } from './calc.js';
import { setDigits, todayISO, fmt, digits, reduceMotion, daysInMonth } from './util.js';
import { ToastHost, toast } from './ui.jsx';
import { Sidebar, TabBar, NAV, Ambient } from './shell.jsx';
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
const TAB_IDS = NAV.filter((n) => n.tab).map((n) => n.id);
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

/** One page of the strip. The live page gets the live app value; pages beside it a frozen one, and are inert. */
const Slot = React.memo(function Slot({ C, value, className, dir, side }) {
  return (
    <AppCtx.Provider value={value}>
      <div className={className} data-dir={dir} aria-hidden={side ? 'true' : undefined} inert={side ? '' : undefined}><C /></div>
    </AppCtx.Provider>
  );
});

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

  // ---------- pager: the tab pages sit side by side like one strip ----------
  // The pages next to this one (RTL: the next tab on the left) are drawn ahead of time, quietly, once the page has
  // settled, so a swipe only moves them. A swipe or a tap on another tab slides the strip, and the page it lands on
  // simply stays: no fade, nothing redrawn. Pages beside the live one get a frozen app value (they don't redraw
  // when a sheet opens), and they are inert.
  const [peeks, setPeeks] = useState({ prev: null, next: null });
  const peeksRef = useRef(peeks); peeksRef.current = peeks;
  const frozenRef = useRef(null);
  // drawn ahead on touch screens (from the start), or once the screen is first touched
  // (an automated test browser waits for a real touch, so its page lookups see just the live page)
  const [pre, setPre] = useState(() => { try { return !navigator.webdriver && window.matchMedia('(pointer: coarse)').matches; } catch (e) { return false; } });
  const pg = useRef({ busy: false, drag: false });
  const P = pg.current;
  const htmlEl = document.documentElement;
  const mainPad = () => { const m = document.getElementById('main'); return (m && parseFloat(getComputedStyle(m).paddingTop)) || 0; };
  P.peekEl = (side) => document.querySelector('#main > .screen.is-peek.is-' + side);
  P.show = (r, side) => {
    htmlEl.classList.add('is-paging');
    if (peeksRef.current[side] !== r) ReactDOM.flushSync(() => setPeeks((p) => Object.assign({}, p, { [side]: r })));
    const el = P.peekEl(side);
    if (el) el.style.top = (window.scrollY + mainPad()) + 'px';
  };
  P.slide = (x, ms, ease) => {
    const main = document.getElementById('main'); if (!main) return;
    main.style.transition = ms ? 'transform ' + Math.round(ms) + 'ms ' + (ease || 'cubic-bezier(.32,.72,0,1)') : 'none';
    main.style.transform = x ? 'translate3d(' + x.toFixed(1) + 'px,0,0)' : '';
  };
  P.pill = (p) => { const bar = document.querySelector('.tabbar'); if (!bar) return; if (p) bar.style.setProperty('--p', String(p)); else bar.style.removeProperty('--p'); };
  P.commit = (r) => {
    const cur = routeRef.current;
    const ti = TAB_IDS.indexOf(r), ci = TAB_IDS.indexOf(cur);
    // the page we leave stays drawn beside the new one when it is its neighbour; the other side fills in later
    const keep = { prev: ci === ti - 1 ? cur : null, next: ci === ti + 1 ? cur : null };
    ReactDOM.flushSync(() => { pending.current = null; setEnter({ dir: 'pager', vt: false }); setParams({}); setRoute(r); setPeeks(keep); });
    document.querySelectorAll('#main > .screen').forEach((el) => { el.style.top = ''; });
    window.scrollTo(0, 0);
    P.slide(0, 0);
    P.pill(0);
    htmlEl.classList.remove('is-paging', 'is-swiping');
    P.busy = false;
    if (location.hash.replace('#', '') !== r) { try { location.hash = r; } catch (e) { /* ignore */ } }
  };
  P.cancel = (ms) => {
    htmlEl.classList.remove('is-swiping');
    P.pill(0);
    P.slide(0, ms, 'cubic-bezier(.32,.72,0,1)');
    setTimeout(() => { if (P.drag) return; P.slide(0, 0); htmlEl.classList.remove('is-paging'); P.busy = false; }, ms + 20);
  };
  P.canPage = (r) => {
    const bar = document.querySelector('.tabbar');
    return TAB_IDS.includes(r) && TAB_IDS.includes(routeRef.current) && r !== routeRef.current && !reduceMotion()
      && !!bar && getComputedStyle(bar).display !== 'none';
  };
  /** A tap on another tab: slide the strip to it. */
  P.tapTo = (r) => {
    if (P.busy) return;
    const from = TAB_IDS.indexOf(routeRef.current), to = TAB_IDS.indexOf(r);
    const side = to > from ? 'next' : 'prev';
    P.busy = true;
    P.show(r, side);
    P.pill(to - from);
    const W = window.innerWidth;
    requestAnimationFrame(() => P.slide(side === 'next' ? W : -W, 380));
    setTimeout(() => P.commit(r), 400);
  };
  useEffect(() => {
    // draw the neighbours once the page has settled, as low-priority work that a touch can interrupt
    const i = TAB_IDS.indexOf(route);
    if (!pre || i < 0) { setPeeks((p) => (p.prev || p.next ? { prev: null, next: null } : p)); return undefined; }
    const want = { prev: TAB_IDS[i - 1] || null, next: TAB_IDS[i + 1] || null };
    let t = 0;
    const fill = () => {
      if (P.busy || P.drag) { t = setTimeout(fill, 300); return; }
      React.startTransition(() => setPeeks((p) => (p.prev === want.prev && p.next === want.next ? p : want)));
    };
    t = setTimeout(fill, 420);
    return () => clearTimeout(t);
  }, [route, pre]);
  useEffect(() => {
    // Swipe sideways: the page follows the finger 1:1 with its neighbour beside it. Past about a third of the screen,
    // or a flick, it carries on at the finger's own speed; otherwise it eases back. Scrolling up and down, sideways
    // scrollers, inputs, open sheets and the screen edges (the browser's own back swipe) are left alone.
    let g = null;
    const scrollsX = (el) => {
      for (let n = el; n && n !== document.body; n = n.parentElement) {
        if (n.scrollWidth > n.clientWidth + 2) { const o = getComputedStyle(n).overflowX; if (o === 'auto' || o === 'scroll') return true; }
      }
      return false;
    };
    const start = (e) => {
      g = null;
      if (!pg.current.pre) { pg.current.pre = true; setPre(true); } // a no-op when already on
      if (P.busy || e.touches.length !== 1 || htmlEl.classList.contains('has-sheet') || reduceMotion()) return;
      const i = TAB_IDS.indexOf(routeRef.current);
      const t = e.target;
      if (i < 0 || !t.closest || !t.closest('#main') || t.closest('input, textarea, select, [contenteditable], .photo-view, [data-noswipe]')) return;
      const p0 = e.touches[0];
      if (p0.clientX < 20 || p0.clientX > window.innerWidth - 20) return;
      g = { x: p0.clientX, y: p0.clientY, axis: null, dx: 0, i, side: null, lt: performance.now(), lx: p0.clientX, v: 0, t: e.target };
    };
    const move = (e) => {
      if (!g) return;
      const p0 = e.touches[0];
      const dx = p0.clientX - g.x, dy = p0.clientY - g.y;
      if (!g.axis) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        const bar = document.querySelector('.tabbar');
        if (Math.abs(dx) < Math.abs(dy) * 1.15 || scrollsX(g.t) || !bar || getComputedStyle(bar).display === 'none') { g = null; return; }
        g.axis = 'x'; g.x = p0.clientX - Math.sign(dx); P.drag = true;
        htmlEl.classList.add('is-swiping');
      }
      if (e.cancelable) e.preventDefault();
      const now = performance.now();
      const inst = (p0.clientX - g.lx) / Math.max(1, now - g.lt);
      g.v = 0.6 * g.v + 0.4 * inst; g.lx = p0.clientX; g.lt = now;
      const d = p0.clientX - g.x;
      g.dx = d;
      const side = d > 0 ? 'next' : 'prev';
      const to = TAB_IDS[g.i + (d > 0 ? 1 : -1)];
      if (to && g.side !== side) { g.side = side; P.show(to, side); }
      if (!to) g.side = null;
      const W = window.innerWidth;
      // at the first/last tab the page gives a little, harder the further you pull
      P.slide(to ? d : Math.sign(d) * W * 0.12 * (1 - Math.exp(-Math.abs(d) / (W * 0.35))) * 2, 0);
      P.pill(to ? Math.max(-1, Math.min(1, d / W)).toFixed(3) : 0);
    };
    const end = () => {
      if (!g) return;
      const s = g; g = null; P.drag = false;
      if (s.axis !== 'x') return;
      htmlEl.classList.remove('is-swiping');
      const W = window.innerWidth;
      const dir = s.dx > 0 ? 1 : -1;
      const to = TAB_IDS[s.i + dir];
      const v = Math.abs(s.v), along = Math.sign(s.v) === dir;
      P.busy = true;
      if (to && s.side && (Math.abs(s.dx) > W * 0.3 || (along && v > 0.35 && Math.abs(s.dx) > 24))) {
        // carry on at the finger's speed: this curve starts 3.2× its average speed, so pick the time to match
        const rest = W - Math.abs(s.dx);
        const ms = along && v > 0.2 ? Math.max(170, Math.min(420, (3.2 * rest) / v)) : Math.max(220, Math.min(420, (rest / W) * 520));
        P.pill(dir);
        P.slide(dir * W, ms, 'cubic-bezier(.25,.8,.3,1)');
        setTimeout(() => P.commit(to), ms + 20);
        return;
      }
      P.cancel(Math.max(200, Math.min(380, (Math.abs(s.dx) / W) * 600)));
    };
    document.addEventListener('touchstart', start, { passive: true });
    document.addEventListener('touchmove', move, { passive: false });
    document.addEventListener('touchend', end);
    document.addEventListener('touchcancel', end);
    return () => {
      document.removeEventListener('touchstart', start);
      document.removeEventListener('touchmove', move);
      document.removeEventListener('touchend', end);
      document.removeEventListener('touchcancel', end);
    };
  }, []);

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
    if (!p && pg.current.canPage(r)) { pg.current.tapTo(r); return; }
    if (location.hash.replace('#', '') !== r) { try { location.hash = r; } catch (e) { /* ignore */ } }
    go(r, p);
  }
  // A page showing a past month (المصاريف / الواردات) tells us so: «+» then adds to that month (its last day).
  const viewYm = useRef(null);
  function viewMonth(ym) { viewYm.current = ym || null; }
  function openAdd(preset) {
    const p = Object.assign({}, preset || {});
    const v = viewYm.current;
    if (!p.date && v && ctx && v < ctx.ym) p.date = v + '-' + String(daysInMonth(v)).padStart(2, '0');
    setSheet({ kind: 'add', preset: p, n: Date.now() });
  }
  function openTx(tx) { setSheet({ kind: 'add', edit: tx, n: Date.now() }); }
  function openEdit(what, id, value, extra) { setSheet(Object.assign({ kind: 'edit', what, id, value, n: Date.now() }, extra || {})); }
  function openSheet(s) { setSheet(Object.assign({ n: Date.now() }, s)); }
  function closeSheet() { setSheet(null); }
  function startFresh() { setSheet(null); replaceAll({ profile: null, months: {}, debts: {} }); try { location.hash = 'home'; } catch (e) { /* ignore */ } }

  if (isFirebase() && fbAuth.state === 'out') return <><Ambient /><Login /><ToastHost /></>;
  if (!st.ready) return <Boot />;
  if (st.ready && (!st.profile || st.profile.onboarded === false)) return <><Ambient /><Onboarding /><ToastHost /></>;
  if (!ctx) return <Boot />;

  const app = { st, ctx, route, params, nav, sheet, openAdd, viewMonth, openTx, openEdit, openSheet, closeSheet, hide, setHide, alerts: alertList, seen, unseen, startFresh };
  const SCREENS = { home: Home, activity: Activity, income: Income, expenses: Expenses, savings: Savings, advisor: Advisor, debts: Debts, profile: Profile };
  const Screen = SCREENS[route] || Home;
  // the pages beside the live one see a frozen app: they redraw when the data changes, not when a sheet opens
  const fz = frozenRef.current;
  if (!fz || fz.ctx !== ctx || fz.hide !== hide || fz.route !== route || fz.st !== st) frozenRef.current = Object.assign({}, app);
  const slots = [<Slot key={route + JSON.stringify(params)} C={Screen} value={app} className="screen" dir={enter.dir} />];
  ['prev', 'next'].forEach((side) => {
    const r = peeks[side];
    if (r && r !== route && SCREENS[r] && TAB_IDS.includes(route)) slots.push(<Slot key={r + '{}'} C={SCREENS[r]} value={frozenRef.current} className={'screen is-peek is-' + side} dir="pager" side={side} />);
  });
  return (
    <AppCtx.Provider value={app}>
      <Ambient />
      {st.mode === 'cache' ? <div className="sync-line" aria-hidden="true" /> : null}
      <div className={'app' + (hide ? ' is-hidden' : '')}>
        <Sidebar />
        <main className="main" id="main">
          {slots}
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
