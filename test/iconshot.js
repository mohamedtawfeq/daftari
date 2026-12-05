const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 1 });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('file://' + process.argv[2]);
  await p.waitForTimeout(400);
  await p.screenshot({ path: process.argv[3], fullPage: true });
  console.log(errs.join('\n') || 'ok');
  await b.close();
})();
