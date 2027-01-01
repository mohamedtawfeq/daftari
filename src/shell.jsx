/** @jsx h */
/** @jsxFrag Fragment */
const { createElement: h, Fragment, useState, useEffect, useRef } = React;
import { Icon } from './icons.jsx';
import { useApp } from './appctx.js';
import { IconBtn, Avatar, cx, Btn } from './ui.jsx';
import { reduceMotion } from './util.js';
import { isGoogle, googleStatus, onGoogleStatus } from './google.js';
import { isFirebase, firebaseStatus, onFirebaseStatus } from './firebase.js';

export const NAV = [
  { id: 'home', label: 'الرئيسية', icon: 'home', tab: true },
  { id: 'activity', label: 'الحركات', icon: 'list' },
  { id: 'income', label: 'الواردات', icon: 'income', tab: true },
  { id: 'expenses', label: 'المصاريف', icon: 'receipt', tab: true },
  { id: 'savings', label: 'الادخار', icon: 'jar', tab: true },
  { id: 'advisor', label: 'التحليل', icon: 'spark', tab: true },
  { id: 'debts', label: 'الديون', icon: 'debts' },
  { id: 'profile', label: 'البروفايل', icon: 'user' },
];

/** iOS large title that hands over to a compact translucent bar once it scrolls away. */
export function Header({ title, overline, children, actions, navTitle, titleClass }) {
  const app = useApp();
  const titleRef = useRef(null);
  const navRef = useRef(null);
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const el = titleRef.current;
    if (!el || !('IntersectionObserver' in window)) return undefined;
    // The navbar sits under the status bar, so the title counts as hidden once it passes both.
    const nav = navRef.current;
    const top = 52 + ((nav && parseFloat(getComputedStyle(nav).top)) || 0);
    const io = new IntersectionObserver(([e]) => setCompact(!e.isIntersecting), { rootMargin: '-' + Math.round(top) + 'px 0px 0px 0px', threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const p = app.ctx.p;
  return (
    <>
      <div className={cx('navbar', compact && 'is-compact')} ref={navRef}>
        <div className="navbar-in">
          <span className="navbar-title" aria-hidden={!compact}>{navTitle || title}</span>
          <div className="navbar-actions">
            {actions}
            <IconBtn icon={app.hide ? 'eye-off' : 'eye'} label={app.hide ? 'اظهر المبالغ' : 'اخفِ المبالغ'} onClick={() => app.setHide(!app.hide)} aria-pressed={app.hide} />
            <IconBtn icon="bell" label="التنبيهات" badge={app.unseen} onClick={() => app.openSheet({ kind: 'alerts' })} />
            <button type="button" className="avatar-btn only-phone" aria-label="البروفايل" onClick={() => app.nav('profile')}>
              <Avatar name={p.name} photo={p.photo} size={34} />
            </button>
          </div>
        </div>
      </div>
      <header className="phead">
        {overline ? <p className="phead-over">{overline}</p> : null}
        <h1 className={cx('phead-title', titleClass)} ref={titleRef}>{title}</h1>
        {children ? <div className="phead-extra">{children}</div> : null}
      </header>
    </>
  );
}

export function Sidebar() {
  const app = useApp();
  const { ctx, route } = app;
  return (
    <aside className="sidebar" aria-label="القائمة">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true"><i /><i /><i /></span>
        <span className="brand-name">دفتري</span>
      </div>
      <Btn kind="primary" icon="plus" block onClick={() => app.openAdd()}>إضافة حركة</Btn>
      <nav className="side-nav">
        {NAV.map((n) => (
          <button key={n.id} type="button" className={cx('side-link', route === n.id && 'is-on')} aria-current={route === n.id ? 'page' : undefined} onClick={() => app.nav(n.id)}>
            <Icon name={n.icon} size={21} fill={route === n.id} />
            <span>{n.label}</span>
          </button>
        ))}
      </nav>
      <div className="side-foot">
        <button type="button" className="side-me" onClick={() => app.nav('profile')}>
          <Avatar name={ctx.p.name} photo={ctx.p.photo} size={36} />
          <span><b>{ctx.p.name || 'اكتب اسمك'}</b><small>{ctx.p.title || 'البروفايل'}</small></span>
        </button>
        <SyncBadge />
      </div>
    </aside>
  );
}

export function SyncBadge() {
  const app = useApp();
  const g = React.useSyncExternalStore(onGoogleStatus, googleStatus);
  const f = React.useSyncExternalStore(onFirebaseStatus, firebaseStatus);
  const mode = app.st.mode;
  const db = mode === 'db';
  if (isFirebase()) {
    const wait = f.status === 'offline';
    const text = wait ? 'ينتظر الإنترنت حتى يحفظ' : f.status === 'saving' ? 'يحفظ…' : 'محفوظ بحسابك';
    return (
      <span className={cx('sync', wait ? 'sync-local' : 'sync-on', f.status === 'saving' && 'is-busy')} title={wait ? 'التغييرات محفوظة على الجهاز وتنرسل أول ما يرجع الإنترنت' : 'بياناتك محفوظة بحسابك وتتزامن بين أجهزتك'}>
        <Icon name={wait ? 'wifi' : 'cloud'} size={15} />
        {text}
      </span>
    );
  }
  if (isGoogle()) {
    const wait = g.status === 'offline';
    const text = wait ? 'ينتظر الإنترنت حتى يحفظ' : g.status === 'saving' ? 'يحفظ بالشيت…' : g.status === 'loading' ? 'يجيب من الشيت…' : 'محفوظ بـ Google Sheets';
    return (
      <span className={cx('sync', wait ? 'sync-local' : 'sync-on', g.status === 'saving' && 'is-busy')} title={wait ? 'التغييرات محفوظة على الجهاز وتنرسل للشيت أول ما يرجع الإنترنت' : 'بياناتك بملف Google Sheets بحسابك'}>
        <Icon name={wait ? 'wifi' : 'cloud'} size={15} />
        {text}
      </span>
    );
  }
  return (
    <span className={cx('sync', db ? 'sync-on' : 'sync-local')} title={db ? 'محفوظ ومتزامن بين أجهزتك' : 'محفوظ على هذا الجهاز فقط'}>
      <Icon name={db ? 'cloud' : 'phone'} size={15} />
      {db ? 'متزامن بين أجهزتك' : mode === 'cache' ? 'يتزامن…' : 'على هذا الجهاز فقط'}
    </span>
  );
}

/**
 * Swipe the page sideways to move through the tab-bar pages in their order. The app is right-to-left, so the next
 * tab sits to the left: dragging right brings it in, dragging left goes back. The page follows the finger (with a
 * soft pull at the first and last tab) and the focus pill in the tab bar slides along; letting go past ~70px, or a
 * quick flick, switches page, otherwise it springs back. Sideways scrollers, inputs, sheets and the screen edges
 * (the browser's own back swipe) are left alone.
 */
export function useSwipeTabs(routeRef, navRef) {
  useEffect(() => {
    const TABS = NAV.filter((n) => n.tab).map((n) => n.id);
    const html = document.documentElement;
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let g = null;
    const scrollsX = (el) => {
      for (let n = el; n && n !== document.body; n = n.parentElement) {
        if (n.scrollWidth > n.clientWidth + 2) { const o = getComputedStyle(n).overflowX; if (o === 'auto' || o === 'scroll') return true; }
      }
      return false;
    };
    const paint = (main, x, op, tr) => {
      if (!main) return;
      main.style.transition = tr || '';
      main.style.transform = x ? 'translate3d(' + x.toFixed(1) + 'px,0,0)' : '';
      main.style.opacity = op == null ? '' : String(op);
    };
    const start = (e) => {
      g = null;
      if (e.touches.length !== 1 || html.classList.contains('has-sheet')) return;
      const i = TABS.indexOf(routeRef.current);
      const t = e.target;
      if (i < 0 || !t.closest || !t.closest('#main') || t.closest('input, textarea, select, [contenteditable], .photo-view, [data-noswipe]') || scrollsX(t)) return;
      const p = e.touches[0];
      if (p.clientX < 20 || p.clientX > window.innerWidth - 20) return;
      g = { x: p.clientX, y: p.clientY, t: performance.now(), axis: null, dx: 0, i, main: document.getElementById('main'), bar: document.querySelector('.tabbar') };
    };
    const move = (e) => {
      if (!g) return;
      const p = e.touches[0];
      const dx = p.clientX - g.x, dy = p.clientY - g.y;
      if (!g.axis) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        if (Math.abs(dx) < Math.abs(dy) * 1.2) { g = null; return; } // a scroll, not a swipe
        g.axis = 'x';
        html.classList.add('is-swiping');
      }
      if (e.cancelable) e.preventDefault();
      g.dx = dx;
      const dir = dx > 0 ? 1 : -1;
      const can = !!TABS[g.i + dir];
      if (!reduce) paint(g.main, can ? dx * 0.42 : dx * 0.14, can ? 1 - Math.min(0.4, Math.abs(dx) / 520) : null);
      if (g.bar) g.bar.style.setProperty('--p', can ? (dir * Math.min(1, Math.abs(dx) / (window.innerWidth * 0.55))).toFixed(3) : '0');
    };
    const end = () => {
      if (!g) return;
      const s = g; g = null;
      if (s.axis !== 'x') return;
      html.classList.remove('is-swiping');
      const v = Math.abs(s.dx) / Math.max(1, performance.now() - s.t);
      const dir = s.dx > 0 ? 1 : -1;
      const to = TABS[s.i + dir];
      if (to && (Math.abs(s.dx) > 70 || (Math.abs(s.dx) > 28 && v > 0.45))) {
        if (s.bar) s.bar.style.setProperty('--p', String(dir)); // the pill springs on to the new tab right away
        if (!reduce) paint(s.main, dir * 90, 0, 'transform .13s cubic-bezier(.4,0,1,1), opacity .13s linear');
        setTimeout(() => {
          paint(s.main, 0, null);
          navRef.current(to);
          requestAnimationFrame(() => requestAnimationFrame(() => { if (s.bar) s.bar.style.removeProperty('--p'); }));
        }, reduce ? 0 : 120);
        return;
      }
      if (s.bar) s.bar.style.removeProperty('--p');
      paint(s.main, 0, null, 'transform .34s cubic-bezier(.2,.9,.3,1.15), opacity .25s ease');
      setTimeout(() => { if (s.main && !g) s.main.style.transition = ''; }, 360);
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
}

export function TabBar() {
  const app = useApp();
  const tabs = NAV.filter((n) => n.tab);
  const idx = tabs.findIndex((n) => n.id === app.route);
  return (
    <>
      <nav className="tabbar" aria-label="التنقل">
        {/* One focus pill that slides to the tapped tab (spring), stretching a touch on the way; the inner part is
            keyed by the tab so its stretch replays on every move. */}
        <span className={cx('tab-pill', idx < 0 && 'is-off')} style={{ '--i': Math.max(0, idx) }} aria-hidden="true"><i key={idx} /></span>
        {tabs.map((n) => (
          <button key={n.id} type="button" className={cx('tab', app.route === n.id && 'is-on')} aria-current={app.route === n.id ? 'page' : undefined} onClick={() => app.nav(n.id)}>
            <Icon name={n.icon} size={25} fill={app.route === n.id} />
            <span>{n.label}</span>
          </button>
        ))}
      </nav>
      <button type="button" className="fab" aria-label="إضافة حركة" onClick={() => app.openAdd()}>
        <Icon name="plus" size={28} stroke={2.4} />
      </button>
    </>
  );
}

/**
 * The background: plain black with small soft specks drifting slowly upward. Each speck sits at its own depth:
 * nearer ones are a little larger, brighter and quicker, with a faint glow; all of them sway and twinkle gently.
 * One canvas at 30 fps; a single still frame with reduced motion.
 */
export const Ambient = React.memo(function Ambient() {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
    if (!ctx) return undefined;
    const still = reduceMotion();
    const FPS = 30;
    let w = 0, hh = 0, dpr = 1, parts = [], raf = 0, last = 0;
    const t0 = performance.now();
    const glow = document.createElement('canvas');
    glow.width = glow.height = 64;
    const gc = glow.getContext && glow.getContext('2d');
    if (gc) {
      const g = gc.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, 'rgba(255,255,255,0.5)');
      g.addColorStop(0.3, 'rgba(255,255,255,0.14)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      gc.fillStyle = g;
      gc.fillRect(0, 0, 64, 64);
    }
    const part = (anywhere) => {
      const z = Math.random();
      return {
        x: Math.random() * w, y: anywhere ? Math.random() * hh : hh + 12, z,
        r: 0.6 + z * 1.25, v: 4 + z * 9 + Math.random() * 2, a: 0.22 + z * 0.43,
        ph: Math.random() * 6.283, sw: 3 + z * 10, sf: 0.16 + Math.random() * 0.22, tf: 0.5 + Math.random() * 0.9,
      };
    };
    const resize = () => {
      const ow = w, oh = hh;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = window.innerWidth; hh = window.innerHeight;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(hh * dpr);
      canvas.style.width = w + 'px'; canvas.style.height = hh + 'px';
      const n = Math.round(Math.min(84, Math.max(36, (w * hh) / 9000)));
      if (ow && oh) parts.forEach((q) => { q.x *= w / ow; q.y *= hh / oh; });
      while (parts.length < n) parts.push(part(true));
      parts.length = n;
    };
    const draw = (now, dt) => {
      const t = (now - t0) / 1000;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, hh);
      ctx.fillStyle = 'rgb(236,236,242)';
      for (const q of parts) {
        if (!still) {
          q.y -= q.v * dt;
          if (q.y < -12) Object.assign(q, part(false));
        }
        const x = q.x + Math.sin(t * q.sf + q.ph) * q.sw;
        const tw = still ? 0.85 : 0.7 + 0.3 * Math.sin(t * q.tf + q.ph * 2);
        const edge = Math.max(0, Math.min(1, (q.y + 12) / (hh * 0.12))) * Math.max(0, Math.min(1, (hh + 12 - q.y) / 80));
        const al = q.a * tw * edge;
        if (al < 0.01) continue;
        if (q.z > 0.55 && gc) {
          const s = q.r * 9;
          ctx.globalAlpha = al * 0.55;
          ctx.drawImage(glow, x - s / 2, q.y - s / 2, s, s);
        }
        ctx.globalAlpha = al;
        ctx.beginPath();
        ctx.arc(x, q.y, q.r, 0, 6.2832);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };
    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      if (now - last < 1000 / FPS - 3) return;
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / FPS;
      last = now;
      draw(now, dt);
    };
    let rt = 0;
    const onResize = () => { clearTimeout(rt); rt = setTimeout(() => { resize(); if (still) draw(performance.now(), 0); }, 120); };
    resize();
    if (still) draw(performance.now(), 0); else raf = requestAnimationFrame(loop);
    window.addEventListener('resize', onResize);
    return () => { cancelAnimationFrame(raf); clearTimeout(rt); window.removeEventListener('resize', onResize); };
  }, []);
  return <div className="ambient" aria-hidden="true"><canvas ref={ref} /></div>;
});

export function DemoBanner() {
  const app = useApp();
  const [ask, setAsk] = useState(false);
  if (!app.ctx.p.demo) return null;
  return (
    <div className="demo">
      <Icon name="spark" size={18} />
      {!ask ? (
        <>
          <span>هذي <b>بيانات تجريبية</b> حتى تشوف شلون يشتغل كل شي.</span>
          <button type="button" className="link" onClick={() => setAsk(true)}>ابدأ ببياناتي</button>
        </>
      ) : (
        <>
          <span>نمسح البيانات التجريبية ونبدأ من الصفر؟</span>
          <div className="demo-actions">
            <Btn size="sm" kind="danger" onClick={() => { setAsk(false); app.startFresh(); }}>إي، امسحها</Btn>
            <Btn size="sm" kind="ghost" onClick={() => setAsk(false)}>لا</Btn>
          </div>
        </>
      )}
    </div>
  );
}
