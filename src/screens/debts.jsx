/** @jsx h */
/** @jsxFrag Fragment */
const { createElement: h, Fragment, useState, useMemo } = React;
import { Icon } from '../icons.jsx';
import { useApp } from '../appctx.js';
import { Amount, Btn, Bar, Seg, Chip, Avatar, toast, cx } from '../ui.jsx';
import { Header, DemoBanner } from '../shell.jsx';
import { TxRow } from './common.jsx';
import { fmt, fmtCur, digits, shortDate, todayISO, plural } from '../util.js';

export function Debts() {
  const app = useApp();
  const { ctx, hide } = app;
  const [tab, setTab] = useState('owed');
  const [open, setOpen] = useState({});
  // Every movement on each debt: the loan itself and each repayment, newest first.
  const hist = useMemo(() => {
    const m = {};
    Object.values(ctx.stats).forEach((s) => s.txs.forEach((t) => { if (t.debt && (t.k === 'lend' || t.k === 'borrow' || t.k === 'repay')) (m[t.debt] = m[t.debt] || []).push(t); }));
    Object.values(m).forEach((l) => l.sort((a, b) => (b.d + (b.t || '')).localeCompare(a.d + (a.t || ''))));
    return m;
  }, [ctx]);
  const [arcDir, setArcDir] = useState('all');
  const dirOf = (d) => (d.dir === 'owe' ? 'owe' : 'owed');
  // Archive: only settled debts (fully repaid / received), both directions, newest settlement first.
  const lastMove = (d) => ((hist[d.id] || [])[0] || {}).d || d.created || '';
  const archive = ctx.debts.filter((d) => d.left <= 0 && (arcDir === 'all' || dirOf(d) === arcDir)).sort((a, b) => lastMove(b).localeCompare(lastMove(a)));
  const arcSum = (dir) => ctx.debts.filter((d) => dirOf(d) === dir && d.left <= 0);
  const isoOpen = ctx.debts.filter((d) => d.isolated && d.left > 0);
  const list = tab === 'arc' ? archive : tab === 'iso' ? isoOpen : ctx.debts.filter((d) => !d.isolated && dirOf(d) === tab && d.left > 0);
  const closedCount = tab === 'arc' ? 0 : ctx.debts.filter((d) => (tab === 'iso' ? d.isolated : !d.isolated && dirOf(d) === tab) && d.left <= 0).length;
  const net = ctx.owedToMe - ctx.iOwe;
  // كلشي على كلشي: cash + savings + what sits in the جمعية + what people owe you; then less what you owe.
  const gross = ctx.balance + ctx.savingsIQD + ctx.jamHeld + ctx.owedToMe;
  const owe = ctx.iOwe + ctx.jamOwe;
  const M = (v) => (hide ? '•••' : fmt(Math.round(v)));
  const remind = (d) => 'هلا ' + d.person + '، شلونك؟ بس تذكير لطيف بالـ ' + fmtCur(d.left, d.cur) + (d.cur === 'USD' ? ' دولار' : ' دينار') + ' اللي باقية' + (d.due ? '، إذا يناسبك قبل ' + shortDate(d.due) : '') + '. تسلم.';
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
            <Seg label="الاتجاه" options={[{ value: 'owed', label: 'إلي' }, { value: 'owe', label: 'عليّ' }].concat(isoOpen.length ? [{ value: 'iso', label: 'المعزولة' }] : []).concat([{ value: 'arc', label: 'الأرشيف' }])} value={tab} onChange={setTab} />
            <Btn kind="primary" icon="plus" onClick={() => app.openAdd({ type: 'debt', mode: tab === 'owe' || tab === 'iso' ? 'borrow' : 'lend', isolated: tab === 'iso' })}>دين جديد</Btn>
          </div>
        </div>
        {tab === 'arc' ? (
          <div className="card span-12 debt-arc">
            <div className="arc-row">
              <div><span className="lbl">إلي · رجعوها</span><b>{plural(arcSum('owed').length, 'دين واحد', 'دينين', 'ديون', 'دين')}</b><small>بمجموع {M(arcSum('owed').reduce((a, d) => a + d.paidIQD, 0))} د.ع</small></div>
              <div><span className="lbl">عليّ · سددتها</span><b>{plural(arcSum('owe').length, 'دين واحد', 'دينين', 'ديون', 'دين')}</b><small>بمجموع {M(arcSum('owe').reduce((a, d) => a + d.paidIQD, 0))} د.ع</small></div>
            </div>
            <div className="chips-row">
              {[['all', 'الكل'], ['owed', 'إلي'], ['owe', 'عليّ']].map(([v, l]) => <Chip key={v} small active={arcDir === v} onClick={() => setArcDir(v)}>{l}</Chip>)}
            </div>
            <p className="hint">هنا بس الديون اللي خلصت: اللي رجّعوها إلك واللي سددتها، من الأحدث للأقدم. الديون المفتوحة تبقى بـ «إلي» و«عليّ».</p>
          </div>
        ) : null}
        {list.map((d) => {
          const days = d.due ? Math.round((Date.parse(d.due) - Date.parse(todayISO())) / 864e5) : null;
          const late = days != null && days < 0 && d.left > 0;
          return (
            <Fragment key={d.id}>
            {tab === 'iso' && d === isoOpen[0] ? (
              <div className="span-12 iso-head">
                <b>ديون معزولة</b>
                <span>ديون قديمة تسددها على راحتك. ما تنحسب بالمجاميع ولا بالتزامات الشهر، بس كل دفعة تطلع من رصيدك. الباقي: {M(ctx.isoOwe + ctx.isoOwed)} د.ع</span>
              </div>
            ) : null}
            <div className={cx('card', 'span-6', 'debt', d.dir === 'owe' ? 'is-owe' : 'is-owed', d.left <= 0 && 'is-closed', d.isolated && 'is-iso')}>
              <div className="debt-head">
                {d.icon ? <span className="avatar"><Icon name={d.icon} size={20} /></span> : <Avatar name={d.person} size={44} />}
                <span className="debt-who"><b>{d.person}</b><small className={late ? 'acc' : ''}>{d.isolated ? 'معزول · ' : ''}{d.dir === 'owe' ? 'يطلبني' : 'أطلبه'}{d.due ? ' · ' + (late ? 'متأخر ' + plural(-days, 'يوم', 'يومين', 'أيام', 'يوم') : 'موعده ' + shortDate(d.due)) : ' · بدون موعد'}</small></span>
                <span className="debt-left">
                  <Amount v={d.left} cur={d.cur} hide={hide} tone={d.left <= 0 ? null : d.dir === 'owe' ? 'acc' : 'pos'} />
                  <small>{d.left <= 0 ? 'تسدد بالكامل' + ((hist[d.id] || [])[0] ? ' · ' + shortDate(hist[d.id][0].d) : '') : 'باقي'}</small>
                </span>
              </div>
              <Bar v={d.paid} max={d.amount || 1} thin tone={d.dir === 'owe' ? 'acc' : 'pos'} label="المسدد" />
              <p className="hint">{d.monthly ? 'قسط ' + fmt(d.monthly) + ' بالشهر · ' : ''}{d.dir === 'owe' ? 'سددت ' : 'رجّع '}{hide ? '•••' : fmtCur(d.paid, d.cur)} من {hide ? '•••' : fmtCur(d.amount, d.cur) + (d.cur === 'USD' ? '$' : '')}{d.created ? ' · من ' + shortDate(d.created) : ''}{d.old ? ' · دين قديم' : ''}{d.note ? ' · ' + d.note : ''}</p>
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
                  || { synthetic: true, k: d.dir === 'owe' ? 'borrow' : 'lend', debt: d.id, a: d.amount, c: d.cur || 'IQD', d: d.created || todayISO(), n: d.note || '' };
                return first ? (
                  <div className="debt-edit">
                    <Btn size="sm" kind="ghost" icon="edit" onClick={() => app.openTx(first)}>عدّل الدين</Btn>
                  </div>
                ) : null;
              })()}
              {d.left > 0 ? (
                <div className="debt-actions">
                  <Btn size="sm" kind="primary" icon="check" onClick={() => app.openAdd({ type: 'debt', mode: 'repay', debt: d.id, amount: d.left, cur: d.cur, note: d.dir === 'owe' ? 'سددت الدين كله' : 'رجّعلي الدين كله' })}>{d.dir === 'owe' ? 'سددته كله' : 'رجّعلي كله'}</Btn>
                  <Btn size="sm" onClick={() => app.openAdd({ type: 'debt', mode: 'repay', debt: d.id, cur: d.cur, amount: d.monthly ? Math.min(d.monthly, d.left) : undefined })}>{d.dir === 'owe' ? 'سددت دفعة' : 'رجّعلي دفعة'}</Btn>
                  {d.dir !== 'owe' ? (
                    <>
                      <a className="btn btn-ghost btn-sm" href={'https://wa.me/?text=' + encodeURIComponent(remind(d))} target="_blank" rel="noopener noreferrer"><Icon name="message" size={18} /><span>ذكّره بواتساب</span></a>
                      <Btn size="sm" kind="ghost" onClick={() => copy(remind(d))}>انسخ الرسالة</Btn>
                    </>
                  ) : null}
                </div>
              ) : null}
            </div>
            </Fragment>
          );
        })}
        {!list.length ? (
          <div className="card span-12 empty-card">
            <Icon name="debts" size={26} />
            <b>{tab === 'iso' ? 'ماكو ديون معزولة' : tab === 'arc' ? 'ماكو ديون مسددة بعد' : tab === 'owe' ? 'ما عليك ديون مفتوحة' : 'محد يطلبك هسه'}</b>
            <span>{tab === 'arc' ? 'أول ما يتسدد أي دين بالكامل، ينتقل هنا.' : tab === 'owe' ? 'إذا استلفت أو اشتريت شي بالأقساط سجله هنا حتى نذكرك بموعده.' : 'إذا انطيت أحد سلفة سجلها هنا، ما تنحسب مصروف.'}</span>
          </div>
        ) : null}
        {closedCount ? <button type="button" className="link span-12 center" onClick={() => setTab('arc')}>{'المسددة بالأرشيف (' + digits(String(closedCount)) + ')'}</button> : null}
      </div>
    </div>
  );
}
