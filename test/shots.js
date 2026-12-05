// Full-page screenshot of each screen at one size; prints console errors and layout overflow.
const path = require('path');
const fs = require('fs');
const { chromium, openApp, layoutIssues, APP } = require('./lib');
const [, , size = 'phone', only] = process.argv;
const ROUTES = (only || 'home,activity,income,expenses,savings,advisor,debts,profile').split(',');
(async () => {
  const browser = await chromium.launch();
  const out = path.join(APP, 'shots', size);
  fs.mkdirSync(out, { recursive: true });
  const { page, errors } = await openApp(browser, { size });
  for (const r of ROUTES) {
    await page.evaluate((h) => { location.hash = h; }, r);
    await page.waitForTimeout(700);
    const li = await layoutIssues(page);
    await page.screenshot({ path: path.join(out, r + '-top.png') });
    await page.addStyleTag({ content: '.tabbar,.fab,.toast-host,.navbar{visibility:hidden!important}' }).then((h) => h.evaluate((el) => { el.id = 'hidefixed'; }));
    await page.screenshot({ path: path.join(out, r + '.png'), fullPage: true });
    await page.evaluate(() => document.getElementById('hidefixed').remove());
    const flags = [];
    if (li.sw > li.W) flags.push('HSCROLL ' + li.sw + '>' + li.W);
    if (li.over.length) flags.push('over: ' + li.over.join(' '));
    if (li.clipped.length) flags.push('clipped: ' + li.clipped.join(' | '));
    console.log(size, r, flags.join(' || ') || 'ok');
  }
  if (errors.length) console.log('ERRORS:\n  ' + [...new Set(errors)].join('\n  '));
  await browser.close();
})();
