# دليل إعداد وتشغيل الإنتاج الكامل — أكاديمية «اقرأ ورتّل»

تم ربط المنصة بمشروع Firebase (`gen-lang-client-0387679680`) وقاعدة بيانات Cloud Firestore (`ai-studio-fc79b8ef-f04c-4506-b462-169f1f0e55f3`).

---

## 1. إصلاح تسجيل الدخول عبر Google (`auth/unauthorized-domain`)

يحدث الخطأ `Firebase: Error (auth/unauthorized-domain)` عندما لا يكون نطاق التشغيل الحالي (التطوير أو الإنتاج) مُدرجاً في قائمة النطاقات المصرح بها داخل إعدادات Firebase Authentication.

### النطاقات المطلوب إضافتها:
- **نطاق التطوير (Dev):** `ais-dev-4ddwbv2g5c4bn4tig4c3qb-458675971931.europe-west2.run.app`
- **نطاق الإنتاج/المعاينة المشتركة (Production):** `ais-pre-4ddwbv2g5c4bn4tig4c3qb-458675971931.europe-west2.run.app`
- **النطاق المحلي (اختياري للتطوير المحلي):** `localhost`
- **نطاق الاستضافة الافتراضي:** `gen-lang-client-0387679680.firebaseapp.com` (مُضاف تلقائياً)

### خطوات تفعيل النطاقات والمزوّدين يدوياً في Firebase Console:
1. افتح [Firebase Console — Authentication Providers](https://console.firebase.google.com/project/gen-lang-client-0387679680/authentication/providers).
2. تأكد من تفعيل مزوّدي الدخول:
   - **Google** (اضغط Enable وتأكد من اختيار بريد الدعم وتطابق OAuth Client ID في المشروع).
   - **Email/Password** (اضغط Enable لحسابات الطلاب والمعلمين والإدارة).
3. انتقل إلى **Authentication** ← **Settings** ← **Authorized domains**.
4. اضغط **Add domain** وأضف النطاقين التاليين واحداً تلو الآخر:
   - `ais-dev-4ddwbv2g5c4bn4tig4c3qb-458675971931.europe-west2.run.app`
   - `ais-pre-4ddwbv2g5c4bn4tig4c3qb-458675971931.europe-west2.run.app`
5. (مهم لبيئة iFrame): يعتمد التطبيق في الواجهة على `signInWithPopup` مع `prompt: 'select_account'` لأن `signInWithRedirect` يتعطل داخل إطارات المعاينة العابرة للنطاقات (Third-Party iframe).

---

## 2. إنشاء حساب المدير الرسمي الأول (Admin Bootstrap)

لا يسمح النظام بتسجيل حساب مدير من الواجهة العامة ولا يحتوي الكود المصدري على أي بريد إلكتروني أو كلمة مرور إدارية مدمجة.

يتم إنشاء الحساب الإداري الأول (أو تحديث صلاحياته بشكل آمن ومُتكرّر Idempotent دون تكرار الحساب) عبر السكربت المحلي:

`scripts/bootstrap-admin.ts`

### المتطلبات المسبقة:
1. تنزيل ملف **Service Account JSON** من:
   `Firebase Console → Project Settings → Service accounts → Generate new private key`
2. حفظ الملف في مكان آمن **خارج** مجلد الكود المصدري (ولا ترفعه إلى Git أبداً).

### خطوات التشغيل:
#### الطريقة أ (عبر متغيرات البيئة):
```bash
export GOOGLE_APPLICATION_CREDENTIALS="/path/to/service-account.json"
export ADMIN_EMAIL="admin@yourdomain.com"
export ADMIN_PASSWORD="StrongPassword123!"
export ADMIN_DISPLAY_NAME="مدير الأكاديمية الرسمي"
npm run bootstrap:admin
```

#### الطريقة ب (الإدخال التفاعلي الآمن بدون حفظ كلمة المرور في سجل الطرفية):
```bash
export GOOGLE_APPLICATION_CREDENTIALS="/path/to/service-account.json"
npm run bootstrap:admin
```
سيطلب منك السكربت إدخال البريد الإلكتروني واسم العرض وكلمة المرور بشكل مخفي.

### ماذا ينفذ السكربت تلقائياً؟
1. يتحقق من وجود الحساب في Firebase Auth عبر البريد: إن وُجد يحدّثه بدون تكرار، وإن لم يوجد ينشئه مع `emailVerified: true`.
2. يضبط **Firebase Custom Claims**: `{ role: 'admin', admin: true }`.
3. ينشئ/يحدّث المستندات التالية في قاعدة `ai-studio-fc79b8ef-f04c-4506-b462-169f1f0e55f3`:
   - `/admins/{uid}`
   - `/users/{uid}` (`role: 'admin'`, `accountStatus: 'approved'`)
   - `/users/{uid}/private/info`
   - سجل غير قابل للتعديل في `/auditLogs`

> **ملاحظة:** بعد تشغيل السكربت، سجّل الدخول من صفحة البوابة الإدارية (`/admin` أو بوابة الدخول بالبريد وكلمة المرور) باستخدام البريد وكلمة المرور المحددين. عند وجود جلسة سابقة في المتصفح، يتم تحديث الـ ID Token تلقائياً (`getIdTokenResult(true)`) لقراءة الـ Custom Claims الجديدة.

---

## 3. نظام الدخول الموحد والمدخل الإداري السري وإدارة الحسابات

- **صفحة تسجيل الدخول الموحدة (`#auth` والبطاقة الرئيسية):**
  - صفحة واحدة لجميع المستخدمين (الطلاب، المعلمين، والإدارة) تدعم الدخول عبر **اسم المستخدم أو البريد الإلكتروني** وكلمة المرور (`/api/auth/login`) أو Google Sign-In.
  - لا يُسمح مطلقاً باختيار الدور من شاشة الدخول؛ يتعرف النظام تلقائياً على الدور من **Firebase Custom Claims** (ثم `/admins/{uid}` و`/users/{uid}`) ويوجه كل مستخدم تلقائياً إلى لوحته (`student-dashboard` / `teacher-dashboard` / `admin-dashboard`).
- **المدخل الإداري السري (مخفي تماماً عن الزوار والطلاب والمعلمين):**
  1. **الرابط الإداري السري:** `/secure-admin` (غير ظاهر في القوائم أو الروابط العامة).
  2. **الضغط المتتالي على الشعار أو اسم الأكاديمية:** 10 ضغطات متتالية خلال 5 ثوانٍ على شعار «اقرأ ورتّل» في شريط التنقل أو الصفحة الرئيسية أو التذييل (يعمل على الكمبيوتر والموبايل وتُصفّر المهلة تلقائياً عند التوقف).
  - تفتح الطريقتان نافذة التحقق الإداري المحمية بحد أقصى لمحاولات الدخول (Rate Limiting: 5 محاولات كل 15 دقيقة) وملف تعريف ارتباط موقّع (`HttpOnly` HMAC-SHA256) ومقصورة حصراً على حسابات المديرين المعتمدين (`403` للمعلمين والطلاب).
  - بعد التحقق من الخادم، تتيح النافذة: إنشاء حساب مدير أو معلم، تحديد `username` وكلمة المرور، تعديل البيانات، إعادة تعيين كلمة المرور، تفعيل/تعطيل الحساب، حذف الحساب، والبحث والفلترة.

---

## 4. نشر قواعد الأمان (`firestore.rules`) وإعداد صلاحيات الخادم

### صلاحيات IAM المطلوبة لخادم إدارة الحسابات (Admin & Username APIs):
لكي يعمل خادم Node/Express (`/api/admin/accounts`, `/api/auth/login`, `/api/secure-admin/login`) مع Firebase Admin SDK:
- **في بيئة المعاينة السحابية:** امنح حساب الخدمة `ais-sandbox@ais-europe-west2-6b5052b174884.iam.gserviceaccount.com` الأدوار:
  - `roles/firebaseauth.admin` (Firebase Authentication Admin)
  - `roles/datastore.user` (Cloud Datastore / Firestore User)
  على المشروع `gen-lang-client-0387679680`.
- **في التشغيل المستقل / الإنتاج (مثل Vercel):** وفّر متغير `GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json` أو `FIREBASE_SERVICE_ACCOUNT_JSON` مع `SESSION_SECRET` لتوقيع جلسة البوابة الإدارية.

### نشر قواعد Firestore:
```bash
npx firebase-tools login
npx firebase-tools deploy --only firestore:rules --project gen-lang-client-0387679680
```

### التحقق من القواعد والكود محلياً:
```bash
npx eslint firestore.rules
npx tsx firestore.rules.test.ts
npm run lint
npm run build
```

### متغيرات البيئة المطلوبة للخادم (`server.ts` - للبث المباشر Agora):
راجع `.env.example`:
- `AGORA_APP_ID`
- `AGORA_APP_CERTIFICATE`
- `AGORA_MONTHLY_LIMIT_MINUTES` (افتراضياً `10000`)

لتشغيل التطبيق في الإنتاج:
```bash
npm run build
npm run start
```
