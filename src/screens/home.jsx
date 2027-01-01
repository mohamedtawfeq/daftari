/** @jsx h */
/** @jsxFrag Fragment */
const { createElement: h, Fragment, useState, useRef } = React;
import { Icon } from '../icons.jsx';
import { useApp } from '../appctx.js';
import { Amount, Ticker, Btn, Chip, IconBtn, toast, cx } from '../ui.jsx';
import { Header, DemoBanner, SyncBadge } from '../shell.jsx';
import { TxRow } from './common.jsx';
import { Commitments } from './activity.jsx';
import { useCategoryOrder } from '../sheets.jsx';
import { plan, forecast, commitments, billsDue, catName, txIQD } from '../calc.js';
import { addTx, putTx, markSeen } from '../store.js';
import { visitDua, DUAS } from '../duas.js';
import { fmt, fmtUSD, digits, pct, WEEKDAYS, weekday, ymName, ymShort, ymAdd, ymOf, dayOf, daysInMonth, parseNum, nowTime, plural, compact, ltr } from '../util.js';

/**
 * The home title: a dua for رزق and بركة, a different one each time the app opens. It sits in exactly the box the
 * old greeting used, on one line, and every dua gets the same size: the size at which the longest one fits this
 * screen (capped), measured again once the calligraphic font arrives and when the width changes.
 */
const DUA_MAX = 24;
const DUA_MIN = 12;
function duaSize(room) {
  const probe = document.createElement('span');
  probe.className = 'dua dua-probe';
  probe.style.fontSize = '100px';
  document.body.appendChild(probe);
  let widest = 0;
  DUAS.forEach((d) => { probe.textContent = d.t; widest = Math.max(widest, probe.getBoundingClientRect().width); });
  probe.remove();
  if (!widest || !room) return DUA_MAX;
  return Math.max(DUA_MIN, Math.min(DUA_MAX, Math.floor(100 * (room / widest) * 0.97 * 10) / 10));
}
function DuaTitle() {
  const dua = visitDua();
  const ref = useRef(null);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const box = el.parentElement;
    let raf = 0;
    let lastRoom = -1;
    const fit = (force) => {
      const room = box.clientWidth;
      if (!force && room === lastRoom) return;
      lastRoom = room;
      el.style.fontSize = duaSize(room) + 'px';
    };
    const later = (force) => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => fit(force === true)); };
    fit(true);
    const ro = 'ResizeObserver' in window ? new ResizeObserver(() => later(false)) : null;
    if (ro) ro.observe(box);
    // Show it once the calligraphic font is in (or after a moment without it), so the size never jumps on screen.
    const show = () => { if (!el.dataset.ready) { fit(true); el.dataset.ready = '1'; } };
    const wait = setTimeout(show, 1200);
    const all = DUAS.map((d) => d.t).join(' ');
    if (document.fonts && document.fonts.load) document.fonts.load('400 24px Amiri', all).then(show, show);
    else show();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => later(true), () => {});
    return () => { cancelAnimationFrame(raf); clearTimeout(wait); if (ro) ro.disconnect(); };
  }, []);
  return <span ref={ref} className="dua" lang="ar" title={dua.src}>{dua.t}</span>;
}

const TIER_TABS = ['السيولة', 'مع المدخرات', 'الكاملة'];
const TIER_LABELS = ['السيولة', 'مع المدخرات', 'ميزانيتك الكاملة'];

/** The balance card: one big light number (three levels of "how much do I have"), this month's spending as thin day columns. */
function Hero() {
  const app = useApp();
  const { ctx, hide } = app;
  const [tier, setTier] = useState(0);
  const [copied, setCopied] = useState(-1);
  const liquid = ctx.balance;
  const saved = ctx.savingsIQD;
  const owed = ctx.owedToMe + ctx.jamHeld;
  const vals = [liquid, liquid + saved, liquid + saved + owed];
  const v = vals[tier];
  const money = (x) => (hide ? '•••' : fmt(x));
  const notes = [
    liquid < 0 ? 'فلوسك الدوّارة · بالسالب' : 'فلوسك الدوّارة · جاهزة للصرف',
    saved > 0 ? ltr('+' + money(saved)) + ' بالحصالات' : 'ماكو مدخرات بعد',
    owed > 0 ? ltr('+' + money(owed)) + ' تطلبها من الناس' + (ctx.jamHeld > 0 ? ' والجمعية' : '') + (ctx.iOwe > 0 ? ' · ' + ltr(money(ctx.iOwe)) + ' عليك' : '') : 'محد يطلبك شي هسه',
  ];
  // Copy the number shown (السيولة / مع المدخرات / الكاملة) as the owner reads it, e.g. «386,690».
  const copy = () => {
    const text = (v < 0 ? '-' : '') + fmt(Math.abs(v));
    const done = () => { setCopied(tier); setTimeout(() => setCopied(-1), 1600); toast('انسخ رقم ' + TIER_LABELS[tier] + ': ' + text + ' د.ع', { icon: 'copy' }); };
    const fallback = () => {
      try { const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); done(); }
      catch (e) { toast('ما كدرت أنسخ، جرب مرة ثانية', { icon: 'alert', tone: 'warn' }); }
    };
    try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback); else fallback(); } catch (e) { fallback(); }
  };
  const s = ctx.stats[ctx.ym];
  const spentDays = Object.keys(s.byDay).map((k) => s.byDay[k]);
  const top = Math.sqrt(Math.max(1, ...spentDays));
  const cols = Array.from({ length: ctx.dim }, (_, i) => {
    const d = i + 1;
    const x = s.byDay[d] || 0;
    const kind = d === ctx.day ? 'now' : d > ctx.day ? 'later' : x ? 'spent' : 'quiet';
    const hgt = kind === 'now' ? 30 : kind === 'later' ? 5 : kind === 'spent' ? 16 + Math.round((36 * Math.sqrt(x)) / top) : 8;
    return { d, kind, hgt };
  });
  return (
    <section className="onx-hero-wrap span-6" aria-label="رصيدك">
      <div className="card onx-hero">
        <div className="onx-ember" aria-hidden="true" />
        <div className="onx-hero-top">
          <span className="onx-hero-lbl">
            {TIER_LABELS[tier]}
            <button type="button" className={cx('onx-copy', copied === tier && 'is-done')} onClick={copy} aria-label={'انسخ رقم ' + TIER_LABELS[tier]}>
              <Icon name={copied === tier ? 'check' : 'copy'} size={17} />
            </button>
          </span>
          <SyncBadge />
        </div>
        <div className="onx-hero-num">
          <Ticker v={Math.abs(v)} hide={hide} size="hero" from0 sign={v < 0 ? '−' : ''} />
          {hide ? null : <span className="onx-usd">{ltr('≈ $' + fmtUSD(Math.abs(v) / ctx.rate))}</span>}
        </div>
        <button type="button" className="onx-days" onClick={() => app.nav('expenses')} aria-label={'مصاريف ' + ymName(ctx.ym) + ' يوم بيوم'}>
          {cols.map((c) => (
            <span key={c.d} className={'onx-day is-' + c.kind}>
              <i className="onx-day-dot" />
              <i className="onx-day-bar" style={{ height: c.hgt + 'px', animationDelay: (0.15 + c.d * 0.02).toFixed(2) + 's' }} />
            </span>
          ))}
        </button>
      </div>
      <p className="onx-caption">كل عمود يوم من {ymName(ctx.ym)} · طوله على قد صرفك · البرتقالي اليوم</p>
      <div className="onx-seg" role="group" aria-label="مستوى الرصيد">
        {TIER_TABS.map((t, i) => (
          <button key={t} type="button" className={cx('onx-seg-b', tier === i && 'is-on')} aria-pressed={tier === i} onClick={() => setTier(i)}>{t}</button>
        ))}
      </div>
      <p className="onx-note">{notes[tier]}</p>
    </section>
  );
}

/** A thin arc that ends in a glowing dot: frac of the circle, from the top, clockwise. */
function Arc({ frac, size = 76, r = 33, id }) {
  const c = size / 2;
  const f = Math.max(0.001, Math.min(0.999, frac));
  const th = f * 2 * Math.PI;
  const ex = c + r * Math.sin(th), ey = c - r * Math.cos(th);
  return (
    <svg width={size} height={size} viewBox={'0 0 ' + size + ' ' + size} aria-hidden="true" className="onx-arc">
      <defs><linearGradient id={id} gradientUnits="userSpaceOnUse" x1={c} y1={c - r} x2={ex} y2={ey}><stop offset="0" stopColor="#FF5A1F" /><stop offset="1" stopColor="#FFC24D" /></linearGradient></defs>
      <circle cx={c} cy={c} r={r} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="1.5" />
      <path className="onx-draw" pathLength="100" d={'M' + c + ' ' + (c - r) + ' A' + r + ' ' + r + ' 0 ' + (f > 0.5 ? 1 : 0) + ' 1 ' + ex.toFixed(2) + ' ' + ey.toFixed(2)} fill="none" stroke={'url(#' + id + ')'} strokeWidth="2.5" strokeLinecap="round" />
      <circle cx={ex} cy={ey} r="7" fill="rgba(255,194,77,0.22)" />
      <circle cx={ex} cy={ey} r="3.5" className="onx-arc-dot" />
    </svg>
  );
}

function Today() {
  const app = useApp();
  const { ctx, hide } = app;
  const s = ctx.stats[ctx.ym];
  const pl = plan(ctx);
  const income = Math.max(s.inc, s.incExp);
  const elapsed = Math.round((ctx.day / ctx.dim) * 100);
  const spent = income > 0 ? Math.round((s.exp / income) * 100) : null;
  const left = ctx.daysLeft + 1;
  const diff = spent == null ? 0 : elapsed - spent;
  const insight = spent == null ? 'سجّل وارداتك حتى أحسبلك وتيرة صرفك.'
    : diff > 0 ? 'صرفك أهدأ من أيام الشهر بـ ' + digits(String(diff)) + ' نقاط. كمّل هيج.'
      : diff < 0 ? 'صرفك أسرع من أيام الشهر بـ ' + digits(String(-diff)) + ' نقاط. خفّف شوية.'
        : 'صرفك ماشي ويا أيام الشهر بالضبط.';
  return (
    <button type="button" className="card onx-card onx-today span-6" onClick={() => app.nav('advisor')}>
      <span className="onx-today-top">
        <span className="onx-col">
          <span className="onx-lbl">تكدر تصرف اليوم</span>
          <Amount v={pl.perDay} size="xl" hide={hide} tone={pl.perDay <= 0 ? 'acc' : null} />
          <span className="onx-sub">بعد الفواتير والادخار</span>
        </span>
        <span className="onx-ring" role="img" aria-label={'باقي ' + plural(left, 'يوم', 'يومين', 'أيام', 'يوم') + ' من الشهر'}>
          <Arc frac={left / ctx.dim} id="onx-ring-g" />
          <span className="onx-ring-in"><b>{digits(String(left))}</b><small>يوم</small></span>
        </span>
      </span>
      <span className="onx-pace">
        <span className="onx-pace-row"><span>مضى من الشهر</span><b>{pct(elapsed)}</b></span>
        <span className="onx-track"><i style={{ width: elapsed + '%' }} /></span>
        {spent != null ? <>
          <span className="onx-pace-row"><span>صرفت من واردك</span><b className="acc">{pct(spent)}</b></span>
          <span className="onx-track is-acc"><i style={{ width: Math.min(100, spent) + '%' }} /></span>
        </> : null}
      </span>
      <span className="onx-insight">{insight}</span>
    </button>
  );
}

/** Money in vs money out this month, added up day by day (time runs right to left), with the month-end projection dotted. */
function MonthChart() {
  const app = useApp();
  const { ctx, hide } = app;
  const s = ctx.stats[ctx.ym];
  const fc = forecast(ctx);
  const incDay = {};
  s.txs.forEach((t) => { if (t.k === 'inc') { const d = dayOf(t.d); incDay[d] = (incDay[d] || 0) + txIQD(t, ctx.rate); } });
  const W = 310, B = 110;
  const mx = Math.max(1, s.inc, s.exp, fc.projExp) * 1.04;
  const x = (d) => W - ((d - 1) / Math.max(1, ctx.dim - 1)) * W;
  const y = (v) => B - (v / mx) * 98;
  const path = (byDay) => {
    let c = 0, out = '';
    for (let d = 1; d <= ctx.day; d++) {
      c += byDay[d] || 0;
      out += d === 1 ? 'M' + x(1).toFixed(1) + ' ' + y(c).toFixed(1) : ' H' + x(d).toFixed(1) + ' V' + y(c).toFixed(1);
    }
    return { d: out, end: c };
  };
  const pi = path(incDay), pe = path(s.byDay);
  const tx = x(ctx.day);
  const income = Math.max(s.inc, s.incExp);
  const left = s.inc - s.exp;
  return (
    <section className="card onx-card onx-month span-6" aria-label={ymName(ctx.ym)}>
      <div className="onx-head">
        <h2>{ymName(ctx.ym)}</h2>
        <span className="onx-sub">باقي <b className={left < 0 ? 'neg' : ''}>{hide ? '•••' : (left < 0 ? '−' : '') + fmt(Math.abs(left))}</b> د.ع</span>
      </div>
      <svg className="onx-chart" viewBox={'0 -14 ' + W + ' 138'} role="img" aria-label={'الوارد والصرف المتراكم بـ' + ymName(ctx.ym) + ' لحد اليوم'}>
        <line x1="0" y1={y(mx / 1.04).toFixed(1)} x2={W} y2={y(mx / 1.04).toFixed(1)} className="onx-grid" />
        <line x1="0" y1={B} x2={W} y2={B} className="onx-grid is-base" />
        <line x1={tx} y1="-2" x2={tx} y2={B} className="onx-today-line" />
        <text x={tx} y="-6" textAnchor="middle" className="onx-chart-t">اليوم</text>
        {ctx.day < ctx.dim ? <path d={'M' + tx + ' ' + y(pe.end) + ' L0 ' + y(fc.projExp)} className="onx-proj" /> : null}
        <path d={pi.d} pathLength="100" className="onx-draw onx-line-in" />
        <path d={pe.d} pathLength="100" className="onx-draw onx-line-out" />
        <circle cx={tx} cy={y(pi.end)} r="3.5" className="onx-pt-in" />
        <circle cx={tx} cy={y(pe.end)} r="8" className="onx-pt-halo" />
        <circle cx={tx} cy={y(pe.end)} r="4" className="onx-pt-out" />
      </svg>
      <div className="onx-legend">
        <span className="onx-col"><span className="onx-lbl"><i className="sw" />{'دخلت' + (s.incExp ? ' · ' + pct(Math.min(999, (s.inc / s.incExp) * 100)) + ' من المتوقع' : '')}</span><Amount v={s.inc} sign="+" hide={hide} size="lg" /></span>
        <span className="onx-col"><span className="onx-lbl"><i className="sw is-acc" />طلعت لحد اليوم</span><Amount v={s.exp} sign="−" hide={hide} size="lg" /></span>
      </div>
      <p className="onx-sub">{income ? 'المنقّط هو المتوقع لآخر الشهر: ' + (hide ? '•••' : compact(fc.projExp)) : 'المنقّط هو المتوقع لآخر الشهر'}</p>
    </section>
  );
}

function Tiles() {
  const app = useApp();
  const { ctx, hide } = app;
  const s = ctx.stats[ctx.ym];
  const open = ctx.debts.filter((d) => !d.isolated && d.left > 0).length;
  const tot = ctx.owedToMe + ctx.iOwe;
  const inc = Math.max(s.inc, s.incExp);
  const tgt = (inc * ctx.target) / 100;
  const saved = Math.max(0, s.save);
  const prog = tgt > 0 ? Math.min(1, saved / tgt) : 0;
  return (
    <div className="onx-pair span-6">
      <button type="button" className="card onx-card onx-tile" onClick={() => app.nav('debts')}>
        <span className="onx-head"><b>الديون</b><Icon name="chev-l" size={16} /></span>
        <span className="onx-col"><span className="onx-lbl">تطلب</span><Amount v={ctx.owedToMe} sign={ctx.owedToMe ? '+' : ''} hide={hide} size="lg" /></span>
        <span className="onx-col"><span className="onx-lbl">عليك</span><Amount v={ctx.iOwe} sign={ctx.iOwe ? '−' : ''} hide={hide} size="lg" tone={ctx.iOwe > 0 ? 'acc' : null} /></span>
        <span className="onx-split" aria-hidden="true"><i style={{ flexGrow: tot ? ctx.owedToMe : 1 }} />{ctx.iOwe ? <i className="is-acc" style={{ flexGrow: ctx.iOwe }} /> : null}</span>
        <span className="onx-sub">{open ? plural(open, 'دين مفتوح', 'دينين مفتوحين', 'ديون مفتوحة', 'دين مفتوح') : 'ماكو ديون مفتوحة'}</span>
      </button>
      <button type="button" className="card onx-card onx-tile" onClick={() => app.nav('savings')}>
        <span className="onx-head"><b>الادخار</b><Icon name="chev-l" size={16} /></span>
        <span className="onx-save"><Amount v={saved} hide={hide} size="xl" />{tgt ? <small>من {hide ? '•••' : fmt(tgt)}</small> : null}</span>
        <span className="onx-sub">{ctx.target ? 'هدفك ' + pct(ctx.target) + ' من دخلك' : 'حدد هدف الادخار من البروفايل'}</span>
        <svg className="onx-trackbox" viewBox="0 0 133 44" aria-hidden="true">
          <rect x="1" y="1" width="131" height="42" rx="21" className="onx-tb-bg" />
          {prog > 0 ? <rect x="1" y="1" width="131" height="42" rx="21" pathLength="100" className="onx-tb-fg" style={{ strokeDasharray: (prog * 100).toFixed(1) + ' 100' }} /> : null}
          <circle cx="132" cy="22" r="8" className="onx-pt-halo" />
          <circle cx="132" cy="22" r="4" className="onx-pt-out" />
        </svg>
      </button>
    </div>
  );
}

const pad2 = (n) => String(n).padStart(2, '0');
function daysUntil(today, ym, day) {
  const [y, m] = ym.split('-').map(Number);
  const [ty, tm, td] = today.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, day) - Date.UTC(ty, tm - 1, td)) / 86400000);
}

/** What's due next: what's left of this month's bills, جمعية and installments; when that's all paid, next month's. */
function Upcoming() {
  const app = useApp();
  const { ctx, hide } = app;
  // This month's bills sit in the checklist above; this only looks ahead once they're all paid.
  if (commitments(ctx).left.length) return null;
  let ym = ctx.ym;
  let items = [];
  {
    ym = ymAdd(ctx.ym, 1);
    items = billsDue(ctx, ym).map((b) => ({ key: 'b' + b.id, name: b.name, amount: b.iqd, day: Math.max(1, b.day || 1) }));
    ctx.jams.filter((j) => !j.done && j.schedule.some((x) => x.ym === ym)).forEach((j) => items.push({ key: 'j' + j.id, name: j.name || 'الجمعية', amount: j.amount, day: j.dueDay || 1, j }));
  }
  if (!items.length) return null;
  items.sort((a, b) => a.day - b.day);
  const shown = items.slice(0, 3);
  return (
    <section className="onx-next span-6" aria-label="الجاية">
      <div className="onx-head"><h2>الجاية</h2><button type="button" className="link" onClick={() => app.nav('activity')}>كل الفواتير</button></div>
      <div className="onx-caps" role="list">
        {shown.map((it, i) => {
          const n = daysUntil(ctx.today, ym, Math.min(it.day, daysInMonth(ym)));
          const step = it.j ? it.j.schedule.findIndex((x) => x.ym === ym) + 1 : 0;
          const when = n <= 0 ? 'اليوم' : n === 1 ? 'باچر' : 'بعد ' + plural(n, 'يوم', 'يومين', 'أيام', 'يوم');
          return (
            <button key={it.key} type="button" role="listitem" className={cx('onx-cap', i === 0 && 'is-hot')} onClick={() => app.nav('activity')}>
              <span className="onx-date"><b>{digits(String(it.day))}</b><small>{ymShort(ym)}</small></span>
              <span className="onx-cap-text"><b>{it.name}</b><small>{(step ? 'الدفعة ' + digits(String(step)) + ' من ' + digits(String(it.j.N)) + ' · ' : '') + when}</small></span>
              <span className="onx-cap-amt">{hide ? '•••' : fmt(it.amount)}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function Recent() {
  const app = useApp();
  const { ctx } = app;
  const prev = ctx.stats[ymAdd(ctx.ym, -1)];
  const txs = [...ctx.stats[ctx.ym].txs, ...(prev ? prev.txs : [])]
    .sort((a, b) => (b.d + (b.t || '')).localeCompare(a.d + (a.t || '')) || (b.at || 0) - (a.at || 0)).slice(0, 4);
  return (
    <section className="onx-recent span-6" aria-label="آخر الحركات">
      <div className="onx-head"><h2>آخر الحركات</h2><button type="button" className="link" onClick={() => app.nav('activity')}>الكل</button></div>
      {txs.length ? <div className="onx-list" role="list">{txs.map((t) => <TxRow key={t.ym + t.id} t={t} />)}</div> : <p className="hint">ما سجلت شي لحد الآن.</p>}
    </section>
  );
}


function QuickAdd() {
  const app = useApp();
  const { ctx } = app;
  const cats = useCategoryOrder(ctx).slice(0, 10);
  const [v, setV] = useState(0);
  const [cat, setCat] = useState('daily');
  const [note, setNote] = useState('');
  const save = (e) => {
    e.preventDefault();
    if (!v) return;
    const d = ctx.today;
    const tx = { k: 'exp', a: v, c: 'IQD', cat, d, t: nowTime() };
    if (note.trim()) tx.n = note.trim();
    const name = catName(ctx, cat);
    addTx(tx).then((id) => toast('انخصم ' + fmt(v) + ' د.ع من «' + name + '»', { icon: 'check', action: 'تراجع', run: () => putTx(ymOf(d), id, null) }));
    setV(0); setNote(''); setCat('daily');
  };
  return (
    <form className="card quick span-6" onSubmit={save} aria-label="تسجيل مصروف سريع">
      <label className="quick-title" htmlFor="q-amt">شكد صرفت؟</label>
      <div className="quick-field">
        <input id="q-amt" inputMode="numeric" autoComplete="off" value={v ? fmt(v) : ''} placeholder={digits('0')}
          onChange={(e) => setV(Math.min(999999999, Math.round(parseNum(e.target.value))))} />
        <span>د.ع</span>
      </div>
      <div className="quick-amts">
        {[1000, 5000, 10000, 25000].map((q) => <button key={q} type="button" className="chip chip-sm" onClick={() => setV(v + q)}>{ltr('+' + fmt(q))}</button>)}
      </div>
      <div className="chips-scroll" role="radiogroup" aria-label="القسم">
        {cats.map((c) => <Chip key={c.id} role="radio" icon={c.icon} active={cat === c.id} onClick={() => setCat(c.id)}>{c.name}</Chip>)}
      </div>
      <label className="note-field" htmlFor="q-note">
        <Icon name="note" size={18} />
        <input id="q-note" value={note} maxLength={60} placeholder="على شنو؟ (اختياري)" onChange={(e) => setNote(e.target.value)} />
      </label>
      <Btn kind="primary" size="lg" block type="submit" disabled={!v}>سجّل المصروف</Btn>
    </form>
  );
}

export function Home() {
  const app = useApp();
  const fresh = app.alerts.filter((a) => !app.seen[a.id]).slice(0, 2);
  const { ctx } = app;
  return (
    <div className="page page-home onx">
      <Header overline={WEEKDAYS[weekday(ctx.today)] + ' ' + digits(String(ctx.day)) + ' ' + ymName(ctx.ym)} title={<DuaTitle />} navTitle="الرئيسية" titleClass="is-dua"
        actions={<IconBtn icon="calc" label="الحاسبة" onClick={() => app.openSheet({ kind: 'calc' })} />} />
      <DemoBanner />
      <div className="grid">
        <Hero />
        <Today />
        {fresh.length ? (
          <div className="span-12 alert-strip">
            {fresh.map((a) => (
              <div key={a.id} className={cx('card', 'alert-card', 'tone-' + a.tone)}>
                <span className="alert-ic"><Icon name={a.icon} size={20} /></span>
                <button type="button" className="alert-text" onClick={() => { markSeen(a.id); app.nav(a.route); }}>
                  <b>{a.title}</b><span>{a.body}</span>
                </button>
                <button type="button" className="iconbtn sm" aria-label="تم" onClick={() => markSeen(a.id)}><Icon name="close" size={18} /></button>
              </div>
            ))}
          </div>
        ) : null}
        <MonthChart />
        <Tiles />
        <Commitments className="span-6 onx-bills" />
        <Upcoming />
        <QuickAdd />
        <Recent />
      </div>
    </div>
  );
}

