/** @jsx h */
/** @jsxFrag Fragment */
const { createElement: h, Fragment, useState, useEffect, useMemo, useRef } = React;
import { Icon } from './icons.jsx';
import { useApp } from './appctx.js';
import { parseLink, backupNow } from './sheetbackup.js';
import { Sheet, Seg, Chip, Btn, Keypad, entryText, entryValue, MoneyField, TextField, Toggle, Stepper, toast, cx, Group, Row } from './ui.jsx';
import { addTx, putTx, moveTx, putDebt, patchProfile, setPlan, markSeen } from './store.js';
import { fmt, fmtUSD, fmtCur, curLabel, digits, todayISO, addDays, nowTime, ymOf, uid, roundTo, relDay, pct, compact, parseNum, ltr, ymAdd, ymDiff, ymLabel, ymName, daysInMonth } from './util.js';
import { txIQD } from './calc.js';
import { PhotoButton, removePhoto, SrcLogoButton } from './photo.jsx';

const TYPES = [
  { value: 'exp', label: 'مصروف' },
  { value: 'inc', label: 'وارد' },
  { value: 'save', label: 'ادخار' },
  { value: 'debt', label: 'دين' },
];

/** Categories ordered by how often they were used in the last two months, the default first. */
export function useCategoryOrder(ctx) {
  return useMemo(() => {
    const count = {};
    ctx.dataMonths.slice(-2).forEach((k) => { for (const [c, n] of Object.entries(ctx.stats[k].catCount)) count[c] = (count[c] || 0) + n; });
    return ctx.cats.slice().sort((a, b) => (a.id === 'daily' ? -1 : b.id === 'daily' ? 1 : (count[b.id] || 0) - (count[a.id] || 0) || (a.order || 0) - (b.order || 0)));
  }, [ctx]);
}

export function undoable(ym, id, prevTx) {
  return () => putTx(ym, id, prevTx || null);
}

/** After income arrives: offer to move the savings target share straight into a jar. */
export function offerSaving(app, amountIQD, label) {
  const { ctx } = app;
  const pctT = ctx.target;
  const jar = ctx.jars.find((j) => j.cur !== 'USD') || ctx.jars[0];
  const amt = roundTo((amountIQD * pctT) / 100, 1000);
  if (!jar || !pctT || amt < 1000) { toast('انضاف ' + fmt(amountIQD) + ' د.ع من ' + label); return; }
  toast('انضاف ' + fmt(amountIQD) + ' د.ع من ' + label + '. تحط ' + pct(pctT) + ' بالادخار؟', {
    icon: 'arrow-in', ms: 9000, action: 'حط ' + compact(amt),
    run: () => {
      addTx({ k: 'save', a: jar.cur === 'USD' ? Math.round((amt / ctx.rate) * 100) / 100 : amt, c: jar.cur, r: jar.cur === 'USD' ? ctx.rate : undefined, jar: jar.id, n: 'من ' + label, d: todayISO(), t: nowTime() });
      toast('انحط ' + fmt(amt) + ' د.ع بحصالة «' + jar.name + '»', { icon: 'jar' });
    },
  });
}

export function AddSheet() {
  const app = useApp();
  const { ctx } = app;
  const cfg = app.sheet && app.sheet.kind === 'add' ? app.sheet : null;
  const open = !!cfg;
  const preset = (cfg && cfg.preset) || {};
  const edit = (cfg && cfg.edit) || null;
  const cats = useCategoryOrder(ctx);
  const openDebts = ctx.debts.filter((d) => d.left > 0);

  const [type, setType] = useState('exp');
  const [amt, setAmt] = useState('');
  const [cur, setCur] = useState('IQD');
  const [cat, setCat] = useState('daily');
  const [src, setSrc] = useState('');
  const [jar, setJar] = useState('');
  const [jarDir, setJarDir] = useState('in');
  const [mode, setMode] = useState('lend');
  const [debtId, setDebtId] = useState('');
  const [person, setPerson] = useState('');
  const [due, setDue] = useState('');
  const [oldDebt, setOldDebt] = useState(false); // an old debt: tracked, but its money moved before the app, so no cash effect
  const [isolated, setIsolated] = useState(false); // kept apart: out of totals and monthly commitments
  const [note, setNote] = useState('');
  const [date, setDate] = useState(todayISO());
  const bodyRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const t = edit;
    const kindToType = { exp: 'exp', inc: 'inc', save: 'save', unsave: 'save', lend: 'debt', borrow: 'debt', repay: 'debt', jam: 'jam', jamin: 'jam' };
    setType(t ? kindToType[t.k] || 'exp' : preset.type || 'exp');
    setAmt(t ? String(t.a) : preset.amount ? String(preset.amount) : '');
    setCur(t ? t.c || 'IQD' : preset.cur || 'IQD');
    setCat(t && t.cat ? t.cat : preset.cat || 'daily');
    setSrc(t && t.src ? t.src : preset.src || (ctx.sources[0] && ctx.sources[0].id) || '');
    setJar(t && t.jar ? t.jar : preset.jar || (ctx.jars[0] && ctx.jars[0].id) || '');
    setJarDir(t && t.k === 'unsave' ? 'out' : preset.dir || 'in');
    setMode(t ? (t.k === 'repay' ? 'repay' : t.k === 'borrow' ? 'borrow' : 'lend') : preset.mode || 'lend');
    setDebtId(t && t.debt ? t.debt : preset.debt || (openDebts[0] && openDebts[0].id) || '');
    const ed = t && t.debt && (t.k === 'lend' || t.k === 'borrow') ? ctx.debtsMap[t.debt] : null;
    setPerson(ed ? ed.person || '' : '');
    setDue(ed ? ed.due || '' : '');
    setOldDebt(!!(t && t.synthetic));
    setIsolated(!!preset.isolated || !!(ed && ed.isolated) || !!(t && t.synthetic && ctx.debtsMap[t.debt] && ctx.debtsMap[t.debt].isolated));
    setNote(t ? t.n || '' : preset.note || '');
    setDate(t ? t.d : preset.date || todayISO());
  }, [open, cfg && cfg.n]);

  const jarObj = ctx.jars.find((j) => j.id === jar);
  const effCur = type === 'save' ? (jarObj && jarObj.cur) || 'IQD' : type === 'jam' ? 'IQD' : cur;
  const value = entryValue(amt);
  const iqd = effCur === 'USD' ? value * ctx.rate : value;

  // physical keyboard: digits, backspace, enter
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.replace(/[٠-٩]/, (d) => String(d.charCodeAt(0) - 0x0660));
      if (/^[0-9]$/.test(k)) { e.preventDefault(); setAmt((s) => ((s === '0' ? '' : s) + k).slice(0, 13)); }
      else if (k === 'Backspace') { e.preventDefault(); setAmt((s) => s.slice(0, -1)); }
      else if ((k === '.' || k === '٫') && effCur === 'USD') { e.preventDefault(); setAmt((s) => (s.includes('.') ? s : (s || '0') + '.')); }
      else if (k === 'Enter') { e.preventDefault(); save(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  const close = () => app.closeSheet();

  function save() {
    if (!value) { toast('اكتب المبلغ أول', { icon: 'alert', tone: 'warn' }); return; }
    const time = edit ? edit.t || nowTime() : nowTime();
    const base = { a: value, d: date, t: time, at: edit ? edit.at : Date.now() };
    if (note.trim()) base.n = note.trim();
    let tx = null;
    if (type === 'jam') {
      tx = Object.assign({ k: edit ? edit.k : 'jam', c: 'IQD', jam: edit ? edit.jam : preset.jam }, base);
      if (edit && edit.auto) tx.auto = true;
    } else if (type === 'exp') {
      tx = Object.assign({ k: 'exp', c: effCur, cat }, base);
      if (preset.bill || (edit && edit.bill)) tx.bill = preset.bill || edit.bill;
    } else if (type === 'inc') {
      if (!src) { toast('اختار مصدر الوارد', { icon: 'alert', tone: 'warn' }); return; }
      tx = Object.assign({ k: 'inc', c: effCur, src }, base);
    } else if (type === 'save') {
      if (!jarObj) { toast('سوّي حصالة أول من صفحة الادخار', { icon: 'alert', tone: 'warn' }); return; }
      if (jarDir === 'out' && value > jarObj.amt + 1e-9 && !edit) { toast('بالحصالة بس ' + fmtCur(jarObj.amt, jarObj.cur) + ' ' + curLabel(jarObj.cur), { icon: 'alert', tone: 'warn' }); return; }
      tx = Object.assign({ k: jarDir === 'in' ? 'save' : 'unsave', c: jarObj.cur, jar }, base);
    } else {
      if (mode === 'repay') {
        if (!debtId) { toast('ما عندك دين مفتوح تسدده', { icon: 'alert', tone: 'warn' }); return; }
        tx = Object.assign({ k: 'repay', c: effCur, debt: debtId }, base);
      } else {
        const who = person.trim();
        if (!who && !edit) { toast('اكتب اسم الشخص', { icon: 'alert', tone: 'warn' }); return; }
        const id = edit && edit.debt ? edit.debt : uid();
        if (oldDebt) {
          // Old debt: record who/how much only. No opening transaction, so today's cash stays as it is.
          const prev = ctx.debtsMap[id] || {};
          putDebt(id, Object.assign({}, prev, { person: who || prev.person, dir: mode === 'lend' ? 'owed' : 'owe', amount: value, due: due || '', created: edit ? prev.created || date : date, note: note.trim() || '', old: true, isolated, cur: effCur }));
          if (edit && !edit.synthetic) putTx(edit.ym, edit.id, null);
          toast(edit ? 'انحفظ التعديل' : 'انسجل دين ' + (who || prev.person) + ' القديم، وما تغيّر رصيدك', { icon: 'debts' });
          close();
          return;
        }
        if (edit && edit.synthetic) { toast('هذا دين قديم، خليه «دين قديم» أو امسحه وسجله من جديد', { icon: 'alert', tone: 'warn' }); return; }
        if (!edit) putDebt(id, { person: who, dir: mode === 'lend' ? 'owed' : 'owe', amount: value, due: due || '', created: date, note: note.trim() || '', isolated, cur: effCur });
        else if (ctx.debtsMap[id]) putDebt(id, Object.assign({}, ctx.debtsMap[id], { amount: value, person: who || ctx.debtsMap[id].person, dir: mode === 'lend' ? 'owed' : 'owe', due: due || '', note: note.trim() || '', isolated, cur: effCur }));
        tx = Object.assign({ k: mode === 'lend' ? 'lend' : 'borrow', c: effCur, debt: id }, base);
      }
    }
    if (tx.c === 'USD') tx.r = edit && edit.r ? edit.r : ctx.rate;
    Object.keys(tx).forEach((k) => tx[k] === undefined && delete tx[k]);
    if (edit) {
      moveTx(edit.ym, edit.id, tx);
      toast('انحفظ التعديل', { action: 'تراجع', icon: 'check', run: () => { if (ymOf(tx.d) !== edit.ym) putTx(ymOf(tx.d), edit.id, null); const old = Object.assign({}, edit); delete old.id; delete old.ym; putTx(edit.ym, edit.id, old); } });
      close();
      return;
    }
    const ym = ymOf(tx.d);
    addTx(tx).then((id) => {
      const undo = { action: 'تراجع', icon: 'undo', run: () => putTx(ym, id, null) };
      const money = fmtCur(value, tx.c) + ' ' + curLabel(tx.c);
      if (type === 'exp') toast('انخصم ' + money + ' من «' + ((ctx.catMap[cat] && ctx.catMap[cat].name) || '') + '»', undo);
      else if (type === 'inc') offerSaving(app, txIQD(tx, ctx.rate), (ctx.p.sources[src] && ctx.p.sources[src].name) || 'الوارد');
      else if (type === 'save') toast((jarDir === 'in' ? 'انحط ' : 'انسحب ') + money + (jarDir === 'in' ? ' بحصالة «' : ' من حصالة «') + jarObj.name + '»', undo);
      else if (mode === 'repay') { const d = ctx.debtsMap[debtId]; toast(d && d.dir === 'owe' ? 'سددت ' + money + ' لـ ' + d.person : (d ? d.person : '') + ' رجّعلك ' + money, undo); }
      else toast(mode === 'lend' ? 'انطيت ' + person.trim() + ' ' + money + '، صار بديون إلي' : 'أخذت من ' + person.trim() + ' ' + money + '، صار بديون عليّ', { icon: 'debts' });
    });
    close();
  }

  function remove() {
    if (!edit) return;
    if (edit.synthetic) {
      const prev = ctx.debtsMap[edit.debt];
      putDebt(edit.debt, null);
      toast('انحذف الدين', { icon: 'trash', action: 'تراجع', run: () => putDebt(edit.debt, prev) });
      close();
      return;
    }
    putTx(edit.ym, edit.id, null);
    const old = Object.assign({}, edit);
    delete old.id; delete old.ym;
    toast('انحذفت الحركة', { icon: 'trash', action: 'تراجع', run: () => putTx(edit.ym, edit.id, old) });
    close();
  }

  // Opened from a source card («سجّل قبض من …»): it is income from that source, so only the amount, note and day are asked.
  const fromCard = !edit && preset.type === 'inc' && !!preset.src && type === 'inc' && src === preset.src;
  const saveLabel = edit ? 'احفظ التعديل'
    : type === 'exp' ? 'سجّل المصروف' : type === 'inc' ? (preset.src && preset.rest !== undefined && src === preset.src ? 'سجّل القبض' : 'سجّل الوارد') : type === 'save' ? (jarDir === 'in' ? 'حط بالحصالة' : 'سجّل السحب')
    : mode === 'repay' ? 'سجّل الدفعة' : 'سجّل الدين';

  const prevYm = ymAdd(ymOf(todayISO()), -1);
  const otherMonth = ymOf(date) !== ymOf(todayISO());
  const dateChips = (
    <>
    <div className="chips-row">
      <Chip small active={date === todayISO()} onClick={() => setDate(todayISO())} icon="calendar">اليوم</Chip>
      <Chip small active={date === addDays(todayISO(), -1)} onClick={() => setDate(addDays(todayISO(), -1))}>أمس</Chip>
      <Chip small active={ymOf(date) === prevYm} onClick={() => setDate(prevYm + '-' + String(daysInMonth(prevYm)).padStart(2, '0'))}>{ymName(prevYm)}</Chip>
      <label className="chip chip-sm chip-date">
        <span className="sr">تاريخ ثاني</span>
        <input id="add-date" type="date" value={date} max={todayISO()} onChange={(e) => e.target.value && setDate(e.target.value)} />
      </label>
    </div>
    {otherMonth ? <p className="add-month"><Icon name="calendar" size={15} />{'ينحسب على شهر ' + ymLabel(ymOf(date)) + ' · ' + relDay(date, todayISO())}</p> : null}
    </>
  );

  return (
    <Sheet open={open} onClose={close} title={edit ? (type === 'debt' && mode !== 'repay' ? 'تعديل الدين' : type === 'jam' ? (edit.k === 'jamin' ? 'استلام الجمعية' : 'قسط الجمعية') : 'تعديل الحركة') : fromCard ? 'قبض من ' + ((ctx.p.sources[src] && ctx.p.sources[src].name) || '') : 'إضافة'} className="add-sheet"
      footer={
        <div className="add-foot">
          {edit ? <Btn kind="danger" icon="trash" onClick={remove}>احذف</Btn> : null}
          <Btn kind="primary" size="lg" block onClick={save} disabled={!value}>{saveLabel}</Btn>
        </div>
      }>
      <div className="add-body" ref={bodyRef}>
        {!edit && !fromCard ? <Seg label="نوع الحركة" options={TYPES} value={type} onChange={setType} /> : null}
        <div className="add-amount">
          <div className={cx('add-amount-v', !value && 'is-empty')} aria-live="polite">
            <span className="amt-num">{entryText(amt, effCur)}</span>
            <span className="amt-cur">{curLabel(effCur)}</span>
          </div>
          {(type === 'exp' || type === 'inc' || type === 'debt') ? (
            <Seg size="sm" label="العملة" className="cur-seg" options={[{ value: 'IQD', label: 'د.ع' }, { value: 'USD', label: '$' }]} value={cur} onChange={(c) => { setCur(c); setAmt(''); }} />
          ) : null}
          {effCur === 'USD' && value ? <span className="add-conv">≈ {fmt(iqd)} د.ع بسعر اليوم</span> : null}
          {type === 'inc' && !edit ? ctx.jams.filter((j) => j.src === src && j.active && !j.thisPaid && j.left > 0 && j.auto).map((j) => <span key={j.id} className="add-conv"><Icon name="jamiya" size={14} /> {'قسط «' + j.name + '» ' + fmt(j.amount) + ' ينخصم تلقائياً يوم ' + digits(String(j.dueDay))}</span>) : null}
        </div>

        {type === 'exp' ? (
          <div className="chips-scroll" role="radiogroup" aria-label="القسم">
            {cats.map((c) => <Chip key={c.id} role="radio" icon={c.icon} active={cat === c.id} onClick={() => setCat(c.id)}>{c.name}</Chip>)}
          </div>
        ) : null}
        {type === 'inc' && !fromCard ? (
          <div className="chips-scroll" role="radiogroup" aria-label="المصدر">
            {ctx.sources.map((s) => <Chip key={s.id} role="radio" img={s.logo} icon={s.kind === 'salary' ? 'briefcase' : s.kind === 'business' ? 'spark' : 'coins'} active={src === s.id} onClick={() => setSrc(s.id)}>{s.name}</Chip>)}
          </div>
        ) : null}
        {type === 'inc' && !edit && preset.rest > 0 && src === preset.src ? (
          <div className="add-rest">
            <span>{'باقي عليه ' + fmt(preset.rest) + ' د.ع. اكتب اللي وصلك هالمرة'}</span>
            <Chip small active={cur === 'IQD' && entryValue(amt) === preset.rest} onClick={() => { setCur('IQD'); setAmt(String(preset.rest)); }}>{'كل الباقي'}</Chip>
          </div>
        ) : null}
        {type === 'save' ? (
          <>
            <Seg size="sm" label="الاتجاه" options={[{ value: 'in', label: 'حط بالحصالة' }, { value: 'out', label: 'سحبت منها' }]} value={jarDir} onChange={setJarDir} />
            <div className="chips-scroll" role="radiogroup" aria-label="الحصالة">
              {ctx.jars.map((j) => <Chip key={j.id} role="radio" icon={j.icon || 'jar'} active={jar === j.id} onClick={() => { setJar(j.id); setAmt(''); }}>{j.name + (j.cur === 'USD' ? ' ($)' : '')}</Chip>)}
            </div>
            {jarObj && jarObj.cur === 'USD' && value ? <p className="hint">{jarDir === 'in' ? 'ينقص من رصيدك ≈ ' : 'يرجع لرصيدك ≈ '}{fmt(iqd)} د.ع بسعر {fmt(ctx.p.usdPer100)} لكل {digits('100')}$</p> : null}
          </>
        ) : null}
        {type === 'debt' ? (
          <>
            {!edit ? <Seg size="sm" label="نوع الدين" options={[{ value: 'lend', label: 'انطيت' }, { value: 'borrow', label: 'أخذت' }, { value: 'repay', label: 'تسديد' }]} value={mode} onChange={setMode} />
              : mode !== 'repay' ? <Seg size="sm" label="اتجاه الدين" options={[{ value: 'lend', label: 'انطيت (إلي)' }, { value: 'borrow', label: 'أخذت (عليّ)' }]} value={mode} onChange={setMode} /> : null}
            {mode === 'repay' ? (
              openDebts.length ? (
                <div className="chips-scroll" role="radiogroup" aria-label="الدين">
                  {openDebts.map((d) => <Chip key={d.id} role="radio" icon={d.dir === 'owe' ? 'arrow-out' : 'arrow-in'} active={debtId === d.id} onClick={() => setDebtId(d.id)}>{d.person + ' · ' + compact(d.left)}</Chip>)}
                </div>
              ) : <p className="hint">ما عندك ديون مفتوحة.</p>
            ) : (
              <div className="two">
                <TextField id="add-person" label={mode === 'lend' ? 'لمنو انطيت؟' : 'منو انطاك؟'} value={person} onChange={setPerson} placeholder="الاسم" maxLength={40} />
                <label className="field" htmlFor="add-due"><span className="field-label">موعد التسديد</span><span className="field-box"><input id="add-due" type="date" value={due} onChange={(e) => setDue(e.target.value)} /></span></label>
              </div>
            )}
            {mode !== 'repay' ? (
              <div className="row-inline old-debt">
                <span>دين قديم<small>{oldDebt ? 'ينسجل بس للتذكير، وما يغيّر رصيدك هسه' : (mode === 'lend' ? 'المبلغ ينقص من رصيدك' : 'المبلغ ينضاف لرصيدك')}</small></span>
                <Toggle on={oldDebt} onChange={setOldDebt} label="دين قديم ما يأثر على الرصيد" />
              </div>
            ) : null}
            {mode !== 'repay' ? (
              <div className="row-inline old-debt">
                <span>دين معزول<small>{isolated ? 'ينحط على جهة، وما ينحسب بالمجاميع ولا بالتزامات الشهر' : 'ينحسب ويا باقي الديون'}</small></span>
                <Toggle on={isolated} onChange={setIsolated} label="دين معزول" />
              </div>
            ) : null}
          </>
        ) : null}

        <div className="add-meta">
          <TextField id="add-note" value={note} onChange={setNote} placeholder={type === 'exp' ? 'على شنو؟ (اختياري)' : type === 'inc' ? 'ملاحظة، مثلاً اسم الزبون (اختياري)' : 'ملاحظة (اختياري)'} maxLength={60} />
          {dateChips}
        </div>
        <Keypad value={amt} onChange={setAmt} cur={effCur} />
      </div>
    </Sheet>
  );
}

/** Notifications centre: newest problems first, tap to jump to the screen that explains it. */
export function AlertsSheet() {
  const app = useApp();
  const open = !!(app.sheet && app.sheet.kind === 'alerts');
  const list = app.alerts;
  const markAll = () => markSeen(list.map((a) => a.id));
  return (
    <Sheet open={open} onClose={app.closeSheet} title="التنبيهات" footer={list.length ? <Btn kind="secondary" block onClick={() => { markAll(); app.closeSheet(); }}>علّم الكل كمقروء</Btn> : null}>
      {list.length ? (
        <div className="alert-list" role="list">
          {list.map((a) => (
            <button key={a.id} type="button" role="listitem" className={cx('alert-row', 'tone-' + a.tone, !app.seen[a.id] && 'is-new')}
              onClick={() => { markSeen(a.id); app.closeSheet(); app.nav(a.route); }}>
              <span className="alert-ic"><Icon name={a.icon} size={20} /></span>
              <span className="alert-text"><b>{a.title}</b><span>{a.body}</span></span>
              {!app.seen[a.id] ? <i className="dot-new" aria-label="جديد" /> : null}
            </button>
          ))}
        </div>
      ) : <p className="hint center">ماكو تنبيهات هسه.</p>}
    </Sheet>
  );
}

/** Small editor sheets that share one frame. */
export function EditSheet() {
  const app = useApp();
  const live = app.sheet && app.sheet.kind === 'edit' ? app.sheet : null;
  const open = !!live;
  const last = useRef(null);
  if (live) last.current = live;
  const cfg = live || last.current; // keeps the content on screen while the sheet slides away
  const [form, setForm] = useState({});
  useEffect(() => { if (live) setForm(Object.assign({}, live.value || {})); }, [open, live && live.n]);
  if (!cfg) return null;
  const set = (k) => (v) => setForm((f) => Object.assign({}, f, { [k]: v }));
  const what = cfg ? cfg.what : '';
  const ctx = app.ctx;
  let title = '', body = null, onSave = null, onDelete = null;

  if (what === 'sheetBackup') {
    title = 'نسخة احتياطية بالشيت';
    const okCode = !form.link || !!parseLink(form.link);
    body = (
      <>
        <p className="hint">بعد كل تعديل، بـ20 ثانية، تنرسل نسخة من كل بياناتك لشيت «نظام حساباتي» بحساب Google مالتك، كجداول تكدر تقراها. النسخة بس للقراءة: التعديل بالشيت ما يرجع للتطبيق. وإذا بياناتك نقصت فجأة كلش، ما تنكتب فوق النسخة إلا توافق.</p>
        <TextField id="sb-link" label="رمز الربط" value={form.link || ''} onChange={set('link')} placeholder="الصق الرمز من Apps Script" maxLength={600} />
        {!okCode ? <p className="hint warn">هذا مو شكل رمز الربط.</p> : null}
      </>
    );
    onSave = () => {
      const raw = String(form.link || '').trim();
      const p = raw ? parseLink(raw) : null;
      if (raw && !p) { toast('رمز الربط مو صحيح', { tone: 'warn', icon: 'alert' }); return false; }
      const link = p ? p.dep + '.' + p.token : '';
      patchProfile({ sheetBackup: link ? { link } : null });
      toast(link ? 'انربط. أول نسخة تنرسل خلال ثواني' : 'انشال الربط', { icon: 'table' });
      if (link) setTimeout(() => backupNow(false), 1500);
      return true;
    };
  } else if (what === 'source') {
    title = cfg.id ? 'مصدر الدخل' : 'مصدر دخل جديد';
    body = (
      <>
        {cfg.id ? (
          <div className="src-logo-row">
            <SrcLogoButton id={cfg.id} logo={(ctx.p.sources[cfg.id] || {}).logo} name={form.name || ''} className="is-lg" back={() => app.openEdit('source', cfg.id, Object.assign({}, form))} />
            <span className="src-logo-row-t"><b>اللوكو</b><small>{(ctx.p.sources[cfg.id] || {}).logo ? 'دوس عليه حتى تغيّره' : 'دوس حتى تضيف صورة أو لوكو'}</small></span>
            {(ctx.p.sources[cfg.id] || {}).logo ? <Btn size="sm" kind="ghost" onClick={() => { patchProfile({ sources: { [cfg.id]: { logo: null } } }); toast('انشال اللوكو', { icon: 'trash' }); }}>شيله</Btn> : null}
          </div>
        ) : null}
        <TextField id="src-name" label="الاسم" value={form.name || ''} onChange={set('name')} placeholder="مثلاً Fajr Group" autoFocus={!cfg.id} />
        <Seg label="النوع" options={[{ value: 'salary', label: 'راتب' }, { value: 'business', label: 'شركتي' }, { value: 'side', label: 'دخل جانبي' }]} value={form.kind || 'salary'} onChange={set('kind')} />
        <MoneyField id="src-exp" label="المتوقع كل شهر" value={form.expected || 0} onChange={set('expected')} hint="للأشهر الجاية. كل شهر تكدر تعدله وحده من صفحة الواردات." />
        <label className="field" htmlFor="src-day"><span className="field-label">يوم القبض بالشهر</span><span className="field-box"><input id="src-day" inputMode="numeric" value={form.day ? digits(String(form.day)) : ''} placeholder={digits('1')} onChange={(e) => set('day')(Math.max(0, Math.min(31, Math.round(parseNum(e.target.value)))))} /></span></label>
      </>
    );
    onSave = () => {
      if (!String(form.name || '').trim()) { toast('اكتب اسم المصدر', { tone: 'warn', icon: 'alert' }); return false; }
      const id = cfg.id || 's' + Date.now().toString(36);
      patchProfile({ sources: { [id]: { name: form.name.trim(), kind: form.kind || 'salary', expected: Math.round(form.expected || 0), day: form.day || 0, order: form.order || Object.keys(ctx.p.sources || {}).length + 1, note: form.note || '' } } });
      if (cfg.id && cfg.value && cfg.value.expected !== form.expected) setPlan(ctx.ym, id, Math.round(form.expected || 0));
      toast('انحفظ «' + form.name.trim() + '»');
      return true;
    };
    if (cfg.id) onDelete = () => { patchProfile({ sources: { [cfg.id]: Object.assign({}, ctx.p.sources[cfg.id], { archived: true }) } }); toast('انشال المصدر من القائمة (قبضاته القديمة باقية)', { icon: 'trash' }); };
  } else if (what === 'plan') {
    title = 'المتوقع من ' + (cfg.label || '');
    body = <MoneyField id="plan-v" label={'المتوقع لـ ' + (cfg.monthLabel || '')} value={form.v || 0} onChange={set('v')} hint="المبلغ اللي تتوقع تقبضه هذا الشهر من هذا المصدر." />;
    onSave = () => { setPlan(cfg.ym, cfg.id, Math.round(form.v || 0)); toast('انحفظ المتوقع'); return true; };
  } else if (what === 'received') {
    // Two ways in: add one more payment (the default: money often comes in parts), or set the month's total.
    // Each receipt stays editable from the card's list.
    const mode = form.mode || 'add';
    const rec = cfg.rec || 0, exp = cfg.exp || 0;
    const rest = Math.max(0, exp - rec);
    const ym = cfg.ym;
    const dim = daysInMonth(ym);
    const payDay = ym === ctx.ym ? todayISO() : ym + '-' + String(Math.min(cfg.day || dim, dim)).padStart(2, '0');
    const payTime = ym === ctx.ym ? nowTime() : '12:00';
    title = 'قبضت من ' + (cfg.label || '');
    const modeSeg = <Seg size="sm" label="شنو تريد؟" options={[{ value: 'add', label: 'ضيف دفعة' }, { value: 'total', label: 'عدّل المجموع' }]} value={mode} onChange={(m) => setForm((f) => Object.assign({}, f, { mode: m }))} />;
    if (mode === 'add') {
      const a = Math.max(0, Math.round(form.a || 0));
      const after = rec + a;
      body = (
        <>
          {modeSeg}
          <MoneyField id="rec-add" label="شكد وصلك هالمرة؟" value={form.a || 0} onChange={set('a')}
            hint={rec ? 'قبضت قبل ' + fmt(rec) + ' د.ع بـ ' + (cfg.monthLabel || '') + '. هاي دفعة تنضاف عليها.' : 'اكتب اللي وصلك، حتى لو جزء من المتوقع.'} />
          {rest > 0 && a !== rest ? <div className="chips-row"><Chip small onClick={() => set('a')(rest)}>{'كل الباقي (' + compact(rest) + ')'}</Chip></div> : null}
          {a ? <p className="hint">{'يصير المقبوض ' + fmt(after) + ' د.ع' + (exp ? (after >= exp ? '، وما يبقى شي.' : '، ويبقى ' + fmt(exp - after) + '.') : '.')}</p> : null}
        </>
      );
      onSave = () => {
        if (!a) { toast('اكتب شكد وصلك', { icon: 'alert', tone: 'warn' }); return false; }
        const tx = { k: 'inc', a, c: 'IQD', src: cfg.id, d: payDay, t: payTime };
        if (rec) tx.n = 'دفعة';
        addTx(tx).then((id) => {
          if (ym === ctx.ym) offerSaving(app, a, cfg.label || 'الوارد');
          else toast('انضافت دفعة ' + fmt(a) + ' د.ع من ' + cfg.label, { icon: 'arrow-in', action: 'تراجع', run: () => putTx(ym, id, null) });
        });
        return true;
      };
    } else {
    const target = Math.max(0, Math.round(form.v || 0));
    const diff = target - rec;
    body = (
      <>
        {modeSeg}
        <MoneyField id="rec-v" label={'قبضت لـ ' + (cfg.monthLabel || '')} value={form.v || 0} onChange={set('v')}
          hint={'المتوقع ' + fmt(exp) + ' د.ع. اكتب المجموع اللي وصلك فعلاً، والباقي ينحسب وحده.'} />
        {exp && exp !== target ? <div className="chips-row"><Chip small onClick={() => set('v')(exp)}>{'قبضت كامل المتوقع (' + compact(exp) + ')'}</Chip></div> : null}
        {diff ? <p className="hint">{diff > 0 ? 'ينسجل ' + fmt(diff) + ' د.ع قبض جديد.' : 'ينقص ' + fmt(-diff) + ' د.ع من آخر القبضات.'}</p> : null}
      </>
    );
    onSave = () => {
      if (!diff) return true;
      if (diff > 0) {
        const tx = { k: 'inc', a: diff, c: 'IQD', src: cfg.id, d: payDay, t: payTime };
        if (rec) tx.n = 'تكملة قبض';
        addTx(tx).then((id) => {
          if (ym === ctx.ym) offerSaving(app, diff, cfg.label || 'الوارد');
          else toast('صار المقبوض من ' + cfg.label + ' ' + fmt(target) + ' د.ع', { icon: 'arrow-in', action: 'تراجع', run: () => putTx(ym, id, null) });
        });
        return true;
      }
      let excess = -diff;
      const touched = [];
      for (const t of cfg.list || []) {
        if (excess <= 0) break;
        if (t.c === 'USD') continue;
        const old = Object.assign({}, t); delete old.id; delete old.ym;
        touched.push([t.id, old]);
        if (t.a <= excess) { putTx(ym, t.id, null); excess -= t.a; }
        else { putTx(ym, t.id, Object.assign({}, old, { a: t.a - excess })); excess = 0; }
      }
      const undo = () => touched.forEach(([id, old]) => putTx(ym, id, old));
      if (excess > 0) toast('نقصته بس ' + fmt(-diff - excess) + ' د.ع، والباقي قبضات بالدولار عدّلها من القائمة', { icon: 'alert', tone: 'warn', action: 'تراجع', run: undo });
      else toast('صار المقبوض من ' + cfg.label + ' ' + fmt(target) + ' د.ع', { icon: 'check', action: 'تراجع', run: undo });
      return true;
    };
    }
  } else if (what === 'category') {
    const c = ctx.catMap[cfg.id] || {};
    title = c.name || 'القسم';
    body = (
      <>
        <MoneyField id="cat-budget" label="سقف الشهر (اختياري)" value={form.budget || 0} onChange={set('budget')} hint={'نبهك عند ' + pct(80) + ' وعند تجاوزه.'} />
        <Seg label="النوع" options={[{ value: 'need', label: 'ضروري' }, { value: 'want', label: 'كمالي' }]} value={form.kind || 'want'} onChange={set('kind')} />
        <div className="row-inline"><span>إخفاء القسم من الاختيارات</span><Toggle on={!!form.hidden} onChange={set('hidden')} label="إخفاء القسم" /></div>
      </>
    );
    onSave = () => { patchProfile({ categories: { [cfg.id]: { budget: Math.round(form.budget || 0), kind: form.kind || 'want', hidden: !!form.hidden } } }); toast('انحفظ «' + (c.name || '') + '»'); return true; };
  } else if (what === 'jar') {
    title = cfg.id ? 'الحصالة' : 'حصالة جديدة';
    const icons = ['jar', 'shield', 'camera', 'suitcase', 'car', 'laptop', 'gift', 'home', 'heart', 'coins'];
    body = (
      <>
        <TextField id="jar-name" label="الاسم" value={form.name || ''} onChange={set('name')} placeholder="مثلاً عدسة جديدة" autoFocus />
        <div className="chips-row" role="radiogroup" aria-label="الأيقونة">{icons.map((i) => <Chip key={i} role="radio" small active={(form.icon || 'jar') === i} onClick={() => set('icon')(i)} icon={i}><span className="sr">{i}</span></Chip>)}</div>
        {!cfg.id ? <Seg label="العملة" options={[{ value: 'IQD', label: 'دينار' }, { value: 'USD', label: 'دولار' }]} value={form.cur || 'IQD'} onChange={set('cur')} /> : null}
        <MoneyField id="jar-target" label="الهدف (اختياري)" cur={form.cur || 'IQD'} value={form.target || 0} onChange={set('target')} />
        <label className="field" htmlFor="jar-deadline"><span className="field-label">الموعد (اختياري)</span><span className="field-box"><input id="jar-deadline" type="month" value={form.deadline || ''} onChange={(e) => set('deadline')(e.target.value)} /></span></label>
      </>
    );
    onSave = () => {
      if (!String(form.name || '').trim()) { toast('اكتب اسم الحصالة', { tone: 'warn', icon: 'alert' }); return false; }
      const id = cfg.id || 'j' + Date.now().toString(36);
      patchProfile({ jars: { [id]: { name: form.name.trim(), icon: form.icon || 'jar', cur: form.cur || 'IQD', target: form.target || 0, deadline: form.deadline || '', order: form.order || ctx.jars.length + 1 } } });
      toast('انحفظت الحصالة «' + form.name.trim() + '»', { icon: 'jar' });
      return true;
    };
    if (cfg.id && cfg.id !== 'emergency') onDelete = () => { patchProfile({ jars: { [cfg.id]: Object.assign({}, ctx.p.jars[cfg.id], { archived: true }) } }); toast('انشالت الحصالة', { icon: 'trash' }); };
  } else if (what === 'bill') {
    title = cfg.id ? 'الفاتورة' : 'فاتورة شهرية جديدة';
    body = (
      <>
        <TextField id="bill-name" label="الاسم" value={form.name || ''} onChange={set('name')} placeholder="مثلاً المولدة" autoFocus />
        <Seg label="القسم" options={[{ value: 'bills-home', label: 'فواتير البيت' }, { value: 'bills-personal', label: 'فواتير شخصية' }]} value={form.cat || 'bills-home'} onChange={set('cat')} />
        <Seg label="العملة" options={[{ value: 'IQD', label: 'دينار' }, { value: 'USD', label: 'دولار' }]} value={form.cur || 'IQD'} onChange={set('cur')} />
        <MoneyField id="bill-amt" label="المبلغ" cur={form.cur || 'IQD'} value={form.amount || 0} onChange={set('amount')} />
        <label className="field" htmlFor="bill-day"><span className="field-label">يوم الاستحقاق</span><span className="field-box"><input id="bill-day" inputMode="numeric" value={form.day ? digits(String(form.day)) : ''} placeholder={digits('1')} onChange={(e) => set('day')(Math.max(1, Math.min(31, Math.round(parseNum(e.target.value)) || 1)))} /></span></label>
        <Seg label="تتكرر" options={[{ value: 1, label: 'كل شهر' }, { value: 2, label: 'كل شهرين' }]} value={form.every || 1} onChange={set('every')} />
        <div className="row-inline"><span>المبلغ يتغير كل شهر<small className="hint-inline">مثل المولدة: تكتب المبلغ الصحيح وقت تدفع</small></span><Toggle on={!!form.variable} onChange={set('variable')} label="مبلغ متغير" /></div>
        <Seg label="تستمر" options={[{ value: 'always', label: 'دائماً' }, { value: 'temp', label: 'لعدد أشهر' }]} value={form.months ? 'temp' : 'always'}
          onChange={(v) => setForm((f) => Object.assign({}, f, v === 'temp' ? { months: f.months || 6, start: f.start || ctx.ym } : { months: 0 }))} />
        {form.months ? (
          <>
            <div className="two">
              <Stepper id="bill-months" label="كم شهر" value={form.months} min={1} max={120} onChange={set('months')} />
              <label className="field" htmlFor="bill-start"><span className="field-label">من شهر</span><span className="field-box"><input id="bill-start" type="month" value={form.start || ctx.ym} onChange={(e) => e.target.value && set('start')(e.target.value)} /></span></label>
            </div>
            <p className="hint">تخلص بـ{ymLabel(ymAdd(form.start || ctx.ym, form.months - 1))}، وبعدها تختفي من التزاماتك وحدها.</p>
          </>
        ) : null}
      </>
    );
    onSave = () => {
      if (!String(form.name || '').trim() || !form.amount) { toast('اكتب الاسم والمبلغ', { tone: 'warn', icon: 'alert' }); return false; }
      const id = cfg.id || 'b' + Date.now().toString(36);
      patchProfile({ bills: { [id]: { name: form.name.trim(), cat: form.cat || 'bills-home', cur: form.cur || 'IQD', amount: form.amount, day: form.day || 1, every: form.every || 1, icon: form.icon || 'receipt', variable: !!form.variable, months: form.months || 0, start: form.months ? form.start || ctx.ym : '' } } });
      toast('انحفظت «' + form.name.trim() + '»', { icon: 'receipt' });
      return true;
    };
    if (cfg.id) onDelete = () => { patchProfile({ bills: { [cfg.id]: Object.assign({}, ctx.p.bills[cfg.id], { archived: true }) } }); toast('انشالت الفاتورة', { icon: 'trash' }); };
  } else if (what === 'jam') {
    const isNew = !cfg.id;
    title = isNew ? 'جمعية جديدة' : (form.name || 'الجمعية');
    const N = Math.max(2, Math.min(60, Math.round(form.members || 10)));
    const turn = Math.min(N, Math.max(1, Math.round(form.turn || 1)));
    const start = /^\d{4}-\d{2}$/.test(form.start || '') ? form.start : ctx.ym;
    const since = !isNew && form.since ? form.since : start > ctx.ym ? start : ctx.ym;
    const before = Math.max(0, Math.min(N, ymDiff(start, since)));
    const paidBefore = form.paidBefore != null ? Math.min(before, form.paidBefore) : before;
    const turnYm = ymAdd(start, turn - 1);
    const pot = (form.amount || 0) * N;
    body = (
      <>
        <TextField id="jam-name" label="الاسم" value={form.name || ''} onChange={set('name')} placeholder="مثلاً جمعية الشغل" autoFocus />
        <MoneyField id="jam-amount" label="القسط الشهري" value={form.amount || 0} onChange={set('amount')} />
        <div className="two">
          <Stepper id="jam-members" label="عدد الأشهر" value={N} min={2} max={60} onChange={(v) => setForm((f) => Object.assign({}, f, { members: v, turn: Math.min(v, f.turn || 1) }))} hint="نفس عدد الأعضاء" />
          <Stepper id="jam-turn" label="دورك بالاستلام" value={turn} min={1} max={N} onChange={set('turn')} suffix={' من ' + digits(String(N))} />
        </div>
        <label className="field" htmlFor="jam-start"><span className="field-label">شهر البداية</span><span className="field-box"><input id="jam-start" type="month" value={start} onChange={(e) => e.target.value && set('start')(e.target.value)} /></span></label>
        <div className="jam-preview">
          <Icon name="income" size={20} fill />
          <span>تستلم <b dir="ltr">{fmt(pot)}</b> د.ع بـ<b>{ymLabel(turnYm)}</b>، وتخلص بـ{ymLabel(ymAdd(start, N - 1))}.</span>
        </div>
        <div className="field">
          <span className="field-label">تنستقطع من</span>
          <div className="chips-row" role="radiogroup" aria-label="تنستقطع من">
            {ctx.sources.map((x) => <Chip key={x.id} small role="radio" icon={x.kind === 'salary' ? 'briefcase' : 'spark'} active={form.src === x.id} onClick={() => setForm((f) => Object.assign({}, f, { src: x.id, day: x.day || f.day || 1 }))}>{(x.kind === 'salary' ? 'راتب ' : '') + x.name}</Chip>)}
            <Chip small role="radio" icon="wallet" active={!form.src} onClick={() => set('src')('')}>أدفعها بيدي</Chip>
          </div>
        </div>
        <label className="field" htmlFor="jam-day"><span className="field-label">يوم الاستقطاع</span><span className="field-box"><input id="jam-day" inputMode="numeric" value={form.day ? digits(String(form.day)) : ''} placeholder={digits('1')} onChange={(e) => set('day')(Math.max(1, Math.min(31, Math.round(parseNum(e.target.value)) || 1)))} /></span></label>
        <div className="row-inline"><span>سجّل القسط تلقائياً بيومه كل شهر</span><Toggle on={form.auto !== false} onChange={set('auto')} label="تسجيل تلقائي" /></div>
        {before > 0 ? <Stepper id="jam-paid" label={'كم قسط دفعت قبل ' + ymLabel(since) + '؟'} value={paidBefore} min={0} max={before} onChange={set('paidBefore')} hint="الأقساط اللي قبل ما تبدأ تسجلها هنا. ما تنقص من رصيدك." /> : null}
        {turnYm < since ? <div className="row-inline"><span>استلمت دورك قبل؟</span><Toggle on={form.receivedBefore !== false} onChange={set('receivedBefore')} label="استلمت دورك" /></div> : null}
        <TextField id="jam-org" label="المسؤول عنها (اختياري)" value={form.organizer || ''} onChange={set('organizer')} placeholder="مثلاً أبو علي" />
      </>
    );
    onSave = () => {
      const name = String(form.name || '').trim();
      if (!name || !(form.amount > 0)) { toast('اكتب الاسم والقسط الشهري', { tone: 'warn', icon: 'alert' }); return false; }
      const id = cfg.id || 'g' + Date.now().toString(36);
      patchProfile({ jamiyas: { [id]: {
        name, amount: Math.round(form.amount), members: N, start, turn, src: form.src || '', day: Math.max(1, Math.round(form.day || 1)), auto: form.auto !== false,
        since, paidBefore, receivedBefore: turnYm < since ? form.receivedBefore !== false : false, organizer: String(form.organizer || '').trim(),
        order: form.order || Object.keys(ctx.p.jamiyas || {}).length + 1, created: form.created || todayISO(),
      } } });
      toast((isNew ? 'انضافت «' : 'انحفظت «') + name + '»', { icon: 'jamiya' });
      return true;
    };
    if (cfg.id) onDelete = () => { patchProfile({ jamiyas: { [cfg.id]: Object.assign({}, ctx.p.jamiyas[cfg.id], { archived: true }) } }); toast('انشالت الجمعية (أقساطها المسجلة باقية بالحركات)', { icon: 'trash' }); };
  } else if (what === 'me') {
    title = 'معلوماتك';
    const photo = ctx.p.photo;
    body = (
      <>
        <div className="me-edit-photo">
          <PhotoButton photo={photo} name={form.name || ctx.p.name} size={72} />
          <span className="me-edit-t"><b>صورتك</b><small>تطلع بالبروفايل والقائمة.</small></span>
          {photo ? <Btn size="sm" kind="ghost" icon="trash" onClick={removePhoto}>شيلها</Btn> : null}
        </div>
        <TextField id="me-name" label="الاسم" value={form.name || ''} onChange={set('name')} placeholder="اسمك" autoFocus />
        <TextField id="me-title" label="الوصف" value={form.title || ''} onChange={set('title')} placeholder="مثلاً صانع فيديو · مؤسس nomu" />
      </>
    );
    onSave = () => { patchProfile({ name: String(form.name || '').trim(), title: String(form.title || '').trim() }); toast('انحفظت معلوماتك'); return true; };
  } else if (what === 'balance') {
    title = 'صحّح رصيدك';
    body = (
      <>
        <p className="hint">إذا الفلوس اللي بيدك تختلف عن الرصيد بالتطبيق، اكتب المبلغ الحقيقي ونسجّل الفرق كتعديل.</p>
        <MoneyField id="bal-real" label="الرصيد الحقيقي هسه" value={form.real || 0} onChange={set('real')} />
      </>
    );
    onSave = () => {
      const diff = Math.round((form.real || 0) - ctx.balance);
      if (!diff) return true;
      addTx({ k: 'adj', a: diff, c: 'IQD', d: todayISO(), t: nowTime(), n: 'تصحيح الرصيد' });
      toast('انسجل تصحيح ' + ltr((diff > 0 ? '+' : '−') + fmt(Math.abs(diff))) + ' د.ع');
      return true;
    };
  }

  return (
    <Sheet open={open} onClose={app.closeSheet} title={title}
      footer={
        <div className="add-foot">
          {onDelete ? <Btn kind="danger" icon="trash" onClick={() => { onDelete(); app.closeSheet(); }}>احذف</Btn> : null}
          <Btn kind="primary" size="lg" block onClick={() => { if (onSave && onSave() !== false) app.closeSheet(); }}>احفظ</Btn>
        </div>
      }>
      <div className="form">{body}</div>
    </Sheet>
  );
}
