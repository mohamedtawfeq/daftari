/**
 * اختياري: يشغّل «المستشار الذكي» داخل التطبيق باستخدام Claude.
 *
 * 1) سوّي مفتاح API من console.anthropic.com (الاستخدام مدفوع حسب الطلب، وكلفته قليلة).
 * 2) بهذا المشروع: إعدادات المشروع (⚙️) ← خصائص النص البرمجي ← أضف خاصية
 *      الاسم:  ANTHROPIC_API_KEY
 *      القيمة: المفتاح
 * 3) احفظ، وافتح التطبيق من جديد.
 *
 * المفتاح يبقى هنا بحسابك وما يوصل للمتصفح.
 */

var AI_MODEL_DEFAULT = 'claude-haiku-5-5';

function aiReady_() {
  return !!PropertiesService.getScriptProperties().getProperty('ANTHROPIC_API_KEY');
}

/** Called by the app's advisor: { input: text | [{role, content}], json: bool } → { text } */
function api_ai(json) {
  var props = PropertiesService.getScriptProperties();
  var key = props.getProperty('ANTHROPIC_API_KEY');
  if (!key) throw new Error('no_key');
  var req = {};
  try { req = JSON.parse(json) || {}; } catch (e) { req = {}; }

  var turns = typeof req.input === 'string' ? [{ role: 'user', content: req.input }] : Array.isArray(req.input) ? req.input : [];
  var messages = [];
  turns.forEach(function (m) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant')) return;
    var text = String(m.content == null ? '' : m.content);
    var last = messages[messages.length - 1];
    if (last && last.role === m.role) last.content += '\n\n' + text;
    else messages.push({ role: m.role, content: text });
  });
  if (!messages.length || messages[0].role !== 'user') throw new Error('bad_request');

  var body = { model: props.getProperty('ANTHROPIC_MODEL') || AI_MODEL_DEFAULT, max_tokens: 3000, messages: messages };
  if (req.json) body.system = 'Reply with one valid JSON object only: no text before or after it, no code fences.';

  var res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    payload: JSON.stringify(body),
    muteHttpExceptions: true,
  });
  var code = res.getResponseCode();
  var out = {};
  try { out = JSON.parse(res.getContentText() || '{}'); } catch (e) { out = {}; }
  if (code === 429 || code === 529) throw new Error('rate_limited');
  if (code === 401 || code === 403) throw new Error('no_key');
  if (code >= 400) throw new Error('ai_error ' + code + ': ' + ((out.error && out.error.message) || ''));
  var text = (out.content || []).filter(function (b) { return b && b.type === 'text'; }).map(function (b) { return b.text; }).join('');
  return JSON.stringify({ text: text, truncated: out.stop_reason === 'max_tokens' });
}
