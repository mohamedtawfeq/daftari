/** @jsx h */
/** @jsxFrag Fragment */
const { createElement: h, Fragment, useState, useRef } = React;
import { Icon } from '../icons.jsx';
import { useApp } from '../appctx.js';
import { Amount, Ticker, Delta, Btn, Chip, Bar, toast, cx } from '../ui.jsx';
import { Header, DemoBanner, SyncBadge } from '../shell.jsx';
import { Kpi } from './common.jsx';
import { useCategoryOrder } from '../sheets.jsx';
import { compare, plan, forecast, commitments, catName, catIcon } from '../calc.js';
import { addTx, putTx, markSeen } from '../store.js';
import { visitDua, DUAS } from '../duas.js';
import { fmt, fmtUSD, digits, pct, WEEKDAYS, WEEKDAYS_SHORT, weekday, ymName, addDays, ymOf, dayOf, parseNum, nowTime, plural, compact, ltr } from '../util.js';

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

function Hero() {
  const app = useApp();
  const { ctx, hide } = app;
  // Three levels of "how much do I have": spendable cash → plus savings → plus what others owe me.
  const liquid = ctx.balance;
  const saved = ctx.savingsIQD;
  const owed = ctx.owedToMe + ctx.jamHeld;
  const withSaved = liquid + saved;
  const full = withSaved + owed;
  const sgn = (v) => (v < 0 ? '−' : '');
  // This month only: income received minus what was spent. No savings, no debts, no جمعية.
  const ms = ctx.stats[ctx.ym];
  const left = ms.inc - ms.exp;
  return (
    <div className="card hero span-5">
      <div className="hero-glow" aria-hidden="true" />
      <div className="hero-top">
        <span className="lbl">السيولة <small className="lbl-note">· فلوسك الدوّارة</small></span>
        <SyncBadge />
      </div>
      <Ticker v={liquid} hide={hide} size="hero" from0 sign={sgn(liquid)} />
      <div className="hero-tiers">
        <button type="button" className={'ht ht-month' + (left < 0 ? ' is-neg' : '')} onClick={() => app.nav('activity')}>
          <span className="ht-lbl">باقي من واردات الشهر<small>قبضت {hide ? '•••' : fmt(ms.inc)} · صرفت {hide ? '•••' : fmt(ms.exp)}</small></span>
          <Amount v={Math.abs(left)} hide={hide} sign={sgn(left)} />
        </button>
        <button type="button" className="ht" onClick={() => app.nav('savings')}>
          <span className="ht-lbl">مع المدخرات<small>{saved > 0 ? '+' + (hide ? '•••' : fmt(saved)) + ' بالحصالات' : 'ماكو مدخرات بعد'}</small></span>
          <Amount v={Math.abs(withSaved)} hide={hide} sign={sgn(withSaved)} />
        </button>
        <button type="button" className="ht ht-full" onClick={() => app.nav('debts')}>
          <span className="ht-lbl">ميزانيتك الكاملة<small>{owed > 0 ? '+' + (hide ? '•••' : fmt(owed)) + ' تطلبها من الناس' + (ctx.jamHeld > 0 ? ' والجمعية' : '') : 'محد يطلبك شي هسه'}</small></span>
          <Amount v={Math.abs(full)} hide={hide} sign={sgn(full)} />
        </button>
      </div>
      <div className="hero-sub">
        <span>صافي فلوسك</span>
        <Amount v={ctx.netWorth} hide={hide} size="sm" />
        <i className="dot-sep" />
        <Amount v={ctx.netWorth / ctx.rate} cur="USD" hide={hide} size="sm" />
      </div>
      <div className="hero-actions">
        <button type="button" className="ha" onClick={() => app.openAdd({ type: 'inc' })}><span className="ha-ic"><Icon name="arrow-in" /></span>وارد</button>
        <button type="button" className="ha ha-main" onClick={() => app.openAdd({ type: 'exp' })}><span className="ha-ic"><Icon name="plus" stroke={2.3} /></span>مصروف</button>
        <button type="button" className="ha" onClick={() => app.openAdd({ type: 'save' })}><span className="ha-ic"><Icon name="jar" /></span>ادخار</button>
        <button type="button" className="ha" onClick={() => app.nav('debts')}><span className="ha-ic"><Icon name="debts" /></span>الديون</button>
      </div>
    </div>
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
    <form className="card quick span-5" onSubmit={save} aria-label="تسجيل مصروف سريع">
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

function Week() {
  const app = useApp();
  const { ctx } = app;
  const days = Array.from({ length: 7 }, (_, i) => addDays(ctx.today, i - 6));
  const vals = days.map((d) => { const s = ctx.stats[ymOf(d)]; return s ? s.byDay[dayOf(d)] || 0 : 0; });
  const max = Math.max(1, ...vals);
  return (
    <div className="week" role="list" aria-label={'آخر ' + digits('7') + ' أيام'}>
      {days.map((d, i) => (
        <button key={d} type="button" role="listitem" className={cx('wk', d === ctx.today && 'is-today')} onClick={() => app.nav('expenses', { ym: ymOf(d), day: dayOf(d) })}
          aria-label={WEEKDAYS[weekday(d)] + ': ' + fmt(vals[i]) + ' د.ع'}>
          <span className="wk-d">{WEEKDAYS_SHORT[weekday(d)]}</span>
          <span className="wk-n">{digits(String(dayOf(d)))}</span>
          <span className="wk-bar"><i style={{ height: Math.max(vals[i] ? 8 : 0, (vals[i] / max) * 100) + '%' }} /></span>
          <span className="wk-v">{vals[i] ? compact(vals[i]) : '—'}</span>
        </button>
      ))}
    </div>
  );
}

export function Home() {
  const app = useApp();
  const { ctx, hide } = app;
  const s = ctx.stats[ctx.ym];
  const cmp = compare(ctx);
  const pl = plan(ctx);
  const fc = forecast(ctx);
  const inc = Math.max(s.inc, s.incExp);
  const tgt = (inc * ctx.target) / 100;
  const top = Object.entries(s.byCat).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const fresh = app.alerts.filter((a) => !app.seen[a.id]).slice(0, 2);
  const cm = commitments(ctx);
  const next = cm.left.filter((i) => i.day).sort((a, b) => a.day - b.day)[0];
  const openDebts = ctx.debts.filter((d) => d.left > 0);
  const lateDebts = openDebts.filter((d) => d.due && d.due < ctx.today).length;
  return (
    <div className="page page-home">
      <Header overline={WEEKDAYS[weekday(ctx.today)] + ' ' + digits(String(ctx.day)) + ' ' + ymName(ctx.ym)} title={<DuaTitle />} navTitle="الرئيسية" titleClass="is-dua" />
      <DemoBanner />
      <div className="grid">
        <Hero />
        <div className="kpis span-7">
          <Kpi label="واردات الشهر" icon="arrow-in" onClick={() => app.nav('income')}
            foot={<><Bar v={s.inc} max={s.incExp || s.inc || 1} thin tone="pos" label="المقبوض من المتوقع" /><span>قبضت {pct(s.incExp ? (s.inc / s.incExp) * 100 : 100)} من المتوقع</span></>}>
            <Amount v={s.inc} size="lg" hide={hide} />
            {cmp.inc ? <Delta diff={cmp.inc.diff} p={cmp.inc.pct} good="up" label={'عن ' + ymName(cmp.prev)} /> : null}
          </Kpi>
          <Kpi label="مصاريف الشهر" icon="receipt" onClick={() => app.nav('expenses')}
            foot={ctx.budget ? <><Bar v={s.exp} max={ctx.budget} thin tone={s.exp > ctx.budget ? 'acc' : undefined} label="من الميزانية" /><span>{pct((s.exp / ctx.budget) * 100)} من ميزانية {compact(ctx.budget)}</span></> : <span>المتوقع آخر الشهر {compact(fc.projExp)}</span>}>
            <Amount v={s.exp} size="lg" hide={hide} />
            {cmp.exp ? <Delta diff={cmp.exp.diff} p={cmp.exp.pct} good="down" label={'عن ' + ymName(cmp.prev)} /> : null}
          </Kpi>
          <Kpi label="الادخار" icon="jar" onClick={() => app.nav('savings')}
            foot={<><Bar v={s.save} max={tgt || 1} thin tone="acc" label="من هدف الادخار" /><span>هدفك {pct(ctx.target)} = {compact(tgt)}</span></>}>
            <Amount v={Math.max(0, s.save)} size="lg" hide={hide} />
            <span className="kpi-note">{tgt ? pct(Math.min(999, (Math.max(0, s.save) / tgt) * 100)) + ' من الهدف' : 'حدد هدفك'}</span>
          </Kpi>
          <Kpi label="تكدر تصرف باليوم" icon="calendar" onClick={() => app.nav('advisor')}
            foot={<span>باقي {plural(ctx.daysLeft + 1, 'يوم', 'يومين', 'أيام', 'يوم')} للشهر · بعد الفواتير والادخار</span>}>
            <Amount v={pl.perDay} size="lg" hide={hide} tone={pl.perDay <= 0 ? 'acc' : null} />
            {fc.projNet < 0 ? <span className="kpi-note warn">بهالمعدل يصير عجز {compact(-fc.projNet)}</span> : <span className="kpi-note">المتوقع يبقى {compact(fc.projNet)}</span>}
          </Kpi>
          <Kpi label="التزامات الشهر" icon="clock" className="kpi-commit" onClick={() => app.nav('activity')}
            foot={cm.items.length ? <><Bar v={cm.paidAmt} max={cm.total || 1} thin tone="pos" label="المدفوع من الالتزامات" /><span>{cm.left.length ? 'باقي ' + digits(String(cm.left.length)) + ' من ' + digits(String(cm.items.length)) + (next ? ' · أقربها ' + next.name : '') : 'دفعت كلها هذا الشهر'}</span></> : <span>ضيف فواتيرك وأقساطك من البروفايل</span>}>
            <Amount v={cm.leftAmt} size="lg" hide={hide} tone={cm.items.length && !cm.left.length ? 'pos' : null} />
            <span className="kpi-note">{cm.left.length ? 'باقي تدفعه هذا الشهر' : cm.items.length ? 'ماكو شي باقي' : 'ماكو التزامات'}</span>
          </Kpi>
          <Kpi label="الديون" icon="debts" className="kpi-debts" onClick={() => app.nav('debts')}
            foot={<><span className="kpi-total">لو سددوك كلهم يصير عندك <b>{hide ? '•••' : compact(ctx.balance + ctx.savingsIQD + ctx.jamHeld + ctx.owedToMe)}</b></span><span>{openDebts.length ? plural(openDebts.length, 'دين مفتوح', 'دينين مفتوحين', 'ديون مفتوحة', 'دين مفتوح') + (lateDebts ? ' · ' + digits(String(lateDebts)) + ' متأخر' : '') : 'ماكو ديون مفتوحة'}</span></>}>
            <span className="kpi-pair"><small>عليّ</small><Amount v={ctx.iOwe} size="md" tone={ctx.iOwe > 0 ? 'acc' : null} hide={hide} /></span>
            <span className="kpi-pair"><small>إلي</small><Amount v={ctx.owedToMe} size="md" tone={ctx.owedToMe > 0 ? 'pos' : null} hide={hide} /></span>
          </Kpi>
        </div>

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

        <QuickAdd />

        <div className="card span-7 where-home">
          <div className="card-head"><h2>{'آخر ' + digits('7') + ' أيام'}</h2><button type="button" className="link" onClick={() => app.nav('expenses')}>كل المصاريف</button></div>
          <Week />
          <div className="card-head sub"><h2>وين راحت فلوسك هذا الشهر</h2></div>
          {top.length ? (
            <div className="cat-bars">
              {top.map(([id, v], i) => (
                <button key={id} type="button" className={cx('cat-bar', i === 0 && 'is-top')} onClick={() => app.nav('expenses', { cat: id })}>
                  <span className="cat-bar-ic"><Icon name={catIcon(ctx, id)} size={18} /></span>
                  <span className="cat-bar-name">{catName(ctx, id)}</span>
                  <span className="cat-bar-track"><i style={{ width: (v / top[0][1]) * 100 + '%' }} /></span>
                  <span className="cat-bar-v">{hide ? '•••' : compact(v)}<small>{pct((v / Math.max(1, s.exp)) * 100)}</small></span>
                </button>
              ))}
            </div>
          ) : <p className="hint">ما سجلت مصاريف هذا الشهر لحد الآن.</p>}
        </div>

      </div>
    </div>
  );
}
