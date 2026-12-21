#!/usr/bin/env python3
"""Bundle src/ into one self-contained page: out/daftari.html (the published artifact) and out/test.html (same page in a doctype skeleton, for Playwright)."""
import pathlib, re, subprocess, sys

ROOT = pathlib.Path(__file__).resolve().parent
OUT = ROOT / 'out'
OUT.mkdir(exist_ok=True)
minify = '--dev' not in sys.argv
cmd = ['bun', 'build', 'src/main.jsx', '--outfile', 'out/app.js', '--format', 'iife', '--target', 'browser']
if minify:
    cmd.append('--minify')
subprocess.run(cmd, cwd=ROOT, check=True)

js = (OUT / 'app.js').read_text().replace('</script', '<\\/script')
css = (ROOT / 'src' / 'styles.css').read_text()
css = re.sub(r'/\*.*?\*/', '', css, flags=re.S)
css = re.sub(r'\n\s*\n+', '\n', css).strip()

REACT = 'https://cdnjs.cloudflare.com/ajax/libs/react/18.3.1/umd/react.production.min.js'
REACT_DOM = 'https://cdnjs.cloudflare.com/ajax/libs/react-dom/18.3.1/umd/react-dom.production.min.js'

page = f'''<title>دفتري المالي</title>
<meta name="claude:viewport-fit-sides" content="cover">
<meta name="theme-color" content="#000000">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Amiri&family=Tajawal:wght@300;400;500;700;800&display=swap">
<style>
{css}
</style>
<div id="root" dir="rtl" lang="ar"></div>
<script src="{REACT}" crossorigin="anonymous"></script>
<script src="{REACT_DOM}" crossorigin="anonymous"></script>
<script>
{js}
</script>
'''
(OUT / 'daftari.html').write_text(page)

# Test copy: the platform wraps the page in a skeleton like this one; MOCK is replaced by the harness.
skeleton = ('<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover">'
            '<style>html,body{margin:0;padding:0}</style>'
            '</head><body><!--MOCK-->' + page + '</body></html>')
(OUT / 'test.html').write_text(skeleton)
# Google Apps Script copy: a full HTML document for HtmlService (Index.html) plus the server files.
import shutil
GAS = OUT / 'gas'
GAS.mkdir(exist_ok=True)
index = f'''<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>دفتري</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Amiri&family=Tajawal:wght@300;400;500;700;800&display=swap">
<style>
html,body{{margin:0;padding:0;background:#000}}
{css}
</style>
</head>
<body>
<div id="root" dir="rtl" lang="ar"></div>
<script src="{REACT}" crossorigin="anonymous"></script>
<script src="{REACT_DOM}" crossorigin="anonymous"></script>
<script>
{js}
</script>
</body>
</html>
'''
(GAS / 'Index.html').write_text(index)
for f in ('Code.gs', 'AI.gs'):
    shutil.copy(ROOT / 'gas' / f, GAS / f)
(GAS / 'test.html').write_text(index.replace('<body>', '<body><!--MOCK-->', 1))
# dist/ is committed: Apps Script pulls dist/Index.html from GitHub on every open, so pushing it is the deploy.
DIST = ROOT / 'dist'
DIST.mkdir(exist_ok=True)
for f in ('Index.html', 'Code.gs', 'AI.gs'):
    shutil.copy(GAS / f, DIST / f)
# GitHub Pages copy (docs/index.html): the same app in Firebase mode. Sign-in and data go to the owner's Firebase
# project «daftari» (Spark plan). This config is the public web-app config, safe to publish: access is guarded by the
# Firestore rules (users/{uid}/… only) and sign-up is turned off in the console.
FIREBASE = {
    'apiKey': 'AIzaSyCLiZmOHdN1YRIxWKkqeiO182fWh5A2dBQ',
    'authDomain': 'daftari-4a62a.firebaseapp.com',
    'projectId': 'daftari-4a62a',
    'storageBucket': 'daftari-4a62a.firebasestorage.app',
    'messagingSenderId': '145295219381',
    'appId': '1:145295219381:web:1d3a85af2a2e12d7653cfc',
}
FB_SDK = 'https://www.gstatic.com/firebasejs/10.14.1/firebase-{}-compat.js'
import json
import hashlib
BUILD = hashlib.sha1((js + css).encode()).hexdigest()[:12]
fb_scripts = ''.join(f'<script defer src="{FB_SDK.format(m)}"></script>\n' for m in ('app', 'auth', 'firestore'))
pages = f'''<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>دفتري</title>
<meta name="theme-color" content="#000000">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="دفتري">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<link rel="apple-touch-icon" sizes="180x180" href="apple-touch-icon.png">
<link rel="icon" type="image/png" href="favicon.png">
<link rel="manifest" href="manifest.webmanifest">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Amiri&family=Tajawal:wght@300;400;500;700;800&display=swap">
<style>
html,body{{margin:0;padding:0;background:#000}}
{css}
</style>
</head>
<body>
<div id="root" dir="rtl" lang="ar"><div class="boot" aria-busy="true" aria-label="يحمّل دفترك"><div class="boot-orb"><svg viewBox="0 0 112 112" aria-hidden="true"><defs><linearGradient id="bootg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFB27A"/><stop offset="1" stop-color="#FF6B2C"/></linearGradient></defs><circle class="trk" cx="56" cy="56" r="52"/><circle class="arc" cx="56" cy="56" r="52"/></svg><img src="apple-touch-icon.png" alt=""></div><div class="boot-name">دفتري</div><div class="boot-dots"><i></i><i></i><i></i></div></div></div>
<script>
// An old home-screen link (…/daftari/?app=<Apps Script id>) still lands here: remember the id on this device only,
// so the first screen can link back to the Google Sheets version for a backup, and tidy the address.
(function () {{
  try {{
    var q = new URLSearchParams(location.search), id = q.get('app') || '';
    if (/^[A-Za-z0-9_-]{{20,120}}$/.test(id)) localStorage.setItem('daftari.oldApp', id);
    if (q.has('app') || q.has('go') || q.has('r')) history.replaceState(null, '', location.pathname + location.hash);
  }} catch (e) {{}}
}})();
window.DAFTARI_FIREBASE = {json.dumps(FIREBASE)};
window.DAFTARI_BUILD = '{BUILD}';
// Always run the newest version: on open and whenever the app comes back to the screen, ask GitHub Pages for the page
// past every cache; if it carries another build, load that one (once per build, so it can never loop).
(function () {{
  function check() {{
    if (!window.fetch) return;
    fetch(location.pathname + '?b=' + Date.now(), {{ cache: 'no-store' }}).then(function (r) {{ return r.ok ? r.text() : ''; }}).then(function (t) {{
      var m = /DAFTARI_BUILD = '([0-9a-f]{{12}})'/.exec(t || '');
      if (!m || m[1] === window.DAFTARI_BUILD) return;
      try {{ if (sessionStorage.getItem('daftari.upd') === m[1]) return; sessionStorage.setItem('daftari.upd', m[1]); }} catch (e) {{ return; }}
      location.replace(location.pathname + '?r=' + m[1] + location.hash);
    }}).catch(function () {{}});
  }}
  setTimeout(check, 1500);
  // Instant opens: a service worker keeps the app and its libraries on this device (only on the real site).
  if ('serviceWorker' in navigator && location.hostname === 'mohamedtawfeq.github.io' && !navigator.webdriver) {{
    window.addEventListener('load', function () {{ navigator.serviceWorker.register('sw.js').catch(function () {{}}); }});
  }}
  document.addEventListener('visibilitychange', function () {{ if (document.visibilityState === 'visible') check(); }});
}})();
</script>
{fb_scripts}<script src="{REACT}" crossorigin="anonymous"></script>
<script src="{REACT_DOM}" crossorigin="anonymous"></script>
<script>
{js}
</script>
</body>
</html>
'''
(ROOT / 'docs' / 'index.html').write_text(pages)
print('page', len(page.encode()) // 1024, 'KB  js', len(js.encode()) // 1024, 'KB  css', len(css.encode()) // 1024, 'KB')
print('google', len(index.encode()) // 1024, 'KB')
print('pages', len(pages.encode()) // 1024, 'KB')
