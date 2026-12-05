const path = require('path');
const fs = require('fs');
const { chromium, openApp, APP } = require('./lib');
const quiet = "try{var d=new Date();sessionStorage.setItem('daftari.toast',d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'))}catch(e){}";
(async () => {
  const browser = await chromium.launch();
  const out = (n) => path.join(APP, 'shots', 'parts', n + '.png');
  fs.mkdirSync(path.join(APP, 'shots', 'parts'), { recursive: true });
  const hideFixed = '.tabbar,.fab,.toast-host{visibility:hidden!important}';
  let { page } = await openApp(browser, { size: 'phone', wait: 900, hash: 'savings', extra: quiet, dsf: 2 });
  await page.addStyleTag({ content: hideFixed });
  await page.locator('.wallet').screenshot({ path: out('wallet') });
  await page.evaluate(() => { location.hash = 'advisor'; }); await page.waitForTimeout(600);
  await page.locator('.plan').screenshot({ path: out('plan') });
  await page.evaluate(() => { location.hash = 'profile'; }); await page.waitForTimeout(600);
  await page.locator('#grp-jam').screenshot({ path: out('profile-jam') });
  await page.evaluate(() => { location.hash = 'expenses'; }); await page.waitForTimeout(600);
  await page.locator('.jam details summary').click();
  await page.waitForTimeout(200);
  await page.locator('.jam').screenshot({ path: out('jam-before') });
  await page.context().close();
  const sd = JSON.parse(fs.readFileSync(path.join(APP, 'seed/all.json'), 'utf8'));
  sd.profile.jamiyas.work.turn = 4; // already received in September
  sd.months['2026-09'].tx['jr-work'] = { k: 'jamin', a: 2500000, c: 'IQD', jam: 'work', d: '2026-09-02', t: '10:00', at: 1 };
  ({ page } = await openApp(browser, { size: 'phone', wait: 900, hash: 'expenses', extra: quiet, dsf: 2, seedJSON: JSON.stringify(sd) }));
  await page.addStyleTag({ content: hideFixed });
  await page.locator('.jam').screenshot({ path: out('jam-after') });
  await browser.close();
})();
