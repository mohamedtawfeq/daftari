// Motion checks: the ring sweeps continuously, page changes use a view transition, the photo flow stores a small JPEG.
const path = require('path');
const fs = require('fs');
const { chromium, openApp, APP } = require('./lib');
const quiet = "try{var d=new Date();sessionStorage.setItem('daftari.toast',d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'))}catch(e){}";
let failed = 0;
const ok = (c, m) => { if (c) console.log('  ✓ ' + m); else { failed++; console.log('  ✗ ' + m); } };
(async () => {
  const browser = await chromium.launch();
  const out = path.join(APP, 'shots', 'motion');
  fs.mkdirSync(out, { recursive: true });
  let { page, errors } = await openApp(browser, { size: 'phone', wait: 700, extra: quiet });
  console.log('[ring] lit dots over time after opening the advisor');
  ok(await page.evaluate(() => typeof document.startViewTransition === 'function'), 'View Transitions available in this browser');
  await page.evaluate(() => { const nav = [...document.querySelectorAll('.tab')].find((b) => b.textContent.includes('التحليل')); nav.click(); });
  const samples = [];
  for (let k = 0; k < 14; k++) {
    samples.push(await page.evaluate(() => { const on = [...document.querySelectorAll('.health .dr-on')]; const sum = on.reduce((a, c) => a + Number(c.getAttribute('opacity') || 1), 0); const t = document.querySelector('.health .dotring-c b'); return [Math.round(sum * 10) / 10, t ? t.textContent : '']; }));
    if (k === 3) await page.screenshot({ path: path.join(out, 'ring-mid.png'), clip: { x: 0, y: 150, width: 390, height: 360 } });
    await page.waitForTimeout(120);
  }
  console.log('   ', samples.map((x) => x[0] + '/' + x[1]).join('  '));
  const vals = samples.map((x) => x[0]);
  const mono = vals.every((v, i) => i === 0 || v >= vals[i - 1] - 0.01);
  const steps = new Set(vals).size;
  ok(mono && steps >= 7 && vals[vals.length - 1] > 30, 'fill rises smoothly through ' + steps + ' distinct frames to ' + vals[vals.length - 1]);
  ok(samples[samples.length - 1][1] === '74' || /\d+/.test(samples[samples.length - 1][1]), 'number counted to ' + samples[samples.length - 1][1]);
  await page.screenshot({ path: path.join(out, 'ring-end.png'), clip: { x: 0, y: 150, width: 390, height: 360 } });

  console.log('[nav] a tab tap: the pages slide side by side, no snapshot, no fade');
  await page.evaluate(() => { window.__vt = 0; const o = document.startViewTransition.bind(document); document.startViewTransition = (cb) => { window.__vt++; return o(cb); }; });
  const t0 = Date.now();
  await page.evaluate(() => { const b = [...document.querySelectorAll('.tab')].find((x) => x.textContent.includes('الادخار')); b.click(); });
  await page.waitForSelector('.target-card', { timeout: 2000 });
  const shownIn = Date.now() - t0;
  await page.waitForTimeout(450);
  const nav = await page.evaluate(() => { const s = document.querySelector('.screen'); const a = s.getAnimations()[0]; return { dir: s.getAttribute('data-dir'), ms: a ? a.effect.getTiming().duration : 0 }; });
  await page.screenshot({ path: path.join(out, 'nav-mid.png') });
  ok((await page.evaluate(() => window.__vt)) === 0, 'no view transition (no frozen snapshot)');
  ok(await page.evaluate(() => document.querySelectorAll('#main > .screen:not(.is-peek)').length === 1 && document.querySelector('#main > .screen:not(.is-peek)').dataset.dir === 'pager'), 'tab tap slides the pages as one strip, then the new page is the live one (' + nav.dir + ')');
  ok(await page.evaluate(() => [...document.querySelectorAll('#main > .screen.is-peek')].every((e) => e.hasAttribute('inert') && e.getAttribute('aria-hidden') === 'true')), 'pages drawn beside it are inert and hidden from screen readers');
  ok(await page.evaluate(() => getComputedStyle(document.querySelector('.screen')).opacity === '1'), 'no fade at any point');
  ok(shownIn < 600, 'new page on screen in ' + shownIn + 'ms');
  await page.waitForTimeout(500);
  ok((await page.locator('.target-card').count()) === 1, 'savings page shown');

  console.log('[swipe] sideways swipe moves through the tab pages in tab-bar order (RTL: right = next)');
  {
    await page.addStyleTag({ content: '.toast-host, .toasts, .toast { display: none !important; }' });
    await page.evaluate(() => { location.hash = 'home'; }); await page.waitForTimeout(500);
    const cdp = await page.context().newCDPSession(page);
    const route = () => page.evaluate(() => location.hash.replace('#', '') || 'home');
    const swipe = async (x0, y0, dx, dy, ms) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] });
      for (let k = 1; k <= 12; k++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + dx * k / 12, y: y0 + dy * k / 12 }] }); await page.waitForTimeout(ms / 12); }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForTimeout(650);
    };
    await swipe(120, 420, 170, 6, 220);
    ok(await route() === 'income', 'swipe right: home → income');
    await swipe(120, 420, 170, 6, 220);
    ok(await route() === 'expenses', 'swipe right: income → expenses');
    await swipe(300, 420, -170, 4, 220);
    ok(await route() === 'income', 'swipe left: back to income');
    await swipe(150, 420, 40, 0, 500);
    ok(await route() === 'income' && await page.evaluate(() => !document.getElementById('main').style.transform && !document.documentElement.classList.contains('is-paging')), 'short slow drag springs back');
    await swipe(200, 600, 30, -260, 250);
    ok(await route() === 'income', 'a vertical scroll never changes page');
    await swipe(300, 420, -170, 4, 220); await swipe(300, 420, -170, 4, 220);
    ok(await route() === 'home', 'nothing before the first tab');
    ok(await page.evaluate(() => { const a = document.querySelector('.tab-pill').getBoundingClientRect(), b = document.querySelector('.tab.is-on').getBoundingClientRect(); return Math.abs(a.left - b.left) < 2; }), 'focus pill ends on the active tab');
  }

  console.log('[ambient] specks drift gently behind the app');
  const snap = () => page.evaluate(() => {
    const c = document.querySelector('.ambient canvas');
    if (!c) return null;
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let lit = 0, sum = 0, peak = 0;
    for (let i = 3; i < d.length; i += 4) { if (d[i] > 6) lit++; sum += d[i]; if (d[i] > peak) peak = d[i]; }
    const cs = getComputedStyle(document.querySelector('.ambient'));
    return { w: c.width, h: c.height, vw: innerWidth * Math.min(2, devicePixelRatio || 1), lit, sum, peak, pe: cs.pointerEvents, z: cs.zIndex, sig: d.filter((_, i) => i % 4 === 3 && i % 997 === 3).join(',') };
  });
  const a1 = await snap();
  await page.waitForTimeout(1500);
  const a2 = await snap();
  ok(a1 && a1.w === Math.round(a1.vw), 'canvas covers the viewport at device resolution (' + (a1 && a1.w) + ')');
  ok(a1 && a1.lit > 30 && a1.peak < 200, 'specks drawn and kept soft (lit ' + (a1 && a1.lit) + ', peak alpha ' + (a1 && a1.peak) + ')');
  ok(a1 && a2 && (a1.sig !== a2.sig || a1.sum !== a2.sum), 'the field moves over time');
  ok(a1 && a1.pe === 'none' && a1.z === '0', 'never catches taps, sits under the app');

  console.log('[photo] pick, frame, save');
  await page.evaluate(() => { location.hash = 'profile'; });
  await page.waitForTimeout(900);
  await page.locator('.me .me-photo-wrap input[type=file]').setInputFiles(path.join(__dirname, 'face.jpg'));
  await page.waitForSelector('.photo-view img');
  await page.waitForTimeout(500);
  const box = await page.locator('.photo-view').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 + 10, { steps: 6 });
  await page.mouse.up();
  await page.locator('#photo-z').fill('40');
  await page.screenshot({ path: path.join(out, 'photo-sheet.png') });
  await page.locator('.sheet-foot button', { hasText: 'احفظ الصورة' }).click();
  await page.waitForTimeout(500);
  const photo = await page.evaluate(() => (window.__mock.docs.get('ledger/profile') || {}).photo || '');
  ok(/^data:image\/jpeg;base64,/.test(photo) && photo.length < 100000, 'stored ' + Math.round(photo.length / 1024) + ' KB JPEG in the profile');
  ok((await page.locator('.navbar .avatar img').count()) === 1, 'header avatar shows the photo');
  await page.screenshot({ path: path.join(out, 'profile-photo.png') });
  await page.locator('.me button', { hasText: 'عدّل' }).click();
  await page.waitForSelector('.me-edit-photo');
  await page.locator('.me-edit-photo button', { hasText: 'شيلها' }).click();
  await page.waitForTimeout(300);
  ok(((await page.evaluate(() => window.__mock.docs.get('ledger/profile').photo)) || '') === '', 'photo removed');
  console.log(errors.filter((e) => !/ERR_FAILED/.test(e)).join('\n') || '  no console errors');
  await browser.close();
  console.log(failed ? 'FAILED ' + failed : 'ALL PASSED');
})().catch((e) => { console.error(e); process.exit(2); });
