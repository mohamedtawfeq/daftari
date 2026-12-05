/** @jsx h */
/** @jsxFrag Fragment */
const { createElement: h, Fragment } = React;
import { Icon } from '../icons.jsx';
import { useApp } from '../appctx.js';
import { Btn, IconBtn, toast, cx } from '../ui.jsx';
import { srcName } from '../calc.js';
import { putTx, addTx } from '../store.js';
import { fmt, digits, ymLabel, ymShort, ymOf, plural, compact, roundTo, nowTime, todayISO, daysInMonth, ltr } from '../util.js';

const Q = (k) => plural(k, 'قسط', 'قسطين', 'أقساط', 'قسط');
const M = (k) => plural(k, 'شهر', 'شهرين', 'أشهر', 'شهر');

/** Record one month's share (fixed id per month, so it can never be counted twice). */
export function payJam(ctx, j, ym) {
  const day = Math.min(Math.max(1, Math.round(j.day || 1)), daysInMonth(ym));
  const isNow = ym === ctx.ym;
  const d = isNow ? ctx.today : ym + '-' + String(day).padStart(2, '0');
  const id = 'jm-' + j.id + '-' + ym;
  const tx = { k: 'jam', a: j.amount, c: 'IQD', jam: j.id, d, t: isNow ? nowTime() : '08:00', at: Date.now() };
  putTx(ym, id, tx);
  return id;
}

/** The pot arrives: record it, then offer to move part of it straight into savings. */
export function receiveJam(app, j) {
  const { ctx } = app;
  const id = 'jr-' + j.id;
  putTx(ctx.ym, id, { k: 'jamin', a: j.pot, c: 'IQD', jam: j.id, d: ctx.today, t: nowTime(), at: Date.now() });
  const em = ctx.jars.find((x) => x.id === 'emergency' && x.cur !== 'USD') || ctx.jars.find((x) => x.cur !== 'USD');
  const share = roundTo(j.pot / 2, 50000);
  if (!em || share <= 0) { toast('انسجل استلام ' + fmt(j.pot) + ' د.ع من «' + j.name + '»', { icon: 'jamiya', action: 'تراجع', run: () => putTx(ctx.ym, id, null) }); return; }
  toast('استلمت ' + fmt(j.pot) + ' د.ع من «' + j.name + '». تحط نصها بـ«' + em.name + '»؟', {
    icon: 'jamiya', ms: 10000, action: 'حط ' + compact(share),
    run: () => { addTx({ k: 'save', a: share, c: 'IQD', jar: em.id, n: 'من ' + j.name, d: todayISO(), t: nowTime() }); toast('انحط ' + fmt(share) + ' د.ع بـ«' + em.name + '»', { icon: 'jar' }); },
  });
}

function Timeline({ j, now }) {
  const dense = j.N > 14;
  const paidW = j.N > 1 ? (Math.max(0, j.schedule.filter((x) => x.paid).length - 1) / (j.N - 1)) * 100 : 0;
  return (
    <div className={cx('jam-tl', dense && 'is-dense')} style={{ '--n': j.N }} role="list" aria-label="أشهر الجمعية">
      <span className="jam-track" aria-hidden="true"><i style={{ width: paidW + '%' }} /></span>
      {j.schedule.map((x) => {
        const isNow = x.ym === now;
        const label = 'الشهر ' + x.n + ' · ' + ymLabel(x.ym) + ': ' + (x.turn ? 'دورك تستلم ' + fmt(j.pot) + '، ' : '') + (x.paid ? 'مدفوع' : x.state === 'missed' ? 'ما انسجل' : isNow ? 'هذا الشهر' : 'جاي');
        return (
          <span key={x.n} role="listitem" aria-label={label} className={cx('jn', 'jn-' + x.state, x.turn && 'is-turn', x.turn && j.received && 'is-got', isNow && 'is-now')}>
            <span className="jn-dot">
              {dense ? null : x.turn ? <Icon name="income" size={15} fill /> : x.paid ? <Icon name="check" size={13} stroke={2.6} /> : <b>{digits(String(x.n))}</b>}
            </span>
            {!dense ? <small className="jn-l">{x.turn ? 'دورك' : isNow ? 'هسه' : ymShort(x.ym)}</small> : null}
          </span>
        );
      })}
    </div>
  );
}

export function JamCard({ j }) {
  const app = useApp();
  const { ctx, hide } = app;
  const H = (v) => (hide ? '•••' : fmt(v));
  const isTurn = !j.received && j.toTurn === 0;
  const lateTurn = !j.received && j.toTurn < 0 && j.turnYm >= j.from;
  const dueNow = j.active && !j.thisPaid && j.left > 0;
  const overdue = dueNow && ctx.day > j.dueDay;
  const missed = j.schedule.filter((x) => x.state === 'missed' && x.ym >= j.from);
  const pay = (ym) => {
    const id = payJam(ctx, j, ym);
    toast('انسجل قسط «' + j.name + '» ' + fmt(j.amount) + ' د.ع', { icon: 'jamiya', action: 'تراجع', run: () => putTx(ym, id, null) });
  };
  let banner = null;
  if (j.done) banner = <div className="jam-banner is-good"><Icon name="check-circle" size={18} /><span>خلصت الجمعية: دفعت {H(j.paidAmt)} واستلمت {H(j.recAmt)}.</span></div>;
  else if (isTurn || lateTurn) banner = (
    <div className="jam-banner is-turn">
      <Icon name="income" size={20} fill />
      <span><b>{isTurn ? 'هذا الشهر دورك!' : 'دورك كان بـ' + ymLabel(j.turnYm)}</b> تستلم {H(j.pot)} د.ع.</span>
      <Btn size="sm" kind="primary" onClick={() => receiveJam(app, j)}>استلمتها</Btn>
    </div>
  );
  else if (!j.received) banner = (
    <div className="jam-banner">
      <Icon name="clock" size={18} />
      <span>{'دورك بعد ' + M(j.toTurn) + '، بـ' + ymLabel(j.turnYm) + '. لحد ذاك الوقت كل قسط تدفعه فلوسك محفوظة بالجمعية.'}</span>
    </div>
  );
  else banner = (
    <div className="jam-banner">
      <Icon name="jamiya" size={18} />
      <span>{'استلمت دورك بـ' + ymLabel(j.recYm || j.turnYm) + '. الباقي ' + Q(j.left) + ' تسديد لأعضاء الجمعية، مو صرف.'}</span>
    </div>
  );
  return (
    <div className="card jam span-12" id={'jam-' + j.id}>
      <div className="jam-head">
        <span className="tile tile-acc jam-ic"><Icon name="jamiya" size={24} /></span>
        <span className="jam-title">
          <b>{j.name || 'الجمعية'}</b>
          <small>{(j.src ? 'تنستقطع من راتب ' + srcName(ctx, j.src) : 'تدفعها بيدك') + ' · يوم ' + digits(String(j.dueDay)) + (j.organizer ? ' · ' + j.organizer : '')}</small>
        </span>
        <IconBtn icon="sliders" size={20} label={'إعدادات ' + (j.name || 'الجمعية')} onClick={() => app.openEdit('jam', j.id, ctx.p.jamiyas[j.id])} />
      </div>

      <div className="jam-hero">
        <div className="jam-left">
          <span className="lbl">{j.done ? 'خلصت' : 'باقي'}</span>
          <b className="jam-big">{j.done ? <Icon name="check-circle" size={40} fill /> : <>{digits(String(j.left))}<small>{j.left === 1 ? 'شهر' : j.left === 2 ? 'شهرين' : 'أشهر'}</small></>}</b>
          <span className="jam-sub">دفعت {digits(String(j.paidCount))} من {digits(String(j.N))}{j.left ? ' · تخلص ' + ymLabel(j.end) : ''}</span>
        </div>
        <div className={cx('jam-pos', j.position >= 0 ? 'is-held' : 'is-owed')}>
          <span>{j.position >= 0 ? 'فلوسك بالجمعية' : 'باقي عليك للجمعية'}</span>
          <b dir="ltr">{H(Math.abs(j.position))}</b>
          <small>{j.position >= 0 ? (j.received ? '' : 'ترجعلك بدورك') : Q(j.left)}</small>
        </div>
      </div>

      <Timeline j={j} now={ctx.ym} />

      <div className="jam-facts">
        <div><span>القسط الشهري</span><b>{H(j.amount)}</b></div>
        <div><span>{j.received ? 'استلمت' : 'تستلم بدورك'}</span><b>{H(j.received ? j.recAmt : j.pot)}</b><small>{'الشهر ' + digits(String(j.turn)) + ' · ' + ymLabel(j.turnYm)}</small></div>
        <div><span>دفعت لحد الآن</span><b>{H(j.paidAmt)}</b></div>
        <div><span>باقي تدفع</span><b>{H(j.leftAmt)}</b><small>{j.left ? Q(j.left) : 'ولا قسط'}</small></div>
      </div>

      {banner}

      {dueNow || missed.length ? (
        <div className="jam-actions">
          {dueNow ? <Btn size="sm" kind={overdue ? 'primary' : 'secondary'} icon="check" onClick={() => pay(ctx.ym)}>{'دفعت قسط ' + ymShort(ctx.ym) + ' · ' + H(j.amount)}</Btn> : null}
          {missed.filter((x) => x.ym !== ctx.ym).slice(0, 2).map((x) => <Btn key={x.ym} size="sm" kind="ghost" onClick={() => pay(x.ym)}>{'سجّل قسط ' + ymLabel(x.ym)}</Btn>)}
          {dueNow && !j.auto ? <span className="hint">موعده يوم {digits(String(j.dueDay))}</span> : null}
        </div>
      ) : null}

      <details className="jam-sched">
        <summary><Icon name="list" size={16} />جدول الأشهر</summary>
        <ol>
          {j.schedule.map((x) => (
            <li key={x.n} className={cx('js-' + x.state, x.turn && 'is-turn', x.ym === ctx.ym && 'is-now')}>
              <span className="js-n">{digits(String(x.n))}</span>
              <span className="js-m">{ymLabel(x.ym)}{x.turn ? <em>{j.received ? 'استلمت دورك' : 'دورك'}</em> : null}</span>
              <span className="js-v">
                {x.turn ? <b className="pos" dir="ltr">{hide ? '•••' : '+' + fmt(j.pot)}</b> : null}
                <span>{x.paid ? <><Icon name="check" size={14} stroke={2.4} /> {H(x.amount)}</> : x.state === 'missed' ? 'ما انسجل' : x.state === 'due' ? 'هذا الشهر' : H(j.amount)}</span>
              </span>
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
}

export function JamAddCard() {
  const app = useApp();
  const { ctx } = app;
  const salary = ctx.sources.find((s) => s.kind === 'salary') || ctx.sources[0];
  return (
    <button type="button" className="card add-card jam-add span-12" onClick={() => app.openEdit('jam', null, { members: 10, turn: 1, start: ctx.ym, src: salary ? salary.id : '', day: (salary && salary.day) || 1, auto: true })}>
      <span className="tile tile-acc jam-ic"><Icon name="jamiya" size={24} /></span>
      <span>عندك جمعية؟</span>
      <small>رتبها هنا: القسط ينستقطع كل شهر من راتبك، ونحسبلك الأشهر الباقية ودورك وشكد تستلم.</small>
    </button>
  );
}

/** Every active جمعية, then an invitation to add one when there is none. */
export function JamSection() {
  const app = useApp();
  const list = app.ctx.jams.filter((j) => !j.done || j.toEnd >= -1);
  if (!list.length) return <JamAddCard />;
  return <>{list.map((j) => <JamCard key={j.id} j={j} />)}</>;
}

/** Compact rows for the home screen's "this month" card. */
export function JamRows() {
  const app = useApp();
  const { ctx, hide } = app;
  const list = ctx.jams.filter((j) => j.active && !j.done);
  return list.map((j) => {
    const isTurn = !j.received && j.toTurn === 0;
    return (
      <div key={j.id} className="bill" role="listitem">
        <span className="tx-ic tile tile-acc"><Icon name="jamiya" size={20} /></span>
        <button type="button" className="tx-text bill-link" onClick={() => app.nav('expenses')}>
          <span className="tx-title">{j.name || 'الجمعية'}</span>
          <span className={cx('tx-sub', isTurn && 'pos')}>{isTurn ? 'هذا الشهر دورك: تستلم ' + (hide ? '•••' : fmt(j.pot)) : (j.thisPaid ? 'انستقطع' : 'يوم ' + digits(String(j.dueDay))) + ' · باقي ' + M(j.left)}</span>
        </button>
        {j.thisPaid
          ? <span className="bill-done"><Icon name="check-circle" size={20} fill /></span>
          : <span className="amt amt-md"><span className="amt-num" dir="ltr">{hide ? '•••' : fmt(j.amount)}</span><span className="amt-cur">د.ع</span></span>}
        {isTurn ? <Btn size="sm" kind="primary" onClick={() => receiveJam(app, j)}>استلمتها</Btn>
          : !j.thisPaid ? <Btn size="sm" onClick={() => { const id = payJam(ctx, j, ctx.ym); toast('انسجل قسط «' + j.name + '»', { icon: 'jamiya', action: 'تراجع', run: () => putTx(ctx.ym, id, null) }); }}>دفعت</Btn> : null}
      </div>
    );
  });
}
