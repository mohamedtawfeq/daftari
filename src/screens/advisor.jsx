/** @jsx h */
/** @jsxFrag Fragment */
const { createElement: h, Fragment, useState, useEffect, useRef } = React;
import { Icon } from '../icons.jsx';
import { useApp } from '../appctx.js';
import { Amount, Btn, Bar, MonthSwitch, Delta, toast, cx, TextField, CountUp } from '../ui.jsx';
import { Header, DemoBanner } from '../shell.jsx';
import { Waterfall, SplitBar, DotRing } from '../charts.jsx';
import { Rec } from './income.jsx';
import { compare, forecast, plan, deficit, advice, health, records, catName, catIcon, catAvg, catProjection, untilDay, advisorContext, srcName } from '../calc.js';
import { patchProfile } from '../store.js';
import { isGoogle } from '../google.js';
import { isFirebase } from '../firebase.js';
import { fmt, digits, pct, ymName, ymLabel, ymAdd, compact, localizeText, plural, daysInMonth, ltr } from '../util.js';

function Summary({ ym }) {
  const { ctx } = useApp();
  const s = ctx.stats[ym];
  const isCur = ym === ctx.ym;
  const cmp = compare(ctx, ym);
  const top = Object.entries(s.byCat).sort((a, b) => b[1] - a[1])[0];
  const fc = isCur ? forecast(ctx) : null;
  const df = deficit(ctx, ym);
  const lines = [];
  lines.push((isCur ? 'لحد يوم ' + digits(String(ctx.day)) + ' قبضت ' : 'بـ ' + ymName(ym) + ' قبضت ') + fmt(s.inc) + ' د.ع من أصل ' + fmt(s.incExp) + ' متوقعة' +
    (cmp.inc && cmp.hasPrev ? '، ' + (cmp.inc.diff >= 0 ? 'أكثر' : 'أقل') + ' من ' + ymName(cmp.prev) + ' بـ ' + fmt(Math.abs(cmp.inc.diff)) + (cmp.inc.pct != null ? ' (' + pct(cmp.inc.pct, true) + ')' : '') : '') + '.');
  if (s.exp) lines.push('صرفت ' + fmt(s.exp) + ' د.ع' + (s.inc ? '، يعني ' + pct((s.exp / s.inc) * 100) + ' من دخلك' : '') + (top ? '. أكبر قسم «' + catName(ctx, top[0]) + '» بـ ' + fmt(top[1]) + ' (' + pct((top[1] / s.exp) * 100) + ')' : '') + '.');
  lines.push('ادخرت ' + fmt(Math.max(0, s.save)) + ' د.ع (' + pct(s.saveRate) + ') وهدفك ' + pct(ctx.target) + '.');
  if (!isCur && df.deficit > 0) lines.push('صار عجز ' + fmt(df.deficit) + ' د.ع' + (df.drivers[0] ? '، أكبر سبب: ' + df.drivers[0].label + ' (' + fmt(df.drivers[0].v) + ')' : '') + '.');
  if (fc) lines.push(fc.projNet >= 0 ? 'إذا كمّلت بهالمعدل، يبقى عندك آخر الشهر حوالي ' + fmt(fc.projNet) + ' د.ع بعد الادخار.' : 'إذا كمّلت بهالمعدل، يصير عجز حوالي ' + fmt(-fc.projNet) + ' د.ع آخر الشهر. حتى تتجنبه خلي صرفك اليومي ' + fmt(fc.capDaily || 0) + ' أو أقل.');
  return <div className="summary">{lines.map((l, i) => <p key={i}>{l}</p>)}</div>;
}

const ANALYZE = `انت مستشار مالي شخصي لشاب عراقي. حلل بياناته اللي تحت ورد بـ JSON فقط، بهذا الشكل بالضبط:
{"summary": "جملتين قصيرتين عن وضعه هذا الشهر",
 "where": [{"title": "عنوان قصير", "detail": "وين راحت فلوسه بالأرقام"}],
 "deficit": "إذا صار عجز أو راح يصير: السبب الحقيقي بالأرقام، وإلا null",
 "actions": [{"title": "خطوة عملية قصيرة", "detail": "شلون بالضبط وبالأرقام", "monthly_saving": 0, "category": "معرّف القسم بين [] إذا الخطوة سقف لقسم وإلا null", "cap": 0}],
 "savings": "نصيحة ادخار حسب هدفه ونسبته الحالية",
 "watch": "شي واحد ينتبه له هالأسبوع"}
القواعد: من 2 إلى 3 عناصر بـ where، ومن 3 إلى 5 بـ actions مرتبة من الأكثر توفير. استعمل أرقامه فقط ولا تخترع أرقام. المبالغ بالدينار وبفواصل مثل 250,000. اكتب بلهجة عراقية بسيطة ومهذبة، جمل قصيرة. نصائح محددة لوضعه، مو كلام عام.`;

const CHAT = `انت مستشار مالي شخصي لشاب عراقي، تجاوب على سؤاله من بياناته اللي تحت. جاوب بلهجة عراقية بسيطة ومهذبة، مختصر (أقل من 150 كلمة)، بالأرقام من بياناته فقط، وبخطوات واضحة إذا يحتاج. المبالغ بالدينار بفواصل مثل 250,000. إذا السؤال مو عن فلوسه، رجّعه بلطف لموضوع ميزانيته.`;

function errText(code) {
  if (['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed'].includes(code)) return 'المستشار الذكي مو متاح هنا. التحليل التلقائي فوق يشتغل دائماً.';
  if (code === 'rate_limited') return 'طلبات كثيرة بوقت قصير. جرّب بعد شوية.';
  if (code === 'session_expired') return 'لازم تسجل دخول من جديد.';
  if (code === 'refused') return 'ما گدر يجاوب على هالطلب. جرّب صياغة ثانية.';
  if (code === 'invalid_json') return 'الجواب طلع بشكل مو مرتب. جرّب مرة ثانية.';
  if (code === 'prompt_too_large') return 'البيانات كبيرة على مرة وحدة.';
  return 'صار خلل بالاتصال. جرّب مرة ثانية.';
}

function AiAdvisor() {
  const app = useApp();
  const { ctx } = app;
  const [sample, setSample] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [err, setErr] = useState(null);
  const [turns, setTurns] = useState([]);
  const [q, setQ] = useState('');
  const [live, setLive] = useState('');
  const [notes, setNotes] = useState(ctx.p.advisorNotes || '');
  const ctrl = useRef(null);
  const noteTimer = useRef(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      try { const s = window.claude && typeof window.claude.use === 'function' ? await window.claude.use('sample') : null; if (alive) setSample(() => s || null); }
      catch (e) { if (alive) setSample(null); }
    })();
    return () => { alive = false; if (ctrl.current) ctrl.current.abort(); };
  }, []);
  const hidden = (code) => ['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed'].includes(code);
  const analyze = async () => {
    if (!sample || busy) return;
    ctrl.current = new AbortController();
    setBusy(true); setErr(null);
    try {
      const r = await sample.json(ANALYZE + '\n\nالبيانات:\n' + advisorContext(ctx), { signal: ctrl.current.signal, modelTier: 'default', cache: { gcTime: 3600000 } });
      setResult(r && typeof r === 'object' ? r : null);
    } catch (e) {
      if (e && e.code !== 'cancelled') { setErr(errText(e.code)); if (hidden(e.code)) setSample(null); }
    } finally { setBusy(false); }
  };
  const ask = async (text) => {
    const question = String(text || q).trim();
    if (!sample || busy || !question) return;
    const history = turns.slice(-6);
    const msgs = [{ role: 'user', content: CHAT + '\n\nالبيانات:\n' + advisorContext(ctx) }];
    history.forEach((t) => msgs.push(t));
    msgs.push({ role: 'user', content: question });
    ctrl.current = new AbortController();
    setBusy(true); setErr(null); setQ(''); setLive('');
    setTurns((t) => t.concat([{ role: 'user', content: question }]));
    try {
      const r = await sample(msgs, { signal: ctrl.current.signal, cache: false, onText: ({ text: tx }) => setLive(tx) });
      setTurns((t) => t.concat([{ role: 'assistant', content: r.text }]));
    } catch (e) {
      if (e && e.text) setTurns((t) => t.concat([{ role: 'assistant', content: e.text + ' …' }]));
      if (e && e.code !== 'cancelled') { setErr(errText(e.code)); if (hidden(e.code)) setSample(null); }
    } finally { setBusy(false); setLive(''); }
  };
  const onNotes = (v) => {
    setNotes(v);
    clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(() => patchProfile({ advisorNotes: v }), 700);
  };
  const applyCap = (a) => {
    const id = String(a.category || '').replace(/[[\]]/g, '');
    const cap = Math.round(Number(a.cap) || 0);
    if (!ctx.catMap[id] || cap <= 0) return;
    patchProfile({ categories: { [id]: { budget: cap } } });
    toast('حطينا سقف ' + fmt(cap) + ' د.ع لـ «' + catName(ctx, id) + '»', { icon: 'target' });
  };
  const L = (s) => localizeText(String(s || ''));
  const prevYm = ymAdd(ctx.ym, -1);
  const prevS = ctx.stats[prevYm];
  const goalJar = ctx.jars.find((j) => j.target && j.id !== 'emergency');
  const suggestions = [
    'شلون أقلل مصاريفي هذا الشهر؟',
    goalJar ? 'شكد لازم أدخر بالشهر حتى أوصل لـ «' + goalJar.name + '»؟' : 'شكد أدخر بالشهر حتى يصير عندي صندوق طوارئ؟',
    prevS && prevS.count ? (prevS.net < 0 ? 'ليش صار العجز بـ ' + ymName(prevYm) + '؟' : 'شنو أكثر شي أثّر على فلوسي بـ ' + ymName(prevYm) + '؟') : 'وين تروح أغلب فلوسي؟',
  ];
  return (
    <div className="card span-12 ai">
      <div className="ai-head">
        <span className="ai-badge"><Icon name="spark" size={20} /></span>
        <div><h2>المستشار الذكي</h2><p>يقرا أرقامك ويحللها ويقترح خطوات. علّمه عنك بالملاحظات حتى تصير نصايحه على مقاسك.</p></div>
      </div>
      {sample === null ? <p className="hint">{err || (isFirebase() ? 'محادثة المستشار مو متوفرة بهذي النسخة بعد. التحليل التلقائي فوق يشتغل دائماً.' : isGoogle() ? 'المحادثة تحتاج مفتاح Gemini المجاني (من aistudio.google.com/apikey) يتضاف مرة وحدة بإعدادات Apps Script باسم GEMINI_API_KEY. التحليل التلقائي فوق يشتغل دائماً.' : 'المستشار الذكي يشتغل لما تفتح دفتري داخل Claude. التحليل التلقائي فوق يشتغل دائماً.')}</p> : (
        <>
          <div className="ai-actions">
            <Btn kind="primary" icon="spark" onClick={analyze} disabled={busy || sample === undefined}>{result ? 'حلل من جديد' : 'حلل شهري بالتفصيل'}</Btn>
            {suggestions.map((s) => (
              <button key={s} type="button" className="chip chip-sm" disabled={busy || !sample} onClick={() => ask(s)}>{s}</button>
            ))}
            {busy ? <Btn kind="ghost" icon="stop" onClick={() => ctrl.current && ctrl.current.abort()}>وقّف</Btn> : null}
          </div>
          {busy && !live ? <div className="ai-thinking"><span /><span /><span />يفكر بأرقامك… (أول مرة يطلب موافقتك)</div> : null}
          {err ? <p className="hint warn">{err}</p> : null}
          {result ? (
            <div className="ai-result">
              {result.summary ? <p className="ai-summary">{L(result.summary)}</p> : null}
              {Array.isArray(result.where) && result.where.length ? (
                <div className="ai-where">{result.where.slice(0, 3).map((w, i) => <div key={i} className="ai-pill"><b>{L(w.title)}</b><span>{L(w.detail)}</span></div>)}</div>
              ) : null}
              {result.deficit ? <div className="ai-deficit"><Icon name="alert" size={18} /><span>{L(result.deficit)}</span></div> : null}
              {Array.isArray(result.actions) ? (
                <ol className="ai-steps">
                  {result.actions.slice(0, 5).map((a, i) => {
                    const id = String(a.category || '').replace(/[[\]]/g, '');
                    const canCap = ctx.catMap[id] && Number(a.cap) > 0;
                    return (
                      <li key={i}>
                        <span className="ai-n">{digits(String(i + 1))}</span>
                        <div><b>{L(a.title)}</b><p>{L(a.detail)}</p>
                          <div className="ai-meta">
                            {Number(a.monthly_saving) > 0 ? <span className="pos">توفير ~{compact(Number(a.monthly_saving))} بالشهر</span> : null}
                            {canCap ? <button type="button" className="link" onClick={() => applyCap(a)}>طبّق سقف {compact(Number(a.cap))} لـ «{catName(ctx, id)}»</button> : null}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              ) : null}
              {result.savings ? <p className="ai-note"><Icon name="jar" size={16} />{L(result.savings)}</p> : null}
              {result.watch ? <p className="ai-note"><Icon name="clock" size={16} />{L(result.watch)}</p> : null}
            </div>
          ) : null}
          {turns.length || live ? (
            <div className="ai-chat" aria-live="polite">
              {turns.map((t, i) => <div key={i} className={cx('bubble', t.role === 'user' ? 'me' : 'bot')}>{t.role === 'user' ? t.content : L(t.content)}</div>)}
              {live ? <div className="bubble bot">{L(live)}</div> : null}
            </div>
          ) : null}
          <form className="ai-ask" onSubmit={(e) => { e.preventDefault(); ask(); }}>
            <input id="ai-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder={'اسأل عن فلوسك… مثلاً: أقدر أشتري موبايل بـ' + digits('800') + ' ألف؟'} maxLength={300} disabled={busy} />
            <button type="submit" className="iconbtn" aria-label="اسأل" disabled={busy || !q.trim()}><Icon name="send" size={20} /></button>
          </form>
        </>
      )}
      <details className="ai-notes">
        <summary><Icon name="note" size={16} />علّم المستشار عنك</summary>
        <TextField id="ai-notes" multiline maxLength={1200} value={notes} onChange={onNotes}
          placeholder={'مثلاً: الراتب ينزل أول الشهر. دخل nomu يتأخر أحياناً. هدفي كاميرا 1800$ قبل الصيف. الترفيه ما يعبر ' + digits('100') + ' ألف.'} hint="ينحفظ تلقائياً ويوصل للمستشار ويا كل سؤال." />
      </details>
    </div>
  );
}

export function Advisor() {
  const app = useApp();
  const { ctx, hide } = app;
  const [ym, setYm] = useState(app.params.ym || ctx.ym);
  const minYm = ctx.dataMonths[0] || ctx.ym;
  const s = ctx.stats[ym] || ctx.stats[ctx.ym];
  const isCur = ym === ctx.ym;
  const hl = health(ctx, ym);
  const df = deficit(ctx, ym);
  const adv = advice(ctx, ym);
  const rec = records(ctx);
  const fc = isCur ? forecast(ctx) : null;
  const pl = isCur ? plan(ctx) : null;
  const prev = ymAdd(ym, -1);
  const ps = ctx.stats[prev];
  const wantsT = (ctx.p.split && ctx.p.split.wants) || 30;
  const needsT = Math.max(0, 100 - wantsT - ctx.target);
  const inc = Math.max(s.inc, 1);
  // The current month is compared with the previous one up to the same day, so a half-month never looks "cheaper".
  const pcut = isCur && ps ? untilDay(ctx, prev, Math.min(ctx.day, daysInMonth(prev))) : ps ? { inc: ps.inc, exp: ps.exp, byCat: ps.byCat } : { inc: 0, exp: 0, byCat: {} };
  const rows = Array.from(new Set([...Object.keys(s.byCat), ...Object.keys(pcut.byCat || {})]))
    .map((id) => ({ id, a: s.byCat[id] || 0, b: (pcut.byCat && pcut.byCat[id]) || 0 })).sort((x, y) => y.a - x.a || y.b - x.b);
  const applyAction = (a) => {
    if (!a.action) return;
    if (a.action.type === 'cap') { patchProfile({ categories: { [a.action.cat]: { budget: a.action.amount } } }); toast('حطينا سقف ' + fmt(a.action.amount) + ' د.ع لـ «' + catName(ctx, a.action.cat) + '»', { icon: 'target' }); }
    if (a.action.type === 'save') app.openAdd({ type: 'save', amount: a.action.amount });
  };
  return (
    <div className="page">
      <Header title="التحليل">
        <MonthSwitch ym={ym} onChange={setYm} min={minYm} max={ctx.ym} />
      </Header>
      <DemoBanner />
      <div className="grid">
        <div className="card span-5 health">
          <div className="card-head"><h2>صحة فلوسك</h2><span className="card-note">{isCur ? 'لحد اليوم' : ymLabel(ym)}</span></div>
          <div className="health-top">
            <DotRing value={hl.score / 100} size={150} dots={44} tone={hl.score < 45 ? 'bad' : null}>
              <b><CountUp v={hl.score} duration={1500} delay={120} /></b><small>{'من ' + digits('100')}</small>
            </DotRing>
            <div className="health-label"><b className={cx(hl.score >= 65 ? 'pos' : 'acc')}>{hl.label}</b><span>كل جزء محسوب من أرقامك</span></div>
          </div>
          <div className="health-parts">
            {hl.parts.map((p) => (
              <div key={p.id} className="hp"><span>{p.label}</span><Bar v={p.score} max={1} thin tone={p.score < 0.5 ? 'acc' : 'pos'} label={p.label} /><b>{pct(p.score * 100)}</b></div>
            ))}
          </div>
        </div>

        <div className="card span-7">
          <div className="card-head"><h2>{isCur ? 'خلاصة الشهر لحد الآن' : 'خلاصة ' + ymName(ym)}</h2></div>
          <Summary ym={ym} />
        </div>

        <div className={cx('card', 'span-12', 'deficit', df.deficit > 0 && 'is-bad')}>
          <div className="card-head">
            <h2>{df.deficit > 0 ? 'شلون صار العجز' : 'وين راح دخل ' + ymName(ym)}</h2>
            <span className="card-note">{df.deficit > 0 ? 'العجز ' + fmt(df.deficit) + ' د.ع' : 'بقى ' + fmt(Math.max(0, df.result)) + ' د.ع'}</span>
          </div>
          <div className="deficit-body">
            <Waterfall start={df.start} steps={df.steps} result={df.result} />
            <div className="drivers">
              <h3>{df.deficit > 0 ? 'الأسباب، من الأكبر' : 'شنو أثّر هالشهر'}</h3>
              {df.drivers.length ? df.drivers.map((d, i) => (
                <div key={i} className="driver">
                  <span className="driver-n">{digits(String(i + 1))}</span>
                  <span className="driver-t"><b>{d.label}</b><small>{d.note}</small></span>
                  <span className="driver-v">{hide ? '•••' : compact(d.v)}</span>
                </div>
              )) : <p className="hint">ماكو شي غير طبيعي: الأقسام قريبة من معدلك والدخل وصل.</p>}
            </div>
          </div>
        </div>

        <div className="card span-6">
          <div className="card-head"><h2>وين راحت فلوسك</h2><span className="card-note">الضروري والكمالي والادخار من دخلك</span></div>
          <SplitBar total={inc} parts={[
            { id: 'needs', label: 'ضروريات', v: s.needs, cls: 'p-needs', target: needsT },
            { id: 'wants', label: 'كماليات', v: s.wants, cls: 'p-wants', target: wantsT },
            { id: 'save', label: 'ادخار', v: Math.max(0, s.save), cls: 'p-save', target: ctx.target },
          ]} />
          <div className="top-cats">
            {Object.entries(s.byCat).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, v]) => {
              const avg = catAvg(ctx, ym, id);
              const ref = isCur ? catProjection(ctx, ym, id) : v;
              return (
                <div key={id} className="tc">
                  <span className="cat-ic"><Icon name={catIcon(ctx, id)} size={17} /></span>
                  <span className="tc-name">{catName(ctx, id)}<small>{ctx.catMap[id] && ctx.catMap[id].kind === 'need' ? 'ضروري' : 'كمالي'}</small></span>
                  <span className="tc-v">{hide ? '•••' : fmt(v)}</span>
                  {avg != null ? <Delta diff={ref - avg} p={avg ? ((ref - avg) / avg) * 100 : null} good="down" money={false} /> : <span />}
                </div>
              );
            })}
          </div>
        </div>

        {pl ? (
          <div className="card span-6 plan">
            <div className="card-head"><h2>وين راح تروح فلوسك</h2><span className="card-note">خطة {ymName(ctx.ym)}</span></div>
            <ol className="plan-steps">
              <li><span>الدخل المتوقع</span><b>{hide ? '•••' : fmt(pl.income)}</b></li>
              <li className="minus"><span>الفواتير الشهرية</span><b>{hide ? '•••' : ltr('−' + fmt(pl.bills))}</b></li>
              {pl.installments ? <li className="minus"><span>الأقساط</span><b>{hide ? '•••' : ltr('−' + fmt(pl.installments))}</b></li> : null}
              {pl.jam ? <li className="minus"><span>الجمعية</span><b>{hide ? '•••' : ltr('−' + fmt(pl.jam))}</b></li> : null}
              <li className="minus acc"><span>الادخار ({pct(ctx.target)})</span><b>{hide ? '•••' : ltr('−' + fmt(pl.saving))}</b></li>
              <li className="total"><span>يبقى للصرف</span><b>{hide ? '•••' : fmt(pl.free)}</b></li>
              <li className="minus"><span>صرفت منه لحد الآن</span><b>{hide ? '•••' : ltr('−' + fmt(pl.spentVariable))}</b></li>
              <li className="total hot"><span>باقي للصرف · {plural(ctx.daysLeft + 1, 'يوم', 'يومين', 'أيام', 'يوم')}</span><b>{hide ? '•••' : fmt(Math.max(0, pl.freeLeft))}</b></li>
            </ol>
            <div className={cx('forecast', fc.projNet < 0 && 'is-bad')}>
              <Icon name="calendar" size={18} />
              <span>يعني تكدر تصرف <b>{fmt(pl.perDay)} د.ع باليوم</b>. {fc.projNet < 0 ? 'بمعدلك الحالي يصير عجز ' + compact(-fc.projNet) + '.' : 'بمعدلك الحالي يبقى ' + compact(fc.projNet) + '.'}</span>
            </div>
          </div>
        ) : null}

        <div className="span-12 advice">
          <h2 className="advice-title">شلون تقلل وشنو تسوي</h2>
          <div className="advice-grid">
            {adv.length ? adv.map((a) => (
              <div key={a.id} className="card adv">
                <span className="adv-ic"><Icon name={a.icon} size={20} /></span>
                <b>{a.title}</b>
                <p>{a.body}</p>
                <div className="adv-foot">
                  {a.impact > 0 ? <span className="pos">توفير ~{compact(a.impact)} بالشهر</span> : <span />}
                  {a.action ? <Btn size="sm" kind="secondary" onClick={() => applyAction(a)}>{a.action.label}</Btn> : null}
                </div>
              </div>
            )) : <div className="card adv"><b>ماشي زين</b><p>ماكو قسم عابر معدله، والادخار على هدفك. كمّل.</p></div>}
          </div>
        </div>

        <AiAdvisor />

        <div className="card span-7">
          <div className="card-head"><h2>{ymName(ym)} مقابل {ymName(prev)}</h2><span className="card-note">{isCur ? 'الشهرين لحد يوم ' + digits(String(ctx.day)) : 'شهر كامل'}</span></div>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>القسم</th><th className="num">{ymName(ym)}</th><th className="num">{ymName(prev)}</th><th className="num">الفرق</th></tr></thead>
              <tbody>
                <tr className="strong"><th scope="row">الواردات</th><td className="num">{fmt(s.inc)}</td><td className="num">{fmt(pcut.inc)}</td><td className="num"><Delta diff={s.inc - pcut.inc} p={pcut.inc ? ((s.inc - pcut.inc) / pcut.inc) * 100 : null} good="up" money={false} /></td></tr>
                <tr className="strong"><th scope="row">المصاريف</th><td className="num">{fmt(s.exp)}</td><td className="num">{fmt(pcut.exp)}</td><td className="num"><Delta diff={s.exp - pcut.exp} p={pcut.exp ? ((s.exp - pcut.exp) / pcut.exp) * 100 : null} good="down" money={false} /></td></tr>
                {rows.map((r) => (
                  <tr key={r.id}><th scope="row">{catName(ctx, r.id)}</th><td className="num">{fmt(r.a)}</td><td className="num">{fmt(r.b)}</td><td className="num"><Delta diff={r.a - r.b} p={r.b ? ((r.a - r.b) / r.b) * 100 : null} good="down" money={!r.b} /></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card span-5 records">
          <div className="card-head"><h2>أرقامك القياسية</h2></div>
          <div className="rec-grid two-col">
            {rec.bestInc ? <Rec icon="trophy" label="أعلى شهر دخل" v={rec.bestInc.inc} sub={ymLabel(rec.bestInc.ym)} hide={hide} hot /> : null}
            {rec.maxExp ? <Rec icon="trend-up" label="أكثر شهر صرفت" v={rec.maxExp.exp} sub={ymLabel(rec.maxExp.ym)} hide={hide} /> : null}
            {rec.minExp ? <Rec icon="trend-down" label="أقل شهر صرفت" v={rec.minExp.exp} sub={ymLabel(rec.minExp.ym)} hide={hide} /> : null}
            {rec.bestSave ? <Rec icon="jar" label={'أعلى ادخار (' + pct(rec.bestSave.saveRate) + ')'} v={rec.bestSave.save} sub={ymLabel(rec.bestSave.ym)} hide={hide} /> : null}
            {rec.biggest ? <Rec icon={catIcon(ctx, rec.biggest.cat)} label="أكبر مصروف وحده" v={rec.biggest.v} sub={(rec.biggest.n || catName(ctx, rec.biggest.cat)) + ' · ' + ymName(rec.biggest.ym)} hide={hide} /> : null}
            {rec.topCat ? <Rec icon={catIcon(ctx, rec.topCat[0])} label={'أكثر قسم: ' + catName(ctx, rec.topCat[0])} v={rec.topCat[1]} sub={'مجموع ' + plural(rec.monthsCount, 'شهر', 'شهرين', 'أشهر', 'شهر')} hide={hide} /> : null}
          </div>
        </div>
      </div>
    </div>
  );
}
