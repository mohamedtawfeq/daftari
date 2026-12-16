# دفتري

تطبيق شخصي لإدارة الفلوس: الواردات (nomu و Fajr Group)، المصاريف، الادخار، الديون، الجمعية، ومستشار ذكي. يشتغل كتطبيق ويب على الموبايل.

## النسخة الجديدة: GitHub Pages + Firebase

- الرابط: **https://mohamedtawfeq.github.io/daftari/** (يتضاف للشاشة الرئيسية كتطبيق).
- الدخول بالإيميل وكلمة السر (Firebase Authentication). التسجيل الجديد مطفي من الكونسول، فمحد غير صاحب الحساب يدخل.
- البيانات بـ Cloud Firestore (مشروع `daftari-4a62a`، خطة Spark المجانية) تحت `users/{uid}/ledger/profile`، `users/{uid}/ledger/debts`، `users/{uid}/months/{YYYY-MM}`. الـ Rules ما تسمح لأحد يقرا أو يكتب غير بيانات حسابه.
- `docs/index.html` ينبني من `build.py` (نفس الواجهة، وضع Firebase). قيم `firebaseConfig` بـ `build.py` عامة وآمنة للنشر.
- نقل البيانات من النسخة القديمة: من الشيت ← البروفايل ← «نسخة احتياطية (JSON)»، وبعدها بأول شاشة بالنسخة الجديدة ← «رجّع نسخة احتياطية».
- نسخة احتياطية: البروفايل ← «نسخة احتياطية (JSON)» كل فترة (خطة Spark ما بيها نسخ تلقائي).
- `docs/sheets.html?app=<id>` الباب القديم للنسخة اللي على Google Sheets.

## النسخة القديمة: Google Apps Script + Google Sheets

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
| `GITHUB_TOKEN` | ما يحتاج والريبو عام. إذا رجع Private: مفتاح GitHub للقراءة فقط على ريبو daftari (Contents: Read-only). |
| `GEMINI_API_KEY` | اختياري ومجاني: مفتاح من aistudio.google.com/apikey يشغّل محادثة المستشار. |
| `GEMINI_MODEL` | اختياري: غيّر الموديل (الافتراضي `gemini-flash-latest`، مثلاً `gemini-flash-lite-latest` إذا خلص الحد المجاني). |
| `ANTHROPIC_API_KEY` | بديل مدفوع لـ Claude (Gemini يتقدم إذا الاثنين موجودين). |

## التطوير

```
python3 build.py          # يبني out/ و dist/ و docs/index.html  (يحتاج bun)
python3 build.py --dev    # بدون ضغط
node test/gas_unit.js     # اختبارات السيرفر
REACT_LIB=<folder> node test/firebase_e2e.js   # وضع Firebase (بدون إنترنت، Firebase وهمي)
REACT_LIB=<folder with react UMD files> node test/flows.js   # اختبارات الواجهة (Playwright)
```

`seed/` بيانات تجريبية مولّدة (`seed.py`) للاختبارات فقط، مو بيانات حقيقية.
