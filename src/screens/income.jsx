/** @jsx h */
/** @jsxFrag Fragment */
const { createElement: h, Fragment, useState, useEffect } = React;
import { Icon } from '../icons.jsx';
import { SrcLogo, SrcLogoButton } from '../photo.jsx';
import { useApp } from '../appctx.js';
import { Amount, Ticker, Delta, Btn, Bar, MonthSwitch, IconBtn, cx } from '../ui.jsx';
import { Header, DemoBanner } from '../shell.jsx';
import { MonthBars } from '../charts.jsx';
import { Stat } from './common.jsx';
import { compare, records, srcName } from '../calc.js';
import { fmt, digits, pct, ymLabel, ymName, ymShort, ymAdd, ymNumber, shortDate, compact, plural } from '../util.js';

const KIND = { salary: 'راتب', business: 'شركتي', side: 'دخل جانبي' };
const SRC_CLS = ['sc-a', 'sc-b', 'sc-c', 'sc-d'];

export function Income() {
  const app = useApp();
  const { ctx, hide } = app;
  const [ym, setYm] = useState(app.params.ym || ctx.ym);
  // the «+» button adds to the month shown here (only for the live page, not one sliding in)
  useEffect(() => { if (app.route !== 'income') return undefined; app.viewMonth(ym); return () => app.viewMonth(null); }, [ym, app.route]);
  const minYm = ctx.dataMonths[0] || ctx.ym;
  const s = ctx.stats[ym] || ctx.stats[ctx.ym];
  const cmp = compare(ctx, ym);
  const rec = records(ctx);
  const order = ctx.sources.map((x) => x.id);
  const srcs = Object.values(s.bySource).filter((x) => order.includes(x.id) || x.rec > 0).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  const keys = ctx.sources.map((x, i) => ({ id: x.id, label: x.name, cls: SRC_CLS[i % SRC_CLS.length] }));
  const months = [];
  for (let k = ymAdd(ctx.ym, -11); k <= ctx.ym; k = ymAdd(k, 1)) months.push(k);
  const shown = months.filter((k) => k >= minYm);
  const chart = shown.map((k) => {
    const st = ctx.stats[k];
    const parts = {};
    if (st) Object.values(st.bySource).forEach((x) => { parts[x.id] = x.rec; });
    return { ym: k, label: ymShort(k), name: ymLabel(k), parts };
  });
  const isCur = ym === ctx.ym;
  const year = ym.slice(0, 4);
  const yearMonths = Array.from({ length: 12 }, (_, i) => year + '-' + String(i + 1).padStart(2, '0')).filter((k) => k >= minYm && k <= ctx.ym);
  const yearTotal = { exp: 0, rec: 0 };
  return (
    <div className="page">
      <Header title="الواردات">
        <MonthSwitch ym={ym} onChange={setYm} min={minYm} max={ctx.ym} />
      </Header>
      <DemoBanner />
      <div className="grid">
        <div className="card span-12 inc-sum">
          <div className="inc-sum-top">
            <Stat label={'المستحق لـ ' + ymName(ym)}><Amount v={s.incExp} size="lg" hide={hide} /></Stat>
            <Stat label="قبضت"><Ticker v={s.inc} size="lg" hide={hide} tone="pos" /></Stat>
            <Stat label={s.incRem ? 'باقيلي' : 'ما باقيلك شي'}><Amount v={s.incRem} size="lg" hide={hide} tone={s.incRem ? 'acc' : null} /></Stat>
          </div>
          <Bar v={s.inc} max={Math.max(s.incExp, s.inc, 1)} tone="pos" label="المقبوض من المستحق" />
          <div className="inc-sum-foot">
            <span>قبضت {pct(s.incExp ? (s.inc / s.incExp) * 100 : 100)} من المستحق</span>
            {cmp.inc && cmp.hasPrev ? (
              <span className="cmp-line">
                {isCur ? 'لحد يوم ' + digits(String(ctx.day)) + ' مقارنة بنفس الفترة من ' + ymName(cmp.prev) + ':' : 'مقارنة بـ ' + ymName(cmp.prev) + ':'}
                <Delta diff={cmp.inc.diff} p={cmp.inc.pct} good="up" />
              </span>
            ) : null}
          </div>
        </div>

        {srcs.map((x, i) => {
          const def = ctx.p.sources[x.id] || {};
          const name = srcName(ctx, x.id);
          return (
            <div key={x.id} className="card span-6 src">
              <div className="src-head">
                {x.orphan ? <SrcLogo logo={def.logo} name={name} className={SRC_CLS[i % SRC_CLS.length]} /> : <SrcLogoButton id={x.id} logo={def.logo} name={name} className={SRC_CLS[i % SRC_CLS.length]} />}
                <span className="src-name"><b>{name}</b><small>{(KIND[def.kind] || 'دخل') + (def.day ? ' · يقبض يوم ' + digits(String(def.day)) : '')}</small></span>
                {!x.orphan ? <IconBtn icon="sliders" size={20} label={'إعدادات ' + name} onClick={() => app.openEdit('source', x.id, def)} /> : null}
              </div>
              <div className="src-nums">
                <button type="button" className="src-num is-edit" onClick={() => app.openEdit('plan', x.id, { v: x.exp }, { ym, label: name, monthLabel: ymLabel(ym) })} aria-label={'عدّل المتوقع من ' + name}>
                  <span>المتوقع <Icon name="edit" size={13} /></span>
                  <Amount v={x.exp} hide={hide} />
                </button>
                <button type="button" className="src-num is-edit" onClick={() => app.openEdit('received', x.id, { v: x.rec }, { ym, label: name, monthLabel: ymLabel(ym), rec: x.rec, exp: x.exp, list: x.list, day: def.day || 0 })} aria-label={'عدّل شكد قبضت من ' + name}>
                  <span>قبضت <Icon name="edit" size={13} /></span>
                  <Amount v={x.rec} tone="pos" hide={hide} />
                </button>
                <div className="src-num"><span>{x.over ? 'زيادة على المتوقع' : 'باقيلي'}</span><Amount v={x.over || x.rem} tone={x.over ? 'pos' : x.rem ? 'acc' : null} hide={hide} sign={x.over ? '+' : ''} /></div>
              </div>
              <Bar v={x.rec} max={Math.max(x.exp, x.rec, 1)} tone="pos" label={'المقبوض من ' + name} />
              {(() => {
                const ded = ctx.jams.filter((j) => j.src === x.id && ym >= j.start && ym <= j.end);
                if (!ded.length) return null;
                const total = ded.reduce((a, j) => a + j.amount, 0);
                return (
                  <div className="src-deduct">
                    <span className="tile tile-acc"><Icon name="jamiya" size={16} /></span>
                    <span className="src-deduct-t">{ded.map((j) => '«' + j.name + '»').join(' و') + ' تنستقطع منه'}<small>{'يوصلك صافي ' + (hide ? '•••' : fmt(Math.max(0, x.exp - total))) + ' د.ع'}</small></span>
                    <b dir="ltr">{hide ? '•••' : '−' + fmt(total)}</b>
                  </div>
                );
              })()}
              {x.list.length ? (
                <ul className="receipts">
                  {x.list.map((t) => (
                    <li key={t.id}>
                      <button type="button" onClick={() => app.openTx(t)}>
                        <span className="r-date">{shortDate(t.d)}</span>
                        <span className="r-note">{t.n || 'قبض'}</span>
                        <Amount v={t.a} cur={t.c || 'IQD'} hide={hide} sign="+" tone="pos" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : <p className="hint">ما قبضت من {name} {isCur ? 'هذا الشهر لحد الآن' : 'بهذا الشهر'}.</p>}
              <Btn icon="plus" onClick={() => app.openAdd({ type: 'inc', src: x.id, rest: isCur && x.rem > 0 ? x.rem : 0 })}>{x.rec ? 'ضيف دفعة ثانية من ' + name : 'سجّل قبض من ' + name}</Btn>
            </div>
          );
        })}
        <button type="button" className="card span-6 add-card" onClick={() => app.openEdit('source', null, { kind: 'side' })}>
          <Icon name="plus" size={22} /><span>أضف مصدر دخل</span><small>شغل جانبي، كورس، إيجار…</small>
        </button>

        <div className="card span-12">
          <div className="card-head"><h2>المقبوض كل شهر</h2><span className="card-note">اضغط على شهر حتى تفتحه</span></div>
          <MonthBars data={chart} keys={keys} selected={chart.findIndex((c) => c.ym === ym)} onSelect={(k) => k && setYm(k)} label="الواردات المقبوضة بالأشهر" />
        </div>

        <div className="card span-12">
          <div className="card-head"><h2>جدول {digits(year)}</h2><span className="card-note">كل شهر: المستحق، المقبوض، والباقي</span></div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>الشهر</th>
                  {ctx.sources.map((x) => <th key={x.id} className="num">{x.name}<small>قبضت / المستحق</small></th>)}
                  <th className="num">المجموع</th>
                  <th className="num">باقيلي</th>
                </tr>
              </thead>
              <tbody>
                {yearMonths.map((k) => {
                  const st = ctx.stats[k];
                  if (!st) return null;
                  yearTotal.exp += st.incExp; yearTotal.rec += st.inc;
                  const best = rec.bestInc && rec.bestInc.ym === k;
                  return (
                    <tr key={k} className={cx(k === ym && 'is-sel', best && 'is-best')} onClick={() => setYm(k)}>
                      <th scope="row">{ymNumber(k)} <small>{ymName(k)}</small>{best ? <span className="pill-best">الأعلى</span> : null}</th>
                      {ctx.sources.map((x) => { const v = st.bySource[x.id] || { rec: 0, exp: 0 }; return <td key={x.id} className="num">{hide ? '•••' : fmt(v.rec)}<small>{hide ? '' : ' / ' + fmt(v.exp)}</small></td>; })}
                      <td className="num strong">{hide ? '•••' : fmt(st.inc)}</td>
                      <td className={cx('num', st.incRem && 'acc')}>{hide ? '•••' : st.incRem ? fmt(st.incRem) : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr><th scope="row">المجموع</th>{ctx.sources.map((x) => <td key={x.id} className="num">{hide ? '•••' : fmt(yearMonths.reduce((a, k) => a + ((ctx.stats[k] && ctx.stats[k].bySource[x.id] && ctx.stats[k].bySource[x.id].rec) || 0), 0))}</td>)}<td className="num strong">{hide ? '•••' : fmt(yearTotal.rec)}</td><td className="num">{hide ? '•••' : fmt(Math.max(0, yearTotal.exp - yearTotal.rec))}</td></tr>
              </tfoot>
            </table>
          </div>
        </div>

        <div className="card span-12 records">
          <div className="card-head"><h2>أرقامك القياسية</h2></div>
          <div className="rec-grid">
            {rec.bestInc ? <Rec icon="trophy" label="أعلى شهر دخل" v={rec.bestInc.inc} sub={ymLabel(rec.bestInc.ym)} hide={hide} hot /> : null}
            {rec.avgInc ? <Rec icon="chart" label="معدل دخلك الشهري" v={rec.avgInc} sub={'آخر ' + plural(ctx.dataMonths.filter((k) => k < ctx.ym).length, 'شهر', 'شهرين', 'أشهر', 'شهر')} hide={hide} /> : null}
            {ctx.sources.map((x) => rec.srcBest[x.id] && rec.srcBest[x.id].rec > 0 ? <Rec key={x.id} icon={x.kind === 'salary' ? 'briefcase' : 'spark'} label={'أعلى شهر لـ ' + x.name} v={rec.srcBest[x.id].rec} sub={ymLabel(rec.srcBest[x.id].ym)} hide={hide} /> : null)}
            {rec.worstInc ? <Rec icon="trend-down" label="أقل شهر دخل" v={rec.worstInc.inc} sub={ymLabel(rec.worstInc.ym)} hide={hide} /> : null}
          </div>
        </div>
      </div>
    </div>
  );
}

export function Rec({ icon, label, v, sub, hide, hot, cur }) {
  return (
    <div className={cx('rec', hot && 'is-hot')}>
      <span className="rec-ic"><Icon name={icon} size={18} /></span>
      <span className="rec-label">{label}</span>
      <Amount v={v} hide={hide} cur={cur} />
      <span className="rec-sub">{sub}</span>
    </div>
  );
}
