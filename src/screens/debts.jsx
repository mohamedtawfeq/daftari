/** @jsx h */
/** @jsxFrag Fragment */
const { createElement: h, Fragment, useState, useMemo } = React;
import { Icon } from '../icons.jsx';
import { useApp } from '../appctx.js';
import { Amount, Btn, Bar, Seg, Avatar, toast, cx } from '../ui.jsx';
import { Header, DemoBanner } from '../shell.jsx';
import { TxRow } from './common.jsx';
import { fmt, digits, shortDate, todayISO, plural } from '../util.js';

export function Debts() {
  const app = useApp();
  const { ctx, hide } = app;
  const [tab, setTab] = useState('owed');
  const [showClosed, setShowClosed] = useState(false);
  const [open, setOpen] = useState({});
  // Every movement on each debt: the loan itself and each repayment, newest first.
  const hist = useMemo(() => {
    const m = {};
    Object.values(ctx.stats).forEach((s) => s.txs.forEach((t) => { if (t.debt && (t.k === 'lend' || t.k === 'borrow' || t.k === 'repay')) (m[t.debt] = m[t.debt] || []).push(t); }));
    Object.values(m).forEach((l) => l.sort((a, b) => (b.d + (b.t || '')).localeCompare(a.d + (a.t || ''))));
    return m;
  }, [ctx]);
  const list = ctx.debts.filter((d) => (d.dir === 'owe' ? 'owe' : 'owed') === tab && (showClosed || d.left > 0));
  const closedCount = ctx.debts.filter((d) => (d.dir === 'owe' ? 'owe' : 'owed') === tab && d.left <= 0).length;
  const net = ctx.owedToMe - ctx.iOwe;
  // كلشي على كلشي: cash + savings + what sits in the جمعية + what people owe you; then less what you owe.
  const gross = ctx.balance + ctx.savingsIQD + ctx.jamHeld + ctx.owedToMe;
  const owe = ctx.iOwe + ctx.jamOwe;
  const M = (v) => (hide ? '•••' : fmt(Math.round(v)));
  const remind = (d) => 'هلا ' + d.person + '، شلونك؟ بس تذكير لطيف بالـ ' + fmt(d.left) + ' دينار اللي باقية' + (d.due ? '، إذا يناسبك قبل ' + shortDate(d.due) : '') + '. تسلم.';
  const copy = async (text) => {
    try { await navigator.clipboard.writeText(text); toast('انسخت رسالة التذكير', { icon: 'message' }); }
    catch (e) { toast('ما گدرنا ننسخ. الرسالة: ' + text, { icon: 'message', ms: 9000 }); }
  };
  return (
    <div className="page">
      <Header title="الديون" />
      <DemoBanner />
      <div className="grid">
        <div className="card span-12 debt-sum">
          <div className="debt-tiles">
            <div className="dt"><span className="lbl"><Icon name="arrow-in" size={16} />إلي · أطلبهم</span><Amount v={ctx.owedToMe} size="lg" tone="pos" hide={hide} /></div>
            <div className="dt"><span className="lbl"><Icon name="arrow-out" size={16} />عليّ · يطلبوني</span><Amount v={ctx.iOwe} size="lg" tone="acc" hide={hide} /></div>
            <div className="dt"><span className="lbl">الصافي</span><span className={cx('dt-net', net >= 0 ? 'pos' : 'acc')}>{net === 0 ? 'متعادل' : (net > 0 ? 'إلك ' : 'عليك ') + (hide ? '•••' : fmt(Math.abs(net))) + ' د.ع'}</span></div>
          </div>
          <div className="debt-all">
            <span className="lbl">لو كل اللي تطلبهم سددوك، يصير عندك كلشي على كلشي</span>
            <Amount v={Math.abs(gross)} sign={gross < 0 ? '−' : ''} size="xl" hide={hide} />
            <div className="debt-all-parts">
              <span>الرصيد المتاح <b dir="ltr">{M(ctx.balance)}</b></span>
              <span>الادخار <b dir="ltr">{M(ctx.savingsIQD)}</b></span>
              {ctx.jamHeld > 0 ? <span>بالجمعية <b dir="ltr">{M(ctx.jamHeld)}</b></span> : null}
              <span>ديون تطلبها <b dir="ltr" className="pos">{M(ctx.owedToMe)}</b></span>
            </div>
            {owe > 0 ? <p className="hint">وإذا سددت اللي عليك ({M(owe)}{ctx.jamOwe > 0 ? '، منها ' + M(ctx.jamOwe) + ' باقي الجمعية' : ''}) يبقى عندك <b>{M(gross - owe)}</b> د.ع</p> : null}
          </div>
          <p className="hint debt-why">الديون ما تنحسب وارد ولا مصروف. اللي تنطيه ينقص من رصيدك المتاح ويرجع لما يتسدد، واللي تاخذه يزيد الرصيد لحد ما ترجعه. والقسط الشهري ينحسب من التزامات الشهر ومن «تكدر تصرف باليوم».</p>
          <div className="debt-ctl">
            <Seg label="الاتجاه" options={[{ value: 'owed', label: 'إلي' }, { value: 'owe', label: 'عليّ' }]} value={tab} onChange={setTab} />
            <Btn kind="primary" icon="plus" onClick={() => app.openAdd({ type: 'debt', mode: tab === 'owe' ? 'borrow' : 'lend' })}>دين جديد</Btn>
          </div>
        </div>
        {list.map((d) => {
          const days = d.due ? Math.round((Date.parse(d.due) - Date.parse(todayISO())) / 864e5) : null;
          const late = days != null && days < 0 && d.left > 0;
          return (
            <div key={d.id} className={cx('card', 'span-6', 'debt', d.dir === 'owe' ? 'is-owe' : 'is-owed', d.left <= 0 && 'is-closed')}>
              <div className="debt-head">
                {d.icon ? <span className="avatar"><Icon name={d.icon} size={20} /></span> : <Avatar name={d.person} size={44} />}
                <span className="debt-who"><b>{d.person}</b><small className={late ? 'acc' : ''}>{d.dir === 'owe' ? 'يطلبني' : 'أطلبه'}{d.due ? ' · ' + (late ? 'متأخر ' + plural(-days, 'يوم', 'يومين', 'أيام', 'يوم') : 'موعده ' + shortDate(d.due)) : ' · بدون موعد'}</small></span>
                <span className="debt-left">
                  <Amount v={d.left} hide={hide} tone={d.left <= 0 ? null : d.dir === 'owe' ? 'acc' : 'pos'} />
                  <small>{d.left <= 0 ? 'تسدد بالكامل' : 'باقي'}</small>
                </span>
              </div>
              <Bar v={d.paid} max={d.amount || 1} thin tone={d.dir === 'owe' ? 'acc' : 'pos'} label="المسدد" />
              <p className="hint">{d.monthly ? 'قسط ' + fmt(d.monthly) + ' بالشهر · ' : ''}{d.dir === 'owe' ? 'سددت ' : 'رجّع '}{hide ? '•••' : fmt(d.paid)} من {hide ? '•••' : fmt(d.amount)}{d.created ? ' · من ' + shortDate(d.created) : ''}{d.old ? ' · دين قديم' : ''}{d.note ? ' · ' + d.note : ''}</p>
              {(hist[d.id] || []).length ? (
                <div className="debt-hist">
                  <button type="button" className="link debt-hist-toggle" aria-expanded={!!open[d.id]} onClick={() => setOpen(Object.assign({}, open, { [d.id]: !open[d.id] }))}>
                    <Icon name={open[d.id] ? 'chev-down' : 'chev-l'} size={16} />{'الحركات (' + digits(String(hist[d.id].length)) + ')'}
                  </button>
                  {open[d.id] ? <div className="list" role="list">{hist[d.id].map((t) => <TxRow key={t.id} t={t} />)}</div> : null}
                </div>
              ) : null}
              {(() => {
                const first = (hist[d.id] || []).filter((t) => t.k === 'lend' || t.k === 'borrow').slice(-1)[0]
                  // old debts have no opening transaction: edit the debt itself
                  || { synthetic: true, k: d.dir === 'owe' ? 'borrow' : 'lend', debt: d.id, a: d.amount, c: 'IQD', d: d.created || todayISO(), n: d.note || '' };
                return first ? (
                  <div className="debt-edit">
                    <Btn size="sm" kind="ghost" icon="edit" onClick={() => app.openTx(first)}>عدّل الدين</Btn>
                  </div>
                ) : null;
              })()}
              {d.left > 0 ? (
                <div className="debt-actions">
                  <Btn size="sm" kind="primary" icon="check" onClick={() => app.openAdd({ type: 'debt', mode: 'repay', debt: d.id, amount: d.left, note: d.dir === 'owe' ? 'سددت الدين كله' : 'رجّعلي الدين كله' })}>{d.dir === 'owe' ? 'سددته كله' : 'رجّعلي كله'}</Btn>
                  <Btn size="sm" onClick={() => app.openAdd({ type: 'debt', mode: 'repay', debt: d.id, amount: d.monthly ? Math.min(d.monthly, d.left) : undefined })}>{d.dir === 'owe' ? 'سددت دفعة' : 'رجّعلي دفعة'}</Btn>
                  {d.dir !== 'owe' ? (
                    <>
                      <a className="btn btn-ghost btn-sm" href={'https://wa.me/?text=' + encodeURIComponent(remind(d))} target="_blank" rel="noopener noreferrer"><Icon name="message" size={18} /><span>ذكّره بواتساب</span></a>
                      <Btn size="sm" kind="ghost" onClick={() => copy(remind(d))}>انسخ الرسالة</Btn>
                    </>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
        {!list.length ? (
          <div className="card span-12 empty-card">
            <Icon name="debts" size={26} />
            <b>{tab === 'owe' ? 'ما عليك ديون مفتوحة' : 'محد يطلبك هسه'}</b>
            <span>{tab === 'owe' ? 'إذا استلفت أو اشتريت شي بالأقساط سجله هنا حتى نذكرك بموعده.' : 'إذا انطيت أحد سلفة سجلها هنا، ما تنحسب مصروف.'}</span>
          </div>
        ) : null}
        {closedCount ? <button type="button" className="link span-12 center" onClick={() => setShowClosed(!showClosed)}>{showClosed ? 'اخفِ المسددة' : 'اعرض المسددة (' + digits(String(closedCount)) + ')'}</button> : null}
      </div>
    </div>
  );
}
