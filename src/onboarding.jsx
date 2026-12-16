/** @jsx h */
/** @jsxFrag Fragment */
const { createElement: h, Fragment, useState, useRef } = React;
import { Icon } from './icons.jsx';
import { LOGO } from './logo.js';
import { Btn, MoneyField, TextField, Slider, Seg, cx, toast } from './ui.jsx';
import { defaultProfile, setProfile, replaceAll } from './store.js';
import { isFirebase } from './firebase.js';
import { digits, pct, parseNum, todayISO, fmt } from './util.js';

export function Onboarding() {
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const [sources, setSources] = useState([
    { id: 'fajr', name: 'Fajr Group', kind: 'salary', expected: 0, day: 1 },
    { id: 'nomu', name: 'nomu', kind: 'business', expected: 0, day: 0 },
  ]);
  const [target, setTarget] = useState(20);
  const [budget, setBudget] = useState(0);
  const [rate, setRate] = useState(145000);
  const [opening, setOpening] = useState(0);
  const setSrc = (i, k, v) => setSources((list) => list.map((s, j) => (j === i ? Object.assign({}, s, { [k]: v }) : s)));
  const finish = () => {
    const p = defaultProfile();
    const src = {};
    sources.filter((s) => s.name.trim()).forEach((s, i) => { src[s.id] = { name: s.name.trim(), kind: s.kind, expected: Math.round(s.expected || 0), day: s.day || 0, order: i + 1 }; });
    setProfile(Object.assign(p, {
      onboarded: true, name: name.trim(), title: title.trim(), sources: src, savingsTarget: target, budget: Math.round(budget || 0),
      usdPer100: Math.round(rate || 145000), rateLog: { [todayISO()]: Math.round(rate || 145000) }, opening: Math.round(opening || 0), since: todayISO(),
    }));
  };
  const steps = ['أهلاً', 'دخلك', 'هدفك'];
  return (
    <div className="onb">
      <div className="onb-card">
        <div className="brand onb-brand brand-logo"><img className="logo-img" src={LOGO} alt="" /><span className="brand-name">دفتري</span></div>
        <div className="onb-steps" aria-label="الخطوات">
          {steps.map((s, i) => <span key={s} className={cx('onb-step', i === step && 'is-on', i < step && 'is-done')}>{digits(String(i + 1))} · {s}</span>)}
        </div>
        {step === 0 ? (
          <div className="onb-body">
            <h1>دفترك لكل فلوسك</h1>
            <p>نسجّل وين تروح فلوسك، شكد تقبض من كل مصدر، وشكد تدخر. وبعدها نحلل ونقلك شلون تقلل.</p>
            <TextField id="onb-name" label="اسمك" value={name} onChange={setName} placeholder="اسمك" autoFocus />
            <TextField id="onb-title" label="شنو تشتغل؟ (اختياري)" value={title} onChange={setTitle} placeholder="مثلاً صانع فيديو · مؤسس nomu" />
            <MoneyField id="onb-open" label="شكد فلوس بيدك هسه؟" value={opening} onChange={setOpening} hint="الكاش والحساب، بدون المدخرات. نبدأ الرصيد منه." />
            {isFirebase() ? <Restore /> : null}
          </div>
        ) : null}
        {step === 1 ? (
          <div className="onb-body">
            <h1>منين يجيك الدخل؟</h1>
            <p>اكتب المتوقع كل شهر من كل مصدر. بعدين تسجل شكد قبضت فعلاً ونحسبلك الباقي.</p>
            {sources.map((s, i) => (
              <div key={s.id} className="onb-src">
                <TextField id={'onb-src-' + i} label="المصدر" value={s.name} onChange={(v) => setSrc(i, 'name', v)} placeholder="اسم المصدر" />
                <Seg size="sm" label="النوع" options={[{ value: 'salary', label: 'راتب' }, { value: 'business', label: 'شركتي' }, { value: 'side', label: 'جانبي' }]} value={s.kind} onChange={(v) => setSrc(i, 'kind', v)} />
                <MoneyField id={'onb-exp-' + i} label="المتوقع بالشهر" value={s.expected} onChange={(v) => setSrc(i, 'expected', v)} />
              </div>
            ))}
            <Btn icon="plus" onClick={() => setSources((l) => l.concat([{ id: 's' + Date.now().toString(36), name: '', kind: 'side', expected: 0, day: 0 }]))}>مصدر ثاني</Btn>
          </div>
        ) : null}
        {step === 2 ? (
          <div className="onb-body">
            <h1>شكد تريد تدخر؟</h1>
            <p>{'ننصح تبدأ بـ ' + digits('10') + ' إلى ' + pct(20) + ' من دخلك، وتحطها أول ما تقبض.'}</p>
            <div className="onb-target"><b>{pct(target)}</b><span>من دخلك كل شهر</span></div>
            <Slider id="onb-target" value={target} min={0} max={50} onChange={setTarget} label="نسبة الادخار" valueText={pct(target)} />
            <MoneyField id="onb-budget" label="ميزانية المصاريف الشهرية (اختياري)" value={budget} onChange={setBudget} />
            <MoneyField id="onb-rate" label={'سعر ' + digits('100') + ' دولار اليوم'} value={rate} onChange={setRate} hint="نحوّل بيه مدخراتك بين الدولار والدينار. تحدثه بأي وقت." />
          </div>
        ) : null}
        <div className="onb-foot">
          {step > 0 ? <Btn kind="ghost" onClick={() => setStep(step - 1)}>رجوع</Btn> : <span />}
          {step < 2 ? <Btn kind="primary" size="lg" onClick={() => setStep(step + 1)}>التالي</Btn> : <Btn kind="primary" size="lg" icon="check" onClick={finish}>ابدأ</Btn>}
        </div>
      </div>
    </div>
  );
}

/** Firebase mode: bring the ledger over from a backup file (e.g. exported from the old Google Sheets version). */
function Restore() {
  const ref = useRef(null);
  const old = (() => { try { return localStorage.getItem('daftari.oldApp') || ''; } catch (e) { return ''; } })();
  const onFile = (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      try {
        const data = JSON.parse(String(rd.result));
        if (!data || data.app !== 'daftari' || !data.profile) throw new Error('bad');
        replaceAll({ profile: Object.assign({}, data.profile, { onboarded: true }), months: data.months || {}, debts: data.debts || {} });
        toast('رجعنا بياناتك من النسخة الاحتياطية', { icon: 'check' });
      } catch (x) { toast('هذا الملف مو نسخة احتياطية من دفتري.', { icon: 'alert', tone: 'warn' }); }
    };
    rd.readAsText(f);
  };
  return (
    <div className="onb-restore">
      <p className="hint">عندك بيانات بالنسخة القديمة (Google Sheets)؟ افتحها، ومن «البروفايل» ← «نسخة احتياطية (JSON)» نزّل الملف، وبعدها رجّعه هنا.</p>
      {old ? <a href={'https://script.google.com/macros/s/' + old + '/exec'} target="_blank" rel="noopener">افتح النسخة القديمة</a> : null}
      <Btn icon="upload" onClick={() => ref.current && ref.current.click()}>رجّع نسخة احتياطية</Btn>
      <input ref={ref} id="onb-import" type="file" accept=".json,application/json" hidden onChange={onFile} />
    </div>
  );
}
