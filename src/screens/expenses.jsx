/** @jsx h */
/** @jsxFrag Fragment */
const { createElement: h, Fragment, useState, useMemo, useEffect } = React;
import { Icon } from '../icons.jsx';
import { useApp } from '../appctx.js';
import { Amount, Ticker, Delta, Bar, MonthSwitch, Chip, cx } from '../ui.jsx';
import { Header, DemoBanner } from '../shell.jsx';
import { DotDays, Donut } from '../charts.jsx';
import { TxRow } from './common.jsx';
import { JamSection } from './jam.jsx';
import { compare, forecast, catName, catIcon, catAvg, catProjection, txIQD } from '../calc.js';
import { fmt, digits, pct, ymName, ymLabel, relDay, compact, dayOf, daysInMonth, WEEKDAYS, weekday, ltr } from '../util.js';

export function Expenses() {
  const app = useApp();
  const { ctx, hide } = app;
  const [ym, setYm] = useState(app.params.ym || ctx.ym);
  // the «+» button adds to the month shown here (only for the live page, not one sliding in)
  useEffect(() => { if (app.route !== 'expenses') return undefined; app.viewMonth(ym); return () => app.viewMonth(null); }, [ym, app.route]);
  const [day, setDay] = useState(app.params.day || null);
  const [cat, setCat] = useState(app.params.cat || null);
  const [kind, setKind] = useState('exp');
  const [q, setQ] = useState('');
  const [active, setActive] = useState(null);
  const minYm = ctx.dataMonths[0] || ctx.ym;
  const s = ctx.stats[ym] || ctx.stats[ctx.ym];
  const isCur = ym === ctx.ym;
  const cmp = compare(ctx, ym);
  const fc = isCur ? forecast(ctx) : null;
  const items = Object.entries(s.byCat).sort((a, b) => b[1] - a[1]);
  const donutItems = items.slice(0, 5).map(([id, v]) => ({ id, label: catName(ctx, id), v }));
  const rest = items.slice(5).reduce((a, [, v]) => a + v, 0);
  if (rest > 0) donutItems.push({ id: 'rest', label: 'باقي الأقسام', v: rest });
  const shownCat = active || cat;
  const list = useMemo(() => s.txs.filter((t) => {
    if (kind === 'exp' && t.k !== 'exp' && t.k !== 'jam') return false;
    if (cat && t.cat !== cat) return false;
    if (day && dayOf(t.d) !== day) return false;
    if (q) {
      const hay = (t.n || '') + ' ' + (t.k === 'exp' ? catName(ctx, t.cat) : '') + ' ' + ((ctx.p.sources[t.src] && ctx.p.sources[t.src].name) || '');
      if (!hay.includes(q.trim())) return false;
    }
    return true;
  }), [s, cat, day, q, kind]);
  const groups = [];
  list.forEach((t) => { const g = groups[groups.length - 1]; if (g && g.d === t.d) g.items.push(t); else groups.push({ d: t.d, items: [t] }); });
  const sel = shownCat && shownCat !== 'rest' ? { v: s.byCat[shownCat] || 0, avg: catAvg(ctx, ym, shownCat), name: catName(ctx, shownCat), budget: ctx.catMap[shownCat] && ctx.catMap[shownCat].budget } : null;
  return (
    <div className="page">
      <Header title="المصاريف">
        <MonthSwitch ym={ym} onChange={(k) => { setYm(k); setDay(null); }} min={minYm} max={ctx.ym} />
      </Header>
      <DemoBanner />
      <div className="grid">
        <div className="card span-5 exp-sum">
          <span className="lbl">{isCur ? 'صرفت لحد اليوم' : 'صرفت بـ ' + ymName(ym)}</span>
          <Ticker v={s.exp} size="xl" hide={hide} />
          {cmp.exp && cmp.hasPrev ? (
            <p className="cmp-line">
              {isCur ? 'مقارنة بنفس الفترة من ' + ymName(cmp.prev) : 'مقارنة بـ ' + ymName(cmp.prev)}
              <Delta diff={cmp.exp.diff} p={cmp.exp.pct} good="down" />
            </p>
          ) : null}
          {ctx.budget ? (
            <>
              <Bar v={s.exp} max={ctx.budget} tone={s.exp > ctx.budget ? 'acc' : undefined} label="من الميزانية" />
              <p className="hint">{pct((s.exp / ctx.budget) * 100)} من ميزانية الشهر ({fmt(ctx.budget)} د.ع){s.exp > ctx.budget ? '، عبرتها بـ ' + fmt(s.exp - ctx.budget) : ''}.</p>
            </>
          ) : null}
          {s.jamOut > 0 ? (
            <p className="exp-jam"><Icon name="jamiya" size={16} /><span>{'+ الجمعية ' + (hide ? '•••' : fmt(s.jamOut)) + ' — طلع من جيبك ' + (hide ? '•••' : fmt(s.exp + s.jamOut)) + ' د.ع'}</span></p>
          ) : null}
          {fc ? (
            <div className={cx('forecast', fc.projNet < 0 && 'is-bad')}>
              <Icon name={fc.projNet < 0 ? 'trend-down' : 'gauge'} size={18} />
              <span>بهالمعدل تصرف آخر الشهر حوالي <b>{compact(fc.projExp)}</b>{fc.projNet < 0 ? '، ويصير عجز ' + compact(-fc.projNet) : '، ويبقى ' + compact(fc.projNet) + ' بعد الادخار'}.</span>
            </div>
          ) : null}
        </div>

        <div className="card span-7">
          <div className="card-head"><h2>كل يوم بيومه</h2>{day ? <button type="button" className="link" onClick={() => setDay(null)}>كل الأيام</button> : <span className="card-note">اضغط يوم حتى تشوف مصاريفه</span>}</div>
          <DotDays byDay={s.byDay} dim={daysInMonth(ym)} today={isCur ? ctx.day : null} picked={day} onPick={setDay}
            labelFor={(d, v) => digits(String(d)) + ' ' + ymName(ym) + ': ' + fmt(v) + ' د.ع'} />
          <div className="dd-legend">
            <span><i className="sw sw-dot" />يوم</span>
            {isCur ? <span><i className="sw sw-dot is-acc" />اليوم</span> : null}
            <span>أعلى يوم: {(() => { const e = Object.entries(s.byDay).sort((a, b) => b[1] - a[1])[0]; return e ? digits(e[0]) + ' ' + ymName(ym) + ' (' + compact(e[1]) + ')' : '—'; })()}</span>
          </div>
        </div>

        {isCur ? <JamSection /> : null}

        <div className="card span-5 where">
          <div className="card-head"><h2>وين راحت فلوسك</h2>{cat ? <button type="button" className="link" onClick={() => setCat(null)}>كل الأقسام</button> : null}</div>
          {items.length ? (
            <>
              <div className="where-donut">
                <Donut items={donutItems} active={shownCat} onActive={setActive}>
                  {sel ? (<><small>{sel.name}</small><b>{hide ? '•••' : compact(sel.v)}</b><small>{pct((sel.v / Math.max(1, s.exp)) * 100)}</small></>) : (<><small>المجموع</small><b>{hide ? '•••' : compact(s.exp)}</b><small>{digits(String(s.txs.filter((t) => t.k === 'exp').length))} مصروف</small></>)}
                </Donut>
              </div>
              <div className="cat-list" role="list">
                {items.map(([id, v], i) => {
                  const avg = catAvg(ctx, ym, id);
                  const b = ctx.catMap[id] && ctx.catMap[id].budget;
                  const ref = isCur ? catProjection(ctx, ym, id) : v;
                  const gap = avg != null ? ref - avg : 0;
                  return (
                    <button key={id} type="button" role="listitem" className={cx('cat-row', cat === id && 'is-on', i === 0 && 'is-top')}
                      onMouseEnter={() => setActive(id)} onMouseLeave={() => setActive(null)} onClick={() => setCat(cat === id ? null : id)}>
                      <span className={cx('cat-ic', i === 0 && 'ic-acc')}><Icon name={catIcon(ctx, id)} size={18} /></span>
                      <span className="cat-text">
                        <span className="cat-name">{catName(ctx, id)}</span>
                        <span className="cat-sub">{pct((v / Math.max(1, s.exp)) * 100)}{avg != null ? ' · معدلك ' + compact(avg) : ''}</span>
                      </span>
                      <span className="cat-v">
                        <Amount v={v} hide={hide} />
                        {avg != null && Math.abs(gap) >= 5000 ? <small className={gap > 0 ? 'up' : 'down'} title={isCur ? 'المتوقع آخر الشهر مقارنة بمعدلك' : 'مقارنة بمعدلك'}>{ltr((gap > 0 ? '+' : '−') + compact(Math.abs(gap)))}</small> : null}
                      </span>
                      {b ? <span className="cat-cap"><Bar v={v} max={b} thin tone={v > b ? 'acc' : undefined} label={'من سقف ' + catName(ctx, id)} /><small className={v > b ? 'acc' : ''}>{v > b ? 'عبرت السقف ' + compact(b) : 'السقف ' + compact(b)}</small></span> : null}
                    </button>
                  );
                })}
              </div>
            </>
          ) : <p className="hint">ماكو مصاريف بهذا الشهر.</p>}
        </div>

        <div className="card span-7 list-card">
          <div className="list-tools">
            <label className="search" htmlFor="exp-q">
              <Icon name="search" size={18} />
              <input id="exp-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="دوّر: غداء، بانزين…" />
            </label>
            <div className="chips-row">
              <Chip small active={kind === 'exp'} onClick={() => setKind('exp')}>المصاريف</Chip>
              <Chip small active={kind === 'all'} onClick={() => setKind('all')}>كل الحركات</Chip>
              {cat ? <Chip small active onClick={() => setCat(null)} icon="close">{catName(ctx, cat)}</Chip> : null}
              {day ? <Chip small active onClick={() => setDay(null)} icon="close">{digits(String(day)) + ' ' + ymName(ym)}</Chip> : null}
            </div>
          </div>
          {groups.length ? groups.map((g) => {
            const tot = g.items.filter((t) => t.k === 'exp' || t.k === 'jam').reduce((a, t) => a + txIQD(t, ctx.rate), 0);
            return (
              <div key={g.d} className="day-group">
                <div className="day-head"><span>{relDay(g.d, ctx.today)}</span>{tot ? <span>{hide ? '•••' : ltr('−' + fmt(tot))}</span> : null}</div>
                <div className="list" role="list">{g.items.map((t) => <TxRow key={t.id} t={t} showDate={false} />)}</div>
              </div>
            );
          }) : <p className="hint center">ماكو حركات تطابق البحث.</p>}
        </div>
      </div>
    </div>
  );
}
