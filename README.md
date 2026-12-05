# دفتري

تطبيق شخصي لإدارة الفلوس: الواردات (nomu و Fajr Group)، المصاريف، الادخار، الديون، الجمعية، ومستشار ذكي. يشتغل كتطبيق ويب على الموبايل، وكل البيانات تنحفظ بـ Google Sheet خاص.

## شلون يشتغل

```
GitHub (هذا الريبو)                 Google Apps Script (مربوط بشيت «دفتري»)
  src/   ← كود الواجهة                 Code.gs  ← يقرا ويكتب الشيت، ويسحب الواجهة من GitHub
  gas/   ← كود السيرفر                 AI.gs    ← المستشار (اختياري)
  dist/  ← النسخة الجاهزة  ───────►    كل ما تفتح التطبيق ياخذ dist/Index.html من هنا
```

- **أي تعديل على الواجهة**: ينبني لـ `dist/Index.html` وينرفع هنا، ويظهر بالتطبيق بأول فتحة بعدها. ما يحتاج نشر جديد بـ Apps Script.
- **تعديل على `Code.gs` أو `AI.gs`** (نادر): ينلصق مرة بمحرر Apps Script وينعمل إصدار جديد للنشر.
- **البيانات** ما تطلع من الشيت: الحركات، الملخص، الديون، خطة الواردات، و `_النظام` (مخفية).

## خصائص السكربت (Apps Script ← إعدادات المشروع ← خصائص النص البرمجي)

| المفتاح | شنو |
|---|---|
| `GITHUB_TOKEN` | مفتاح GitHub للقراءة فقط على ريبو daftari (Contents: Read-only). بدونه يشتغل التطبيق من نسخة Index المحفوظة بـ Apps Script. |
| `GEMINI_API_KEY` | اختياري ومجاني: مفتاح من aistudio.google.com/apikey يشغّل محادثة المستشار. |
| `GEMINI_MODEL` | اختياري: غيّر الموديل (الافتراضي `gemini-flash-latest`، مثلاً `gemini-flash-lite-latest` إذا خلص الحد المجاني). |
| `ANTHROPIC_API_KEY` | بديل مدفوع لـ Claude (Gemini يتقدم إذا الاثنين موجودين). |

## التطوير

```
python3 build.py          # يبني out/ و dist/  (يحتاج bun)
python3 build.py --dev    # بدون ضغط
node test/gas_unit.js     # اختبارات السيرفر
REACT_LIB=<folder with react UMD files> node test/flows.js   # اختبارات الواجهة (Playwright)
```

`seed/` بيانات تجريبية مولّدة (`seed.py`) للاختبارات فقط، مو بيانات حقيقية.
