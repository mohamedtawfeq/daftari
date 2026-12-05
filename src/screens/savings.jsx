/** @jsx h */
/** @jsxFrag Fragment */
const { createElement: h, Fragment, useState, useEffect, useRef } = React;
import { Icon } from '../icons.jsx';
import { useApp } from '../appctx.js';
import { Amount, Btn, Bar, Slider, MoneyField, IconBtn, toast, cx, CountUp } from '../ui.jsx';
import { Header, DemoBanner } from '../shell.jsx';
import { DotRing, MonthBars, Spark } from '../charts.jsx';
import { patchProfile } from '../store.js';
import { fmt, fmtUSD, digits, getDigits, pct, ymLabel, ymShort, ymAdd, compact, parseNum, plural, todayISO, shortDate } from '../util.js';
import { avgBefore } from '../calc.js';

function Converter() {
  const app = useApp();
  const { ctx, hide } = app;
  const [rate100, setRate100] = useState(ctx.p.usdPer100 || 145000);
  const [usd, setUsd] = useState('100');
  const live = (raw) => (getDigits() === 'latn' ? String(raw) : digits(String(raw)).replace(/\./g, '٫'));
  const [iqd, setIqd] = useState('');
  const [last, setLast] = useState('usd');
  useEffect(() => { setRate100(ctx.p.usdPer100 || 145000); }, [ctx.p.usdPer100]);
  const r = (rate100 || 0) / 100;
  const usdV = last === 'usd' ? parseNum(usd) : r ? parseNum(iqd) / r : 0;
  const iqdV = last === 'iqd' ? parseNum(iqd) : parseNum(usd) * r;
  const changed = Math.round(rate100) !== Math.round(ctx.p.usdPer100 || 0);
  const log = Object.entries(ctx.p.rateLog || {}).sort((a, b) => a[0].localeCompare(b[0]));
  const saveRate = () => {
    if (!rate100) return;
    patchProfile({ usdPer100: Math.round(rate100), rateLog: { [todayISO()]: Math.round(rate100) } });
    toast('حدّثنا سعر الدولار: ' + fmt(rate100) + ' لكل ' + digits('100') + '$', { icon: 'dollar' });
  };
  return (
    <div className="conv">
      <div className="conv-rate">
        <MoneyField id="rate100" label={'سعر ' + digits('100') + ' دولار اليوم'} value={rate100} onChange={setRate100} hint={log.length ? 'آخر تحديث: ' + shortDate(log[log.length - 1][0]) : 'اكتب سعر السوق اليوم'} />
        {changed ? <Btn kind="primary" onClick={saveRate}>حدّث السعر</Btn> : null}
      </div>
      <div className="conv-row">
        <label className="conv-f" htmlFor="conv-usd">
          <span>دولار</span>
          <input id="conv-usd" inputMode="decimal" value={last === 'usd' ? live(usd) : usdV ? fmtUSD(Math.round(usdV * 100) / 100) : ''} onChange={(e) => { setUsd(e.target.value); setLast('usd'); }} onFocus={(e) => { const el = e.target; if (last !== 'usd') { setUsd(usdV ? String(Math.round(usdV * 100) / 100) : ''); setLast('usd'); } requestAnimationFrame(() => { try { el.select(); } catch (x) { /* ignore */ } }); }} />
          <b>$</b>
        </label>
        <span className="conv-swap" aria-hidden="true"><Icon name="swap" size={20} /></span>
        <label className="conv-f" htmlFor="conv-iqd">
          <span>دينار</span>
          <input id="conv-iqd" inputMode="numeric" value={last === 'iqd' ? live(iqd) : iqdV ? fmt(iqdV) : ''} onChange={(e) => { setIqd(e.target.value); setLast('iqd'); }} onFocus={(e) => { const el = e.target; if (last !== 'iqd') { setIqd(iqdV ? String(Math.round(iqdV)) : ''); setLast('iqd'); } requestAnimationFrame(() => { try { el.select(); } catch (x) { /* ignore */ } }); }} />
          <b>د.ع</b>
        </label>
      </div>
      <div className="conv-facts">
        <p><Icon name="dollar" size={16} />مدخراتك بالدولار <b>{hide ? '•••' : fmtUSD(ctx.heldUSD) + '$'}</b> = <b>{hide ? '•••' : fmt(ctx.heldUSD * r)} د.ع</b></p>
        <p><Icon name="coins" size={16} />مدخراتك بالدينار <b>{hide ? '•••' : fmt(ctx.heldIQD) + ' د.ع'}</b> = <b>{hide ? '•••' : fmtUSD(r ? Math.round((ctx.heldIQD / r) * 100) / 100 : 0) + '$'}</b></p>
      </div>
      {log.length >= 2 ? (
        <div className="conv-hist">
          <Spark values={log.map((x) => x[1])} w={160} height={42} label="تغير سعر الدولار" />
          <span>سعر الـ{digits('100')}$ من {fmt(log[0][1])} إلى {fmt(log[log.length - 1][1])}</span>
        </div>
      ) : null}
    </div>
  );
}

export function Savings() {
  const app = useApp();
  const { ctx, hide } = app;
  const s = ctx.stats[ctx.ym];
  const [target, setTarget] = useState(ctx.target);
  const timer = useRef(null);
  useEffect(() => { setTarget(ctx.target); }, [ctx.target]);
  const onTarget = (v) => {
    setTarget(v);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { patchProfile({ savingsTarget: v }); }, 500);
  };
  const inc = Math.max(s.inc, s.incExp);
  const tgtAmt = (inc * target) / 100;
  const saved = Math.max(0, s.save);
  const prog = tgtAmt ? saved / tgtAmt : 0;
  const avgInc = avgBefore(ctx, ctx.ym, 3, (x) => x.inc) || inc;
  const yearly = (avgInc * target) / 100 * 12;
  const months = [];
  for (let k = ymAdd(ctx.ym, -11); k <= ctx.ym; k = ymAdd(k, 1)) if (k >= (ctx.dataMonths[0] || ctx.ym)) months.push(k);
  const hist = months.map((k) => ({ ym: k, label: ymShort(k), name: ymLabel(k), v: Math.max(0, (ctx.stats[k] && ctx.stats[k].save) || 0) }));
  const total = ctx.savingsIQD;
  return (
    <div className="page">
      <Header title="الادخار" actions={<IconBtn icon="plus" label="حصالة جديدة" onClick={() => app.openEdit('jar', null, { cur: 'IQD', icon: 'jar' })} />} />
      <DemoBanner />
      <div className="grid">
        <div className="card span-5 target-card">
          <div className="card-head"><h2>هدف هذا الشهر</h2><span className="card-note">{ymLabel(ctx.ym)}</span></div>
          <div className="target-ring">
            <DotRing value={prog} size={196}>
              <b><CountUp v={Math.min(999, prog * 100)} duration={1500} delay={120} format={(x) => pct(x)} /></b>
              <small>من الهدف</small>
              <span>{hide ? '•••' : fmt(saved)} / {hide ? '•••' : fmt(tgtAmt)}</span>
            </DotRing>
          </div>
          <div className="target-ctl">
            <label htmlFor="save-pct" className="target-label">نسبة الادخار من دخلك <b>{pct(target)}</b></label>
            <Slider id="save-pct" value={target} min={0} max={50} step={1} onChange={onTarget} label="نسبة الادخار" valueText={pct(target)} />
            <div className="target-scale"><span>{pct(0)}</span><span>{pct(25)}</span><span>{pct(50)}</span></div>
          </div>
          <ul className="target-facts">
            <li><span>هذا الشهر</span><b>{hide ? '•••' : fmt(tgtAmt)} د.ع</b></li>
            <li><span>بالسنة (على معدل دخلك)</span><b>{hide ? '•••' : compact(yearly)}</b></li>
            <li><span>باقي على هدف الشهر</span><b className={tgtAmt - saved > 0 ? 'acc' : 'pos'}>{tgtAmt - saved > 0 ? (hide ? '•••' : fmt(tgtAmt - saved)) : 'تم'}</b></li>
          </ul>
          <Btn kind="primary" block icon="jar" onClick={() => app.openAdd({ type: 'save', amount: Math.max(0, Math.round((tgtAmt - saved) / 1000) * 1000) || undefined })}>حط بالادخار</Btn>
        </div>

        <div className="card span-7 wallet">
          <div className="card-head"><h2>مدخراتك</h2><span className="card-note">بسعر {fmt(ctx.p.usdPer100)} لكل {digits('100')}$</span></div>
          <div className="wallet-total">
            <Amount v={total} size="xl" hide={hide} />
            <span>≈ <Amount v={ctx.savingsUSD} cur="USD" hide={hide} size="sm" /></span>
          </div>
          <div className="cur-cards">
            <div className="cur-card">
              <span className="cur-flag">د.ع</span>
              <span className="cur-name">بالدينار</span>
              <Amount v={ctx.heldIQD} hide={hide} size="lg" />
              <small>≈ {hide ? '•••' : fmtUSD(ctx.heldIQD / ctx.rate)}$</small>
            </div>
            <div className="cur-card">
              <span className="cur-flag">$</span>
              <span className="cur-name">بالدولار</span>
              <Amount v={ctx.heldUSD} cur="USD" hide={hide} size="lg" />
              <small>≈ {hide ? '•••' : fmt(ctx.heldUSD * ctx.rate)} د.ع</small>
            </div>
          </div>
          {ctx.jams.filter((j) => !j.done && j.position !== 0).map((j) => (
            <button key={j.id} type="button" className="wallet-jam" onClick={() => app.nav('expenses')}>
              <span className="tile tile-acc"><Icon name="jamiya" size={18} /></span>
              <span className="wallet-jam-t">{j.position > 0 ? 'فلوسك بـ«' + j.name + '»' : 'عليك لـ«' + j.name + '»'}<small>{j.position > 0 ? (j.received ? '' : 'ترجعلك بـ' + ymLabel(j.turnYm)) : 'باقي ' + plural(j.left, 'قسط', 'قسطين', 'أقساط', 'قسط')}</small></span>
              <b dir="ltr" className={j.position > 0 ? 'pos' : 'acc'}>{hide ? '•••' : (j.position > 0 ? '' : '−') + fmt(Math.abs(j.position))}</b>
            </button>
          ))}
          <Converter />
        </div>

        <div className="span-12 jars">
          {ctx.jars.map((j) => {
            const left = j.target ? Math.max(0, j.target - j.amt) : 0;
            const per = avgInc ? (avgInc * target) / 100 / Math.max(1, ctx.jars.length) : 0;
            const perCur = j.cur === 'USD' ? per / ctx.rate : per;
            const eta = left && perCur > 0 ? Math.ceil(left / perCur) : null;
            return (
              <div key={j.id} className="card jar">
                <div className="jar-head">
                  <span className="jar-ic"><Icon name={j.icon || 'jar'} size={20} /></span>
                  <span className="jar-name"><b>{j.name}</b><small>{j.cur === 'USD' ? 'بالدولار' : 'بالدينار'}{j.deadline ? ' · الموعد ' + ymLabel(j.deadline) : ''}</small></span>
                  <IconBtn icon="sliders" size={19} label={'إعدادات ' + j.name} onClick={() => app.openEdit('jar', j.id, ctx.p.jars[j.id])} />
                </div>
                <div className="jar-amt">
                  <Amount v={j.amt} cur={j.cur} size="lg" hide={hide} />
                  {j.cur === 'USD' ? <small>≈ {hide ? '•••' : fmt(j.iqd)} د.ع</small> : null}
                </div>
                {j.target ? (
                  <>
                    <Bar v={j.amt} max={j.target} tone="acc" label={'من هدف ' + j.name} />
                    <p className="hint">{pct((j.amt / j.target) * 100)} من {j.cur === 'USD' ? fmtUSD(j.target) + '$' : fmt(j.target) + ' د.ع'}{eta ? ' · توصل خلال ' + plural(eta, 'شهر', 'شهرين', 'أشهر', 'شهر') + ' تقريباً' : ''}</p>
                  </>
                ) : <p className="hint">بدون هدف.</p>}
                <div className="jar-actions">
                  <Btn size="sm" icon="plus" onClick={() => app.openAdd({ type: 'save', jar: j.id, dir: 'in' })}>حط</Btn>
                  <Btn size="sm" kind="ghost" onClick={() => app.openAdd({ type: 'save', jar: j.id, dir: 'out' })}>سحب</Btn>
                </div>
              </div>
            );
          })}
          <button type="button" className="card jar add-card" onClick={() => app.openEdit('jar', null, { cur: 'IQD', icon: 'jar' })}>
            <Icon name="plus" size={22} /><span>حصالة جديدة</span><small>كاميرا، سفرة، سيارة…</small>
          </button>
        </div>

        <div className="card span-12">
          <div className="card-head"><h2>شكد ادخرت كل شهر</h2><span className="card-note">الخط المتقطع = هدفك {pct(target)}</span></div>
          <MonthBars data={hist} selected={hist.length - 1} target={(avgInc * target) / 100} label="الادخار بالأشهر" valueLabel="ادخرت" />
        </div>
      </div>
    </div>
  );
}
