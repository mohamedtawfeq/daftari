/** @jsx h */
/** @jsxFrag Fragment */
const { createElement: h, Fragment } = React;
import { Icon } from '../icons.jsx';
import { useApp } from '../appctx.js';
import { Amount, cx } from '../ui.jsx';
import { relDay, timeLabel, fmt, digits } from '../util.js';
import { catName, catIcon, srcName } from '../calc.js';

/** What a transaction looks like in every list. */
export function txLook(ctx, t) {
  const d = ctx.debtsMap[t.debt];
  switch (t.k) {
    case 'exp': return { icon: catIcon(ctx, t.cat), title: t.n || catName(ctx, t.cat), sub: catName(ctx, t.cat), sign: '−', tone: null, ic: null };
    case 'inc': return { icon: 'arrow-in', title: t.n || srcName(ctx, t.src), sub: 'وارد · ' + srcName(ctx, t.src), sign: '+', tone: 'pos', ic: 'pos' };
    case 'save': return { icon: 'jar', title: (ctx.p.jars[t.jar] && ctx.p.jars[t.jar].name) || 'حصالة', sub: 'ادخار' + (t.n ? ' · ' + t.n : ''), sign: '−', tone: null, ic: 'acc' };
    case 'unsave': return { icon: 'jar', title: (ctx.p.jars[t.jar] && ctx.p.jars[t.jar].name) || 'حصالة', sub: 'سحب من الحصالة', sign: '+', tone: null, ic: 'acc' };
    case 'lend': return { icon: 'debts', title: t.n || (d ? 'انطيت ' + d.person : 'دين'), sub: 'دين إلي', sign: '−', tone: null, ic: null };
    case 'borrow': return { icon: 'debts', title: t.n || (d ? 'أخذت من ' + d.person : 'دين'), sub: 'دين عليّ', sign: '+', tone: null, ic: null };
    case 'repay': return d && d.dir === 'owe'
      ? { icon: 'debts', title: t.n ? d.person + ' · ' + t.n : 'سددت لـ ' + d.person, sub: 'تسديد دين', sign: '−', tone: null, ic: null }
      : { icon: 'debts', title: (d ? d.person : 'دين') + ' رجّعلك', sub: 'رجع دين', sign: '+', tone: 'pos', ic: 'pos' };
    case 'adj': return { icon: 'wallet', title: t.n || 'تصحيح الرصيد', sub: 'تعديل', sign: t.a < 0 ? '−' : '+', tone: null, ic: null };
    case 'jam': {
      const j = ctx.jams.find((x) => x.id === t.jam);
      const n = j ? j.schedule.findIndex((x) => x.ym === t.ym) + 1 : 0;
      return { icon: 'jamiya', title: (j && j.name) || 'الجمعية', sub: 'قسط' + (n ? ' ' + digits(String(n)) + ' من ' + digits(String(j.N)) : '') + (t.auto ? ' · ينستقطع تلقائياً' : ''), sign: '−', tone: null, ic: 'acc' };
    }
    case 'jamin': {
      const j = ctx.jams.find((x) => x.id === t.jam);
      return { icon: 'jamiya', title: 'استلمت ' + ((j && j.name) || 'الجمعية'), sub: 'دورك بالجمعية', sign: '+', tone: 'pos', ic: 'pos' };
    }
    default: return { icon: 'dots', title: t.n || '', sub: '', sign: '', tone: null, ic: null };
  }
}

export function TxRow({ t, showDate = true }) {
  const app = useApp();
  const { ctx } = app;
  const L = txLook(ctx, t);
  const amount = t.k === 'adj' ? Math.abs(t.a) : t.a;
  return (
    <button type="button" className="tx" onClick={() => app.openTx(t)} role="listitem">
      <span className={cx('tx-ic', L.ic && 'ic-' + L.ic)}><Icon name={L.icon} size={20} /></span>
      <span className="tx-text">
        <span className="tx-title">{L.title}</span>
        <span className="tx-sub">{L.sub}{showDate ? ' · ' + relDay(t.d, ctx.today) : ''}{t.t ? ' · ' + timeLabel(t.t) : ''}</span>
      </span>
      <span className="tx-amt">
        <Amount v={amount} cur={t.c || 'IQD'} sign={L.sign} tone={L.tone} hide={app.hide} />
        {t.c === 'USD' ? <small>≈ {fmt(t.a * (t.r || ctx.rate))}</small> : null}
      </span>
    </button>
  );
}

export function Kpi({ label, icon, children, onClick, className, foot }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag type={onClick ? 'button' : undefined} className={cx('card', 'kpi', onClick && 'is-tap', className)} onClick={onClick}>
      <span className="kpi-top">
        <span className="kpi-label">{icon ? <Icon name={icon} size={17} /> : null}{label}</span>
        {onClick ? <span className="kpi-go" aria-hidden="true"><Icon name="arrow-ul" size={16} /></span> : null}
      </span>
      <span className="kpi-body">{children}</span>
      {foot ? <span className="kpi-foot">{foot}</span> : null}
    </Tag>
  );
}

export function Stat({ label, children, sub, className }) {
  return (
    <div className={cx('stat', className)}>
      <span className="stat-label">{label}</span>
      <span className="stat-v">{children}</span>
      {sub ? <span className="stat-sub">{sub}</span> : null}
    </div>
  );
}
