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
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Amiri&family=Tajawal:wght@400;500;700;800&display=swap">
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
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Amiri&family=Tajawal:wght@400;500;700;800&display=swap">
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
print('page', len(page.encode()) // 1024, 'KB  js', len(js.encode()) // 1024, 'KB  css', len(css.encode()) // 1024, 'KB')
print('google', len(index.encode()) // 1024, 'KB')
