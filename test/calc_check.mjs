import { compute, alerts, forecast, plan, deficit, health, records, advice, billsDue } from '../src/calc.js';
import fs from 'fs';
const seed = JSON.parse(fs.readFileSync(new URL('../seed/all.json', import.meta.url)));
const st = { profile: seed.profile, months: seed.months, debts: seed.debts };
const ctx = compute(st, process.argv[2] || '2026-11-06');
const s = ctx.stats[ctx.ym];
console.log('balance', ctx.balance, 'net', ctx.netWorth, 'inc', s.inc, 'incExp', s.incExp, 'exp', s.exp, 'save', s.save);
console.log('bySource', Object.values(s.bySource).map((x) => [x.id, x.exp, x.rec, x.rem]));
console.log('billsDue', billsDue(ctx, ctx.ym).map((b) => [b.id, b.iqd, b.paid, b.paidAmt]));
console.log('plan', plan(ctx));
console.log('forecast', forecast(ctx));
console.log('alerts'); alerts(ctx).forEach((a) => console.log('  ', a.tone, a.title, '|', a.body));
const df = deficit(ctx, '2026-10'); console.log('deficit Oct', JSON.stringify(df).slice(0, 600));
console.log('health', JSON.stringify(health(ctx, ctx.ym)));
console.log('advice'); advice(ctx, ctx.ym).forEach((a) => console.log('  ', a.title, '|', a.body, '|', a.impact));
for (const ym of ctx.dataMonths) { const m = ctx.stats[ym]; console.log(ym, 'inc', m.inc, 'exp', Math.round(m.exp), 'save', m.save, 'net', Math.round(m.inc - m.exp - m.save)); }
