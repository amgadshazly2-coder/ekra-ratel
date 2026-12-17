# دليل إعداد متغيرات البيئة والنشر على Vercel — أكاديمية «اقرأ ورتّل»

يوضح هذا الدليل الخطوات الكاملة لتشغيل نظام الحسابات والصلاحيات، وصفحة تأسيس أول مدير (`/secret-admin-setup`)، ونشر التطبيق والـ APIs على **Vercel** أو تشغيله محلياً بأمان.

---

## 1. متغيرات البيئة المطلوبة (Environment Variables)

> **تنبيه أمني مهم:**
> - لا تضع أبداً `ADMIN_SETUP_SECRET` أو `FIREBASE_SERVICE_ACCOUNT_JSON` أو `SESSION_SECRET` في كود الواجهة الأمامية أو بلاحقة `VITE_`.
> - هذه المتغيرات تُقرأ حصراً على الخادم (`server.ts` و `api/index.ts`).

| المتغير | الغرض | أين يُستخدم | مثال / ملاحظات |
|---|---|---|---|
| `ADMIN_SETUP_SECRET` | مفتاح التأسيس السري لإنشاء أول مدير في `/secret-admin-setup` | الخادم فقط | سلسلة طويلة عشوائية (32+ حرف) |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | بيانات حساب خدمة Firebase Admin SDK لإنشاء الحسابات وضبط الصلاحيات | الخادم فقط (ضروري في Vercel) | محتوى ملف JSON في سطر واحد |
| `SESSION_SECRET` | سر توقيع الجلسات والرموز على الخادم | الخادم فقط | سلسلة عشوائية طويلة |
| `FIREBASE_API_KEY` | مفتاح Web API الخاص بـ Firebase للتحقق من كلمة المرور في `/api/auth/login` | الخادم فقط (اختياري، يوجد احتياط في `firebase-applet-config.json`) | قيمة Web API Key من إعدادات Firebase |
| `APP_URL` | رابط الموقع المنشور لتوليد روابط الدعوة وإعادة التعيين | الخادم فقط | `https://your-domain.vercel.app` |
| `AGORA_APP_ID` | معرّف تطبيق Agora للبث المباشر (اختياري لحين تفعيل الغرف) | الخادم فقط | من لوحة Agora |
| `AGORA_APP_CERTIFICATE` | شهادة Agora لتوقيع رموز الغرف | الخادم فقط | من لوحة Agora |
| `AGORA_MONTHLY_LIMIT_MINUTES` | الحد الشهري لدقائق البث | الخادم فقط | `10000` |

### توليد مفاتيح عشوائية آمنة محلياً:
```bash
openssl rand -hex 32
```

---

## 2. إعداد `FIREBASE_SERVICE_ACCOUNT_JSON` بشكل صحيح على Vercel

1. افتح **Firebase Console** ← المشروع `gen-lang-client-0387679680`.
2. انتقل إلى **Project Settings** ← **Service accounts** ← اضغط **Generate new private key**.
3. ستُنزّل ملف `.json` يحتوي على `private_key` وبداخله `\n`.
4. عند لصق المحتوى داخل **Vercel → Settings → Environment Variables** في متغير `FIREBASE_SERVICE_ACCOUNT_JSON`:
   - الصق كامل محتوى الملف JSON كما هو (أو بعد ضغطه في سطر واحد بدون تغيير `\n` داخل `private_key`).
   - يدعم الخادم تلقائياً معالجة `\\n` وتحويلها إلى أسطر جديدة صالحة في `private_key`.
5. فعّل المتغير لبيئات **Production** و**Preview** (و**Development** عند التشغيل عبر `vercel dev`).

---

## 3. خطوات النشر على Vercel

تم تجهيز المشروع بالملفات التالية ليعمل مباشرة على Vercel:
- `vercel.json`: يوجّه جميع طلبات `/api/*` إلى `api/index.ts` وباقي المسارات إلى تطبيق React (`index.html`).
- `api/index.ts`: نقطة دخول Serverless Functions التي تصدّر تطبيق Express (`createApiApp()`).

### خطوات النشر:
1. ادفع التحديثات إلى مستودع GitHub أو اربط المشروع في لوحة تحكم Vercel.
2. في إعدادات المشروع على Vercel:
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. أضف جميع متغيرات البيئة المذكورة في الجدول أعلاه داخل **Environment Variables**.
4. انشر المشروع (`Deploy`).
5. أضف نطاق Vercel المنشور (مثل `your-app.vercel.app`) إلى **Firebase Console → Authentication → Settings → Authorized domains** ليعمل تسجيل الدخول عبر Google بسلاسة.
6. تأكد من نشر قواعد أمان Firestore الحديثة:
   ```bash
   npx firebase-tools deploy --only firestore:rules --project gen-lang-client-0387679680
   ```

---

## 4. استخدام صفحة تأسيس أول مدير عام (`/secret-admin-setup`)

1. بعد نشر المشروع وضبط `ADMIN_SETUP_SECRET` و`FIREBASE_SERVICE_ACCOUNT_JSON`، افتح:
   `https://your-domain.vercel.app/secret-admin-setup`
2. أدخل:
   - الاسم بالكامل
   - البريد الإلكتروني
   - اسم المستخدم (اختياري — للدخول باسم المستخدم)
   - كلمة المرور (8 أحرف على الأقل تشمل حروفاً وأرقاماً)
   - تأكيد كلمة المرور
   - مفتاح التأسيس السري المطابق لقيمة `ADMIN_SETUP_SECRET`
3. عند النجاح:
   - ينشئ الخادم المستخدم عبر **Firebase Admin SDK** ويضبط له Custom Claims:
     `{ role: 'super_admin', super_admin: true, superAdmin: true, canManageAdmins: true }`.
   - يكتب قفل الإغلاق الذري في `/systemState/adminBootstrap` مع وثائق `/admins/{uid}` و`/users/{uid}`.
   - تُغلق الصفحة نهائياً، وعند أي زيارة لاحقة يظهر فقط:
     **«تم إغلاق مرحلة التأسيس، يرجى تسجيل الدخول.»**
4. توجّه إلى الصفحة الرئيسية وسجّل الدخول عبر نموذج الدخول الموحد بالبريد الإلكتروني أو اسم المستخدم لتُفتح لك لوحة تحكم المدير تلقائياً.

---

## 5. ملاحظة حول بيئة المعاينة (AI Studio Preview Sandbox)

لتشغيل Admin SDK مباشرة من خادم المعاينة في بيئة AI Studio (بدون تمرير `FIREBASE_SERVICE_ACCOUNT_JSON` في بيئة المعاينة):
1. افتح Google Cloud IAM لمشروع `gen-lang-client-0387679680`.
2. امنح حساب الخدمة `ais-sandbox@ais-europe-west2-63beb9ad9a794.iam.gserviceaccount.com` الدورين:
   - `roles/firebaseauth.admin`
   - `roles/datastore.user`
3. اضبط متغير البيئة `ADMIN_SETUP_SECRET` قبل اختبار `/secret-admin-setup`.
