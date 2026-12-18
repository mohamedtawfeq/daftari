/** @jsx h */
/** @jsxFrag Fragment */
// الحركات: this month's commitments (bills, the جمعية share, debt installments) and every transaction, by month.
const { createElement: h, Fragment, useState, useMemo } = React;
import { Icon } from '../icons.jsx';
import { useApp } from '../appctx.js';
import { Amount, Btn, Bar, Chip, MonthSwitch, Check, toast, cx } from '../ui.jsx';
import { Header, DemoBanner } from '../shell.jsx';
import { TxRow } from './common.jsx';
import { JamRows } from './jam.jsx';
import { commitments, catName, srcName, txIQD } from '../calc.js';
import { addTx, putTx } from '../store.js';
import { fmt, digits, relDay, plural, nowTime } from '../util.js';

const KINDS = [
  { id: 'all', label: 'الكل' },
  { id: 'exp', label: 'مصاريف', k: ['exp'] },
  { id: 'inc', label: 'واردات', k: ['inc'] },
  { id: 'save', label: 'ادخار', k: ['save', 'unsave'] },
  { id: 'debt', label: 'ديون', k: ['lend', 'borrow', 'repay'] },
  { id: 'jam', label: 'جمعية', k: ['jam', 'jamin'] },
];
const OUT = { exp: 1, save: 1, lend: 1, jam: 1 };
const IN = { inc: 1, unsave: 1, borrow: 1, jamin: 1 };

function when(left) {
  if (left == null) return 'قسط هذا الشهر';
  if (left < 0) return 'فات موعدها من ' + plural(-left, 'يوم', 'يومين', 'أيام', 'يوم');
  return left === 0 ? 'اليوم' : 'بعد ' + plural(left, 'يوم', 'يومين', 'أيام', 'يوم');
}

export function Commitments({ className = 'span-5' }) {
  const app = useApp();
  const { ctx, hide } = app;
  const cm = commitments(ctx);
  // Still to pay first (soonest on top), then what's already paid this month.
  const rows = cm.items.filter((i) => i.kind !== 'jam').sort((a, b) => (a.paid - b.paid) || ((a.day || 99) - (b.day || 99)));
  const hasJam = cm.items.some((i) => i.kind === 'jam');
  const payBill = (b) => {
    // A bill whose amount changes (the generator) asks for this month's figure.
    if (b.variable) { app.openAdd({ type: 'exp', amount: b.amount, cur: b.cur || 'IQD', cat: b.cat || 'bills-home', bill: b.id, note: b.name }); return; }
    const tx = { k: 'exp', a: b.amount, c: b.cur || 'IQD', cat: b.cat || 'bills-home', n: b.name, bill: b.id, d: ctx.today, t: nowTime() };
    if (tx.c === 'USD') tx.r = ctx.rate;
    addTx(tx).then((id) => toast('انسجلت «' + b.name + '»', { icon: 'receipt', action: 'تراجع', run: () => putTx(ctx.ym, id, null) }));
  };
  return (
    <div className={cx('card bills commits', className)}>
      <div className="card-head"><h2>التزامات هذا الشهر</h2><button type="button" className="link" onClick={() => app.nav('profile', { focus: 'bills' })}>إدارة الفواتير</button></div>
      {cm.items.length ? (
        <div className="commit-sum">
          <div className="commit-nums">
            <span><small>باقي تدفعه</small><Amount v={cm.leftAmt} size="lg" hide={hide} tone={cm.leftAmt > 0 ? null : 'pos'} /></span>
            <span><small>دفعت</small><Amount v={cm.paidAmt} size="sm" hide={hide} /></span>
          </div>
          <Bar v={cm.paidAmt} max={cm.total || 1} thin tone="pos" label="المدفوع من الالتزامات" />
          <span className="hint">{cm.left.length ? 'باقي ' + digits(String(cm.left.length)) + ' من ' + digits(String(cm.items.length)) : 'دفعت كل التزامات هذا الشهر'}</span>
        </div>
      ) : null}
      <div className="list" role="list">
        {hasJam ? <JamRows /> : null}
        {rows.map((i) => {
          if (i.kind === 'bill') {
            const b = i.b;
            return (
              <div key={'b-' + b.id} className={cx('bill', i.paid && 'is-paid')} role="listitem">
                <span className="tx-ic"><Icon name={b.icon || 'receipt'} size={20} /></span>
                <span className="tx-text"><span className="tx-title">{b.name}</span><span className={cx('tx-sub', !i.paid && (b.day || 1) < ctx.day && 'warn')}>{'فاتورة · ' + (i.paid ? 'دفعتها' : when((b.day || 1) - ctx.day)) + (b.monthsLeft ? ' · باقي ' + plural(b.monthsLeft, 'شهر', 'شهرين', 'أشهر', 'شهر') : '') + (b.variable && !i.paid ? ' · تقريباً' : '')}</span></span>
                <Amount v={i.paid ? i.b.paidAmt : b.amount} cur={i.paid ? 'IQD' : b.cur || 'IQD'} hide={hide} />
                <Check on={i.paid} label={b.name} onClick={() => payBill(b)} />
              </div>
            );
          }
          const left = Math.max(0, Math.round(i.amount - (i.paidAmt || 0)));
          return (
            <div key={'d-' + i.id} className={cx('bill', i.paid && 'is-paid')} role="listitem">
              <span className="tx-ic"><Icon name={i.d.icon || 'debts'} size={20} /></span>
              <button type="button" className="tx-text bill-link" onClick={() => app.nav('debts')}>
                <span className="tx-title">{i.name}</span>
                <span className="tx-sub">{'قسط دين · ' + (i.paid ? 'دفعت قسط هذا الشهر' : i.paidAmt ? 'دفعت ' + (hide ? '•••' : fmt(i.paidAmt)) : 'باقي من الدين ' + (hide ? '•••' : fmt(i.d.left)))}</span>
              </button>
              <Amount v={i.paid ? i.amount : left} hide={hide} />
              <Check on={i.paid} label={i.name} onClick={() => app.openAdd({ type: 'debt', mode: 'repay', debt: i.id, amount: left })} />
            </div>
          );
        })}
      </div>
      <div className="commit-empty">
        {!cm.items.length ? <p className="hint">ما عندك فواتير ثابتة أو أقساط بعد. ضيفها (الإيجار، النت، المولدة، الاشتراكات، الأقساط) وتطلع هنا قائمة تشيّكها كل شهر.</p> : null}
        <Btn size="md" kind={cm.items.length ? 'secondary' : 'primary'} icon="plus" onClick={() => app.openEdit('bill', null, { cat: 'bills-home', cur: 'IQD', every: 1, day: 1 })}>أضف فاتورة</Btn>
      </div>
    </div>
  );
}

export function Activity() {
  const app = useApp();
  const { ctx, hide } = app;
  const [ym, setYm] = useState(app.params.ym || ctx.ym);
  const [kind, setKind] = useState(app.params.kind || 'all');
  const [q, setQ] = useState('');
  const minYm = ctx.dataMonths[0] || ctx.ym;
  const s = ctx.stats[ym] || ctx.stats[ctx.ym];
  const pick = KINDS.find((x) => x.id === kind) || KINDS[0];
  const list = useMemo(() => s.txs.filter((t) => {
    if (pick.k && !pick.k.includes(t.k)) return false;
    if (q.trim()) {
      const d = ctx.debtsMap[t.debt];
      const hay = [t.n, t.k === 'exp' ? catName(ctx, t.cat) : '', t.k === 'inc' ? srcName(ctx, t.src) : '', d ? d.person : ''].join(' ');
      if (!hay.includes(q.trim())) return false;
    }
    return true;
  }), [s, kind, q, ctx]);
  const groups = [];
  list.forEach((t) => { const g = groups[groups.length - 1]; if (g && g.d === t.d) g.items.push(t); else groups.push({ d: t.d, items: [t] }); });
  let tin = 0, tout = 0;
  list.forEach((t) => {
    const v = txIQD(t, ctx.rate);
    if (t.k === 'repay') { if (ctx.debtsMap[t.debt] && ctx.debtsMap[t.debt].dir === 'owe') tout += v; else tin += v; }
    else if (OUT[t.k]) tout += v;
    else if (IN[t.k]) tin += v;
  });
  return (
    <div className="page">
      <Header title="الحركات" />
      <DemoBanner />
      <div className="grid">
        <Commitments />
        <div className="card span-7 list-card activity">
          <div className="act-top">
            <MonthSwitch ym={ym} onChange={setYm} min={minYm} max={ctx.ym} />
            <div className="act-tot">
              <span><small>دخل</small><b className="act-in" dir="ltr">{hide ? '•••' : '+' + fmt(tin)}</b></span>
              <span><small>طلع</small><b dir="ltr">{hide ? '•••' : '−' + fmt(tout)}</b></span>
            </div>
          </div>
          <div className="list-tools">
            <label className="search" htmlFor="act-q">
              <Icon name="search" size={18} />
              <input id="act-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="دوّر: غداء، أحمد، nomu…" />
            </label>
            <div className="chips-row" role="radiogroup" aria-label="نوع الحركة">
              {KINDS.map((x) => <Chip key={x.id} small role="radio" active={kind === x.id} onClick={() => setKind(x.id)}>{x.label}</Chip>)}
            </div>
          </div>
          {groups.length ? groups.map((g) => (
            <div key={g.d} className="day-group">
              <div className="day-head"><span>{relDay(g.d, ctx.today)}</span><span>{digits(String(g.items.length)) + (g.items.length === 1 ? ' حركة' : ' حركات')}</span></div>
              <div className="list" role="list">{g.items.map((t) => <TxRow key={t.id} t={t} showDate={false} />)}</div>
            </div>
          )) : <p className="hint center">{q ? 'ماكو حركات تطابق البحث.' : 'ماكو حركات من هذا النوع بهذا الشهر.'}</p>}
        </div>
      </div>
    </div>
  );
}
