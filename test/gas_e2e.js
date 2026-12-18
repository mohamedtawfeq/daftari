// The Google version end to end: the real page (out/gas/test.html) talking through a stand-in google.script.run to
// Code.gs running in Node against the in-memory spreadsheet. Every check reads the sheet itself.
const fs = require('fs');
const path = require('path');
const { chromium, openApp, layoutIssues, painted, APP, SIZES, NOW } = require('./lib');
const { makeEnv } = require('./gas_env');

let failed = 0;
const ok = (c, m) => { if (c) console.log('  ✓ ' + m); else { failed++; console.log('  ✗ ' + m); } };
const LIB = process.env.REACT_LIB || path.resolve(APP, '../ds/project/components/lib'); // local react/react-dom UMD copies
const seed = JSON.parse(fs.readFileSync(path.join(APP, 'seed', 'all.json'), 'utf8'));
const shots = path.join(APP, 'shots', 'google');
fs.mkdirSync(shots, { recursive: true });
const TX = 'الحركات', SYS = '_النظام';
const quiet = "try{var d=new Date();sessionStorage.setItem('daftari.toast',d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'))}catch(e){}";
const bridge = `(function(){
  function runner(s, f) {
    return new Proxy({}, { get: function (_, name) {
      if (name === 'withSuccessHandler') return function (fn) { return runner(fn, f); };
      if (name === 'withFailureHandler') return function (fn) { return runner(s, fn); };
      return function () { var args = Array.prototype.slice.call(arguments); setTimeout(function () {
        window.__gasCall(String(name), JSON.stringify(args)).then(function (raw) { var v = JSON.parse(raw); if ('err' in v) { if (f) f(new Error(v.err)); } else if (s) s(v.ok); });
      }, 40); };
    } });
  }
  window.google = { script: { run: runner(null, null) } };
  window.__opened = [];
  window.open = function (u) { window.__opened.push(u); return null; };
})();`;

const seedOps = (s) => [{ o: 'profile', p: s.profile }, { o: 'debts', items: s.debts }].concat(Object.keys(s.months).map((ym) => ({ o: 'month', ym, doc: s.months[ym] })));
const rows = (env) => env.sheet(TX).table();
const sleep = (page, ms) => page.waitForTimeout(ms);
const KEYS = { 1: 0, 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 7: 6, 8: 7, 9: 8, '000': 9, 0: 10 };
async function pad(page, seq) { for (const k of seq) await page.locator('.sheet .keypad .key').nth(KEYS[k]).click(); }
async function until(page, fn, ms = 4000) { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(page, 100); } return false; }

async function openGoogle(browser, env, opts = {}) {
  const size = SIZES[opts.size || 'phone'];
  const mobile = size.width < 900;
  const ctx = opts.ctx || await browser.newContext({ viewport: size, isMobile: mobile, hasTouch: mobile, locale: 'ar-IQ', timezoneId: 'Asia/Baghdad', deviceScaleFactor: opts.dsf || 1 });
  const page = await ctx.newPage();
  if (NOW) await page.clock.setFixedTime(new Date(NOW));
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  const state = opts.state || { fail: {} };
  await page.exposeFunction('__gasCall', async (fn, argJSON) => {
    if (state.fail[fn]) return JSON.stringify({ err: 'Exception: Network error' });
    try { return JSON.stringify({ ok: env.run(fn, ...JSON.parse(argJSON)) }); } catch (e) { return JSON.stringify({ err: String(e.message || e) }); }
  });
  const body = fs.readFileSync(path.join(APP, 'out/gas/test.html'), 'utf8').replace('<!--MOCK-->', '<script>' + bridge + quiet + (opts.extra || '') + '</script>');
  await page.route('**/*', async (r) => {
    const u = r.request().url();
    if (u.startsWith('https://n-test-script.googleusercontent.com/')) return r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body });
    const cors = { 'access-control-allow-origin': '*' };
    if (u.includes('react-dom.production.min.js')) return r.fulfill({ status: 200, contentType: 'application/javascript', headers: cors, body: fs.readFileSync(path.join(LIB, 'react-dom.production.min.js')) });
    if (u.includes('react.production.min.js')) return r.fulfill({ status: 200, contentType: 'application/javascript', headers: cors, body: fs.readFileSync(path.join(LIB, 'react.production.min.js')) });
    return r.abort();
  });
  await page.goto('https://n-test-script.googleusercontent.com/userCodeAppPanel' + (opts.hash ? '#' + opts.hash : ''));
  await page.waitForTimeout(opts.wait || 1200);
  return { ctx, page, errors, state };
}

(async () => {
  const browser = await chromium.launch();

  console.log('[1] same numbers as the Claude version');
  const env = makeEnv({ props: { ANTHROPIC_API_KEY: 'test-key' }, fetch: (url, o) => ({ code: 200, body: { content: [{ type: 'text', text: JSON.parse(o.payload).system ? '{"summary":"قبضت 925,000 لحد الآن.","where":[],"deficit":null,"actions":[],"savings":"","watch":""}' : 'جواب من Claude عن مصاريفك.' }], stop_reason: 'end_turn' } }) });
  env.run('api_load');
  env.run('api_apply', JSON.stringify(seedOps(seed)));
  const ref = await openApp(browser, { size: 'phone', wait: 1200, extra: quiet });
  const refHero = await ref.page.locator('.onx-hero .amt-num').first().innerText();
  await ref.ctx.close();
  let { ctx, page, errors, state } = await openGoogle(browser, env);
  await page.waitForSelector('.page-home', { timeout: 5000 });
  const hero = await page.locator('.onx-hero .amt-num').first().innerText();
  ok(hero === refHero, 'balance ' + hero + ' = ' + refHero);
  ok(/محفوظ بـ Google Sheets/.test(await page.locator('.sync').first().innerText()), 'badge: ' + (await page.locator('.sync').first().innerText()));
  let li = await layoutIssues(page);
  ok(li.sw <= li.W && !li.over.length, 'phone layout fine ' + JSON.stringify(li.over));
  await page.screenshot({ path: path.join(shots, 'home.png') });

  console.log('\n[2] add an expense → a new row in the sheet');
  await page.click('.fab');
  await page.waitForSelector('.sheet .keypad');
  await pad(page, ['2', '5', '000']);
  await page.locator('.sheet .chips-scroll .chip', { hasText: 'ترفيه' }).click();
  await page.fill('#add-note', 'تجربة الشيت');
  await page.locator('.sheet-foot button', { hasText: 'سجّل المصروف' }).click();
  ok(await until(page, async () => rows(env).some((r) => r[8] === 'تجربة الشيت')), 'row written');
  const cinema = rows(env).find((r) => r[8] === 'تجربة الشيت');
  ok(cinema && cinema[2] === 'مصروف' && cinema[3] === 'ترفيه' && cinema[4] === 25000 && cinema[5] === 'دينار' && cinema[7] === 25000, 'row reads: ' + (cinema && cinema.slice(1, 9).join(' | ')));
  ok(await until(page, async () => /محفوظ/.test(await page.locator('.sync').first().innerText())), 'badge back to saved');

  console.log('\n[3] undo removes the row');
  await page.locator('.toast button', { hasText: 'تراجع' }).click();
  ok(await until(page, async () => !rows(env).some((r) => r[8] === 'تجربة الشيت')), 'row gone');

  console.log('\n[4] no internet: changes wait on the phone, survive a reload, then reach the sheet');
  state.fail.api_apply = true;
  await page.locator('.quick #q-amt').fill('4321');
  await page.locator('.quick button[type=submit]').click();
  ok(await until(page, async () => /ينتظر الإنترنت/.test(await page.locator('.sync').first().innerText())), 'badge: waiting for internet');
  const q = await page.evaluate(() => JSON.parse(localStorage.getItem('daftari.google.queue') || '[]'));
  ok(q.length === 1 && q[0].o === 'tx' && q[0].tx.a === 4321, 'change kept in the queue');
  await page.close();
  ({ page, errors } = await openGoogle(browser, env, { ctx, state }));
  ok(!rows(env).some((r) => r[4] === 4321), 'still not in the sheet while offline');
  ok(await page.locator('.page-home').count() === 1, 'reloaded from the phone copy');
  state.fail.api_apply = false;
  ok(await until(page, async () => rows(env).some((r) => r[4] === 4321), 40000), 'sent once back online');
  ok(await until(page, async () => (await page.evaluate(() => localStorage.getItem('daftari.google.queue'))) === null), 'queue empty');

  console.log('\n[5] an edit made in Google Sheets shows in the app');
  const sh = env.sheet(TX);
  const ri = sh.cells.findIndex((r) => r && r[4] === 4321);
  sh.getRange(ri + 1, 5).setValue(99000);
  sh.getRange(ri + 1, 9).setValue('غيرتها من الشيت');
  sh.getRange(sh.getLastRow() + 1, 1, 1, 5).setValues([['', '', 'مصروف', 'ترفيه', 1000]]);
  await page.evaluate(() => window.__daftariRefresh());
  await page.evaluate(() => { location.hash = 'expenses'; });
  ok(await until(page, async () => (await page.locator('.screen .page').innerText()).includes('غيرتها من الشيت')), 'expenses list shows the sheet edit');
  ok(await until(page, async () => (await page.locator('.toast-msg').count()) && /ما گدرت أقراه/.test(await page.locator('.toast-msg').innerText())), 'told about the unreadable row');
  await page.screenshot({ path: path.join(shots, 'expenses.png') });

  console.log('\n[6] profile: open the sheet, photo saved in the sheet');
  await page.evaluate(() => { location.hash = 'profile'; });
  await sleep(page, 900);
  const sheetRow = page.locator('.row', { hasText: 'افتح ملف Google Sheets' });
  ok(await sheetRow.count() === 1 && /يحتاج تصحيح/.test(await sheetRow.innerText()), 'row to open the sheet, mentions the row to fix');
  await sheetRow.click();
  ok((await page.evaluate(() => window.__opened))[0] === 'https://docs.google.com/spreadsheets/d/TEST/edit', 'opens the spreadsheet');
  ok(/Google Sheets/.test(await page.locator('.group', { hasText: 'البيانات' }).innerText()), 'data footer explains the sheet');
  await page.locator('.me .me-photo-wrap input[type=file]').setInputFiles(path.join(__dirname, 'face.jpg'));
  await page.waitForSelector('.photo-view img');
  await sleep(page, 400);
  await page.locator('.sheet-foot button', { hasText: 'احفظ الصورة' }).click();
  ok(await until(page, async () => env.sheet(SYS).table().some((r) => r[0] === 'photo')), 'photo stored in the hidden tab');
  await page.screenshot({ path: path.join(shots, 'profile.png') });

  console.log('\n[7] the advisor talks to Claude through the script');
  await page.evaluate(() => { location.hash = 'advisor'; });
  await sleep(page, 900);
  await page.locator('.ai button', { hasText: 'حلل شهري' }).click();
  ok(await until(page, async () => (await page.locator('.ai-result').count()) > 0), 'analysis shown');
  ok(/925,000/.test(await page.locator('.ai-summary').innerText()), 'analysis text: ' + (await page.locator('.ai-summary').innerText()));
  await page.fill('#ai-q', 'شلون أوفر؟');
  await page.locator('.ai-ask button[type=submit]').click();
  ok(await until(page, async () => (await page.locator('.bubble.bot').count()) === 1), 'chat answer arrives');
  ok(/جواب من Claude/.test(await page.locator('.bubble.bot').innerText()), 'answer text');
  const sent = JSON.parse(env.calls.fetch[env.calls.fetch.length - 1].o.payload);
  ok(sent.messages[sent.messages.length - 1].content.endsWith('شلون أوفر؟') && sent.messages[0].role === 'user', 'question sent last');
  if (errors.length) console.log('  console:', [...new Set(errors)].filter((e) => !/ERR_FAILED/.test(e)).join('\n  '));
  await ctx.close();

  console.log('\n[8] laptop layout');
  ({ ctx, page, errors } = await openGoogle(browser, env, { size: 'laptop', hash: 'profile' }));
  li = await layoutIssues(page);
  ok(li.sw <= li.W && !li.over.length, 'laptop layout fine ' + JSON.stringify(li.over));
  await page.screenshot({ path: path.join(shots, 'laptop-profile.png') });
  await ctx.close();

  console.log('\n[9] a brand-new sheet: onboarding, then the first expense');
  const fresh = makeEnv();
  ({ ctx, page, errors } = await openGoogle(browser, fresh, { wait: 1500 }));
  ok((await page.locator('.onb').count()) === 1, 'onboarding shown');
  const nx = await painted(page, page.locator('.onb-foot button', { hasText: 'التالي' }));
  ok(nx && nx.r > 150 && nx.b < 120, 'التالي visible');
  await page.fill('#onb-name', 'محمد');
  await page.fill('#onb-open', '400000');
  await page.locator('.onb-foot button', { hasText: 'التالي' }).click();
  await sleep(page, 300);
  await page.fill('#onb-exp-0', '1250000');
  await page.fill('#onb-exp-1', '1000000');
  await page.locator('.onb-foot button', { hasText: 'التالي' }).click();
  await sleep(page, 300);
  await page.fill('#onb-budget', '1500000');
  await page.locator('.onb-foot button', { hasText: 'ابدأ' }).click();
  await sleep(page, 600);
  await page.fill('#q-amt', '3000');
  await page.click('form.quick button[type=submit]');
  ok(await until(page, async () => rows(fresh).some((r) => r[4] === 3000)), 'first expense in the sheet');
  const loaded = JSON.parse(fresh.run('api_load'));
  ok(loaded.profile && loaded.profile.name === 'محمد' && loaded.profile.onboarded && loaded.profile.sources.fajr.expected === 1250000, 'profile in the sheet');
  const ym = Object.keys(loaded.months)[0];
  ok(ym && Object.keys(loaded.months[ym].plan).length === 2, 'month plan written with the first transaction: ' + JSON.stringify(ym && loaded.months[ym].plan));
  if (errors.length) console.log('  console:', [...new Set(errors)].filter((e) => !/ERR_FAILED/.test(e)).join('\n  '));
  await ctx.close();

  console.log('\n[10] without an AI key the chat explains how to add one');
  const nokey = makeEnv({ ai: false });
  nokey.run('api_load');
  nokey.run('api_apply', JSON.stringify(seedOps(seed)));
  ({ ctx, page, errors } = await openGoogle(browser, nokey, { hash: 'advisor' }));
  ok(await until(page, async () => /مفتاح Gemini المجاني/.test(await page.locator('.ai').innerText())), 'hint: ' + (await page.locator('.ai .hint').innerText().catch(() => '')));
  await ctx.close();

  await browser.close();
  console.log(failed ? '\n' + failed + ' FAILED' : '\nALL PASSED');
  process.exit(failed ? 1 : 0);
})();
