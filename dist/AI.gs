/**
 * اختياري: يشغّل محادثة «المستشار الذكي» داخل التطبيق. التحليل التلقائي بالتطبيق يشتغل بدونه ومجاني دائماً.
 *
 * الطريقة المجانية (Gemini من Google):
 * 1) افتح aistudio.google.com/apikey بنفس حساب Google، ودوس Create API key (بدون بطاقة دفع).
 * 2) بهذا المشروع: إعدادات المشروع (⚙️) ← خصائص النص البرمجي ← أضف خاصية
 *      الاسم:  GEMINI_API_KEY
 *      القيمة: المفتاح
 * 3) احفظ، وافتح التطبيق من جديد.
 *
 * (بديل مدفوع: ANTHROPIC_API_KEY لـ Claude. إذا الاثنين موجودين يستخدم Gemini.)
 * المفاتيح تبقى هنا بحسابك وما توصل للمتصفح.
 */

var GEMINI_MODEL_DEFAULT = 'gemini-flash-latest';
var CLAUDE_MODEL_DEFAULT = 'claude-haiku-5-5';
var JSON_ONLY = 'Reply with one valid JSON object only: no text before or after it, no code fences.';

function aiReady_() {
  var p = PropertiesService.getScriptProperties();
  return !!(p.getProperty('GEMINI_API_KEY') || p.getProperty('ANTHROPIC_API_KEY'));
}

/** Called by the app's advisor: { input: text | [{role, content}], json: bool } → { text, truncated } */
function api_ai(json) {
  if (typeof privateOnly_ === 'function') privateOnly_();
  var props = PropertiesService.getScriptProperties();
  var gemini = props.getProperty('GEMINI_API_KEY');
  var claude = props.getProperty('ANTHROPIC_API_KEY');
  if (!gemini && !claude) throw new Error('no_key');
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

  var out = gemini ? askGemini_(gemini, props.getProperty('GEMINI_MODEL') || GEMINI_MODEL_DEFAULT, messages, !!req.json)
    : askClaude_(claude, props.getProperty('ANTHROPIC_MODEL') || CLAUDE_MODEL_DEFAULT, messages, !!req.json);
  return JSON.stringify(out);
}

function aiFail_(code, msg) {
  if (code === 429 || code === 529 || code === 503) throw new Error('rate_limited');
  if (code === 401 || code === 403 || /API.?KEY/i.test(msg || '')) throw new Error('no_key');
  throw new Error('ai_error ' + code + ': ' + (msg || ''));
}

function askGemini_(key, model, messages, wantJson) {
  var body = {
    contents: messages.map(function (m) { return { role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }; }),
    generationConfig: { maxOutputTokens: 8192 },
  };
  if (wantJson) {
    body.systemInstruction = { parts: [{ text: JSON_ONLY }] };
    body.generationConfig.responseMimeType = 'application/json';
  }
  var res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-goog-api-key': key },
    payload: JSON.stringify(body),
    muteHttpExceptions: true,
  });
  var code = res.getResponseCode();
  var out = {};
  try { out = JSON.parse(res.getContentText() || '{}'); } catch (e) { out = {}; }
  if (code >= 400) aiFail_(code, out.error && (out.error.status + ' ' + out.error.message));
  var cand = (out.candidates || [])[0] || {};
  var text = ((cand.content && cand.content.parts) || []).filter(function (p) { return p && p.text && !p.thought; })
    .map(function (p) { return p.text; }).join('');
  return { text: text, truncated: cand.finishReason === 'MAX_TOKENS' };
}

function askClaude_(key, model, messages, wantJson) {
  var body = { model: model, max_tokens: 3000, messages: messages };
  if (wantJson) body.system = JSON_ONLY;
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
  if (code >= 400) aiFail_(code, out.error && out.error.message);
  var text = (out.content || []).filter(function (b) { return b && b.type === 'text'; }).map(function (b) { return b.text; }).join('');
  return { text: text, truncated: out.stop_reason === 'max_tokens' };
}
