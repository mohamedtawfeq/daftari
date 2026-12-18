/**
 * دفتري — كل بيانات التطبيق تنحفظ بهذا الملف (Google Sheets)، والتطبيق نفسه يشتغل من هنا كـ Web App خاص بيك.
 *
 * الصفحات اللي يسويها:
 *   الحركات       كل وارد ومصروف وادخار وجمعية ودين، سطر لكل حركة (الأحدث فوق).
 *   الملخص        مجاميع كل شهر، والمصاريف حسب الفئة.
 *   الديون        كل دين: المبلغ والمسدَّد والباقي.
 *   خطة الواردات  المتوقع من كل مصدر بكل شهر.
 *   _النظام       الإعدادات والصورة (مخفية، لا تعدّلها).
 *
 * تگدر تعدّل أو تضيف أسطر بالحركات والديون والخطة من الشيت مباشرة؛ التطبيق يقراها أول ما ترجع له.
 * لا تغيّر عناوين الأعمدة ولا أسماء الصفحات.
 *
 * «امسح كل البيانات» بالتطبيق ما يضيّع شي: قبل المسح تنحفظ نسخة كاملة من هذا الملف باسم «نظام حساباتي — أرشيف <التاريخ>» بـ Drive،
 * وبعدها هذا الملف يتفرغ ويكمل كدفتر جديد باسم «نظام حساباتي». (لهذا السكربت يطلب صلاحية إنشاء ملفات شيت.)
 */

var APP_TITLE = 'دفتري';
/**
 * The backup deployment («نسخة احتياطية من تطبيق Firebase») is open to anyone, so it is created from a
 * version saved with this set to true: in that version only doPost works, the app page and all
 * api_* calls refuse. The private deployment always runs a version with false. Keep false here.
 */
var PUBLIC_BACKUP_ONLY = false;
function privateOnly_() { if (PUBLIC_BACKUP_ONLY) throw new Error('not here'); }
var FILE_NAME = 'نظام حساباتي'; // اسم ملف الشيت، والأرشيف ينسمّى «نظام حساباتي — أرشيف <التاريخ>»
var TAB = { tx: 'الحركات', sum: 'الملخص', debts: 'الديون', plan: 'خطة الواردات', sys: '_النظام' };

var TX_HEAD = ['التاريخ', 'الوقت', 'النوع', 'البند', 'المبلغ', 'العملة', 'سعر الدولار', 'بالدينار', 'ملاحظة', 'المعرّف', 'تفاصيل'];
var C = { d: 0, t: 1, k: 2, item: 3, a: 4, c: 5, r: 6, iqd: 7, n: 8, id: 9, x: 10 };
var DEBT_HEAD = ['الشخص', 'النوع', 'المبلغ', 'القسط الشهري', 'تاريخ البداية', 'الاستحقاق', 'ملاحظة', 'المسدَّد', 'الباقي', 'المعرّف', 'تفاصيل'];
var D = { person: 0, dir: 1, amount: 2, monthly: 3, created: 4, due: 5, note: 6, paid: 7, left: 8, id: 9, x: 10 };
var PLAN_HEAD = ['الشهر', 'المصدر', 'المتوقع', 'المعرّف'];
var SYS_HEAD = ['المفتاح', 'الجزء', 'القيمة'];

var KINDS = {
  exp: 'مصروف', inc: 'وارد', save: 'ادخار', unsave: 'سحب من الادخار', jam: 'قسط جمعية', jamin: 'استلام جمعية',
  lend: 'انطيت دين', borrow: 'أخذت دين', repay: 'تسديد دين', adj: 'تصحيح الرصيد',
};
var LINK = { exp: 'cat', inc: 'src', save: 'jar', unsave: 'jar', jam: 'jam', jamin: 'jam', lend: 'debt', borrow: 'debt', repay: 'debt' };
var LINK_FIELDS = ['cat', 'src', 'jar', 'jam', 'debt'];
var CURS = { IQD: 'دينار', USD: 'دولار' };
var DIRS = { owed: 'إلي', owe: 'عليّ' };
var MONTHS_AR = ['كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول'];
var CHUNK = 40000; // a cell holds up to 50,000 characters
var READABLE_TX = ['d', 't', 'a', 'c', 'r', 'n'];
var READABLE_DEBT = ['person', 'dir', 'amount', 'monthly', 'created', 'due', 'note'];

var KIND_OF = invert_(KINDS);
var CUR_OF = invert_(CURS);
var DIR_OF = invert_(DIRS);

/* ───────────────────────── entry points ───────────────────────── */

function doGet() {
  if (PUBLIC_BACKUP_ONLY) return HtmlService.createHtmlOutput('');
  withLock_(ensure_);
  var html = remoteIndex_();
  var out = html ? HtmlService.createHtmlOutput(html) : HtmlService.createHtmlOutputFromFile('Index');
  return out
    .setTitle(APP_TITLE)
    .setFaviconUrl(ICON_URL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/**
 * الواجهة تنسحب من GitHub (dist/Index.html بالريبو) حتى أي تعديل ينرفع هناك يوصل للتطبيق مباشرة بدون نشر جديد.
 * الريبو عام، فما يحتاج مفتاح. (إذا رجع Private، ضيف GITHUB_TOKEN بخصائص السكربت: مفتاح قراءة فقط لريبو daftari.)
 * إذا GitHub ما رد، يشتغل التطبيق من آخر نسخة بالكاش، أو من ملف Index المحفوظ هنا.
 * النسخة تنحفظ بالكاش ويُسأل GitHub بـ ETag، فإذا ما تغيّر شي يرجع 304 بسرعة.
 */
var GH = { repo: 'mohamedtawfeq/daftari', path: 'dist/Index.html', ref: 'main' };
var GH_CHUNK = 40000;
var ICON_URL = 'https://raw.githubusercontent.com/' + GH.repo + '/' + GH.ref + '/assets/icon-180.png';

function remoteIndex_() {
  var token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
  var cache = CacheService.getScriptCache();
  var cached = readCachedIndex_(cache);
  var url = token ? 'https://api.github.com/repos/' + GH.repo + '/contents/' + GH.path + '?ref=' + GH.ref
    : 'https://raw.githubusercontent.com/' + GH.repo + '/' + GH.ref + '/' + GH.path;
  var headers = token ? { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github.raw', 'X-GitHub-Api-Version': '2022-11-28' } : {};
  if (cached) headers['If-None-Match'] = cached.etag;
  try {
    var res = UrlFetchApp.fetch(url, { headers: headers, muteHttpExceptions: true });
    var code = res.getResponseCode();
    if (code === 304 && cached) return cached.html;
    if (code === 200) {
      var html = res.getContentText('UTF-8');
      if (html.indexOf('<div id="root"') !== -1) {
        var h = res.getHeaders(), etag = '';
        for (var k in h) if (k.toLowerCase() === 'etag') etag = h[k];
        writeCachedIndex_(cache, html, etag);
        return html;
      }
    }
  } catch (e) { /* GitHub unreachable: fall back below */ }
  return cached ? cached.html : null;
}

function readCachedIndex_(cache) {
  var meta = cache.get('gh.meta');
  if (!meta) return null;
  meta = JSON.parse(meta);
  var keys = [];
  for (var i = 0; i < meta.n; i++) keys.push('gh.' + i);
  var parts = cache.getAll(keys), html = '';
  for (var j = 0; j < keys.length; j++) {
    if (parts[keys[j]] == null) return null;
    html += parts[keys[j]];
  }
  return meta.etag ? { html: html, etag: meta.etag } : null;
}

function writeCachedIndex_(cache, html, etag) {
  var vals = {}, n = 0;
  for (var i = 0; i < html.length; i += GH_CHUNK) vals['gh.' + n++] = html.slice(i, i + GH_CHUNK);
  try {
    cache.putAll(vals, 21600);
    cache.put('gh.meta', JSON.stringify({ n: n, etag: etag }), 21600);
  } catch (e) { /* too big for the cache: it just fetches in full next time */ }
}

function onOpen() {
  try {
    SpreadsheetApp.getUi().createMenu('دفتري').addItem('رتّب الصفحات وحدّث الملخص', 'tidyUp').addToUi();
  } catch (e) { /* opened without a UI */ }
}

/** From the «دفتري» menu: re-read everything, fix ids and order, refresh the summary. */
function tidyUp() {
  withLock_(function () { ensure_(); write_(read_()); });
  try { SpreadsheetApp.getActive().toast('رتبت الصفحات وحدّثت الملخص', APP_TITLE, 4); } catch (e) { /* ignore */ }
}

/** Called by the app: everything it needs, in the shape it keeps in memory. */
function api_load() {
  privateOnly_();
  return withLock_(function () {
    ensure_();
    var st = read_();
    write_(st);
    return JSON.stringify(view_(st));
  });
}

/* ───────────────────────── backup from the Firebase app ───────────────────────── */

/**
 * The app on GitHub Pages keeps its data in Firebase and sends a full copy here after changes,
 * so this sheet stays a readable backup. This needs a second deployment that anyone can reach
 * (the browser can't sign in to Google from GitHub Pages), so every request must carry the
 * secret BACKUP_TOKEN. It only writes this sheet; it never sends any data back.
 * One-time setup: deploy as a web app (execute as me, anyone), put the deployment id in the
 * Script Property BACKUP_DEPLOYMENT, run backupCode() and paste the code it logs into the app.
 */
function doPost(e) {
  var out;
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var props = PropertiesService.getScriptProperties();
    var token = props.getProperty('BACKUP_TOKEN');
    if (!token || typeof req.token !== 'string' || !sameSecret_(req.token, token)) {
      out = { ok: false, code: 'auth' };
    } else {
      out = withLock_(function () { return backupWrite_(req.data || {}, !!req.force); });
      if (out.ok) props.setProperty('BACKUP_AT', out.at);
    }
  } catch (err) {
    out = { ok: false, code: 'error', msg: String(err && err.message || err).slice(0, 200) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/** Replaces the sheet with the app's copy. Refuses when the copy is much smaller (a wipe by mistake), unless forced. */
function backupWrite_(d, force) {
  if (!d.profile || typeof d.profile !== 'object') return { ok: false, code: 'empty' };
  ensure_();
  var st = read_();
  var months = d.months && typeof d.months === 'object' ? d.months : {};
  var got = 0;
  Object.keys(months).forEach(function (ym) { got += Object.keys((months[ym] && months[ym].tx) || {}).length; });
  var have = st.txs.length;
  if (!force && have >= 10 && got < have * 0.5) return { ok: false, code: 'shrink', have: have, got: got };
  var profile = JSON.parse(JSON.stringify(d.profile));
  delete profile.sheetBackup;
  st.profile = profile;
  st.debts = {}; st.badDebts = [];
  Object.keys(d.debts || {}).forEach(function (id) { if (d.debts[id] && typeof d.debts[id] === 'object') st.debts[id] = d.debts[id]; });
  st.txs = []; st.badTx = []; st.plan = {}; st.badPlan = []; st.tombs = {};
  Object.keys(months).forEach(function (ym) { opMonth_(st, ym, months[ym], true); });
  write_(st);
  return { ok: true, at: new Date().toISOString(), tx: st.txs.length, debts: Object.keys(st.debts).length };
}

function sameSecret_(a, b) {
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Run once from the editor: makes the secret (if missing) and logs the code to paste in the app. */
function backupCode() {
  var props = PropertiesService.getScriptProperties();
  var token = props.getProperty('BACKUP_TOKEN');
  if (!token) { token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''); props.setProperty('BACKUP_TOKEN', token); }
  var dep = props.getProperty('BACKUP_DEPLOYMENT');
  if (!dep) { console.log('أول شي سوّي النشر العام وحط رقمه بخاصية BACKUP_DEPLOYMENT'); return ''; }
  var code = dep + '.' + token;
  console.log('رمز الربط (الصقه بالتطبيق، لا تنشره): ' + code);
  return code;
}

/** Called by the app with a list of changes, applied in order. */
function api_apply(json) {
  privateOnly_();
  var ops = [];
  try { ops = JSON.parse(json) || []; } catch (e) { ops = []; }
  if (!Array.isArray(ops)) ops = [];
  return withLock_(function () {
    ensure_();
    var st = read_();
    var applied = 0;
    ops.forEach(function (op) {
      try { if (apply_(st, op)) applied++; } catch (e) { console.warn('skipped a change: ' + e); }
    });
    write_(st);
    var out = { ok: true, applied: applied, invalid: badCount_(st) };
    if (st.archive) out.archive = st.archive;
    return JSON.stringify(out);
  });
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(28000);
  try { return fn(); } finally { lock.releaseLock(); }
}

/* ───────────────────────── changes from the app ───────────────────────── */

function apply_(st, op) {
  if (!op || typeof op !== 'object') return false;
  switch (op.o) {
    case 'tx': return opTx_(st, op.ym, op.id, op.tx);
    case 'plan': return opPlan_(st, op.ym, op.src, op.v);
    case 'month': return opMonth_(st, op.ym, op.doc, !!op.replace);
    case 'debt':
      if (!op.id) return false;
      if (op.d && typeof op.d === 'object') st.debts[String(op.id)] = op.d; else delete st.debts[String(op.id)];
      return true;
    case 'debts':
      st.debts = {};
      st.badDebts = [];
      Object.keys(op.items || {}).forEach(function (id) { if (op.items[id] && typeof op.items[id] === 'object') st.debts[id] = op.items[id]; });
      return true;
    case 'profile':
      if (op.p && typeof op.p === 'object') { st.profile = op.p; return true; }
      // No profile means starting over. Keep everything in an archive copy first, then clear.
      if (!st.archive && hasData_(st)) st.archive = archive_();
      st.profile = null; st.txs = []; st.badTx = []; st.debts = {}; st.badDebts = []; st.plan = {}; st.badPlan = []; st.tombs = {};
      return true;
  }
  return false;
}

function hasData_(st) {
  return !!(st.profile || st.txs.length || st.badTx.length || Object.keys(st.debts).length || st.badDebts.length || Object.keys(st.plan).length || st.badPlan.length);
}

/** A full copy of this file, as it is before the wipe. Throws if it can't be made, so the wipe is skipped and nothing is lost. */
function archive_() {
  var ss = SpreadsheetApp.getActive();
  var name = FILE_NAME + ' — أرشيف ' + Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm');
  var copy = ss.copy(name);
  if (ss.getName() !== FILE_NAME) ss.rename(FILE_NAME);
  return { name: name, url: copy.getUrl() };
}

function opTx_(st, ym, id, tx) {
  if (!id || !isYm_(ym)) return false;
  id = String(id);
  st.txs = st.txs.filter(function (t) { return !(t.id === id && t.tx.d.slice(0, 7) === ym); });
  var dead = st.tombs[ym] || [];
  if (tx && typeof tx === 'object' && KINDS[tx.k] && isDate_(tx.d) && isFinite(Number(tx.a))) {
    var clean = JSON.parse(JSON.stringify(tx));
    clean.a = Number(clean.a);
    st.txs.push({ id: id, tx: clean });
    if (dead.indexOf(id) >= 0) st.tombs[ym] = dead.filter(function (x) { return x !== id; });
  } else if (!tx && /^jm-/.test(id) && dead.indexOf(id) < 0) {
    // A جمعية share the owner deleted stays deleted: remember its id so it isn't posted again.
    st.tombs[ym] = dead.concat([id]);
  }
  if (st.tombs[ym] && !st.tombs[ym].length) delete st.tombs[ym];
  return true;
}

function opPlan_(st, ym, src, v) {
  if (!isYm_(ym) || !src) return false;
  var n = Number(v);
  if (v == null || !isFinite(n)) {
    if (st.plan[ym]) { delete st.plan[ym][src]; if (!Object.keys(st.plan[ym]).length) delete st.plan[ym]; }
  } else (st.plan[ym] = st.plan[ym] || {})[String(src)] = n;
  return true;
}

function opMonth_(st, ym, doc, replace) {
  if (!isYm_(ym)) return false;
  if (!doc || replace) {
    st.txs = st.txs.filter(function (t) { return t.tx.d.slice(0, 7) !== ym; });
    delete st.plan[ym];
    delete st.tombs[ym];
  }
  if (doc && typeof doc === 'object') {
    var tx = doc.tx || {};
    Object.keys(tx).forEach(function (id) { opTx_(st, ym, id, tx[id]); });
    var plan = doc.plan || {};
    Object.keys(plan).forEach(function (src) { opPlan_(st, ym, src, plan[src]); });
  }
  return true;
}

/* ───────────────────────── reading the sheet ───────────────────────── */

function read_() {
  var ss = SpreadsheetApp.getActive();
  var st = { profile: null, debts: {}, txs: [], plan: {}, tombs: {}, badTx: [], badDebts: [], badPlan: [], raw: {} };

  var sysRows = readTable_(ss.getSheetByName(TAB.sys), SYS_HEAD.length);
  st.raw.sys = sysRows;
  var sys = readSys_(sysRows);
  st.profile = sys.profile;
  if (st.profile && sys.photo) st.profile.photo = sys.photo;
  st.tombs = sys.tombs && typeof sys.tombs === 'object' ? sys.tombs : {};

  var debtRows = readTable_(ss.getSheetByName(TAB.debts), DEBT_HEAD.length);
  st.raw.debts = debtRows;
  var seenDebt = {};
  debtRows.forEach(function (row) {
    if (blank_(row)) return;
    var d = parseDebt_(row);
    if (!d) { st.badDebts.push(row); return; }
    if (!d.id || seenDebt[d.id]) d.id = newId_();
    seenDebt[d.id] = true;
    st.debts[d.id] = d.debt;
  });

  var L = names_(st.profile, st.debts);

  var planRows = readTable_(ss.getSheetByName(TAB.plan), PLAN_HEAD.length);
  st.raw.plan = planRows;
  planRows.forEach(function (row) {
    if (blank_(row)) return;
    var ym = ym_(row[0]);
    var v = num_(row[2]);
    var name = str_(row[1]);
    var src = str_(row[3]);
    if (name && name !== (L.name.src[src] || '') && L.byName.src[name]) src = L.byName.src[name];
    if (!src && name) src = L.byName.src[name] || '';
    if (!ym || !src || !isFinite(v)) { st.badPlan.push(row); return; }
    (st.plan[ym] = st.plan[ym] || {})[src] = v;
  });

  var txRows = readTable_(ss.getSheetByName(TAB.tx), TX_HEAD.length);
  st.raw.tx = txRows;
  var seenTx = {};
  txRows.forEach(function (row) {
    if (blank_(row)) return;
    var t = parseTx_(row, L);
    if (!t) { st.badTx.push(row); return; }
    if (!t.id || seenTx[t.id]) t.id = newId_();
    seenTx[t.id] = true;
    st.txs.push(t);
  });
  return st;
}

function parseTx_(row, L) {
  var x = json_(row[C.x]);
  x = x && typeof x === 'object' ? x : {};
  var label = str_(row[C.k]);
  var k = KIND_OF[label] || (KINDS[label] ? label : '') || (KINDS[x.k] ? x.k : '');
  var d = isoDate_(row[C.d]);
  var a = num_(row[C.a]);
  if (!k || !d || !isFinite(a)) return null;
  var tx = {};
  Object.keys(x).forEach(function (key) { if (READABLE_TX.indexOf(key) < 0) tx[key] = x[key]; });
  tx.k = k;
  tx.d = d;
  tx.t = hhmm_(row[C.t]) || '12:00';
  tx.a = a;
  var cur = str_(row[C.c]);
  tx.c = CUR_OF[cur] || (CURS[cur] ? cur : '') || 'IQD';
  var r = num_(row[C.r]);
  if (tx.c === 'USD' && r > 0) tx.r = r;
  var n = str_(row[C.n]);
  if (n) tx.n = n;
  var f = LINK[k];
  LINK_FIELDS.forEach(function (g) { if (g !== f) delete tx[g]; });
  if (f) {
    var name = str_(row[C.item]);
    var id = tx[f] ? String(tx[f]) : '';
    if (name && name !== (L.name[f][id] || '') && L.byName[f][name]) id = L.byName[f][name];
    if (!id && f === 'cat') id = 'other';
    if (id) tx[f] = id; else delete tx[f];
  }
  if (!tx.at) tx.at = epoch_(d, tx.t);
  return { id: str_(row[C.id]), tx: tx };
}

function parseDebt_(row) {
  var x = json_(row[D.x]);
  x = x && typeof x === 'object' ? x : {};
  var person = str_(row[D.person]);
  var amount = num_(row[D.amount]);
  if (!person || !isFinite(amount) || amount < 0) return null;
  var debt = {};
  Object.keys(x).forEach(function (key) { if (READABLE_DEBT.indexOf(key) < 0) debt[key] = x[key]; });
  var dir = str_(row[D.dir]);
  debt.person = person;
  debt.dir = DIR_OF[dir] || (DIRS[dir] ? dir : '') || 'owed';
  debt.amount = amount;
  var monthly = num_(row[D.monthly]);
  if (monthly > 0) debt.monthly = monthly;
  debt.created = isoDate_(row[D.created]);
  debt.due = isoDate_(row[D.due]);
  debt.note = str_(row[D.note]);
  return { id: str_(row[D.id]), debt: debt };
}

function readSys_(rows) {
  var parts = {};
  rows.forEach(function (r) {
    var key = str_(r[0]);
    if (!key) return;
    var v = r[2] == null ? '' : String(r[2]);
    (parts[key] = parts[key] || []).push([Number(r[1]) || 0, v.charAt(0) === '~' ? v.slice(1) : v]);
  });
  var join = function (key) {
    return (parts[key] || []).sort(function (a, b) { return a[0] - b[0]; }).map(function (p) { return p[1]; }).join('');
  };
  return { profile: json_(join('profile')), photo: join('photo'), tombs: json_(join('tombs')) };
}

/** Item names, both ways, so the sheet can show «مصاريف يومية» while the app keeps «daily». */
function names_(p, debts) {
  var name = {}, byName = {};
  var lists = { cat: (p && p.categories) || {}, src: (p && p.sources) || {}, jar: (p && p.jars) || {}, jam: (p && p.jamiyas) || {}, debt: {} };
  Object.keys(debts || {}).forEach(function (id) { if (debts[id]) lists.debt[id] = { name: debts[id].person }; });
  Object.keys(lists).forEach(function (f) {
    name[f] = {}; byName[f] = {};
    var archived = {};
    Object.keys(lists[f]).forEach(function (id) {
      var o = lists[f][id];
      if (!o || typeof o !== 'object') return;
      var nm = String(o.name == null ? '' : o.name).trim();
      name[f][id] = nm;
      if (!nm) return;
      if (o.archived) { if (!(nm in archived)) archived[nm] = id; return; }
      if (!(nm in byName[f])) byName[f][nm] = id;
    });
    Object.keys(archived).forEach(function (nm) { if (!(nm in byName[f])) byName[f][nm] = archived[nm]; });
  });
  return { name: name, byName: byName };
}

/* ───────────────────────── writing the sheet ───────────────────────── */

function write_(st) {
  var ss = SpreadsheetApp.getActive();
  var L = names_(st.profile, st.debts);
  var rate = rateOf_(st.profile);

  st.txs.sort(function (a, b) {
    return (b.tx.d + (b.tx.t || '')).localeCompare(a.tx.d + (a.tx.t || '')) || (Number(b.tx.at) || 0) - (Number(a.tx.at) || 0);
  });
  var txRows = st.badTx.map(fit_(TX_HEAD.length)).concat(st.txs.map(function (t) { return txRow_(t, L, rate); }));
  var txSheet = ss.getSheetByName(TAB.tx);
  if (putTable_(txSheet, TX_HEAD.length, txRows, st.raw.tx, TX_FORMATS, decorateTx_)) {
    var usd = [];
    txRows.forEach(function (row, i) { if (row[C.c] === CURS.USD) usd.push(colLetter_(C.a + 1) + (i + 2)); });
    if (usd.length) txSheet.getRangeList(usd).setNumberFormat('#,##0.00');
  }

  var paid = {};
  st.txs.forEach(function (t) { if (t.tx.k === 'repay' && t.tx.debt) paid[t.tx.debt] = (paid[t.tx.debt] || 0) + iqd_(t.tx, rate); });
  var debtIds = Object.keys(st.debts).sort(function (a, b) { return String(st.debts[b].created || '').localeCompare(String(st.debts[a].created || '')) || a.localeCompare(b); });
  var debtRows = debtIds.map(function (id) { return debtRow_(id, st.debts[id], paid[id] || 0); }).concat(st.badDebts.map(fit_(DEBT_HEAD.length)));
  putTable_(ss.getSheetByName(TAB.debts), DEBT_HEAD.length, debtRows, st.raw.debts, DEBT_FORMATS, decorateDebts_);

  var srcOrder = function (id) { var s = st.profile && st.profile.sources && st.profile.sources[id]; return (s && s.order) || 99; };
  var planRows = [];
  Object.keys(st.plan).sort().reverse().forEach(function (ym) {
    Object.keys(st.plan[ym]).sort(function (a, b) { return srcOrder(a) - srcOrder(b) || a.localeCompare(b); }).forEach(function (src) {
      planRows.push([ym, L.name.src[src] || src, st.plan[ym][src], src]);
    });
  });
  planRows = planRows.concat(st.badPlan.map(fit_(PLAN_HEAD.length)));
  putTable_(ss.getSheetByName(TAB.plan), PLAN_HEAD.length, planRows, st.raw.plan, PLAN_FORMATS, null);

  putTable_(ss.getSheetByName(TAB.sys), SYS_HEAD.length, sysRows_(st), st.raw.sys, SYS_FORMATS, null);

  // The summary is derived from the rows above, so a failure here must never lose the save itself.
  try { SpreadsheetApp.flush(); } catch (e) { console.error('flush before summary: ' + e); throw e; }
  try { writeSummary_(ss.getSheetByName(TAB.sum), st, rate, L); } catch (e) { console.error('summary skipped: ' + e); }
}

var TX_FORMATS = [[C.d, 'yyyy-mm-dd'], [C.t, '@'], [C.k, '@'], [C.item, '@'], [C.a, '#,##0'], [C.c, '@'], [C.r, '#,##0'], [C.iqd, '#,##0'], [C.n, '@'], [C.id, '@'], [C.x, '@']];
var DEBT_FORMATS = [[D.person, '@'], [D.dir, '@'], [D.amount, '#,##0'], [D.monthly, '#,##0'], [D.created, 'yyyy-mm-dd'], [D.due, 'yyyy-mm-dd'], [D.note, '@'], [D.paid, '#,##0'], [D.left, '#,##0'], [D.id, '@'], [D.x, '@']];
var PLAN_FORMATS = [[0, '@'], [1, '@'], [2, '#,##0'], [3, '@']];
var SYS_FORMATS = [[0, '@'], [1, '0'], [2, '@']];

function txRow_(t, L, rate) {
  var tx = t.tx;
  var f = LINK[tx.k];
  var x = {};
  Object.keys(tx).sort().forEach(function (key) { if (READABLE_TX.indexOf(key) < 0) x[key] = tx[key]; });
  return [
    tx.d, tx.t || '', KINDS[tx.k] || tx.k, f ? (L.name[f][tx[f]] || tx[f] || '') : '',
    tx.a, CURS[tx.c] || tx.c || CURS.IQD, tx.c === 'USD' && tx.r ? tx.r : '', Math.round(iqd_(tx, rate)),
    tx.n || '', t.id, JSON.stringify(x),
  ];
}

function debtRow_(id, d, paid) {
  var x = {};
  Object.keys(d).sort().forEach(function (key) { if (READABLE_DEBT.indexOf(key) < 0) x[key] = d[key]; });
  var amount = Number(d.amount) || 0;
  return [
    d.person || '', DIRS[d.dir] || DIRS.owed, amount, d.monthly || '', d.created || '', d.due || '', d.note || '',
    Math.round(paid), Math.round(Math.max(0, amount - paid)), id, JSON.stringify(x),
  ];
}

function sysRows_(st) {
  var rows = [];
  var add = function (key, s) {
    for (var i = 0, n = 0; i < s.length; i += CHUNK, n++) rows.push([key, n, '~' + s.slice(i, i + CHUNK)]);
  };
  if (st.profile) {
    var p = JSON.parse(JSON.stringify(st.profile));
    var photo = typeof p.photo === 'string' ? p.photo : '';
    delete p.photo;
    add('profile', JSON.stringify(p));
    if (photo) add('photo', photo);
  }
  if (Object.keys(st.tombs).length) add('tombs', JSON.stringify(st.tombs));
  return rows;
}

function writeSummary_(sh, st, rate, L) {
  var by = {};
  st.txs.forEach(function (t) {
    var tx = t.tx, ym = tx.d.slice(0, 7), v = iqd_(tx, rate);
    var m = by[ym] || (by[ym] = { inc: 0, exp: 0, save: 0, jam: 0, cat: {} });
    if (tx.k === 'inc') m.inc += v;
    else if (tx.k === 'exp') { m.exp += v; var c = tx.cat || 'other'; m.cat[c] = (m.cat[c] || 0) + v; }
    else if (tx.k === 'save') m.save += v;
    else if (tx.k === 'unsave') m.save -= v;
    else if (tx.k === 'jam') m.jam += v;
    else if (tx.k === 'jamin') m.jam -= v;
  });
  var months = Object.keys(by).sort().reverse();
  var recent = months.slice(0, 12);
  var width = Math.max(7, recent.length + 1);
  var rows = [];
  var row = function (cells) { while (cells.length < width) cells.push(''); rows.push(cells); };
  row(['الشهر', 'الوارد', 'المصاريف', 'الجمعية', 'الادخار', 'الصافي', 'نسبة الادخار']);
  months.forEach(function (ym) {
    var m = by[ym];
    row([ymLabel_(ym), Math.round(m.inc), Math.round(m.exp), Math.round(m.jam), Math.round(m.save), Math.round(m.inc - m.exp - m.jam - m.save), m.inc > 0 ? m.save / m.inc : '']);
  });
  var catHead = rows.length + 2;
  if (recent.length) {
    row([]);
    row(['المصاريف حسب الفئة'].concat(recent.map(ymLabel_)));
    var cats = {};
    recent.forEach(function (ym) { Object.keys(by[ym].cat).forEach(function (c) { cats[c] = (cats[c] || 0) + by[ym].cat[c]; }); });
    Object.keys(cats).sort(function (a, b) { return cats[b] - cats[a]; }).forEach(function (c) {
      row([L.name.cat[c] || c].concat(recent.map(function (ym) { return Math.round(by[ym].cat[c] || 0); })));
    });
  }

  var cur = sh.getLastRow() ? sh.getRange(1, 1, sh.getLastRow(), Math.max(sh.getLastColumn(), 1)).getValues() : [];
  if (sameTable_(cur, rows)) return;
  sh.clear();
  if (sh.getMaxColumns() < width) sh.insertColumnsAfter(sh.getMaxColumns(), width - sh.getMaxColumns());
  if (sh.getMaxRows() < rows.length + 1) sh.insertRowsAfter(sh.getMaxRows(), rows.length + 1 - sh.getMaxRows());
  sh.getRange(1, 1, rows.length, 1).setNumberFormat('@');
  sh.getRange(1, 1, rows.length, width).setValues(rows).setVerticalAlignment('middle');
  styleHead_(sh.getRange(1, 1, 1, 7));
  if (months.length) {
    sh.getRange(2, 2, months.length, 4).setNumberFormat('#,##0');
    sh.getRange(2, 6, months.length, 1).setNumberFormat('#,##0;[Red]-#,##0').setFontWeight('bold');
    sh.getRange(2, 7, months.length, 1).setNumberFormat('0%');
  }
  if (recent.length) {
    styleHead_(sh.getRange(catHead, 1, 1, recent.length + 1));
    var nCats = rows.length - catHead;
    if (nCats > 0) sh.getRange(catHead + 1, 2, nCats, recent.length).setNumberFormat('#,##0');
  }
  sh.setFrozenRows(1);
}

/** Writes rows under the header only when something differs; returns whether it wrote. */
function putTable_(sh, width, rows, before, formats, decorate) {
  if (sameTable_(before, rows)) return false;
  var need = rows.length;
  var max = sh.getMaxRows();
  if (max < need + 1) {
    sh.insertRowsAfter(max, need + 1 - max);
    if (decorate) decorate(sh, max + 1, need + 1 - max);
    var bands = sh.getBandings();
    if (bands.length) bands[0].setRange(sh.getRange(1, 1, sh.getMaxRows(), width));
  }
  if (need) {
    formats.forEach(function (f) { sh.getRange(2, f[0] + 1, need, 1).setNumberFormat(f[1]); });
    sh.getRange(2, 1, need, width).setValues(rows);
  }
  var had = before.length;
  if (had > need) sh.getRange(need + 2, 1, had - need, width).clearContent();
  return true;
}

function sameTable_(a, b) {
  var trim = function (rows) {
    var out = rows.map(function (r) { return r.map(cell_); });
    while (out.length && out[out.length - 1].every(function (v) { return v === ''; })) out.pop();
    return out;
  };
  var x = trim(a), y = trim(b);
  if (x.length !== y.length) return false;
  for (var i = 0; i < x.length; i++) {
    var len = Math.max(x[i].length, y[i].length);
    for (var j = 0; j < len; j++) if ((x[i][j] == null ? '' : x[i][j]) !== (y[i][j] == null ? '' : y[i][j])) return false;
  }
  return true;
}

function cell_(v) {
  if (v instanceof Date) return isNaN(v.getTime()) ? '' : Utilities.formatDate(v, tz_(), 'yyyy-MM-dd');
  if (typeof v === 'number') return isFinite(v) ? String(Math.round(v * 1e6) / 1e6) : '';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  return v == null ? '' : String(v);
}

/* ───────────────────────── first run: the tabs ───────────────────────── */

function ensure_() {
  var ss = SpreadsheetApp.getActive();
  var made = false;
  if (!ss.getSheetByName(TAB.tx)) { buildTx_(ss.insertSheet(TAB.tx, 0)); made = true; }
  if (!ss.getSheetByName(TAB.sum)) { buildPlain_(ss.insertSheet(TAB.sum, 1), '#8e8e93'); made = true; }
  if (!ss.getSheetByName(TAB.debts)) { buildDebts_(ss.insertSheet(TAB.debts, 2)); made = true; }
  if (!ss.getSheetByName(TAB.plan)) { buildPlan_(ss.insertSheet(TAB.plan, 3)); made = true; }
  if (!ss.getSheetByName(TAB.sys)) { buildSys_(ss.insertSheet(TAB.sys)); made = true; }
  if (!made) return;
  var ours = {};
  Object.keys(TAB).forEach(function (k) { ours[TAB[k]] = true; });
  ss.getSheets().forEach(function (sh) {
    if (!ours[sh.getName()] && sh.getLastRow() === 0 && sh.getLastColumn() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sh);
  });
  try { ss.setActiveSheet(ss.getSheetByName(TAB.tx)); } catch (e) { /* ignore */ }
}

function header_(sh, head, widths, color) {
  sh.setRightToLeft(true);
  if (sh.getMaxColumns() > head.length) sh.deleteColumns(head.length + 1, sh.getMaxColumns() - head.length);
  styleHead_(sh.getRange(1, 1, 1, head.length).setValues([head]));
  sh.setFrozenRows(1);
  sh.setRowHeight(1, 34);
  widths.forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
  if (color) sh.setTabColor(color);
  try { sh.getRange(1, 1, sh.getMaxRows(), head.length).applyRowBanding(SpreadsheetApp.BandingTheme.LIGHT_GREY, true, false); } catch (e) { /* already banded */ }
}

function styleHead_(range) {
  return range.setFontWeight('bold').setBackground('#141416').setFontColor('#ffffff').setHorizontalAlignment('center').setVerticalAlignment('middle');
}

function buildTx_(sh) {
  header_(sh, TX_HEAD, [96, 60, 120, 150, 110, 70, 90, 110, 240, 120, 80], '#ff6b2c');
  decorateTx_(sh, 2, sh.getMaxRows() - 1);
  sh.hideColumns(C.x + 1);
}

function decorateTx_(sh, from, count) {
  if (count < 1) return;
  TX_FORMATS.forEach(function (f) { sh.getRange(from, f[0] + 1, count, 1).setNumberFormat(f[1]); });
  var list = function (values) { return SpreadsheetApp.newDataValidation().requireValueInList(values, true).setAllowInvalid(true).build(); };
  sh.getRange(from, C.k + 1, count, 1).setDataValidation(list(Object.keys(KINDS).map(function (k) { return KINDS[k]; })));
  sh.getRange(from, C.c + 1, count, 1).setDataValidation(list([CURS.IQD, CURS.USD]));
  sh.getRange(from, C.id + 1, count, 1).setFontColor('#9a9aa2');
}

function buildDebts_(sh) {
  header_(sh, DEBT_HEAD, [150, 70, 110, 110, 100, 100, 220, 110, 110, 120, 80], '#3a3a3c');
  decorateDebts_(sh, 2, sh.getMaxRows() - 1);
  sh.hideColumns(D.x + 1);
}

function decorateDebts_(sh, from, count) {
  if (count < 1) return;
  DEBT_FORMATS.forEach(function (f) { sh.getRange(from, f[0] + 1, count, 1).setNumberFormat(f[1]); });
  sh.getRange(from, D.dir + 1, count, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList([DIRS.owed, DIRS.owe], true).setAllowInvalid(true).build());
  sh.getRange(from, D.paid + 1, count, 2).setFontColor('#6e6e73');
  sh.getRange(from, D.id + 1, count, 1).setFontColor('#9a9aa2');
}

function buildPlan_(sh) {
  header_(sh, PLAN_HEAD, [100, 160, 130, 120], '#3a3a3c');
  PLAN_FORMATS.forEach(function (f) { sh.getRange(2, f[0] + 1, sh.getMaxRows() - 1, 1).setNumberFormat(f[1]); });
  sh.getRange(2, 4, sh.getMaxRows() - 1, 1).setFontColor('#9a9aa2');
}

function buildPlain_(sh, color) {
  sh.setRightToLeft(true);
  sh.setTabColor(color);
  sh.setColumnWidth(1, 160);
}

function buildSys_(sh) {
  sh.setRightToLeft(true);
  sh.getRange(1, 1, 1, SYS_HEAD.length).setValues([SYS_HEAD]).setFontWeight('bold');
  SYS_FORMATS.forEach(function (f) { sh.getRange(2, f[0] + 1, sh.getMaxRows() - 1, 1).setNumberFormat(f[1]); });
  sh.setFrozenRows(1);
  try { sh.protect().setDescription('دفتري: إعدادات التطبيق').setWarningOnly(true); } catch (e) { /* ignore */ }
  sh.hideSheet();
}

/* ───────────────────────── what the app receives ───────────────────────── */

function view_(st) {
  var months = {};
  var month = function (ym) { return months[ym] || (months[ym] = { ym: ym, plan: {}, tx: {} }); };
  st.txs.forEach(function (t) { month(t.tx.d.slice(0, 7)).tx[t.id] = t.tx; });
  Object.keys(st.plan).forEach(function (ym) { month(ym).plan = st.plan[ym]; });
  Object.keys(st.tombs).forEach(function (ym) {
    if (!isYm_(ym)) return;
    (st.tombs[ym] || []).forEach(function (id) { var m = month(ym); if (!(id in m.tx)) m.tx[id] = null; });
  });
  var ai = false;
  try { ai = typeof aiReady_ === 'function' && !!aiReady_(); } catch (e) { ai = false; }
  return {
    profile: st.profile,
    debts: Object.keys(st.debts).length ? { items: st.debts } : null,
    months: months,
    meta: { url: SpreadsheetApp.getActive().getUrl(), invalid: badCount_(st), ai: ai },
  };
}

function badCount_(st) { return st.badTx.length + st.badDebts.length + st.badPlan.length; }

/* ───────────────────────── small helpers ───────────────────────── */

var TZ_ = null;
function tz_() { return TZ_ || (TZ_ = SpreadsheetApp.getActive().getSpreadsheetTimeZone() || 'Asia/Baghdad'); }

function readTable_(sh, width) {
  if (!sh) return [];
  var last = sh.getLastRow();
  return last < 2 ? [] : sh.getRange(2, 1, last - 1, width).getValues();
}

function rateOf_(p) { return ((p && Number(p.usdPer100)) || 145000) / 100; }
function iqd_(tx, rate) { return tx.c === 'USD' ? Number(tx.a) * (Number(tx.r) || rate) : Number(tx.a); }
function blank_(row) { return row.every(function (v) { return v === '' || v == null; }); }
function fit_(n) { return function (row) { var r = row.slice(0, n); while (r.length < n) r.push(''); return r; }; }
function str_(v) { return v == null ? '' : v instanceof Date ? isoDate_(v) : String(v).trim(); }
function json_(s) { if (!s) return null; try { return JSON.parse(String(s)); } catch (e) { return null; } }
function invert_(o) { var r = {}; Object.keys(o).forEach(function (k) { r[o[k]] = k; }); return r; }
function pad2_(n) { return (n < 10 ? '0' : '') + n; }
function isYm_(s) { return typeof s === 'string' && /^\d{4}-\d{2}$/.test(s); }
function isDate_(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s); }
function newId_() { return 's' + Utilities.getUuid().replace(/-/g, '').slice(0, 12); }
function colLetter_(n) { var s = ''; while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
function ymLabel_(ym) { var m = Number(ym.slice(5, 7)); return (MONTHS_AR[m - 1] || ym) + ' ' + ym.slice(0, 4); }

function latin_(s) {
  return String(s).replace(/[٠-٩]/g, function (c) { return String(c.charCodeAt(0) - 0x660); })
    .replace(/[۰-۹]/g, function (c) { return String(c.charCodeAt(0) - 0x6F0); });
}

function num_(v) {
  if (typeof v === 'number') return isFinite(v) ? v : NaN;
  if (v == null || v instanceof Date) return NaN;
  var s = latin_(v).replace(/[,\s٬ ]/g, '').replace('٫', '.');
  if (!s || !/^[-+]?\d*\.?\d+$/.test(s)) return NaN;
  return Number(s);
}

function isoDate_(v) {
  if (v instanceof Date) return isNaN(v.getTime()) ? '' : Utilities.formatDate(v, tz_(), 'yyyy-MM-dd');
  if (typeof v === 'number') {
    if (v < 20000 || v > 80000) return '';
    return Utilities.formatDate(new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000), 'UTC', 'yyyy-MM-dd');
  }
  var s = latin_(v == null ? '' : v).trim();
  var m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/);
  if (m) return ymd_(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})/);
  if (m) return ymd_(+m[3], +m[2], +m[1]);
  return '';
}

function ymd_(y, mo, d) {
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return '';
  var dim = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return d > dim ? '' : y + '-' + pad2_(mo) + '-' + pad2_(d);
}

function ym_(v) {
  if (v instanceof Date) return isNaN(v.getTime()) ? '' : Utilities.formatDate(v, tz_(), 'yyyy-MM');
  var s = latin_(v == null ? '' : v).trim();
  var m = s.match(/^(\d{4})[-\/.](\d{1,2})$/) || s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.]\d{1,2}$/);
  if (m && +m[2] >= 1 && +m[2] <= 12) return m[1] + '-' + pad2_(+m[2]);
  return '';
}

function hhmm_(v) {
  if (v instanceof Date) return isNaN(v.getTime()) ? '' : Utilities.formatDate(v, tz_(), 'HH:mm');
  if (typeof v === 'number' && v >= 0 && v < 1) {
    var mins = Math.round(v * 1440);
    return pad2_(Math.floor(mins / 60) % 24) + ':' + pad2_(mins % 60);
  }
  var m = latin_(v == null ? '' : v).trim().match(/^(\d{1,2})[:.](\d{2})/);
  return m && +m[1] < 24 && +m[2] < 60 ? pad2_(+m[1]) + ':' + m[2] : '';
}

function epoch_(d, t) {
  try { return Utilities.parseDate(d + ' ' + (t || '12:00'), tz_(), 'yyyy-MM-dd HH:mm').getTime(); } catch (e) { return Date.now(); }
}
