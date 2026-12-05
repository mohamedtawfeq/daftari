// Formatting, dates and small helpers. English digits by default (Arabic-Indic is a setting), د.ع after the number.
const AR = '٠١٢٣٤٥٦٧٨٩';
let DIG = 'latn';
export function setDigits(d) { DIG = d === 'arab' ? 'arab' : 'latn'; }
/** Wrap a signed number so right-to-left text keeps the sign on its left: «−26%», «+250,000». */
export function ltr(s) { return DIG === 'latn' ? '\u2066' + s + '\u2069' : s; }
export function getDigits() { return DIG; }
export function digits(s) {
  return DIG === 'latn' ? String(s) : String(s).replace(/[0-9]/g, (d) => AR[+d]);
}
/** Integer with thousands separators, no sign. */
export function fmt(n) {
  const v = Math.round(Math.abs(Number(n) || 0));
  const s = String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return DIG === 'latn' ? s : digits(s).replace(/,/g, '٬');
}
/** Dollars: up to two decimals. */
export function fmtUSD(n) {
  const v = Math.abs(Number(n) || 0);
  const whole = Math.floor(v + 1e-9);
  const cents = Math.round((v - whole) * 100);
  let s = fmt(whole);
  if (cents) s += (DIG === 'latn' ? '.' : '٫') + digits(String(cents).padStart(2, '0'));
  return s;
}
export function fmtCur(n, cur) { return cur === 'USD' ? fmtUSD(n) : fmt(n); }
export function curLabel(cur) { return cur === 'USD' ? '$' : 'د.ع'; }
/** 1250000 → «1.25 مليون», 85000 → «85 ألف» */
export function compact(n) {
  const v = Math.abs(Number(n) || 0);
  const dec = (x, places) => {
    const s = String(Number(x.toFixed(places)));
    return DIG === 'latn' ? s : digits(s).replace('.', '٫');
  };
  if (v >= 999500) return dec(v / 1e6, v >= 1e8 ? 0 : 2) + ' مليون';
  if (v >= 1e3) return dec(v / 1e3, v >= 1e5 ? 0 : 1) + ' ألف';
  return fmt(v);
}
/** Percent. signed=true adds + for positives. */
export function pct(n, signed) {
  const v = Math.round(Number(n) || 0);
  const sign = v < 0 ? '−' : signed && v > 0 ? '+' : '';
  const out = sign + digits(String(Math.abs(v))) + (DIG === 'latn' ? '%' : '٪');
  return sign ? ltr(out) : out;
}
/** A short decimal like 0.4 in the chosen digits. */
export function decimal(x) { const s = String(x); return DIG === 'latn' ? s : digits(s).replace('.', '٫'); }
/** Accepts Arabic-Indic, Persian and Western digits, ٫ or . as decimal point. */
export function parseNum(s) {
  if (typeof s === 'number') return s;
  const t = String(s == null ? '' : s)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
    .replace(/[٫]/g, '.')
    .replace(/[^0-9.]/g, '');
  const v = parseFloat(t);
  return isFinite(v) ? v : 0;
}
/** Turn Western digits inside free text (an AI answer) into the chosen digits. */
export function localizeText(s) {
  if (DIG === 'latn') return String(s).replace(/(^|[\s(«])([-−+]\d[\d,.]*%?)/g, (m, a, b) => a + ltr(b.replace('-', '−')));
  return String(s).replace(/(\d),(?=\d{3})/g, '$1٬').replace(/(\d)\.(?=\d)/g, '$1٫').replace(/(\d) ?%/g, '$1٪').replace(/[0-9]/g, (d) => AR[+d]);
}

export const MONTHS = ['كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول'];
export const MONTHS_SHORT = ['ك2', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'ت1', 'ت2', 'ك1'];
export const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
export const WEEKDAYS_SHORT = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];

const pad = (n) => String(n).padStart(2, '0');
export function isoDate(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
export function todayISO() { return isoDate(new Date()); }
export function nowTime() { const d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
export function ymOf(iso) { return String(iso).slice(0, 7); }
export function ymNow() { return ymOf(todayISO()); }
export function ymAdd(ym, k) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + k, 1);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1);
}
export function ymCmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
export function monthIndex(ym) { return Number(ym.slice(5, 7)) - 1; }
export function ymLabel(ym) { return MONTHS[monthIndex(ym)] + ' ' + digits(ym.slice(0, 4)); }
export function ymName(ym) { return MONTHS[monthIndex(ym)]; }
export function ymShort(ym) { return digits(MONTHS_SHORT[monthIndex(ym)]); }
/** «شهر 11» — the month number Iraqis also use */
export function ymNumber(ym) { return 'شهر ' + digits(String(monthIndex(ym) + 1)); }
/** Whole months from a to b (b − a). */
export function ymDiff(a, b) { const [y1, m1] = a.split('-').map(Number); const [y2, m2] = b.split('-').map(Number); return (y2 - y1) * 12 + (m2 - m1); }
export function daysInMonth(ym) { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); }
export function dayOf(iso) { return Number(String(iso).slice(8, 10)); }
export function dateFromISO(iso) { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); }
export function addDays(iso, k) { const d = dateFromISO(iso); d.setDate(d.getDate() + k); return isoDate(d); }
export function weekday(iso) { return dateFromISO(iso).getDay(); }
/** «اليوم», «أمس», «الثلاثاء ٤ ت٢» */
export function relDay(iso, today) {
  if (iso === today) return 'اليوم';
  if (iso === addDays(today, -1)) return 'أمس';
  return WEEKDAYS[weekday(iso)] + ' ' + digits(String(dayOf(iso))) + ' ' + ymShort(ymOf(iso));
}
export function shortDate(iso) { return digits(String(dayOf(iso))) + ' ' + ymShort(ymOf(iso)); }
export function timeLabel(t) {
  if (!t) return '';
  let [h, m] = t.split(':').map(Number);
  const pm = h >= 12; h = h % 12 || 12;
  return digits(h + ':' + pad(m)) + (pm ? ' م' : ' ص');
}
export function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'مساء الخير' : h < 12 ? 'صباح الخير' : h < 17 ? 'نهارك سعيد' : 'مساء الخير';
}
export function plural(n, one, two, few, many) {
  if (n === 1) return one;
  if (n === 2) return two;
  return digits(String(n)) + ' ' + (n >= 3 && n <= 10 ? few : many);
}
export function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const sum = (arr, f = (x) => x) => arr.reduce((s, x) => s + (Number(f(x)) || 0), 0);
export function roundTo(n, step) { return Math.round(n / step) * step; }
export function reduceMotion() {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
}
