// Everything the screens show is derived here from the raw ledger: no stored totals.
import {
  fmt, fmtUSD, compact, pct, digits, todayISO, ymOf, ymAdd, ymLabel, ymName, ymShort, daysInMonth, dayOf, weekday,
  addDays, WEEKDAYS, sum, roundTo, plural, decimal, ltr, ymDiff,
} from './util.js';

export const rateOf = (p) => ((p && p.usdPer100) || 145000) / 100;
export const txIQD = (t, rate) => (t.c === 'USD' ? t.a * (t.r || rate) : t.a);

const live = (obj) => Object.entries(obj || {}).filter(([, v]) => v && typeof v === 'object' && !v.archived).map(([id, v]) => Object.assign({ id }, v));
const byOrder = (a, b) => (a.order || 99) - (b.order || 99) || String(a.name).localeCompare(String(b.name));
export const listSources = (p) => live(p.sources).sort(byOrder);
export const listCategories = (p, withHidden) => live(p.categories).filter((c) => withHidden || !c.hidden).sort(byOrder);
export const listJars = (p) => live(p.jars).sort(byOrder);
export const listBills = (p) => live(p.bills).sort((a, b) => (a.day || 1) - (b.day || 1));
export const listJams = (p) => live(p.jamiyas).sort(byOrder);

function monthStats(months, p, ym, rate, sources, catMap, debtsMap) {
  const doc = months[ym] || null;
  const plan = (doc && doc.plan) || {};
  const txs = doc
    ? Object.entries(doc.tx || {}).filter(([, t]) => t && typeof t === 'object' && t.k).map(([id, t]) => Object.assign({ id, ym }, t))
    : [];
  txs.sort((a, b) => (b.d + (b.t || '')).localeCompare(a.d + (a.t || '')) || (b.at || 0) - (a.at || 0));
  const bySource = {};
  for (const s of sources) bySource[s.id] = { id: s.id, exp: plan[s.id] != null ? plan[s.id] : s.expected || 0, rec: 0, list: [] };
  let inc = 0, exp = 0, save = 0, debtOut = 0, debtIn = 0, adj = 0, jamOut = 0, jamIn = 0, smallCount = 0, smallSum = 0, biggest = null;
  const byCat = {}, catCount = {}, byDay = {}, byWeekday = [0, 0, 0, 0, 0, 0, 0], billsPaid = {};
  for (const t of txs) {
    const v = txIQD(t, rate);
    if (t.k === 'exp') {
      exp += v;
      byCat[t.cat] = (byCat[t.cat] || 0) + v;
      catCount[t.cat] = (catCount[t.cat] || 0) + 1;
      const dd = dayOf(t.d);
      byDay[dd] = (byDay[dd] || 0) + v;
      byWeekday[weekday(t.d)] += v;
      if (v < 10000) { smallCount++; smallSum += v; }
      if (!biggest || v > biggest.v) biggest = Object.assign({ v }, t);
      if (t.bill) billsPaid[t.bill] = (billsPaid[t.bill] || 0) + v;
    } else if (t.k === 'inc') {
      inc += v;
      if (!bySource[t.src]) bySource[t.src] = { id: t.src, exp: 0, rec: 0, list: [], orphan: true };
      bySource[t.src].rec += v;
      bySource[t.src].list.push(t);
    } else if (t.k === 'save') save += v;
    else if (t.k === 'unsave') save -= v;
    else if (t.k === 'lend') debtOut += v;
    else if (t.k === 'borrow') debtIn += v;
    else if (t.k === 'repay') {
      const d = debtsMap[t.debt];
      if (d && d.dir === 'owe') debtOut += v; else debtIn += v;
    } else if (t.k === 'adj') adj += t.a;
    else if (t.k === 'jam') jamOut += v;
    else if (t.k === 'jamin') jamIn += v;
  }
  const srcList = Object.values(bySource);
  srcList.forEach((s) => { s.rem = Math.max(0, s.exp - s.rec); s.over = Math.max(0, s.rec - s.exp); });
  let needs = 0, wants = 0;
  for (const [c, v] of Object.entries(byCat)) { if (catMap[c] && catMap[c].kind === 'need') needs += v; else wants += v; }
  return {
    ym, hasDoc: !!doc, txs, inc, incExp: sum(srcList, (s) => s.exp), incRem: sum(srcList, (s) => s.rem), bySource,
    exp, byCat, catCount, byDay, byWeekday, billsPaid, save, debtOut, debtIn, adj, jamOut, jamIn,
    net: inc - exp - save - jamOut + jamIn, smallCount, smallSum, biggest, needs, wants,
    saveRate: inc > 0 ? (save / inc) * 100 : 0, count: txs.length,
  };
}

/** Totals up to and including day `day` of month `ym` (fair month-to-date comparisons). */
export function untilDay(ctx, ym, day) {
  const s = ctx.stats[ym];
  if (!s) return { inc: 0, exp: 0, save: 0, byCat: {} };
  let inc = 0, exp = 0, save = 0;
  const byCat = {};
  for (const t of s.txs) {
    if (dayOf(t.d) > day) continue;
    const v = txIQD(t, ctx.rate);
    if (t.k === 'inc') inc += v;
    else if (t.k === 'exp') { exp += v; byCat[t.cat] = (byCat[t.cat] || 0) + v; }
    else if (t.k === 'save') save += v;
    else if (t.k === 'unsave') save -= v;
  }
  return { inc, exp, save, byCat };
}

export function compute(st, today = todayISO()) {
  const p = st.profile;
  if (!p) return null;
  const rate = rateOf(p);
  const ym = ymOf(today);
  const day = dayOf(today);
  const dim = daysInMonth(ym);
  const sources = listSources(p);
  const cats = listCategories(p);
  const catMap = Object.assign({}, p.categories || {});
  const jars = listJars(p);
  const debtsMap = Object.fromEntries(Object.entries(st.debts || {}).filter(([, d]) => d));
  const keys = Object.keys(st.months || {}).filter((k) => /^\d{4}-\d{2}$/.test(k));
  const set = new Set(keys);
  set.add(ym);
  const sorted = [...set].filter((k) => k <= ym).sort();
  const stats = {};
  for (const k of [...set].sort()) stats[k] = monthStats(st.months || {}, p, k, rate, sources, catMap, debtsMap);
  const dataMonths = sorted.filter((k) => stats[k].count > 0);

  // balances
  let balance = Number(p.opening) || 0;
  const jarBal = {};
  jars.forEach((j) => { jarBal[j.id] = 0; });
  const paidByDebt = {};
  for (const k of Object.keys(stats)) {
    const s = stats[k];
    balance += s.inc - s.exp - s.save + s.debtIn - s.debtOut + s.adj - s.jamOut + s.jamIn;
    for (const t of s.txs) {
      if (t.k === 'save' || t.k === 'unsave') jarBal[t.jar] = (jarBal[t.jar] || 0) + (t.k === 'save' ? t.a : -t.a);
      if (t.k === 'repay') {
        const p = paidByDebt[t.debt] || (paidByDebt[t.debt] = { iqd: 0, usd: 0 });
        p.iqd += txIQD(t, rate);
        p.usd += t.c === 'USD' ? t.a : t.a / rate;
      }
    }
  }
  const jarList = jars.map((j) => {
    const amt = jarBal[j.id] || 0;
    const iqd = j.cur === 'USD' ? amt * rate : amt;
    return Object.assign({}, j, { amt, iqd, usd: j.cur === 'USD' ? amt : amt / rate });
  });
  const heldIQD = sum(jarList.filter((j) => j.cur !== 'USD'), (j) => j.amt);
  const heldUSD = sum(jarList.filter((j) => j.cur === 'USD'), (j) => j.amt);
  const savingsIQD = heldIQD + heldUSD * rate;
  const debts = Object.entries(debtsMap).map(([id, d]) => {
    // A debt keeps its own currency: amount, paid and left are in it; leftIQD feeds the dinar totals.
    const cur = d.cur === 'USD' ? 'USD' : 'IQD';
    const pb = paidByDebt[id] || { iqd: 0, usd: 0 };
    const paid = cur === 'USD' ? Math.round(pb.usd * 100) / 100 : pb.iqd;
    const left = Math.max(0, (d.amount || 0) - paid);
    return Object.assign({ id }, d, { cur, paid, left, paidIQD: pb.iqd, leftIQD: cur === 'USD' ? left * rate : left });
  }).sort((a, b) => (b.created || '').localeCompare(a.created || ''));
  // An isolated debt (old and open-ended, paid off whenever there's spare money) is tracked on its own:
  // it stays out of the headline totals, commitments and alerts. Its repayments still leave your cash.
  const liveDebts = debts.filter((d) => !d.isolated);
  const isolated = debts.filter((d) => d.isolated);
  const owedToMe = sum(liveDebts.filter((d) => d.dir !== 'owe'), (d) => d.leftIQD);
  const iOwe = sum(liveDebts.filter((d) => d.dir === 'owe'), (d) => d.leftIQD);
  const isoOwe = sum(isolated.filter((d) => d.dir === 'owe'), (d) => d.leftIQD);
  const isoOwed = sum(isolated.filter((d) => d.dir !== 'owe'), (d) => d.leftIQD);
  const jams = listJams(p).map((j) => jamInfo(j, stats, today));
  const jamHeld = sum(jams, (j) => Math.max(0, j.position));
  const jamOwe = sum(jams, (j) => Math.max(0, -j.position));

  return {
    p, rate, today, ym, day, dim, daysLeft: dim - day, sources, cats, catMap, jars: jarList, debts, debtsMap,
    stats, sorted, dataMonths, balance, heldIQD, heldUSD, savingsIQD, savingsUSD: savingsIQD / rate,
    owedToMe, iOwe, isoOwe, isoOwed, jams, jamHeld, jamOwe, netWorth: balance + savingsIQD + owedToMe - iOwe + jamHeld - jamOwe,
    target: Number(p.savingsTarget) || 0, budget: Number(p.budget) || 0, bills: listBills(p),
  };
}

/**
 * A جمعية (rotating savings club): N members each pay the same share every month for N months, and each
 * month one member takes the whole pot. Before your turn the payments are money held for you inside the
 * جمعية; after it they repay what you received. Payments are 'jam' transactions (one per month, id
 * jm-<jamiya>-<YYYY-MM>), the pot is a 'jamin' transaction.
 */
export function jamInfo(j, stats, today) {
  const ym = ymOf(today);
  const N = Math.max(1, Math.round(Number(j.members) || 1));
  const amount = Number(j.amount) || 0;
  const start = /^\d{4}-\d{2}$/.test(j.start || '') ? j.start : ym;
  const end = ymAdd(start, N - 1);
  const turn = Math.min(N, Math.max(1, Math.round(Number(j.turn) || 1)));
  const turnYm = ymAdd(start, turn - 1);
  const pot = Number(j.pot) || amount * N;
  const from = /^\d{4}-\d{2}$/.test(j.since || '') && j.since > start ? j.since : start;
  const paidBefore = Math.max(0, Math.min(N, Math.round(j.paidBefore != null ? Number(j.paidBefore) : ymDiff(start, from))));
  const byMonth = {};
  let paidTx = 0, paidAmt = paidBefore * amount, recAmt = 0, recYm = null;
  for (const k of Object.keys(stats)) {
    for (const t of stats[k].txs) {
      if (t.jam !== j.id) continue;
      if (t.k === 'jam') { paidTx++; paidAmt += t.a; byMonth[k] = (byMonth[k] || 0) + t.a; } else if (t.k === 'jamin') { recAmt += t.a; recYm = recYm || k; }
    }
  }
  const receivedBefore = turnYm < from && j.receivedBefore !== false;
  if (!recAmt && receivedBefore) recAmt = pot;
  const paidCount = Math.min(N, paidBefore + paidTx);
  const left = Math.max(0, N - paidCount);
  const active = ym >= start && ym <= end;
  const thisPaid = !!byMonth[ym];
  const schedule = Array.from({ length: N }, (_, i) => {
    const m = ymAdd(start, i);
    const paid = m < from ? i < paidBefore : !!byMonth[m];
    const state = paid ? 'paid' : m < ym ? 'missed' : m === ym ? 'due' : 'future';
    return { n: i + 1, ym: m, paid, state, turn: i + 1 === turn, amount: byMonth[m] || amount };
  });
  return Object.assign({}, j, {
    N, amount, start, end, turn, turnYm, pot, from, paidBefore, paidCount, paidAmt, left, leftAmt: left * amount,
    received: recAmt > 0, recAmt, recYm, receivedBefore, position: paidAmt - recAmt, active, thisPaid,
    monthAmt: thisPaid ? byMonth[ym] : active && left > 0 ? amount : 0,
    toTurn: ymDiff(ym, turnYm), toEnd: ymDiff(ym, end), schedule, missed: schedule.filter((x) => x.state === 'missed').length,
    done: left === 0 && recAmt > 0, dueDay: Math.min(Math.max(1, Math.round(Number(j.day) || 1)), daysInMonth(ym)),
  });
}
/** The month's share still to come out of your hand for every active جمعية (paid or not yet). */
export const jamMonth = (ctx) => sum(ctx.jams, (j) => j.monthAmt);

export const catName = (ctx, id) => (ctx.catMap[id] && ctx.catMap[id].name) || 'بدون قسم';
export const catIcon = (ctx, id) => (ctx.catMap[id] && ctx.catMap[id].icon) || 'dots';
export const srcName = (ctx, id) => { const s = ctx.p.sources && ctx.p.sources[id]; return (s && s.name) || 'مصدر محذوف'; };
export const isPast = (ctx, ym) => ym < ctx.ym;

/** Average of a month-level measure over the `n` complete months before `ym` that have data. */
export function avgBefore(ctx, ym, n, f) {
  const prev = ctx.dataMonths.filter((k) => k < ym).slice(-n);
  if (!prev.length) return null;
  return sum(prev, (k) => f(ctx.stats[k])) / prev.length;
}
export function catAvg(ctx, ym, cat, n = 3) { return avgBefore(ctx, ym, n, (s) => s.byCat[cat] || 0); }

/** This month against the previous one: same-day (fair) and full-month. */
export function compare(ctx, ym = ctx.ym) {
  const prev = ymAdd(ym, -1);
  const s = ctx.stats[ym], ps = ctx.stats[prev];
  const current = ym === ctx.ym;
  const cut = current ? ctx.day : daysInMonth(ym);
  const now = current ? untilDay(ctx, ym, cut) : { inc: s.inc, exp: s.exp, save: s.save };
  const before = ps && ps.count ? untilDay(ctx, prev, Math.min(cut, daysInMonth(prev))) : null;
  const delta = (a, b) => (b == null ? null : { diff: a - b, pct: b ? ((a - b) / b) * 100 : null });
  return {
    ym, prev, current, cut, now,
    hasPrev: !!(ps && ps.count),
    inc: delta(now.inc, before && before.inc), exp: delta(now.exp, before && before.exp), save: delta(now.save, before && before.save),
    prevFull: ps ? { inc: ps.inc, exp: ps.exp, save: ps.save } : null,
  };
}

/** Bills due in a month: monthly ones always, an every-N one when N months have passed since it was last paid. */
export function billsDue(ctx, ym) {
  const s = ctx.stats[ym];
  return ctx.bills.filter((b) => {
    // A temporary bill (an installment, a subscription with an end) only runs from its start for its months.
    if (!b.months) return true;
    const start = /^\d{4}-\d{2}$/.test(b.start || '') ? b.start : ym;
    return ym >= start && ym <= ymAdd(start, b.months - 1);
  }).map((b) => {
    const every = Math.max(1, Math.round(b.every || 1));
    const paidAmt = (s && s.billsPaid[b.id]) || 0;
    let due = every === 1 || paidAmt > 0;
    if (!due) {
      due = true;
      for (let i = 1; i < every; i++) { const m = ctx.stats[ymAdd(ym, -i)]; if (m && m.billsPaid[b.id]) { due = false; break; } }
    }
    const iqd = b.cur === 'USD' ? b.amount * ctx.rate : b.amount;
    const end = b.months ? ymAdd(/^\d{4}-\d{2}$/.test(b.start || '') ? b.start : ym, b.months - 1) : null;
    return Object.assign({}, b, { iqd, paid: paidAmt > 0, paidAmt, due, end, monthsLeft: end ? ymDiff(ym, end) + 1 : null });
  }).filter((b) => b.due);
}

/** Where will this month's money go: the plan from expected income down to a daily allowance. */
/** Everything due this month: bills, the جمعية share and installments on debts you owe. Amounts in IQD. */
export function commitments(ctx) {
  const s = ctx.stats[ctx.ym];
  const items = billsDue(ctx, ctx.ym).map((b) => ({ kind: 'bill', id: b.id, name: b.name, amount: b.iqd, paid: b.paid, day: Math.max(1, b.day || 1), b }));
  ctx.jams.filter((j) => j.active && !j.done).forEach((j) => items.push({ kind: 'jam', id: j.id, name: j.name || 'الجمعية', amount: j.thisPaid ? j.monthAmt : j.amount, paid: !!j.thisPaid, day: j.dueDay, j }));
  const paidNow = {};
  s.txs.forEach((t) => { if (t.k === 'repay' && t.debt) paidNow[t.debt] = (paidNow[t.debt] || 0) + txIQD(t, ctx.rate); });
  ctx.debts.filter((d) => !d.isolated && d.dir === 'owe' && d.monthly > 0 && (d.left > 0 || paidNow[d.id])).forEach((d) => {
    const due = Math.min(d.monthly, d.left + (paidNow[d.id] || 0));
    items.push({ kind: 'debt', id: d.id, name: d.person, amount: due, paid: (paidNow[d.id] || 0) >= due - 1, paidAmt: paidNow[d.id] || 0, day: d.due ? Math.min(dayOf(d.due), daysInMonth(ctx.ym)) : null, d });
  });
  const left = items.filter((i) => !i.paid);
  return { items, left, leftAmt: sum(left, (i) => i.amount), total: sum(items, (i) => i.amount), paidAmt: sum(items.filter((i) => i.paid), (i) => i.amount) };
}

export function plan(ctx) {
  const s = ctx.stats[ctx.ym];
  const income = Math.max(s.incExp, s.inc);
  const due = billsDue(ctx, ctx.ym);
  const bills = sum(due, (b) => (b.paid ? b.paidAmt : b.iqd));
  const installments = sum(ctx.debts.filter((d) => !d.isolated && d.dir === 'owe' && d.monthly && d.left > 0), (d) => Math.min(d.monthly, d.left) * (d.cur === 'USD' ? ctx.rate : 1));
  const jam = jamMonth(ctx);
  const saving = (income * ctx.target) / 100;
  const free = income - bills - installments - jam - saving;
  const spentVariable = Math.max(0, s.exp - sum(due, (b) => b.paidAmt));
  const freeLeft = free - spentVariable;
  const perDay = freeLeft > 0 ? Math.floor(freeLeft / Math.max(1, ctx.daysLeft + 1) / 250) * 250 : 0;
  return { income, bills, installments, jam, saving, free, spentVariable, freeLeft, perDay };
}

/** Month-end projection for one category. Frequent everyday spending runs at its pace (blended with history early in
 * the month); lumpy categories (a payment or two a month, like family support or a repair) are taken at their usual size. */
export function catProjection(ctx, ym, id) {
  const s = ctx.stats[ym];
  const v = (s && s.byCat[id]) || 0;
  if (ym !== ctx.ym) return v;
  const avg = catAvg(ctx, ym, id);
  const cnt = avgBefore(ctx, ym, 3, (x) => x.catCount[id] || 0);
  if ((cnt != null ? cnt : (s && s.catCount[id]) || 0) <= 3) return Math.max(v, avg || 0);
  const w = Math.min(1, ctx.day / 14);
  const pace = v / Math.max(1, ctx.day);
  const hist = avg != null ? avg / ctx.dim : pace;
  return v + (pace * w + hist * (1 - w)) * ctx.daysLeft;
}

/** Month-end forecast: each category projected on its own, unpaid bills added, income at what is still expected. */
export function forecast(ctx) {
  const s = ctx.stats[ctx.ym];
  const due = billsDue(ctx, ctx.ym);
  const upcoming = sum(due.filter((b) => !b.paid), (b) => b.iqd);
  const ids = new Set(Object.keys(s.byCat));
  ctx.dataMonths.filter((k) => k < ctx.ym).slice(-3).forEach((k) => Object.keys(ctx.stats[k].byCat).forEach((c) => ids.add(c)));
  const byCat = {};
  let total = 0;
  ids.forEach((c) => { byCat[c] = catProjection(ctx, ctx.ym, c); total += byCat[c]; });
  const projExp = Math.max(total, s.exp + upcoming);
  const daily = ctx.daysLeft > 0 ? Math.max(0, projExp - s.exp - upcoming) / ctx.daysLeft : 0;
  const projInc = s.inc + s.incRem;
  const projSave = Math.max(s.save, (projInc * ctx.target) / 100);
  const jam = jamMonth(ctx);
  const projNet = projInc - projExp - projSave - jam + s.jamIn;
  const capDaily = projNet < 0 ? plan(ctx).perDay : null;
  return { projExp, projInc, projSave, projNet, daily, upcoming, capDaily, byCat, jam };
}

/** How a deficit (or surplus) came about in a month: a waterfall and its drivers. */
export function deficit(ctx, ym) {
  const s = ctx.stats[ym];
  const cats = Object.entries(s.byCat).sort((a, b) => b[1] - a[1]);
  const top = cats.slice(0, 5);
  const rest = sum(cats.slice(5), (c) => c[1]);
  const steps = top.map(([id, v]) => ({ id, label: catName(ctx, id), v: -v }));
  if (rest > 0) steps.push({ id: 'rest', label: 'باقي الأقسام', v: -rest });
  if (s.save > 0) steps.push({ id: 'save', label: 'الادخار', v: -s.save, save: true });
  if (s.jamOut > 0) steps.push({ id: 'jam', label: 'الجمعية', v: -s.jamOut, save: true });
  if (s.jamIn > 0) steps.push({ id: 'jamin', label: 'استلام الجمعية', v: s.jamIn });
  const result = s.inc - s.exp - s.save - s.jamOut + s.jamIn;
  const drivers = [];
  for (const src of Object.values(s.bySource)) {
    if (!(src.exp > 0 && src.rec < src.exp * 0.9)) continue;
    if (ym === ctx.ym) {
      const def = (ctx.p.sources && ctx.p.sources[src.id]) || {};
      if (!def.day || ctx.day <= def.day + 3) continue;
      if (ymOf(ctx.p.since || '') === ym && def.day < dayOf(ctx.p.since) && !src.rec) continue;
      drivers.push({ kind: 'income', label: 'لسه ما وصل كل دخل ' + srcName(ctx, src.id), v: src.exp - src.rec, note: 'قبضت ' + fmt(src.rec) + ' من ' + fmt(src.exp) + '، وموعده يوم ' + digits(String(def.day)) });
    } else drivers.push({ kind: 'income', label: 'دخل ' + srcName(ctx, src.id) + ' أقل من المتوقع', v: src.exp - src.rec, note: 'قبضت ' + fmt(src.rec) + ' من ' + fmt(src.exp) });
  }
  for (const [id, v] of cats) {
    const avg = catAvg(ctx, ym, id);
    if (avg != null && v - avg >= 40000 && v > avg * 1.25) drivers.push({ kind: 'cat', id, label: catName(ctx, id) + ' زاد عن معدلك', v: v - avg, note: fmt(v) + ' مقابل معدل ' + fmt(roundTo(avg, 1000)) });
  }
  if (s.biggest && s.biggest.v >= 200000 && (catAvg(ctx, ym, s.biggest.cat) || 0) < s.biggest.v * 0.6) {
    const already = drivers.some((d) => d.id === s.biggest.cat && d.v >= s.biggest.v * 0.6);
    if (!already) drivers.push({ kind: 'oneoff', label: 'مصروف كبير لمرة وحدة: ' + (s.biggest.n || catName(ctx, s.biggest.cat)), v: s.biggest.v, note: catName(ctx, s.biggest.cat) });
  }
  if (s.debtOut > 0) drivers.push({ kind: 'debt', label: 'ديون وأقساط طلعت من جيبك', v: s.debtOut, note: 'مو مصروف، بس قللت الكاش' });
  drivers.sort((a, b) => b.v - a.v);
  const shortfall = Math.max(0, s.exp + s.save + s.jamOut - s.inc - s.jamIn);
  const targetGap = Math.max(0, (s.inc * ctx.target) / 100 - Math.max(0, s.inc - s.exp));
  return { ym, start: s.inc, steps, result, deficit: shortfall, targetGap, drivers: drivers.slice(0, 5) };
}

/** Best and worst months, biggest expense, top category. */
export function records(ctx) {
  const months = ctx.dataMonths.map((k) => ctx.stats[k]);
  const done = months.filter((m) => m.ym < ctx.ym);
  const pick = (arr, f, dir) => arr.reduce((best, m) => (best == null || (dir > 0 ? f(m) > f(best) : f(m) < f(best)) ? m : best), null);
  const withInc = months.filter((m) => m.inc > 0);
  const bestInc = pick(withInc, (m) => m.inc, 1);
  const worstInc = pick(done.filter((m) => m.inc > 0), (m) => m.inc, -1);
  const maxExp = pick(months, (m) => m.exp, 1);
  const minExp = pick(done.filter((m) => m.exp > 0), (m) => m.exp, -1);
  const bestSave = pick(done.filter((m) => m.inc > 0), (m) => m.saveRate, 1);
  let biggest = null;
  months.forEach((m) => { if (m.biggest && (!biggest || m.biggest.v > biggest.v)) biggest = m.biggest; });
  const catTotals = {};
  months.forEach((m) => { for (const [c, v] of Object.entries(m.byCat)) catTotals[c] = (catTotals[c] || 0) + v; });
  const topCat = Object.entries(catTotals).sort((a, b) => b[1] - a[1])[0] || null;
  const srcBest = {};
  months.forEach((m) => { for (const s of Object.values(m.bySource)) if (!srcBest[s.id] || s.rec > srcBest[s.id].rec) srcBest[s.id] = { ym: m.ym, rec: s.rec }; });
  const avgInc = done.length ? sum(done, (m) => m.inc) / done.length : null;
  const avgExp = done.length ? sum(done, (m) => m.exp) / done.length : null;
  return { bestInc, worstInc, maxExp, minExp, bestSave, biggest, topCat, srcBest, avgInc, avgExp, monthsCount: months.length };
}

/** Health score 0–100 with its parts. */
export function health(ctx, ym = ctx.ym) {
  const s = ctx.stats[ym];
  const inc = Math.max(s.inc, 1);
  const parts = [];
  const saveScore = ctx.target > 0 ? Math.min(1, Math.max(0, s.saveRate / ctx.target)) : s.save > 0 ? 1 : 0.5;
  parts.push({ id: 'save', label: 'الادخار مقابل هدفك', score: saveScore, w: 30 });
  const budget = ctx.budget || s.incExp || inc;
  const isCur = ym === ctx.ym;
  const projected = isCur ? forecast(ctx).projExp : s.exp;
  const budgetScore = Math.max(0, Math.min(1, 1 - Math.max(0, projected - budget) / budget));
  parts.push({ id: 'budget', label: 'الالتزام بالميزانية', score: budgetScore, w: 25 });
  const collected = s.incExp > 0 ? Math.min(1, s.inc / s.incExp) : 1;
  parts.push({ id: 'income', label: 'قبض الدخل المتوقع', score: isCur ? Math.max(collected, Math.min(1, ctx.day / ctx.dim + 0.3)) : collected, w: 10 });
  const wantsTarget = (ctx.p.split && ctx.p.split.wants) || 30;
  const wantsShare = s.exp > 0 ? (s.wants / s.exp) * 100 : 0;
  parts.push({ id: 'wants', label: 'الكماليات ضمن حدها', score: wantsShare <= wantsTarget ? 1 : Math.max(0, 1 - (wantsShare - wantsTarget) / 40), w: 15 });
  const debtRatio = (ctx.iOwe + ctx.jamOwe) / Math.max(1, avgBefore(ctx, ctx.ym, 3, (x) => x.inc) || inc);
  parts.push({ id: 'debt', label: 'الديون اللي عليك', score: Math.max(0, 1 - debtRatio), w: 10 });
  const avgExp = avgBefore(ctx, ctx.ym, 3, (x) => x.exp) || s.exp || 1;
  const emergency = ctx.jars.find((j) => j.id === 'emergency');
  parts.push({ id: 'emergency', label: 'صندوق الطوارئ (' + digits('3') + ' أشهر)', score: Math.min(1, (emergency ? emergency.iqd : 0) / (avgExp * 3)), w: 10 });
  const score = Math.round(sum(parts, (x) => x.score * x.w));
  const label = score >= 80 ? 'ممتاز' : score >= 65 ? 'زين' : score >= 45 ? 'يحتاج انتباه' : 'خطر';
  return { score, label, parts };
}

const T = (n) => fmt(n) + ' د.ع';

/** Notifications: what changed, what is close to a limit, what is due. Stable ids so "seen" sticks. */
export function alerts(ctx) {
  const out = [];
  const N = ctx.p.notify || {};
  const s = ctx.stats[ctx.ym];
  const cmp = compare(ctx);
  const prevName = ymName(cmp.prev);
  if (N.income !== false && cmp.inc && (cmp.now.inc > 0 || cmp.inc.diff !== 0)) {
    const up = cmp.inc.diff >= 0;
    out.push({
      id: 'inc-' + ctx.ym + '-' + ctx.day, tone: up ? 'good' : 'warn', icon: up ? 'trend-up' : 'trend-down', route: 'income',
      title: up ? 'دخلك هذا الشهر أعلى من ' + prevName : 'دخلك هذا الشهر أقل من ' + prevName,
      body: 'لحد يوم ' + digits(ctx.day) + ': ' + T(cmp.now.inc) + '، ' + (up ? 'زيادة ' : 'نقص ') + T(Math.abs(cmp.inc.diff)) + (cmp.inc.pct != null ? ' (' + pct(cmp.inc.pct, true) + ')' : '') + ' عن نفس الفترة.',
    });
  }
  if (N.spending !== false && cmp.exp && cmp.now.exp > 0) {
    const up = cmp.exp.diff > 0;
    out.push({
      id: 'exp-' + ctx.ym + '-' + ctx.day, tone: up ? 'warn' : 'good', icon: up ? 'trend-up' : 'trend-down', route: 'expenses',
      title: up ? 'صرفك أكثر من ' + prevName : 'صرفك أقل من ' + prevName,
      body: 'لحد يوم ' + digits(ctx.day) + ': ' + T(cmp.now.exp) + '، ' + (up ? 'أكثر بـ ' : 'أقل بـ ') + T(Math.abs(cmp.exp.diff)) + (cmp.exp.pct != null ? ' (' + pct(cmp.exp.pct, true) + ')' : '') + '.',
    });
  }
  const todaySpent = s.byDay[ctx.day] || 0;
  const avgDaily = (avgBefore(ctx, ctx.ym, 3, (x) => x.exp) || 0) / 30;
  if (N.spending !== false && todaySpent > 0 && avgDaily > 0) {
    const diff = todaySpent - avgDaily;
    out.push({
      id: 'day-' + ctx.today + '-' + Math.round(todaySpent / 1000), tone: diff > 0 ? 'warn' : 'good', icon: 'calendar', route: 'expenses',
      title: 'اليوم صرفت ' + T(todaySpent),
      body: (diff > 0 ? 'أكثر من معدلك اليومي (' : 'أقل من معدلك اليومي (') + T(roundTo(avgDaily, 500)) + ') بـ ' + T(roundTo(Math.abs(diff), 500)) + ' (' + pct((diff / avgDaily) * 100, true) + ').',
    });
  }
  if (N.budget !== false) {
    for (const c of ctx.cats) {
      if (!c.budget) continue;
      const v = s.byCat[c.id] || 0;
      if (v >= c.budget) out.push({ id: 'over-' + c.id + '-' + ctx.ym, tone: 'warn', icon: 'alert', route: 'expenses', title: 'عبرت ميزانية «' + c.name + '»', body: 'صرفت ' + T(v) + ' من ' + T(c.budget) + '، يعني زيادة ' + T(v - c.budget) + '.' });
      else if (v >= c.budget * 0.8) out.push({ id: 'near-' + c.id + '-' + ctx.ym, tone: 'info', icon: 'gauge', route: 'expenses', title: 'قربت على حد «' + c.name + '»', body: 'صرفت ' + pct((v / c.budget) * 100) + ' من الميزانية، باقي ' + T(c.budget - v) + '.' });
    }
    if (ctx.budget && s.exp >= ctx.budget) out.push({ id: 'over-all-' + ctx.ym, tone: 'warn', icon: 'alert', route: 'expenses', title: 'عبرت ميزانية الشهر', body: 'صرفت ' + T(s.exp) + ' من ' + T(ctx.budget) + '.' });
  }
  if (N.income !== false) {
    const since = ctx.p.since || '';
    for (const src of Object.values(s.bySource)) {
      if (!src.rem) continue;
      const def = ctx.p.sources && ctx.p.sources[src.id];
      // A payday that fell before the first day of the dafter was probably paid already, just not recorded.
      const beforeStart = def && def.day && ymOf(since) === ctx.ym && def.day < dayOf(since) && !src.rec;
      if (beforeStart) {
        out.push({
          id: 'rem-first-' + src.id + '-' + ctx.ym, tone: 'info', icon: 'arrow-in', route: 'income',
          title: 'قبضت من ' + srcName(ctx, src.id) + ' هذا الشهر؟',
          body: 'موعده يوم ' + digits(String(def.day)) + '، قبل ما تبدأ دفترك. إذا وصلك سجّله حتى تطلع الأرقام صح.',
        });
        continue;
      }
      const late = def && def.day && ctx.day > def.day + 3;
      out.push({
        id: 'rem-' + src.id + '-' + ctx.ym + '-' + Math.round(src.rem / 1000), tone: late ? 'warn' : 'info', icon: 'clock', route: 'income',
        title: (late ? srcName(ctx, src.id) + ' متأخر' : 'باقيلك من ' + srcName(ctx, src.id)) + ': ' + T(src.rem),
        body: 'قبضت ' + T(src.rec) + ' من ' + T(src.exp) + ' هذا الشهر.',
      });
    }
  }
  const fc = forecast(ctx);
  if (N.spending !== false && fc.projNet < 0 && ctx.day >= 3) {
    out.push({
      id: 'fc-' + ctx.ym + '-' + ctx.day, tone: 'warn', icon: 'trend-down', route: 'advisor',
      title: 'بهالمعدل يصير عجز ' + T(-fc.projNet) + ' آخر الشهر',
      body: fc.capDaily ? 'حتى تتجنبه وتحافظ على هدف الادخار وأقساطك، خلي صرفك اليومي ' + T(fc.capDaily) + ' أو أقل.' : 'الباقي ما يكفي الادخار والأقساط. أجّل الكماليات وراجع التحليل.',
    });
  }
  if (N.savings !== false && s.inc > 0) {
    const tgt = (s.inc * ctx.target) / 100;
    if (s.save >= tgt && tgt > 0) out.push({ id: 'save-ok-' + ctx.ym, tone: 'good', icon: 'jar', route: 'savings', title: 'حققت هدف الادخار ' + pct(ctx.target), body: 'ادخرت ' + T(s.save) + ' هذا الشهر.' });
    else if (ctx.day >= 15 && tgt > 0) out.push({ id: 'save-gap-' + ctx.ym + '-' + Math.round((tgt - s.save) / 10000), tone: 'info', icon: 'jar', route: 'savings', title: 'باقي ' + T(tgt - s.save) + ' على هدف الادخار', body: 'هدفك ' + pct(ctx.target) + ' من دخلك = ' + T(tgt) + '. ادخرت ' + T(Math.max(0, s.save)) + ' لحد الآن.' });
  }
  if (N.records !== false) {
    const r = records(ctx);
    if (r.bestInc && r.bestInc.ym === ctx.ym && ctx.dataMonths.length > 2) out.push({ id: 'rec-inc-' + ctx.ym, tone: 'good', icon: 'trophy', route: 'income', title: 'هذا أعلى دخل شهري سجلته', body: T(s.inc) + ' لحد الآن.' });
    else if (r.bestInc) out.push({ id: 'rec-best-' + r.bestInc.ym, tone: 'info', icon: 'trophy', route: 'income', title: 'أعلى شهر دخل: ' + ymLabel(r.bestInc.ym), body: T(r.bestInc.inc) + (r.avgInc ? '، يعني ' + pct(((r.bestInc.inc - r.avgInc) / r.avgInc) * 100, true) + ' فوق معدلك.' : '.') });
  }
  if (N.debts !== false) {
    for (const d of ctx.debts) {
      if (!d.left || !d.due || d.isolated) continue;
      const days = Math.round((Date.parse(d.due) - Date.parse(ctx.today)) / 864e5);
      if (d.dir !== 'owe' && days < 0) out.push({ id: 'debt-late-' + d.id + '-' + ctx.ym, tone: 'warn', icon: 'debts', route: 'debts', title: d.person + ' متأخر بالتسديد', body: 'باقي عنده ' + T(d.left) + '، وموعده فات من ' + plural(-days, 'يوم', 'يومين', 'أيام', 'يوم') + '.' });
      if (d.dir === 'owe' && days >= 0 && days <= 5) out.push({ id: 'debt-due-' + d.id + '-' + d.due, tone: 'info', icon: 'debts', route: 'debts', title: 'موعد تسديد ' + d.person + (days === 0 ? ' اليوم' : ' بعد ' + plural(days, 'يوم', 'يومين', 'أيام', 'يوم')), body: 'عليك ' + T(Math.min(d.left, d.monthly || d.left)) + '.' });
    }
  }
  if (N.bills !== false) {
    for (const b of billsDue(ctx, ctx.ym)) {
      if (b.paid) continue;
      const left = (b.day || 1) - ctx.day;
      if (left >= 0 && left <= 3) out.push({ id: 'bill-' + b.id + '-' + ctx.ym, tone: 'info', icon: 'receipt', route: 'activity', title: b.name + (left === 0 ? ' اليوم' : ' بعد ' + plural(left, 'يوم', 'يومين', 'أيام', 'يوم')), body: (b.cur === 'USD' ? fmtUSD(b.amount) + '$' : T(b.amount)) + ' — سجّلها من «دفعت».' });
    }
  }
  if (N.jam !== false) {
    const Q = (k) => plural(k, 'قسط', 'قسطين', 'أقساط', 'قسط');
    for (const j of ctx.jams) {
      const name = '«' + (j.name || 'الجمعية') + '»';
      if (j.done) {
        if (j.toEnd <= 0 && j.toEnd >= -1) out.push({ id: 'jam-done-' + j.id, tone: 'good', icon: 'jamiya', route: 'expenses', title: 'خلصت ' + name, body: 'دفعت ' + Q(j.N) + ' واستلمت ' + T(j.recAmt) + '.' });
        continue;
      }
      if (!j.received && j.toTurn === 0) out.push({ id: 'jam-now-' + j.id + '-' + j.turnYm, tone: 'good', icon: 'jamiya', route: 'expenses', title: 'هذا الشهر دورك بـ' + name, body: 'تستلم ' + T(j.pot) + '. سجّل الاستلام أول ما يوصلك.' });
      else if (!j.received && j.toTurn > 0 && j.toTurn <= 2) out.push({ id: 'jam-soon-' + j.id + '-' + j.turnYm, tone: 'info', icon: 'jamiya', route: 'expenses', title: (j.toTurn === 1 ? 'الشهر الجاي' : 'بعد شهرين') + ' دورك بـ' + name, body: 'تستلم ' + T(j.pot) + ' بـ' + ymLabel(j.turnYm) + '. خطط وين تحطها من هسه.' });
      else if (!j.received && j.toTurn < 0 && j.turnYm >= j.from) out.push({ id: 'jam-late-' + j.id + '-' + j.turnYm, tone: 'warn', icon: 'jamiya', route: 'expenses', title: 'ما سجلت استلام ' + name, body: 'دورك كان بـ' + ymLabel(j.turnYm) + ' بمبلغ ' + T(j.pot) + '.' });
      if (j.active && j.thisPaid) {
        out.push({ id: 'jam-paid-' + j.id + '-' + ctx.ym, tone: 'info', icon: 'jamiya', route: 'expenses', title: 'انستقطع قسط ' + name + ': ' + T(j.monthAmt), body: j.left ? 'باقي ' + Q(j.left) + '، وتخلص ' + ymLabel(j.end) + '.' : 'هذا آخر قسط.' });
      } else if (j.active && j.left > 0 && !j.auto) {
        const left = j.dueDay - ctx.day;
        if (left <= 3) out.push({ id: 'jam-due-' + j.id + '-' + ctx.ym, tone: left < 0 ? 'warn' : 'info', icon: 'jamiya', route: 'expenses', title: 'قسط ' + name + (left < 0 ? ' فات موعده' : left === 0 ? ' اليوم' : ' بعد ' + plural(left, 'يوم', 'يومين', 'أيام', 'يوم')), body: T(j.amount) + ' — سجّله من صفحة المصاريف.' });
      }
    }
  }
  if (N.rate !== false && ctx.heldUSD > 0) {
    const log = Object.entries(ctx.p.rateLog || {}).sort((a, b) => a[0].localeCompare(b[0]));
    if (log.length >= 2) {
      const [, last] = log[log.length - 1];
      const [, before] = log[log.length - 2];
      if (last !== before) {
        const change = ((last - before) / 100) * ctx.heldUSD;
        out.push({ id: 'rate-' + log[log.length - 1][0], tone: change >= 0 ? 'good' : 'info', icon: 'dollar', route: 'savings', title: 'سعر الدولار ' + (last > before ? 'صعد' : 'نزل') + ' ' + T(Math.abs(last - before)) + ' لكل ' + digits('100') + '$', body: 'مدخراتك بالدولار (' + fmtUSD(ctx.heldUSD) + '$) صارت تسوى ' + (change >= 0 ? 'أكثر' : 'أقل') + ' بـ ' + T(Math.abs(change)) + '.' });
      }
    }
  }
  const rank = { warn: 0, info: 1, good: 2 };
  return out.sort((a, b) => rank[a.tone] - rank[b.tone]);
}

/** Recommendations with a concrete number and, where possible, a one-tap action. */
export function advice(ctx, ym = ctx.ym) {
  const s = ctx.stats[ym];
  const out = [];
  const isCur = ym === ctx.ym;
  const wantsTarget = (ctx.p.split && ctx.p.split.wants) || 30;
  // 1. categories running above their own average
  const ranked = Object.entries(s.byCat).map(([id, v]) => ({ id, v, proj: catProjection(ctx, ym, id), avg: catAvg(ctx, ym, id) }))
    .filter((x) => x.avg != null && x.avg > 0)
    .map((x) => Object.assign(x, { over: x.proj - x.avg }))
    .filter((x) => x.over > 25000 && x.proj > x.avg * 1.2)
    .filter((x) => !(s.biggest && s.biggest.cat === x.id && s.biggest.v >= 200000 && x.proj - s.biggest.v <= x.avg * 1.2))
    .sort((a, b) => b.over - a.over);
  ranked.slice(0, 2).forEach((x) => {
    const cap = roundTo(x.avg, 5000);
    out.push({
      id: 'cut-' + x.id, icon: catIcon(ctx, x.id), title: 'رجّع «' + catName(ctx, x.id) + '» لمعدلك',
      body: (isCur ? 'بهالمعدل راح يوصل ' + T(roundTo(x.proj, 1000)) : 'صرفت ' + T(x.v)) + '، ومعدلك ' + T(roundTo(x.avg, 1000)) + '. سقف ' + T(cap) + ' يوفرلك حوالي ' + T(roundTo(x.over, 1000)) + ' بالشهر.',
      impact: x.over, action: { type: 'cap', cat: x.id, amount: cap, label: 'حط سقف ' + compact(cap) },
    });
  });
  // 2. small leaks
  if (s.smallCount >= 8) {
    out.push({
      id: 'leaks', icon: 'drops', title: 'المصاريف الصغيرة تتجمع',
      body: digits(s.smallCount) + ' مصروف أقل من ' + digits('10') + ' آلاف = ' + T(s.smallSum) + '. لو قللتها للنص توفر ' + T(roundTo(s.smallSum / 2, 500)) + (isCur ? ' هذا الشهر' : '') + '.',
      impact: s.smallSum / 2,
    });
  }
  // 3. wants above their share
  const wantsShare = s.exp > 0 ? (s.wants / s.exp) * 100 : 0;
  if (wantsShare > wantsTarget + 5) {
    const extra = ((wantsShare - wantsTarget) / 100) * s.exp;
    out.push({
      id: 'wants', icon: 'pie', title: 'الكماليات ' + pct(wantsShare) + ' من مصاريفك',
      body: 'حدك ' + pct(wantsTarget) + '. الفرق ' + T(roundTo(extra, 1000)) + ' — تكدر تحوله للادخار.', impact: extra,
    });
  }
  // 4. savings gap
  const tgt = (Math.max(s.inc, s.incExp) * ctx.target) / 100;
  if (ctx.target > 0 && s.save < tgt) {
    out.push({
      id: 'save-gap', icon: 'jar', title: 'ادخر أول ما تقبض، مو آخر الشهر',
      body: 'هدفك ' + pct(ctx.target) + ' = ' + T(tgt) + ' هذا الشهر، ادخرت ' + T(Math.max(0, s.save)) + '. حوّل الباقي ' + T(tgt - Math.max(0, s.save)) + ' يوم يجيك الراتب.',
      impact: tgt - Math.max(0, s.save), action: { type: 'save', amount: roundTo(tgt - Math.max(0, s.save), 5000), label: 'حط بالادخار' },
    });
  }
  // 5. emergency coverage
  const avgExp = avgBefore(ctx, ctx.ym, 3, (x) => x.exp);
  const emergency = ctx.jars.find((j) => j.id === 'emergency');
  const varSrc = ctx.sources.find((x) => x.kind !== 'salary');
  if (avgExp && emergency) {
    const months = emergency.iqd / avgExp;
    if (months < 3) out.push({ id: 'emergency', icon: 'shield', title: 'صندوق الطوارئ يغطي ' + decimal(Math.round(months * 10) / 10) + ' شهر', body: 'الهدف ' + digits('3') + ' أشهر = ' + T(roundTo(avgExp * 3, 50000)) + '. ' + (varSrc ? 'خصوصاً إن دخل ' + varSrc.name + ' يتغير من شهر لشهر.' : 'يحميك من أي شهر يقل بيه الدخل.'), impact: 0 });
  }
  // 6. one-off big expense
  if (s.biggest && s.biggest.v >= 200000 && (catAvg(ctx, ym, s.biggest.cat) || 0) < s.biggest.v * 0.6) {
    out.push({ id: 'oneoff', icon: 'wrench', title: 'خلّي للمصاريف الكبيرة حصالة', body: (s.biggest.n || catName(ctx, s.biggest.cat)) + ' كلّف ' + T(s.biggest.v) + '. لو تحط ' + T(roundTo(s.biggest.v / 12, 5000)) + ' بالشهر، المرة الجاية تنتظرك جاهزة.', impact: 0 });
  }
  // 7. weekday pattern
  const wk = s.byWeekday.map((v, i) => ({ i, v })).sort((a, b) => b.v - a.v)[0];
  if (s.exp > 0 && wk.v / s.exp > 0.28 && s.count > 10) {
    out.push({ id: 'weekday', icon: 'calendar', title: 'أكثر صرفك يوم ' + WEEKDAYS[wk.i], body: pct((wk.v / s.exp) * 100) + ' من مصاريف الشهر راحت أيام ' + WEEKDAYS[wk.i] + '. خطط لها مقدماً.', impact: 0 });
  }
  // 8. debts
  if (ctx.owedToMe > 0) out.push({ id: 'owed', icon: 'debts', title: 'إلك ' + T(ctx.owedToMe) + ' عند الناس', body: 'ذكّرهم من صفحة الديون، وحطها بالادخار أول ما ترجع.', impact: 0 });
  // 9. جمعية: plan the pot before it lands, and treat what is left after your turn as a debt
  const jamAdv = [];
  for (const j of ctx.jams) {
    if (j.done) continue;
    const name = '«' + (j.name || 'الجمعية') + '»';
    const Q = (k) => plural(k, 'قسط', 'قسطين', 'أقساط', 'قسط');
    if (!j.received && j.toTurn >= 0 && j.toTurn <= 3) {
      const avgE = avgBefore(ctx, ctx.ym, 3, (x) => x.exp) || 0;
      const em = ctx.jars.find((x) => x.id === 'emergency');
      const toEm = roundTo(Math.min(j.pot * 0.5, Math.max(0, avgE * 3 - (em ? em.iqd : 0))), 50000);
      const goal = ctx.jars.find((x) => x.target && x.id !== 'emergency');
      const goalLeft = goal ? Math.max(0, (goal.cur === 'USD' ? goal.target * ctx.rate : goal.target) - goal.iqd) : 0;
      const toGoal = goal ? roundTo(Math.min(j.pot - toEm, goalLeft, j.pot * 0.3), 50000) : 0;
      const rest = j.pot - toEm - toGoal;
      const parts = [];
      if (toEm > 0) parts.push(T(toEm) + ' لصندوق الطوارئ');
      if (toGoal > 0) parts.push(T(toGoal) + ' لـ«' + goal.name + '»');
      if (rest > 0) parts.push((parts.length ? 'والباقي ' : '') + T(rest) + ' لشي تحتاجه فعلاً');
      const after = j.N - j.turn;
      jamAdv.push({ id: 'jam-plan-' + j.id, icon: 'jamiya', title: (j.toTurn === 0 ? 'هذا الشهر' : 'بعد ' + plural(j.toTurn, 'شهر', 'شهرين', 'أشهر', 'شهر')) + ' تستلم ' + T(j.pot) + ' من ' + name,
        body: 'خطط لها قبل لا توصل: ' + parts.join('، ') + '.' + (after > 0 ? ' وتذكّر إن بعد دورك يبقى ' + Q(after) + ' تدفعها.' : ''), impact: 0 });
    } else if (j.received && j.left > 0) {
      jamAdv.push({ id: 'jam-owe-' + j.id, icon: 'jamiya', title: 'باقي عليك ' + T(j.leftAmt) + ' لـ' + name, body: Q(j.left) + ' بعد ما استلمت دورك. هي مثل دين بدون فوائد، فلا تعتبر القسط فلوس زايدة.', impact: 0 });
    }
  }
  out.splice(Math.min(out.length, 2), 0, ...jamAdv);
  return out.slice(0, 7);
}

/** Compact, number-first context for the Claude advisor. Western digits on purpose: clearer for the model. */
export function advisorContext(ctx) {
  const lines = [];
  const p = ctx.p;
  const n = (v) => Math.round(v).toLocaleString('en-US');
  lines.push('الاسم: ' + (p.name || 'غير محدد') + (p.title ? ' — ' + p.title : ''));
  lines.push('اليوم: ' + ctx.today + ' (اليوم ' + ctx.day + ' من ' + ctx.dim + ')، العملة: دينار عراقي. سعر 100$ = ' + n(p.usdPer100) + ' د.ع.');
  lines.push('هدف الادخار: ' + ctx.target + '% من الدخل. الميزانية الشهرية: ' + (ctx.budget ? n(ctx.budget) : 'غير محددة') + '. تقسيم الكماليات المقبول: ' + ((p.split && p.split.wants) || 30) + '%.');
  lines.push('مصادر الدخل: ' + ctx.sources.map((s) => s.name + ' (' + (s.kind === 'salary' ? 'راتب' : s.kind === 'business' ? 'شركته' : 'دخل') + '، متوقع ' + n(s.expected || 0) + ')').join('، '));
  lines.push('');
  lines.push('آخر الأشهر (شهر: دخل متوقع / مقبوض، مصاريف، ادخار، الصافي):');
  ctx.dataMonths.slice(-6).forEach((k) => {
    const s = ctx.stats[k];
    lines.push('- ' + k + (k === ctx.ym ? ' (لحد اليوم)' : '') + ': ' + n(s.incExp) + ' / ' + n(s.inc) + '، ' + n(s.exp) + '، ' + n(s.save) + '، ' + n(s.net));
  });
  const s = ctx.stats[ctx.ym];
  lines.push('');
  lines.push('هذا الشهر حسب المصدر (متوقع / مقبوض): ' + Object.values(s.bySource).map((x) => srcName(ctx, x.id) + ' ' + n(x.exp) + ' / ' + n(x.rec)).join('، '));
  lines.push('هذا الشهر حسب القسم (المبلغ، معدل 3 أشهر، ضروري/كمالي، السقف):');
  Object.entries(s.byCat).sort((a, b) => b[1] - a[1]).forEach(([id, v]) => {
    const c = ctx.catMap[id] || {};
    const avg = catAvg(ctx, ctx.ym, id);
    lines.push('- ' + catName(ctx, id) + ' [' + id + ']: ' + n(v) + '، ' + (avg != null ? n(avg) : '—') + '، ' + (c.kind === 'need' ? 'ضروري' : 'كمالي') + '، ' + (c.budget ? n(c.budget) : 'بلا سقف'));
  });
  const prev = ymAdd(ctx.ym, -1);
  if (ctx.stats[prev] && ctx.stats[prev].count) {
    lines.push('الشهر الماضي حسب القسم: ' + Object.entries(ctx.stats[prev].byCat).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id, v]) => catName(ctx, id) + ' ' + n(v)).join('، '));
  }
  const big = [];
  ctx.dataMonths.slice(-3).forEach((k) => ctx.stats[k].txs.filter((t) => t.k === 'exp').forEach((t) => big.push(t)));
  big.sort((a, b) => txIQD(b, ctx.rate) - txIQD(a, ctx.rate));
  lines.push('أكبر المصاريف (آخر 3 أشهر): ' + big.slice(0, 6).map((t) => (t.n || catName(ctx, t.cat)) + ' ' + n(txIQD(t, ctx.rate)) + ' (' + t.d + ')').join('، '));
  lines.push('مصاريف صغيرة هذا الشهر: ' + s.smallCount + ' مصروف تحت 10 آلاف بمجموع ' + n(s.smallSum) + '.');
  lines.push('');
  ctx.jams.forEach((j) => lines.push('جمعية «' + (j.name || 'الجمعية') + '»: القسط ' + n(j.amount) + ' بالشهر، ' + j.N + ' أشهر من ' + j.start + ' إلى ' + j.end + '، دوره الشهر ' + j.turn + ' (' + j.turnYm + ') ويستلم ' + n(j.pot) + '، دفع ' + j.paidCount + ' وباقي ' + j.left + (j.received ? '، واستلم دوره' : '') + (j.src ? '، تنستقطع من راتب ' + srcName(ctx, j.src) : '') + '. الجمعية ادخار إجباري قبل دوره وتسديد بعده، مو مصروف.'));
  lines.push('باقي من واردات هذا الشهر بعد الصرف (المقبوض ناقص المصاريف، بدون ادخار وديون): ' + n(ctx.stats[ctx.ym].inc - ctx.stats[ctx.ym].exp) + '.');
  lines.push('السيولة (الرصيد المتاح للصرف، بدون المدخرات): ' + n(ctx.balance) + '. مع المدخرات: ' + n(ctx.balance + ctx.savingsIQD) + '. الميزانية الكاملة (مع المدخرات واللي يطلبه من الناس والجمعية): ' + n(ctx.balance + ctx.savingsIQD + ctx.owedToMe + ctx.jamHeld) + '. الحصالات: ' + ctx.jars.map((j) => j.name + ' ' + (j.cur === 'USD' ? j.amt.toFixed(0) + '$' : n(j.amt))).join('، ') + ' (المجموع ' + n(ctx.savingsIQD) + ' د.ع).');
  lines.push('ديون إله: ' + n(ctx.owedToMe) + '، ديون عليه: ' + n(ctx.iOwe) + '.' + (ctx.isoOwe || ctx.isoOwed ? ' وديون معزولة (قديمة، يسددها على راحته، مو محسوبة بالمجاميع): عليه ' + n(ctx.isoOwe) + (ctx.isoOwed ? '، إله ' + n(ctx.isoOwed) : '') + '.' : ''));
  const fc = forecast(ctx);
  lines.push('توقع آخر الشهر: دخل ' + n(fc.projInc) + '، مصاريف ' + n(fc.projExp) + '، ادخار ' + n(fc.projSave) + '، الصافي ' + n(fc.projNet) + '.');
  if (p.advisorNotes) { lines.push(''); lines.push('ملاحظات كتبها المستخدم عن نفسه وقواعده: ' + String(p.advisorNotes).slice(0, 1200)); }
  return lines.join('\n');
}
