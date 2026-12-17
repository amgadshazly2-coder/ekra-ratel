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

## 2. إنشاء حساب المدير الرسمي الأول (تأسيس لمرة واحدة)

لا يسمح النظام بتسجيل حساب مدير أو معلم من الواجهة العامة ولا يحتوي الكود المصدري على أي بريد إلكتروني أو كلمة مرور أو مفتاح تأسيس مدمج.

تتوفر طريقتان معتمدتان لإنشاء أول مدير عبر Firebase Admin SDK:

### الطريقة الأولى: الصفحة السرية `/secret-admin-setup` (من الخادم والواجهة)
1. أضف متغير البيئة `ADMIN_SETUP_SECRET` على الخادم (في Vercel Environment Variables أو `.env` محلياً — **ممنوع** إضافته بلاحقة `VITE_`).
2. أضف متغير البيئة `FIREBASE_SERVICE_ACCOUNT_JSON` (محتوى ملف Service Account JSON كاملاً) لتمكين Firebase Admin SDK مباشرة عبر `JSON.parse`.
3. افتح المسار `/secret-admin-setup` (غير ظاهر في أي قائمة عامة).
4. أدخل: الاسم بالكامل، البريد الإلكتروني، اسم المستخدم (اختياري)، كلمة المرور، تأكيد كلمة المرور، ومفتاح التأسيس السري (`ADMIN_SETUP_SECRET`).
5. ينفذ الخادم معاملة ذرية في Firestore (`/systemState/adminBootstrap`) تنشئ حساب المدير العام وتضبط Claims (`{ role: 'super_admin', super_admin: true, superAdmin: true, canManageAdmins: true }`) ثم تغلق التأسيس نهائياً لتظهر رسالة: `تم إغلاق مرحلة التأسيس، يرجى تسجيل الدخول.`

### الطريقة الثانية: سكربت الطرفية (`scripts/bootstrap-admin.ts`)
```bash
export FIREBASE_SERVICE_ACCOUNT_JSON='{"type":"service_account",...}'
export ADMIN_EMAIL="admin@yourdomain.com"
export ADMIN_PASSWORD="StrongPassword123!"
export ADMIN_DISPLAY_NAME="مدير الأكاديمية الرسمي"
npm run bootstrap:admin
```

---

## 3. نظام الدخول الموحد وإدارة الحسابات

- **نموذج الدخول الموحد في الصفحة الرئيسية (`#unified-login-card`):**
  - نقطة دخول واحدة لجميع الأدوار (`student`، `teacher`، `admin`، `super_admin`) بالبريد الإلكتروني أو اسم المستخدم وكلمة المرور (`/api/auth/login` أو Firebase Auth) أو عبر Google Sign-In.
  - يعتمد التوجيه التلقائي حصرياً على **Firebase Custom Claims** ومستندات Firestore الموثقة دون أي اختيار للدور من المتصفح.
- **إدارة المستخدمين والمديرين والمعلمين والطلاب داخل لوحة المدير (`admin-dashboard`):**
  - **إضافة مدير** / **إضافة معلم** وإنشاء روابط التفعيل أو الدعوات أحادية الاستخدام عبر الخادم فقط.
  - بحث، فلترة، تعديل، تفعيل/إيقاف، إعادة تعيين كلمة المرور، وحذف الحسابات مع تنظيف السجلات المرتبطة.

---

## 4. نشر قواعد الأمان (`firestore.rules`) وإعداد صلاحيات الخادم وVercel

### تهيئة Firebase Admin SDK على Vercel والخادم:
يعمل خادم Express (`/api/secret-admin-setup/*`, `/api/admin/accounts`, `/api/auth/login`) مباشرة عبر متغير البيئة `FIREBASE_SERVICE_ACCOUNT_JSON` باستخدام `JSON.parse` دون الحاجة لأي ملف محلي:
- **في Vercel أو التشغيل المستقل:** أضف `FIREBASE_SERVICE_ACCOUNT_JSON` و`ADMIN_SETUP_SECRET` و`SESSION_SECRET` (راجع `VERCEL_AND_ENV_SETUP.md`).
- **في بيئة المعاينة السحابية:** امنح حساب الخدمة `ais-sandbox@ais-europe-west2-63beb9ad9a794.iam.gserviceaccount.com` الأدوار `roles/firebaseauth.admin` و`roles/datastore.user` على المشروع `gen-lang-client-0387679680`.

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

### متغيرات البيئة (راجع `.env.example` و`VERCEL_AND_ENV_SETUP.md`):
- `ADMIN_SETUP_SECRET`
- `FIREBASE_SERVICE_ACCOUNT_JSON`
- `SESSION_SECRET`
- `FIREBASE_API_KEY`
- `AGORA_APP_ID`, `AGORA_APP_CERTIFICATE`, `AGORA_MONTHLY_LIMIT_MINUTES`

لتشغيل التطبيق في الإنتاج:
```bash
npm run build
npm run start
```

