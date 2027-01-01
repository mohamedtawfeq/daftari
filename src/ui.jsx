/** @jsx h */
/** @jsxFrag Fragment */
const { createElement: h, Fragment, useState, useEffect, useRef } = React;
import { Icon } from './icons.jsx';
import { fmt, fmtCur, curLabel, pct, digits, compact, parseNum, reduceMotion, ymLabel, ymNumber, ymAdd, getDigits, ltr } from './util.js';

export const cx = (...a) => a.filter(Boolean).join(' ');

export function Amount({ v, cur = 'IQD', sign = '', tone, size = 'md', hide, className }) {
  const s = sign && !hide ? sign : '';
  const num = hide ? '••••••' : fmtCur(v, cur);
  return (
    <span className={cx('amt', 'amt-' + size, tone && 'tone-' + tone, className)}>
      {getDigits() === 'latn'
        ? <span className="amt-num" dir="ltr">{s}{num}</span>
        : <>{s ? <span className="amt-sign">{s}</span> : null}<span className="amt-num">{num}</span></>}
      <span className="amt-cur">{curLabel(cur)}</span>
    </span>
  );
}

/** Ease-out quart: quick start, long soft landing (the feel of iOS fills). */
export const easeOut = (k) => 1 - Math.pow(1 - k, 4);

/**
 * A number that glides to each new target on requestAnimationFrame — from opts.from on first mount, then from
 * wherever it is, so an interrupted change never jumps. Instant with reduced motion.
 */
export function useTween(target, opts) {
  const o = opts || {};
  const duration = o.duration || 900;
  const delay = o.delay || 0;
  const still = reduceMotion();
  const [v, setV] = useState(still ? target : o.from != null ? o.from : 0);
  const cur = useRef(still ? target : o.from != null ? o.from : 0);
  useEffect(() => {
    if (reduceMotion()) { cur.current = target; setV(target); return undefined; }
    const a = cur.current, b = target;
    if (a === b) return undefined;
    let raf = 0;
    const t0 = performance.now() + delay;
    const step = (now) => {
      const k = Math.max(0, Math.min(1, (now - t0) / duration));
      const x = a + (b - a) * easeOut(k);
      cur.current = x;
      setV(x);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return v;
}

/** An integer that counts to its value in step with the charts around it. */
export function CountUp({ v, format, duration = 1300, delay = 0 }) {
  const x = useTween(Number(v) || 0, { duration, delay });
  return format ? format(x) : digits(String(Math.round(x)));
}

/** Counts up to a new value (650ms ease-out); instant with reduced motion. */
export function Ticker({ v, cur = 'IQD', hide, size = 'xl', sign, from0, tone }) {
  const [shown, setShown] = useState(from0 && !reduceMotion() ? 0 : v);
  const prev = useRef(from0 && !reduceMotion() ? 0 : v);
  useEffect(() => {
    if (reduceMotion() || hide) { setShown(v); prev.current = v; return undefined; }
    const from = prev.current, to = v, start = performance.now(), dur = 650;
    let raf = 0;
    const step = (now) => {
      const k = Math.min(1, (now - start) / dur);
      const e = 1 - Math.pow(1 - k, 3);
      setShown(from + (to - from) * e);
      if (k < 1) raf = requestAnimationFrame(step); else prev.current = to;
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); prev.current = to; };
  }, [v, hide]);
  return <Amount v={shown} cur={cur} size={size} hide={hide} sign={sign} tone={tone} />;
}

/** ↑/↓ change pill. good: 'up' when a rise is good (income), 'down' when a fall is good (spending). */
export function Delta({ diff, p, good = 'up', money = true, label }) {
  if (diff == null) return null;
  const flat = Math.abs(diff) < 500;
  const up = diff > 0;
  const isGood = flat ? null : good === 'up' ? up : !up;
  const pill = (
    <span className={cx('delta', flat ? 'delta-flat' : isGood ? 'delta-good' : 'delta-bad')}>
      {flat ? null : <Icon name={up ? 'trend-up' : 'trend-down'} size={14} stroke={2.2} />}
      {flat ? <span>بدون تغيير</span> : null}
      {!flat && p != null && isFinite(p) ? <span>{pct(p, true)}</span> : null}
      {!flat && money ? <span className="delta-amt">{ltr((up ? '+' : '−') + compact(Math.abs(diff)))}</span> : null}
    </span>
  );
  return label ? <span className="delta-line">{pill}<span className="delta-label">{label}</span></span> : pill;
}

export function Btn({ kind = 'secondary', size = 'md', icon, block, children, className, ...rest }) {
  return (
    <button type="button" {...rest} className={cx('btn', 'btn-' + kind, 'btn-' + size, block && 'btn-block', className)}>
      {icon ? <Icon name={icon} size={size === 'lg' ? 21 : 18} /> : null}
      {children != null ? <span>{children}</span> : null}
    </button>
  );
}

export function IconBtn({ icon, label, onClick, badge, className, size = 22, ...rest }) {
  return (
    <button type="button" {...rest} className={cx('iconbtn', className)} aria-label={label} title={label} onClick={onClick}>
      <Icon name={icon} size={size} />
      {badge ? <span className="badge" data-n={badge > 9 ? '9+' : String(badge)}>{digits(badge > 9 ? '9+' : String(badge))}</span> : null}
    </button>
  );
}

export function Chip({ active, icon, img, children, onClick, role, small, className }) {
  return (
    <button type="button" role={role} aria-checked={role === 'radio' ? !!active : undefined} aria-pressed={role ? undefined : !!active}
      className={cx('chip', active && 'is-on', small && 'chip-sm', className)} onClick={onClick}>
      {img ? <img className="chip-img" src={img} alt="" draggable="false" /> : icon ? <Icon name={icon} size={17} /> : null}
      <span>{children}</span>
    </button>
  );
}

/** iOS segmented control with a sliding thumb. */
export function Seg({ options, value, onChange, label, size, className }) {
  const idx = Math.max(0, options.findIndex((o) => o.value === value));
  return (
    <div className={cx('seg', size && 'seg-' + size, className)} role="radiogroup" aria-label={label} style={{ '--n': options.length, '--i': idx }}>
      <span className="seg-thumb" aria-hidden="true" />
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} className={cx('seg-opt', o.value === value && 'is-on')} onClick={() => onChange(o.value)}>
          {o.icon ? <Icon name={o.icon} size={16} /> : null}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Section({ title, sub, action, onAction, children, className, id }) {
  return (
    <section className={cx('sec', className)} aria-label={title} id={id}>
      {title ? (
        <div className="sec-head">
          <div className="sec-titles">
            <h2 className="sec-title">{title}</h2>
            {sub ? <p className="sec-sub">{sub}</p> : null}
          </div>
          {action ? <button type="button" className="link" onClick={onAction}>{action}</button> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/** iOS inset-grouped list. */
export function Group({ header, footer, children, className }) {
  return (
    <div className={cx('group', className)}>
      {header ? <div className="group-h">{header}</div> : null}
      <div className="group-b">{children}</div>
      {footer ? <div className="group-f">{footer}</div> : null}
    </div>
  );
}
export function Row({ icon, iconTone, title, sub, value, chevron, onClick, children, danger, className }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag type={onClick ? 'button' : undefined} className={cx('row', onClick && 'row-tap', danger && 'row-danger', className)} onClick={onClick}>
      {icon ? <span className={cx('row-ic', iconTone && 'ic-' + iconTone)}><Icon name={icon} size={19} /></span> : null}
      <span className="row-text">
        <span className="row-title">{title}</span>
        {sub ? <span className="row-sub">{sub}</span> : null}
      </span>
      {value != null ? <span className="row-value">{value}</span> : null}
      {children}
      {chevron ? <Icon name="chev-l" size={18} className="row-chev" /> : null}
    </Tag>
  );
}

export function Toggle({ on, onChange, label }) {
  return (
    <button type="button" role="switch" aria-checked={!!on} aria-label={label} className={cx('switch', on && 'is-on')} onClick={() => onChange(!on)}>
      <span className="switch-knob" />
    </button>
  );
}

export function Slider({ value, min = 0, max = 100, step = 1, onChange, label, valueText, id }) {
  const p = ((value - min) / (max - min)) * 100;
  return (
    <input id={id} type="range" className="slider" min={min} max={max} step={step} value={value} aria-label={label}
      aria-valuetext={valueText} style={{ '--p': p + '%' }} onChange={(e) => onChange(Number(e.target.value))} />
  );
}

export function Bar({ v, max, tone, thin, label }) {
  const w = max > 0 ? Math.min(100, (Math.max(0, v) / max) * 100) : 0;
  return (
    <div className={cx('bar', thin && 'bar-thin', tone && 'bar-' + tone)} role="progressbar" aria-label={label}
      aria-valuemin={0} aria-valuemax={Math.round(max) || 0} aria-valuenow={Math.round(Math.min(Math.max(0, v), max)) || 0}>
      <span style={{ width: w + '%' }} />
    </div>
  );
}

export function MonthSwitch({ ym, onChange, min, max }) {
  return (
    <div className="mswitch">
      <button type="button" className="iconbtn sm" aria-label="الشهر اللي قبله" disabled={!!(min && ym <= min)} onClick={() => onChange(ymAdd(ym, -1))}>
        <Icon name="chev-r" size={18} />
      </button>
      <div className="mswitch-label" aria-live="polite">
        <strong>{ymLabel(ym)}</strong>
        <span>{ymNumber(ym)}</span>
      </div>
      <button type="button" className="iconbtn sm" aria-label="الشهر اللي بعده" disabled={!!(max && ym >= max)} onClick={() => onChange(ymAdd(ym, 1))}>
        <Icon name="chev-l" size={18} />
      </button>
    </div>
  );
}

/** Bottom sheet on phones, centered panel on laptops. Drag the grabber down to close. */
export function Sheet({ open, onClose, title, children, footer, wide, className }) {
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  const panel = useRef(null);
  const drag = useRef(null);
  useEffect(() => {
    if (open) { setMounted(true); setClosing(false); return undefined; }
    if (!mounted) return undefined;
    setClosing(true);
    const t = setTimeout(() => { setMounted(false); setClosing(false); }, reduceMotion() ? 0 : 260);
    return () => clearTimeout(t);
  }, [open]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const html = document.documentElement;
    html.classList.add('has-sheet');
    const t = setTimeout(() => {
      const el = panel.current && panel.current.querySelector('[data-autofocus]');
      if (el) el.focus({ preventScroll: true });
      else if (panel.current) panel.current.focus({ preventScroll: true });
    }, 60);
    return () => { document.removeEventListener('keydown', onKey); html.classList.remove('has-sheet'); clearTimeout(t); };
  }, [open]);
  if (!mounted) return null;
  const down = (e) => {
    if (!panel.current) return;
    drag.current = { y: e.clientY, dy: 0 };
    panel.current.style.transition = 'none';
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
  };
  const move = (e) => {
    if (!drag.current || !panel.current) return;
    const dy = Math.max(0, e.clientY - drag.current.y);
    drag.current.dy = dy;
    panel.current.style.transform = 'translateY(' + dy + 'px)';
  };
  const up = () => {
    if (!drag.current || !panel.current) return;
    const dy = drag.current.dy;
    drag.current = null;
    panel.current.style.transition = '';
    panel.current.style.transform = '';
    if (dy > 110) onClose();
  };
  return (
    <div className={cx('sheet-wrap', closing && 'is-closing', wide && 'is-wide')} role="presentation">
      <div className="scrim" onClick={onClose} />
      <div className={cx('sheet', className)} role="dialog" aria-modal="true" aria-label={title} ref={panel} tabIndex={-1}>
        <div className="sheet-grab" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}><span /></div>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="iconbtn sm" aria-label="سكّر" onClick={onClose}><Icon name="close" size={20} /></button>
        </div>
        <div className="sheet-body">{children}</div>
        {footer ? <div className="sheet-foot">{footer}</div> : null}
      </div>
    </div>
  );
}

let pushToast = null;
export function toast(msg, opts) { if (pushToast) pushToast(Object.assign({ id: Date.now() + Math.random(), msg }, opts || {})); }
export function ToastHost() {
  const [t, setT] = useState(null);
  const [out, setOut] = useState(false);
  useEffect(() => { pushToast = (n) => { setOut(false); setT(n); }; return () => { pushToast = null; }; }, []);
  const close = () => setOut(true);
  useEffect(() => {
    if (!t) return undefined;
    if (out) { const k = setTimeout(() => { setT(null); setOut(false); }, 220); return () => clearTimeout(k); }
    const timer = setTimeout(close, t.ms || 5500);
    return () => clearTimeout(timer);
  }, [t, out]);
  return (
    <div className="toast-host" aria-live="polite">
      {t ? (
        <div className={cx('toast', t.tone && 'toast-' + t.tone, t.action && 'has-act', out && 'is-out')} key={t.id} role="status" onClick={(e) => { if (!e.target.closest('.toast-act')) close(); }}>
          <span className="toast-msg">{t.msg}</span>
          {t.action ? <button type="button" className="toast-act" onClick={() => { if (t.run) t.run(); close(); }}>{t.action}</button> : null}
        </div>
      ) : null}
    </div>
  );
}

/** Amount being typed on the keypad: a string so dollars can carry cents. */
export function entryText(s, cur) {
  if (!s) return digits('0');
  const [whole, frac] = s.split('.');
  let out = fmt(Number(whole || 0));
  if (cur === 'USD' && s.includes('.')) out += (getDigits() === 'latn' ? '.' : '٫') + digits(frac || '');
  return out;
}
export const entryValue = (s) => parseFloat(s || '0') || 0;

/** Number pad, laid out 1-2-3 like every phone even in RTL. ٠٠٠ for dinars, a decimal point for dollars. */
export function Keypad({ value, onChange, cur = 'IQD' }) {
  const press = (k) => {
    let s = value || '';
    if (k === 'back') s = s.slice(0, -1);
    else if (k === '000') { if (s && s !== '0') s += '000'; }
    else if (k === '.') { if (!s.includes('.')) s = (s || '0') + '.'; }
    else {
      if (s === '0') s = '';
      if (s.includes('.') && s.split('.')[1].length >= 2) return;
      s += k;
    }
    if (s.replace('.', '').length > 12) return;
    onChange(s);
  };
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', cur === 'USD' ? '.' : '000', '0', 'back'];
  return (
    <div className="keypad" dir="ltr">
      {keys.map((k) => (
        <button key={k} type="button" className={cx('key', k === 'back' && 'key-back')} onClick={() => press(k)} aria-label={k === 'back' ? 'امسح رقم' : undefined}>
          {k === 'back' ? <Icon name="backspace" size={24} /> : k === '.' ? (getDigits() === 'latn' ? '.' : '٫') : digits(k)}
        </button>
      ))}
    </div>
  );
}

export function Avatar({ name, size = 40, ring, photo }) {
  const ch = String(name || '').trim().charAt(0);
  return (
    <span className={cx('avatar', ring && 'avatar-ring', photo && 'has-photo')} style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }} aria-hidden="true">
      {photo ? <img src={photo} alt="" /> : ch || <Icon name="user" size={Math.round(size * 0.5)} />}
    </span>
  );
}

export function Empty({ icon = 'spark', title, body, action, onAction }) {
  return (
    <div className="empty">
      <span className="empty-ic"><Icon name={icon} size={26} /></span>
      <h3>{title}</h3>
      {body ? <p>{body}</p> : null}
      {action ? <Btn kind="primary" onClick={onAction}>{action}</Btn> : null}
    </div>
  );
}

/** Money field for forms: accepts Arabic or Western digits, shows separators when not focused. */
/** What the money field shows while typing: separators and the chosen digits, a decimal part only for dollars. */
function liveMoney(raw, cur) {
  const s = String(raw || '');
  const sep = getDigits() === 'latn' ? '.' : '٫';
  const toW = (x) => x.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06F0));
  const dot = Math.max(s.lastIndexOf('.'), s.lastIndexOf('٫'));
  if (cur === 'USD' && dot >= 0) {
    const typed = toW(s.slice(dot + 1)).replace(/[^0-9]/g, '').slice(0, 2);
    return fmt(Math.floor(parseNum(s.slice(0, dot)))) + sep + digits(typed);
  }
  if (!/[0-9٠-٩۰-۹]/.test(s)) return '';
  return fmt(Math.floor(parseNum(s)));
}

export function MoneyField({ id, label, value, onChange, cur = 'IQD', hint }) {
  const [text, setText] = useState(value ? fmtCur(value, cur) : '');
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setText(value ? fmtCur(value, cur) : ''); }, [value, cur]);
  return (
    <label className="field" htmlFor={id}>
      <span className="field-label">{label}</span>
      <span className="field-box">
        <input id={id} inputMode="decimal" autoComplete="off" value={text} placeholder={digits('0')}
          onFocus={() => { focused.current = true; }}
          onBlur={() => { focused.current = false; setText(value ? fmtCur(value, cur) : ''); }}
          onChange={(e) => { const raw = e.target.value; setText(liveMoney(raw, cur)); onChange(cur === 'USD' ? Math.round(parseNum(raw) * 100) / 100 : Math.floor(parseNum(raw))); }} />
        <span className="field-suffix">{curLabel(cur)}</span>
      </span>
      {hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  );
}
/** iOS-style stepper: − value + (the minus sits on the right in right-to-left). */
export function Stepper({ id, label, value, min = 0, max = 99, onChange, suffix, hint }) {
  const v = Math.round(Number(value) || 0);
  return (
    <div className="field">
      <span className="field-label" id={id + '-l'}>{label}</span>
      <div className="stepper" role="group" aria-labelledby={id + '-l'}>
        <button type="button" className="step-btn" onClick={() => onChange(Math.max(min, v - 1))} disabled={v <= min} aria-label="أقل"><Icon name="minus" size={18} /></button>
        <output id={id} className="step-v" aria-live="polite">{digits(String(v))}{suffix ? <small>{suffix}</small> : null}</output>
        <button type="button" className="step-btn" onClick={() => onChange(Math.min(max, v + 1))} disabled={v >= max} aria-label="أكثر"><Icon name="plus" size={18} /></button>
      </div>
      {hint ? <span className="field-hint">{hint}</span> : null}
    </div>
  );
}

export function TextField({ id, label, value, onChange, placeholder, multiline, maxLength = 80, hint, autoFocus }) {
  return (
    <label className="field" htmlFor={id}>
      {label ? <span className="field-label">{label}</span> : null}
      <span className="field-box">
        {multiline
          ? <textarea id={id} value={value} placeholder={placeholder} maxLength={maxLength} rows={4} onChange={(e) => onChange(e.target.value)} />
          : <input id={id} value={value} placeholder={placeholder} maxLength={maxLength} data-autofocus={autoFocus ? '' : undefined} onChange={(e) => onChange(e.target.value)} />}
      </span>
      {hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  );
}

/** A checklist tick: an empty ring to tap when you've paid, an ember tick once it's paid. */
export function Check({ on, label, onClick }) {
  if (on) return <span className="chk is-on" role="img" aria-label={'دفعت ' + label}><Icon name="check" size={16} stroke={2.4} /></span>;
  return <button type="button" className="chk" aria-label={'علّم «' + label + '» مدفوعة'} onClick={onClick} />;
}

