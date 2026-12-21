/** @jsx h */
/** @jsxFrag Fragment */
// The calculator: a dark glass panel with an orange close button. Work a sum out, then send the result
// straight into a new expense or income. Opened with app.openSheet({ kind: 'calc' }).
const { createElement: h, Fragment, useState, useEffect } = React;
import { Icon } from './icons.jsx';
import { useApp } from './appctx.js';

const OPS = '+\u2212\u00d7\u00f7';
const isOp = (c) => OPS.indexOf(c) >= 0;

/** Evaluates "12×3+4" with × ÷ before + −, no eval. */
export function calcValue(expr) {
  const toks = String(expr || '').match(/\d+\.?\d*|\.\d+|[+\u2212\u00d7\u00f7]/g) || [];
  const nums = [], ops = [];
  let neg = false, wantNum = true;
  for (const t of toks) {
    if (isOp(t)) {
      if (wantNum) { if (t === '\u2212') neg = !neg; continue; }
      ops.push(t); wantNum = true;
    } else {
      let n = parseFloat(t);
      if (neg) { n = -n; neg = false; }
      nums.push(n); wantNum = false;
    }
  }
  if (!nums.length) return 0;
  const n2 = [nums[0]], o2 = [];
  for (let i = 0; i < ops.length && i + 1 < nums.length; i++) {
    const op = ops[i], b = nums[i + 1], last = n2.length - 1;
    if (op === '\u00d7') n2[last] *= b;
    else if (op === '\u00f7') n2[last] = b === 0 ? NaN : n2[last] / b;
    else { o2.push(op); n2.push(b); }
  }
  let r = n2[0];
  for (let i = 0; i < o2.length; i++) r = o2[i] === '+' ? r + n2[i + 1] : r - n2[i + 1];
  return r;
}

const tidy = (n) => Number(Number(n).toFixed(8));
const out = (n) => (isFinite(n) ? tidy(n).toLocaleString('en-US', { maximumFractionDigits: 8 }) : 'خطأ');
function pretty(expr) {
  if (!expr) return '0';
  return expr.replace(/\d+\.?\d*|\.\d+/g, (m) => {
    const [a, b] = m.split('.');
    const ai = a.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return b !== undefined ? ai + '.' + b : ai;
  }).replace(/([+\u2212\u00d7\u00f7])/g, ' $1 ').trim();
}

/** The keypad logic on its own, so it can be tested: returns the next state. */
export function calcPress(s, k) {
  let e = s.expr || '';
  const done = !!s.done;
  if (/^\d$/.test(k)) return Object.assign({}, s, { expr: done ? k : (e === '0' ? k : e + k).slice(0, 40), done: false, err: false });
  if (k === '.') {
    if (done) e = '';
    const last = e.split(/[+\u2212\u00d7\u00f7]/).pop() || '';
    if (last.indexOf('.') >= 0) return s;
    return Object.assign({}, s, { expr: e + (last === '' ? '0.' : '.'), done: false, err: false });
  }
  if (isOp(k)) {
    if (e === '') return k === '\u2212' ? Object.assign({}, s, { expr: k, done: false, err: false }) : s;
    if (isOp(e.slice(-1))) e = e.slice(0, -1);
    return Object.assign({}, s, { expr: e + k, done: false, err: false });
  }
  if (k === '=') {
    const r = calcValue(e);
    return isFinite(r) ? Object.assign({}, s, { expr: String(tidy(r)), done: true, err: false }) : Object.assign({}, s, { expr: '', done: true, err: true });
  }
  if (k === 'back') return Object.assign({}, s, { expr: done ? '' : e.slice(0, -1), done: false, err: false });
  if (k === 'ac') return Object.assign({}, s, { expr: '', done: false, err: false });
  const cur = calcValue(e), mem = s.mem || 0;
  if (k === 'm+') return Object.assign({}, s, { mem: mem + cur });
  if (k === 'm-') return Object.assign({}, s, { mem: mem - cur });
  if (k === 'mc') return Object.assign({}, s, { mem: 0 });
  if (k === 'mr') {
    const base = done || e === '' ? '' : isOp(e.slice(-1)) ? e : e.replace(/(\d+\.?\d*|\.\d+)$/, '');
    return Object.assign({}, s, { expr: base + String(tidy(mem)), done: false, err: false });
  }
  return s;
}

const KEYS = [
  ['7', '7'], ['8', '8'], ['9', '9'], ['\u00f7', '\u00f7', 'قسمة'],
  ['4', '4'], ['5', '5'], ['6', '6'], ['\u00d7', '\u00d7', 'ضرب'],
  ['1', '1'], ['2', '2'], ['3', '3'], ['\u2212', '\u2212', 'طرح'],
  ['0', '0'], ['\u00b7', '.', 'فارزة'], ['=', '=', 'يساوي'], ['+', '+', 'جمع'],
];

export function CalcSheet() {
  const app = useApp();
  const open = !!(app.sheet && app.sheet.kind === 'calc');
  const [s, setS] = useState({ expr: '', mem: 0 });
  const press = (k) => setS((x) => calcPress(x, k));
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.replace(/[٠-٩]/, (d) => String(d.charCodeAt(0) - 0x0660));
      const map = { '*': '\u00d7', x: '\u00d7', '/': '\u00f7', '-': '\u2212', '+': '+', Enter: '=', '=': '=', Backspace: 'back', Escape: 'esc', '.': '.', ',': '.' };
      if (/^[0-9]$/.test(k)) { e.preventDefault(); press(k); }
      else if (map[k] === 'esc') app.closeSheet();
      else if (map[k]) { e.preventDefault(); press(map[k]); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  if (!open) return null;
  const r = calcValue(s.expr);
  const shown = s.err ? 'خطأ' : pretty(s.expr);
  const hasOp = /\d\s?[+\u2212\u00d7\u00f7]/.test(s.expr) && !s.done;
  const amount = isFinite(r) ? Math.round(Math.abs(r)) : 0;
  const send = (type) => { if (!amount) return; app.openAdd({ type, amount }); };
  return (
    <div className="calc-layer" role="dialog" aria-modal="true" aria-label="الحاسبة" onClick={(e) => { if (e.target === e.currentTarget) app.closeSheet(); }}>
      <section className="calc">
        <p className="calc-title">الحاسبة</p>
        <div className="calc-top" dir="ltr">
          {s.mem ? <span className="calc-mem">M {out(s.mem)}</span> : null}
          <button type="button" className="calc-k calc-sm" onClick={() => press('ac')} aria-label="امسح الكل">AC</button>
          <button type="button" className="calc-k calc-sm" onClick={() => press('back')} aria-label="امسح رقم"><Icon name="back-del" size={22} /></button>
        </div>
        <div className="calc-screen" dir="ltr">
          <p className="calc-expr" aria-live="polite" style={{ fontSize: shown.length > 16 ? 28 : shown.length > 11 ? 36 : 46 }}>{shown}</p>
          <p className="calc-res">{hasOp ? '= ' + out(r) : ''}</p>
        </div>
        <div className="calc-grid calc-mrow" dir="ltr">
          {[['m+', 'أضف للذاكرة'], ['m-', 'اطرح من الذاكرة'], ['mc', 'امسح الذاكرة'], ['mr', 'استرجع الذاكرة']].map(([k, aria]) => (
            <button key={k} type="button" className="calc-k calc-m" aria-label={aria} onClick={() => press(k)}>{k}</button>
          ))}
        </div>
        <div className="calc-grid" dir="ltr">
          {KEYS.map(([label, k, aria]) => (
            <button key={k} type="button" aria-label={aria || label} onClick={() => press(k)}
              className={'calc-k' + (k === '=' ? ' calc-eq' : isOp(k) ? ' calc-op' : '')}>
              {k === '=' ? <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M5.5 9.5h13M5.5 14.5h13" /></svg> : label}
            </button>
          ))}
        </div>
        <div className="calc-send">
          <button type="button" className="calc-go calc-go-exp" disabled={!amount} onClick={() => send('exp')}>سجّلها مصروف</button>
          <button type="button" className="calc-go" disabled={!amount} onClick={() => send('inc')}>سجّلها وارد</button>
        </div>
      </section>
    </div>
  );
}
