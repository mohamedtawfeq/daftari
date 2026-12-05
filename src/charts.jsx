/** @jsx h */
/** @jsxFrag Fragment */
const { createElement: h, Fragment, useState, useEffect, useRef } = React;
import { cx, useTween } from './ui.jsx';
import { fmt, compact, digits, pct, ltr } from './util.js';

/** The rendered width of an element, so SVG text stays at its real pixel size instead of scaling with the card. */
function useWidth(fallback) {
  const ref = useRef(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver((entries) => { const cw = Math.round(entries[0].contentRect.width); if (cw > 40) setW((old) => (Math.abs(old - cw) > 1 ? cw : old)); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

function niceStep(x) {
  if (!(x > 0)) return 1;
  const p10 = Math.pow(10, Math.floor(Math.log10(x)));
  const m = x / p10;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p10;
}
function topRounded(x, y, w, hgt, r) {
  if (!(hgt > 0)) return '';
  r = Math.min(r, w / 2, hgt);
  const b = y + hgt;
  return `M${x} ${b}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${b}Z`;
}

/**
 * Monthly columns. Time runs right-to-left (oldest beside the axis on the right).
 * Single series: grey columns, the selected month in orange. Stacked: one fixed colour per key + legend.
 */
export function MonthBars({ data, selected, onSelect, height = 190, keys, label, target, valueLabel }) {
  const [hover, setHover] = useState(null);
  const [box, boxW] = useWidth(360);
  const W = Math.max(240, boxW), H = height, top = 14, bottom = 26, axis = 54;
  const plotW = W - axis, plotH = H - top - bottom;
  const n = Math.max(1, data.length), slot = plotW / n;
  const bw = Math.max(8, Math.min(24, slot * 0.46));
  const totals = data.map((d) => (keys ? keys.reduce((s, k) => s + (d.parts[k.id] || 0), 0) : d.v));
  const max = Math.max(1, target || 0, ...totals);
  const step = niceStep(max / 4);
  const yMax = Math.ceil(max / step) * step;
  const Y = (v) => top + plotH - (v / yMax) * plotH;
  const left = (i) => plotW - (i + 1) * slot;
  const ticks = [];
  for (let v = 0; v <= yMax + step / 2; v += step) ticks.push(v);
  const active = hover != null ? hover : selected;
  const dense = n > 8;
  const tipIdx = hover != null && data[hover] ? hover : null;
  return (
    <div className="chart">
      {keys ? (
        <div className="legend">
          {keys.map((k) => <span key={k.id} className="legend-item"><i className={'sw ' + k.cls} />{k.label}</span>)}
        </div>
      ) : null}
      <div className="chart-plot" ref={box}>
        <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="group" aria-label={label}>
          {ticks.map((t) => (
            <g key={t}>
              <line className="grid" x1={0} x2={plotW} y1={Y(t)} y2={Y(t)} />
              <text className="tick" x={W} y={Y(t) + 4} textAnchor="end">{t === 0 ? digits('0') : compact(t)}</text>
            </g>
          ))}
          {target ? <line className="target-line" x1={0} x2={plotW} y1={Y(target)} y2={Y(target)} /> : null}
          {data.map((d, i) => {
            const x0 = left(i), x = x0 + (slot - bw) / 2;
            const isSel = i === selected;
            let segs;
            if (keys) {
              let acc = 0;
              segs = keys.map((k, j) => {
                const v = d.parts[k.id] || 0;
                if (!v) return null;
                const y = Y(acc + v), hh = Y(acc) - y - (acc > 0 ? 2 : 0);
                acc += v;
                const isTop = keys.slice(j + 1).every((kk) => !(d.parts[kk.id] > 0));
                return <path key={k.id} className={'mb ' + k.cls} d={isTop ? topRounded(x, y, bw, hh, 6) : `M${x} ${y}h${bw}v${hh}h${-bw}z`} />;
              });
            } else {
              const y = Y(d.v), hh = Y(0) - y;
              segs = <path className={cx('mb', isSel ? 'mb-sel' : 'mb-base', d.muted && 'mb-muted')} d={topRounded(x, y, bw, hh, 6)} />;
            }
            const show = !dense || i % 2 === (n - 1) % 2 || isSel;
            return (
              <g key={d.ym || i} className={cx('mcol', active === i && 'is-active')}>
                {keys && isSel ? <rect className="col-sel" x={x0 + 3} y={top - 8} width={slot - 6} height={plotH + 8} rx={10} /> : null}
                <g className="mb-grow" style={{ transformOrigin: '0 ' + Y(0) + 'px', animationDelay: i * 55 + 'ms' }}>{segs}</g>
                {show ? <text className={cx('xlab', isSel && 'is-sel')} x={x0 + slot / 2} y={H - 7} textAnchor="middle">{d.label}</text> : null}
                <rect className="hit" x={x0} y={0} width={slot} height={H} tabIndex={0} role="button"
                  aria-label={(d.name || d.label) + ': ' + fmt(totals[i]) + ' د.ع'}
                  onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
                  onClick={() => onSelect && onSelect(d.ym, i)}
                  onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && onSelect) { e.preventDefault(); onSelect(d.ym, i); } }} />
              </g>
            );
          })}
        </svg>
        {tipIdx != null ? (
          <div className="tip" style={{ left: Math.max(18, Math.min(82, ((left(tipIdx) + slot / 2) / W) * 100)) + '%' }} aria-hidden="true">
            <div className="tip-t">{data[tipIdx].name || data[tipIdx].label}</div>
            {keys ? keys.map((k) => (
              <div key={k.id} className="tip-r"><span><i className={'lk ' + k.cls} />{k.label}</span><b>{fmt(data[tipIdx].parts[k.id] || 0)}</b></div>
            )) : <div className="tip-r"><span>{valueLabel || 'المبلغ'}</span><b>{fmt(totals[tipIdx])}</b></div>}
            {keys ? <div className="tip-r tip-sum"><span>المجموع</span><b>{fmt(totals[tipIdx])}</b></div> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Donut: the largest slice in orange, the rest in steps of grey (identity lives in the legend beside it). */
export function Donut({ items, size = 176, thickness = 20, children, active, onActive }) {
  const total = items.reduce((s, i) => s + i.v, 0) || 1;
  const R = (size - thickness) / 2, C = 2 * Math.PI * R;
  const gap = items.length > 1 ? 3 : 0;
  const sweep = useTween(1, { duration: 1300, delay: 100 });
  let acc = 0;
  return (
    <div className="donut" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img" aria-label="توزيع المصاريف">
        <circle cx={size / 2} cy={size / 2} r={R} fill="none" className="donut-track" strokeWidth={thickness} />
        {items.map((it, i) => {
          const len = (it.v / total) * C * sweep;
          const dash = Math.max(0.01, len - gap * sweep);
          const el = (
            <circle key={it.id} className={cx('donut-seg', 'dc' + Math.min(i, 5), active && active !== it.id && 'is-dim')}
              cx={size / 2} cy={size / 2} r={R} fill="none" strokeWidth={thickness}
              strokeDasharray={`${dash} ${C - dash}`} strokeDashoffset={-acc} transform={`rotate(-90 ${size / 2} ${size / 2})`}
              onMouseEnter={() => onActive && onActive(it.id)} onMouseLeave={() => onActive && onActive(null)} />
          );
          acc += len;
          return el;
        })}
      </svg>
      <div className="donut-c">{children}</div>
    </div>
  );
}

/**
 * A ring of dots that fills counter-clockwise (right-to-left reading). The fill is tweened, not stepped:
 * each dot swells in with a small overshoot as the leading edge passes it, a soft glow rides the edge,
 * and once settled a faint highlight travels the lit arc now and then.
 */
const backOut = (k) => { const c = 1.5; const x = k - 1; return 1 + (c + 1) * x * x * x + c * x * x; };
export function DotRing({ value, size = 188, dots = 56, children, tone }) {
  const r = size / 2 - 9;
  const v = Math.max(0, Math.min(1, value || 0));
  const p = useTween(v, { duration: 1500, delay: 120 });
  const P = p * dots;
  const rOff = 2.1, rOn = 3.5;
  const pos = (i) => { const a = -Math.PI / 2 - (i / dots) * 2 * Math.PI; return [size / 2 + r * Math.cos(a), size / 2 + r * Math.sin(a)]; };
  const head = P > 0.05 && P < dots - 0.05 ? pos(Math.min(dots - 1, Math.max(0, P - 0.5))) : null;
  const gid = 'drg' + size + dots;
  return (
    <div className={cx('dotring', tone && 'dotring-' + tone, Math.abs(p - v) < 0.002 && 'is-settled')} style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} aria-hidden="true">
        <defs>
          <radialGradient id={gid}><stop offset="0" stopColor="#ff8a4c" stopOpacity="0.85" /><stop offset="0.45" stopColor="#ff6b2c" stopOpacity="0.28" /><stop offset="1" stopColor="#ff6b2c" stopOpacity="0" /></radialGradient>
        </defs>
        {Array.from({ length: dots }, (_, i) => {
          const [x, y] = pos(i);
          const f = Math.max(0, Math.min(1, P - i));
          return (
            <g key={i}>
              <circle cx={x} cy={y} r={rOff} className="dr-off" />
              {f > 0 ? <circle cx={x} cy={y} r={rOff + (rOn - rOff) * backOut(f)} className="dr-on" opacity={Math.min(1, f * 1.6)} style={{ '--i': i }} /> : null}
            </g>
          );
        })}
        {head ? <circle cx={head[0]} cy={head[1]} r={11} fill={`url(#${gid})`} className="dr-glow" /> : null}
      </svg>
      <div className="dotring-c">{children}</div>
    </div>
  );
}

/** Dot-matrix days: one column per day of the month, dots rise with what was spent. */
export function DotDays({ byDay, dim, today, rows = 8, picked, onPick, labelFor }) {
  const vals = Object.values(byDay);
  const max = Math.max(1, ...vals);
  return (
    <div className="dotdays" style={{ '--dim': dim }} role="group" aria-label="الصرف اليومي">
      {Array.from({ length: dim }, (_, i) => {
        const d = i + 1, v = byDay[d] || 0;
        const n = v > 0 ? Math.max(1, Math.round((v / max) * rows)) : 0;
        const future = today != null && d > today;
        return (
          <button key={d} type="button" className={cx('dd-col', d === today && 'is-today', future && 'is-future', picked === d && 'is-picked')}
            onClick={() => onPick && onPick(picked === d ? null : d)} aria-pressed={picked === d}
            aria-label={labelFor ? labelFor(d, v) : digits(String(d))} disabled={future}>
            {Array.from({ length: rows }, (_, j) => <i key={j} className={rows - j <= n ? 'on' : ''} />)}
            <span className="dd-n">{d === 1 || d % 5 === 0 || d === today ? digits(String(d)) : ''}</span>
          </button>
        );
      })}
    </div>
  );
}

/** How a month's money moved: income at the top, each outflow steps down, the result at the bottom. */
export function Waterfall({ start, steps, result }) {
  let run = start;
  const rows = [{ label: 'الدخل المقبوض', from: 0, to: start, kind: 'start', v: start }];
  steps.forEach((s) => { rows.push({ label: s.label, from: run + s.v, to: run, kind: s.save ? 'save' : 'step', v: s.v }); run += s.v; });
  rows.push({ label: result < 0 ? 'العجز' : 'اللي بقى', from: Math.min(0, result), to: Math.max(0, result), kind: result < 0 ? 'neg' : 'pos', v: result });
  const lo = Math.min(0, ...rows.map((r) => Math.min(r.from, r.to)));
  const hi = Math.max(1, ...rows.map((r) => Math.max(r.from, r.to)));
  const pos = (x) => ((x - lo) / (hi - lo)) * 100;
  return (
    <div className="wf" role="list">
      {rows.map((r, i) => (
        <div key={i} className={cx('wf-row', 'wf-' + r.kind)} role="listitem">
          <span className="wf-label">{r.label}</span>
          <span className="wf-track">
            {lo < 0 ? <i className="wf-zero" style={{ insetInlineStart: pos(0) + '%' }} /> : null}
            <span className="wf-bar" style={{ insetInlineStart: pos(Math.min(r.from, r.to)) + '%', width: Math.max(0.6, pos(Math.max(r.from, r.to)) - pos(Math.min(r.from, r.to))) + '%' }} />
          </span>
          <span className="wf-v">{ltr((r.v < 0 ? '−' : r.kind === 'start' ? '' : '+') + fmt(Math.abs(r.v)))}</span>
        </div>
      ))}
    </div>
  );
}

/** Tiny line with an emphasised end point. Right-to-left: the latest value sits on the left. */
export function Spark({ values, w = 140, height = 40, className, label }) {
  if (!values || values.length < 2) return null;
  const min = Math.min(...values), max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [w - 4 - (i / (values.length - 1)) * (w - 8), height - 5 - ((v - min) / span) * (height - 10)]);
  const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');
  const last = pts[pts.length - 1];
  return (
    <svg className={cx('spark', className)} viewBox={`0 0 ${w} ${height}`} width={w} height={height} role="img" aria-label={label}>
      <path d={d + `L${last[0]} ${height}L${pts[0][0]} ${height}Z`} className="spark-area" />
      <path d={d} className="spark-line" />
      <circle cx={last[0]} cy={last[1]} r={4} className="spark-dot" />
    </svg>
  );
}

/** One whole split into labelled parts (needs / wants / savings), with an optional target tick per boundary. */
export function SplitBar({ parts, total }) {
  const t = total || parts.reduce((s, p) => s + Math.max(0, p.v), 0) || 1;
  return (
    <div className="split">
      <div className="split-bar">
        {parts.map((p) => {
          const w = (Math.max(0, p.v) / t) * 100;
          return w > 0 ? <span key={p.id} className={'split-part ' + p.cls} style={{ width: w + '%' }}>{w >= 14 ? <b>{pct(w)}</b> : null}</span> : null;
        })}
      </div>
      <div className="split-legend">
        {parts.map((p) => (
          <span key={p.id} className="legend-item"><i className={'sw ' + p.cls} />{p.label} <b>{pct((Math.max(0, p.v) / t) * 100)}</b>{p.target != null ? <em> · الهدف {pct(p.target)}</em> : null}</span>
        ))}
      </div>
    </div>
  );
}
