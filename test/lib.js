// Shared Playwright setup: serve out/test.html at https://daftari.test/ with the mock injected; React from local copies.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const APP = path.resolve(__dirname, '..');
// The demo seed runs June → 6 Nov 2026, so the page's clock is pinned there; DAFTARI_NOW=real uses today.
const NOW = process.env.DAFTARI_NOW === 'real' ? null : process.env.DAFTARI_NOW || '2026-11-06T12:00:00+03:00';
const LIB = process.env.REACT_LIB || path.resolve(APP, '../ds/project/components/lib'); // local react/react-dom UMD copies
const html = () => fs.readFileSync(path.join(APP, 'out/test.html'), 'utf8');
const mock = fs.readFileSync(path.join(__dirname, 'mock.js'), 'utf8');
const seedJSON = fs.readFileSync(path.join(APP, 'seed/all.json'), 'utf8');
const SIZES = { phone: { width: 390, height: 844 }, small: { width: 360, height: 740 }, tablet: { width: 820, height: 1180 }, laptop: { width: 1440, height: 900 }, mid: { width: 1024, height: 768 } };

async function openApp(browser, opts = {}) {
  const size = SIZES[opts.size || 'phone'];
  const mobile = size.width < 900;
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: opts.dsf || 1, isMobile: mobile && opts.size !== 'tablet', hasTouch: mobile, locale: 'ar-IQ', timezoneId: 'Asia/Baghdad' });
  const page = await ctx.newPage();
  if (NOW && !opts.realClock) await page.clock.setFixedTime(new Date(NOW));
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')));
  const body = html().replace('<!--MOCK-->', '<script>' + (opts.seed === false ? '' : 'window.__SEED=' + (opts.seedJSON || seedJSON) + ';') + (opts.extra || '') + '</script><script>' + mock + '</script>');
  await page.route('**/*', async (r) => {
    const u = r.request().url();
    if (u.startsWith('https://daftari.test/')) return r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body });
    const cors = { 'access-control-allow-origin': '*' };
    if (u.includes('react-dom.production.min.js')) return r.fulfill({ status: 200, contentType: 'application/javascript', headers: cors, body: fs.readFileSync(path.join(LIB, 'react-dom.production.min.js')) });
    if (u.includes('react.production.min.js')) return r.fulfill({ status: 200, contentType: 'application/javascript', headers: cors, body: fs.readFileSync(path.join(LIB, 'react.production.min.js')) });
    return r.abort();
  });
  await page.goto('https://daftari.test/' + (opts.hash ? '#' + opts.hash : ''));
  await page.waitForTimeout(opts.wait || 600);
  return { ctx, page, errors };
}

async function layoutIssues(page) {
  return page.evaluate(() => {
    const W = window.innerWidth;
    const out = [];
    const clippedBy = (el) => { let p = el.parentElement; while (p && p.id !== 'root') { if (getComputedStyle(p).overflowX !== 'visible') return true; p = p.parentElement; } return false; };
    const skip = (el) => el.closest('.chips-scroll, .table-wrap, svg, .ai-chat, .sheet-body') || clippedBy(el);
    document.querySelectorAll('#root *').forEach((el) => {
      const b = el.getBoundingClientRect();
      if (!b.width || skip(el)) return;
      const st = getComputedStyle(el);
      if (st.position === 'fixed' && (b.top > window.innerHeight || b.bottom < 0)) return;
      if (b.right > W + 1 || b.left < -1) out.push((el.className && typeof el.className === 'string' ? '.' + el.className.split(' ').join('.') : el.tagName) + ' [' + Math.round(b.left) + ',' + Math.round(b.right) + ']');
    });
    const texts = [];
    document.querySelectorAll('#root *').forEach((el) => {
      if (skip(el) || el.children.length) return;
      const st = getComputedStyle(el);
      if (el.scrollWidth > el.clientWidth + 1 && st.overflow === 'visible' && st.whiteSpace === 'nowrap') texts.push(el.textContent.slice(0, 30));
    });
    return { sw: document.documentElement.scrollWidth, W, over: [...new Set(out)].slice(0, 8), clipped: texts.slice(0, 6) };
  });
}
/** Average colour actually painted where an element sits: catches things covered by another layer. */
async function painted(page, locator) {
  const { PNG } = (() => { try { return require('pngjs'); } catch (e) { return {}; } })();
  const box = await locator.boundingBox();
  if (!box) return null;
  const buf = await page.screenshot({ clip: { x: box.x + box.width * 0.25, y: box.y + box.height * 0.3, width: Math.max(1, box.width * 0.5), height: Math.max(1, box.height * 0.4) } });
  if (PNG) {
    const img = PNG.sync.read(buf);
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < img.data.length; i += 4) { r += img.data[i]; g += img.data[i + 1]; b += img.data[i + 2]; n++; }
    return { r: r / n, g: g / n, b: b / n };
  }
  return page.evaluate(async (b64) => {
    const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode();
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data; let r = 0, g = 0, bb = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; bb += d[i + 2]; n++; }
    return { r: r / n, g: g / n, b: bb / n };
  }, buf.toString('base64'));
}
module.exports = { chromium, openApp, layoutIssues, painted, APP, SIZES, NOW };
