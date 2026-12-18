/** @jsx h */
/** @jsxFrag Fragment */
const { createElement: h, Fragment, useState, useEffect, useRef } = React;
import { Icon } from '../icons.jsx';
import { useApp } from '../appctx.js';
import { Amount, Btn, Group, Row, Toggle, Slider, Seg, MoneyField, Avatar, TextField, toast, cx } from '../ui.jsx';
import { Header, DemoBanner, SyncBadge } from '../shell.jsx';
import { patchProfile, exportData, replaceAll } from '../store.js';
import { records, txIQD, catName, srcName } from '../calc.js';
import { PhotoButton } from '../photo.jsx';
import { isGoogle, googleMeta } from '../google.js';
import { isFirebase, firebaseAuth, signOut } from '../firebase.js';
import { fmt, fmtUSD, digits, pct, ymLabel, todayISO, compact, plural, getDigits, relDay } from '../util.js';
import { backupStatus, onBackupStatus, backupNow, parseLink } from '../sheetbackup.js';

const KIND = { salary: 'راتب', business: 'شركتي', side: 'دخل جانبي' };
const NOTIFY = [
  ['income', 'الدخل مقارنة بالشهر الماضي والمبالغ الباقية'],
  ['spending', 'الصرف اليومي والشهري والتوقع آخر الشهر'],
  ['budget', 'لما تقرب أو تعبر سقف قسم'],
  ['savings', 'تقدمك على هدف الادخار'],
  ['records', 'الأرقام القياسية'],
  ['debts', 'مواعيد الديون'],
  ['bills', 'الفواتير القريبة'],
  ['jam', 'أقساط الجمعية ودورك بالاستلام'],
  ['rate', 'تغير سعر الدولار على مدخراتك'],
];

function toCSV(ctx) {
  const rows = [['التاريخ', 'الوقت', 'النوع', 'القسم أو المصدر', 'المبلغ', 'العملة', 'سعر الصرف', 'بالدينار', 'الملاحظة']];
  const kind = { exp: 'مصروف', inc: 'وارد', save: 'ادخار', unsave: 'سحب ادخار', lend: 'دين إلي', borrow: 'دين عليّ', repay: 'تسديد', adj: 'تعديل', jam: 'قسط جمعية', jamin: 'استلام جمعية' };
  Object.keys(ctx.stats).sort().forEach((k) => {
    ctx.stats[k].txs.slice().reverse().forEach((t) => {
      const what = t.k === 'exp' ? catName(ctx, t.cat) : t.k === 'inc' ? srcName(ctx, t.src) : t.jam ? ((ctx.p.jamiyas || {})[t.jam] || {}).name || 'الجمعية' : t.jar ? ((ctx.p.jars[t.jar] || {}).name || '') : t.debt ? ((ctx.debtsMap[t.debt] || {}).person || '') : '';
      rows.push([t.d, t.t || '', kind[t.k] || t.k, what, t.a, t.c || 'IQD', t.r || '', Math.round(t.k === 'adj' ? t.a : txIQD(t, ctx.rate)), t.n || '']);
    });
  });
  return '﻿' + rows.map((r) => r.map((c) => { const s = String(c); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\n');
}

export function Profile() {
  const app = useApp();
  const { ctx, hide } = app;
  const p = ctx.p;
  const rec = records(ctx);
  const [budget, setBudget] = useState(p.budget || 0);
  const [rate, setRate] = useState(p.usdPer100 || 145000);
  const [wants, setWants] = useState((p.split && p.split.wants) || 30);
  const [target, setTarget] = useState(p.savingsTarget || 0);
  const [confirm, setConfirm] = useState(null);
  const [pending, setPending] = useState(null);
  const fileRef = useRef(null);
  const timers = useRef({});
  useEffect(() => { setBudget(p.budget || 0); setRate(p.usdPer100 || 145000); setWants((p.split && p.split.wants) || 30); setTarget(p.savingsTarget || 0); }, [p.budget, p.usdPer100, p.split, p.savingsTarget]);
  useEffect(() => {
    if (app.params.focus) { const el = document.getElementById('grp-' + app.params.focus); if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  }, [app.params.focus]);
  const later = (key, fn) => { clearTimeout(timers.current[key]); timers.current[key] = setTimeout(fn, 600); };
  const totalSaved = ctx.dataMonths.reduce((a, k) => a + Math.max(0, ctx.stats[k].save), 0);
  const done = ctx.dataMonths.filter((k) => k < ctx.ym && ctx.stats[k].inc > 0);
  const avgRate = done.length ? done.reduce((a, k) => a + ctx.stats[k].saveRate, 0) / done.length : 0;

  const save = async (filename, data, label) => {
    let dl = null;
    try { dl = window.claude && typeof window.claude.use === 'function' ? await window.claude.use('downloads') : null; } catch (e) { dl = null; }
    if (!dl) { toast('التنزيل مو متاح هنا. افتح دفتري داخل Claude.', { icon: 'alert', tone: 'warn' }); return; }
    try { await dl.save({ filename, data }); toast('انحفظ ' + label, { icon: 'download' }); }
    catch (e) { if (e && e.code !== 'declined') toast('ما گدرنا نحفظ الملف.', { icon: 'alert', tone: 'warn' }); }
  };
  const onFile = (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      try {
        const data = JSON.parse(String(rd.result));
        if (!data || data.app !== 'daftari' || !data.profile) throw new Error('bad');
        setPending(data); setConfirm('import');
      } catch (x) { toast('هذا الملف مو نسخة احتياطية من دفتري.', { icon: 'alert', tone: 'warn' }); }
    };
    rd.readAsText(f);
  };

  return (
    <div className="page">
      <Header title="البروفايل" />
      <DemoBanner />
      <div className="grid">
        <div className="span-5 me-col">
          <div className="card me">
            <div className="me-glow" aria-hidden="true" />
            <PhotoButton photo={p.photo} name={p.name} size={88} />
            <h2>{p.name || 'اكتب اسمك'}</h2>
            <p>{p.title || 'شنو تشتغل؟'}</p>
            <Btn size="sm" icon="edit" onClick={() => app.openEdit('me', null, { name: p.name, title: p.title })}>عدّل</Btn>
            <div className="me-stats">
              <div><b>{digits(String(ctx.dataMonths.length))}</b><span>{ctx.dataMonths.length === 1 ? 'شهر' : 'أشهر'} بالدفتر</span></div>
              <div><b>{hide ? '•••' : compact(totalSaved)}</b><span>ادخرت لحد الآن</span></div>
              <div><b>{pct(avgRate)}</b><span>معدل ادخارك</span></div>
              <div><b>{rec.bestInc ? (hide ? '•••' : compact(rec.bestInc.inc)) : '—'}</b><span>أعلى دخل شهري</span></div>
            </div>
            <SyncBadge />
          </div>
          <Group header="الدخل" footer="المتوقع ينحسب لكل شهر، وتكدر تعدله لشهر معيّن من صفحة الواردات.">
            {ctx.sources.map((s) => (
              <Row key={s.id} icon={s.kind === 'salary' ? 'briefcase' : s.kind === 'business' ? 'spark' : 'coins'} iconTone={s.kind === 'business' ? 'acc' : null}
                title={s.name} sub={(KIND[s.kind] || 'دخل') + (s.day ? ' · يوم ' + digits(String(s.day)) : '')}
                value={hide ? '•••' : compact(s.expected || 0) + ' / شهر'} chevron onClick={() => app.openEdit('source', s.id, p.sources[s.id])} />
            ))}
            <Row icon="plus" iconTone="acc" title="أضف مصدر دخل" onClick={() => app.openEdit('source', null, { kind: 'side' })} />
          </Group>
        </div>

        <div className="span-7 settings">
          <Group header="الادخار والميزانية">
            <div className="row row-stack">
              <div className="row-line"><span className="row-title">نسبة الادخار من الدخل</span><b className="acc">{pct(target)}</b></div>
              <Slider id="pf-target" value={target} min={0} max={50} onChange={(v) => { setTarget(v); later('target', () => patchProfile({ savingsTarget: v })); }} label="نسبة الادخار" valueText={pct(target)} />
            </div>
            <div className="row row-stack">
              <div className="row-line"><span className="row-title">حد الكماليات من المصاريف</span><b>{pct(wants)}</b></div>
              <Slider id="pf-wants" value={wants} min={10} max={60} step={5} onChange={(v) => { setWants(v); later('wants', () => patchProfile({ split: { wants: v, needs: Math.max(0, 100 - v - target) } })); }} label="حد الكماليات" valueText={pct(wants)} />
            </div>
            <div className="row row-stack">
              <MoneyField id="pf-budget" label="ميزانية المصاريف الشهرية" value={budget} onChange={(v) => { setBudget(v); later('budget', () => patchProfile({ budget: Math.round(v) })); }} hint="نحسب منها «تكدر تصرف باليوم» وننبهك إذا قربت عليها." />
            </div>
            <Row icon="wallet" title="صحّح رصيدك" sub={'الرصيد بالتطبيق ' + (hide ? '•••' : fmt(ctx.balance))} chevron onClick={() => app.openEdit('balance', null, { real: Math.round(ctx.balance) })} />
          </Group>

          <Group header="الدولار">
            <div className="row row-stack">
              <MoneyField id="pf-rate" label={'سعر ' + digits('100') + ' دولار اليوم'} value={rate} onChange={setRate} hint={'يعني الدولار = ' + fmt(rate / 100) + ' د.ع'} />
              {Math.round(rate) !== Math.round(p.usdPer100 || 0) ? <Btn kind="primary" onClick={() => { patchProfile({ usdPer100: Math.round(rate), rateLog: { [todayISO()]: Math.round(rate) } }); toast('حدّثنا سعر الدولار', { icon: 'dollar' }); }}>احفظ السعر</Btn> : null}
            </div>
            <div className="row">
              <span className="row-text"><span className="row-title">شكل الأرقام</span><span className="row-sub">{getDigits() === 'latn' ? '1,250,000' : '١٬٢٥٠٬٠٠٠'}</span></span>
              <Seg size="sm" label="شكل الأرقام" options={[{ value: 'latn', label: '123' }, { value: 'arab', label: '١٢٣' }]} value={p.digits === 'arab' ? 'arab' : 'latn'} onChange={(v) => patchProfile({ digits: v })} />
            </div>
          </Group>

          <div id="grp-categories">
            <Group header="الأقسام" footer="اضغط على قسم حتى تحط إله سقف أو تغيّر نوعه (ضروري أو كمالي).">
              {Object.entries(p.categories || {}).filter(([, c]) => c).sort((a, b) => (a[1].order || 0) - (b[1].order || 0)).map(([id, c]) => (
                <Row key={id} icon={c.icon} title={c.name} sub={(c.kind === 'need' ? 'ضروري' : 'كمالي') + (c.hidden ? ' · مخفي' : '')}
                  value={c.budget ? 'السقف ' + compact(c.budget) : null} chevron onClick={() => app.openEdit('category', id, { budget: c.budget || 0, kind: c.kind, hidden: c.hidden })} className={c.hidden ? 'is-muted' : ''} />
              ))}
            </Group>
          </div>

          <div id="grp-jam">
            <Group header="الجمعية" footer="القسط ينستقطع تلقائياً كل شهر بيومه، ونحسبلك الأشهر الباقية ودورك. تشوفها كاملة بصفحة المصاريف.">
              {ctx.jams.map((j) => (
                <Row key={j.id} icon="jamiya" iconTone="acc" title={j.name || 'الجمعية'}
                  sub={'قسط ' + fmt(j.amount) + ' · دورك ' + digits(String(j.turn)) + ' من ' + digits(String(j.N))}
                  value={j.done ? 'خلصت' : 'باقي ' + plural(j.left, 'شهر', 'شهرين', 'أشهر', 'شهر')} chevron onClick={() => app.openEdit('jam', j.id, p.jamiyas[j.id])} />
              ))}
              <Row icon="plus" iconTone="acc" title="أضف جمعية" onClick={() => { const sal = ctx.sources.find((x) => x.kind === 'salary') || ctx.sources[0]; app.openEdit('jam', null, { members: 10, turn: 1, start: ctx.ym, src: sal ? sal.id : '', day: (sal && sal.day) || 1, auto: true }); }} />
            </Group>
          </div>

          <div id="grp-bills">
            <Group header="الفواتير الشهرية" footer="تطلع بالرئيسية قبل موعدها، وبضغطة «دفعت» تنسجل.">
              {ctx.bills.map((b) => (
                <Row key={b.id} icon={b.icon || 'receipt'} title={b.name} sub={'يوم ' + digits(String(b.day || 1)) + ((b.every || 1) > 1 ? ' · كل شهرين' : ' · كل شهر') + (b.months ? ' · ' + plural(b.months, 'شهر', 'شهرين', 'أشهر', 'شهر') + ' من ' + ymLabel(b.start || ctx.ym) : '') + (b.variable ? ' · متغيرة' : '')}
                  value={b.cur === 'USD' ? fmtUSD(b.amount) + '$' : compact(b.amount)} chevron onClick={() => app.openEdit('bill', b.id, p.bills[b.id])} />
              ))}
              <Row icon="plus" iconTone="acc" title="أضف فاتورة" onClick={() => app.openEdit('bill', null, { cat: 'bills-home', cur: 'IQD', every: 1, day: 1 })} />
            </Group>
          </div>

          <Group header="التنبيهات" footer="تطلع بجرس التنبيهات، والمهم منها يطلع أول ما تفتح التطبيق.">
            {NOTIFY.map(([k, label]) => (
              <div key={k} className="row"><span className="row-text"><span className="row-title">{label}</span></span><Toggle on={(p.notify || {})[k] !== false} onChange={(v) => patchProfile({ notify: { [k]: v } })} label={label} /></div>
            ))}
          </Group>

          <Group header="الخصوصية">
            <div className="row"><span className="row-text"><span className="row-title">اخفِ المبالغ أول ما يفتح</span><span className="row-sub">مفيدة إذا تفتحه يم الناس</span></span><Toggle on={!!p.hideOnOpen} onChange={(v) => patchProfile({ hideOnOpen: v })} label="اخفِ المبالغ أول ما يفتح" /></div>
          </Group>

          <Group header="البيانات" footer={isGoogle() ? 'كل بياناتك بملف Google Sheets بحسابك، وتتزامن بين موبايلك واللابتوب. تگدر تعدّل الحركات من الشيت مباشرة.' : app.st.mode === 'db' ? 'بياناتك محفوظة بحسابك وتتزامن بين موبايلك واللابتوب، وما يشوفها غيرك.' : 'بياناتك محفوظة على هذا الجهاز فقط.'}>
            {isGoogle() && googleMeta().url ? <Row icon="table" title="افتح ملف Google Sheets" sub={googleMeta().invalid ? 'فيه ' + digits(String(googleMeta().invalid)) + ' سطر يحتاج تصحيح' : 'الحركات والملخص والديون'} chevron onClick={() => window.open(googleMeta().url, '_blank', 'noopener')} /> : null}
            {isFirebase() ? <SheetBackupRow /> : null}
            <Row icon="download" title="نسخة احتياطية (JSON)" sub="ملف تكدر ترجعه بأي وقت" chevron onClick={() => save('daftari-backup-' + todayISO() + '.json', JSON.stringify(exportData(), null, 1), 'النسخة الاحتياطية')} />
            <Row icon="list" title="كل الحركات (CSV لـ Excel)" chevron onClick={() => save('daftari-' + todayISO() + '.csv', toCSV(ctx), 'ملف الحركات')} />
            <Row icon="upload" title="رجّع نسخة احتياطية" chevron onClick={() => fileRef.current && fileRef.current.click()} />
            <input ref={fileRef} id="pf-import" type="file" accept=".json,application/json" hidden onChange={onFile} />
            {confirm ? (
              <div className="row row-confirm">
                <span>{confirm === 'import' ? 'نبدّل كل بياناتك بالنسخة الاحتياطية؟' : (isGoogle() ? 'نبدأ دفتر جديد من الصفر؟ كل بياناتك الحالية تنحفظ بملف شيت أرشيف بـ Google Drive قبل المسح.' : 'نمسح كل البيانات ونبدأ من الصفر؟ ما تگدر ترجعها إلا من نسخة احتياطية.')}</span>
                <Btn kind="danger" size="sm" onClick={() => { if (confirm === 'import') { replaceAll(pending); toast('رجعنا النسخة الاحتياطية'); } else app.startFresh(); setConfirm(null); setPending(null); }}>{confirm === 'import' ? 'إي، بدّلها' : 'إي، امسح'}</Btn>
                <Btn kind="ghost" size="sm" onClick={() => { setConfirm(null); setPending(null); }}>لا</Btn>
              </div>
            ) : (
              <Row icon="trash" title="امسح كل البيانات" danger onClick={() => setConfirm('reset')} />
            )}
          </Group>

          {isFirebase() ? (
            <Group header="الحساب" footer="تسجيل الخروج يمسح نسخة الدفتر من هذا الجهاز بس. بياناتك تبقى محفوظة بحسابك.">
              <Row icon="lock" title="مسجل دخول" sub={firebaseAuth().email} />
              <Row icon="arrow-out" title="تسجيل الخروج" danger onClick={() => signOut()} />
            </Group>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** Firebase version: the copy kept in the owner's Google Sheet. */
function SheetBackupRow() {
  const app = useApp();
  const p = app.ctx.p;
  const [st, setSt] = useState(backupStatus());
  useEffect(() => onBackupStatus(setSt), []);
  const linked = !!(p.sheetBackup && p.sheetBackup.link);
  let when = '';
  try {
    const at = st.at ? new Date(st.at) : null;
    if (at && !isNaN(at)) {
      const iso = at.getFullYear() + '-' + String(at.getMonth() + 1).padStart(2, '0') + '-' + String(at.getDate()).padStart(2, '0');
      when = relDay(iso, app.ctx.today || todayISO()) + ' ' + at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    }
  } catch (e) { when = ''; }
  const sub = !linked ? 'نسخة تلقائية بشيت «نظام حساباتي» تقراها كجداول'
    : st.err === 'shrink' ? 'وكفت: بياناتك نقصت كلش عن الشيت'
    : st.err === 'auth' ? 'رمز الربط غلط'
    : st.err === 'net' ? 'ما وصلت آخر نسخة، تنعاد بعد أول تعديل'
    : st.err ? 'صار خطأ بآخر نسخة'
    : when ? 'آخر نسخة: ' + when : 'تنسخ بعد أول تعديل';
  return (
    <>
      <Row icon="table" title={linked ? 'نسخة احتياطية بالشيت' : 'اربط نسخة احتياطية بالشيت'} sub={sub} chevron onClick={() => app.openEdit('sheetBackup', null, { link: linked ? p.sheetBackup.link : '' })} />
      {linked ? <Row icon="upload" title="انسخ هسه" chevron onClick={() => backupNow(st.err === 'shrink').then((r) => r && r.ok && toast('انحفظت نسخة بالشيت', { icon: 'check' }))} /> : null}
    </>
  );
}
