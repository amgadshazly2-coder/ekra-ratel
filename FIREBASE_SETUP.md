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

## 3. نظام تسجيل الدخول الموحد (Unified Login) وبوابة الطلاب فقط واختصار F8

- **صفحة تسجيل الدخول الموحدة (`#auth`):**
  - صفحة واحدة لجميع المستخدمين (الطلاب، المعلمين، والإدارة) بالبريد الإلكتروني وكلمة المرور أو Google Sign-In مع رابط استعادة كلمة المرور.
  - لا يُسمح مطلقاً باختيار الدور من شاشة الدخول؛ يتعرف النظام تلقائياً على الدور من **Firebase Custom Claims** (ثم `/admins/{uid}` و`/users/{uid}`) ويوجه كل مستخدم تلقائياً إلى لوحته (`student-dashboard` / `teacher-dashboard` / `admin-dashboard`).
- **صفحة تسجيل الطلاب فقط (`#register`):**
  - التسجيل العام متاح **للطلاب فقط** بحالة أولية `pending` حتى اعتماد الإدارة.
  - طلبات الالتحاق تبدأ دائماً بحالة `pending_review` و`paymentStatus: 'unpaid'` وتُرسل للمدير إشعاراً فورياً في `/notifications`.
  - لا يُسمح للجمهور بالتسجيل كمعلم أو مدير، ولا يسمح `firestore.rules` بإنشاء حسابات معلمين إلا من قِبل الإدارة.
- **اختصار لوحة الإدارة الرسمي `F8` (`AdminAccountManagerModal`):**
  - عند ضغط **المسؤول المصادق عليه والمفعّل بريدياً** مفتاح `F8` (خارج حقول الإدخال `input/textarea/select/contentEditable`) — أو عبر زر **«إدارة وإنشاء الحسابات الرسمية (F8)»** داخل لوحة الإدارة (للهواتف والكمبيوتر) — تُفتح نافذة إنشاء وإدارة حسابات المعلمين والإدارة.
  - لا يستجيب مفتاح `F8` إطلاقاً للزوار أو الطلاب أو المعلمين أو الحسابات الموقوفة/غير المفعلة.
  - جميع عمليات الإنشاء والتعديل وتغيير الأدوار وتفعيل/إيقاف الحسابات تتم عبر خادم Express المحمي (`/api/admin/accounts`) الذي يتحقق من **Firebase ID Token** و**Custom Claims** ويسجل كل عملية في `/auditLogs`.

---

## 4. نشر قواعد الأمان (`firestore.rules`) وإعداد صلاحيات الخادم

### صلاحيات IAM المطلوبة لخادم إدارة الحسابات (F8 API):
لكي يعمل خادم Node/Express (`/api/admin/accounts`) مع Firebase Admin SDK لإنشاء حسابات Auth وضبط Custom Claims:
- **في بيئة المعاينة السحابية:** امنح حساب الخدمة `ais-sandbox@ais-europe-west2-6b5052b174884.iam.gserviceaccount.com` الأدوار:
  - `roles/firebaseauth.admin` (Firebase Authentication Admin)
  - `roles/datastore.user` (Cloud Datastore / Firestore User)
  على المشروع `gen-lang-client-0387679680`.
- **في التشغيل المستقل / الإنتاج:** وفّر متغير `GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json` أو `FIREBASE_SERVICE_ACCOUNT_JSON`.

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
