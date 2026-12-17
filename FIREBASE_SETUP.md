# دليل إعداد وتشغيل Firebase لأكاديمية «اقرأ ورتّل» (خطة Spark المجانية)

تم ربط التطبيق بمشروع Firebase (`gen-lang-client-0387679680`) وقاعدة بيانات Cloud Firestore (`ai-studio-fc79b8ef-f04c-4506-b462-169f1f0e55f3`) مع نشر قواعد الأمان (`firestore.rules`).

## 1. إعداد المصادقة (Firebase Authentication)
- **تسجيل الدخول بحساب Google:** مفعّل وجاهز للعمل فوراً (ويُفعّل البريد الإلكتروني تلقائياً `email_verified: true`).
- **تفعيل البريد الإلكتروني وكلمة المرور (اختياري):**
  1. افتح [Firebase Console](https://console.firebase.google.com/project/gen-lang-client-0387679680/authentication/providers).
  2. اختر **Authentication** ← **Sign-in method**.
  3. فعّل **Email/Password** واحفظ التغييرات.
  4. عند تسجيل مستخدم جديد بالبريد، يُرسل رابط تفعيل تلقائياً؛ ولا تسمح قواعد الأمان بالكتابة في Firestore قبل التحقق من البريد.

## 2. صلاحيات الإدارة (Admin Bootstrap)
- تم تأمين حساب المشرف الأول (`amgadshazly2@gmail.com`) في قواعد `firestore.rules` بشرط تسجيل الدخول ببريد موثق (`email_verified == true`).
- **منع تصعيد الصلاحيات:** لا يمكن لأي طالب أو معلم تعيين نفسه كمدير، ولا يمكن تعديل حقل `role` أو `accountStatus` إلا عبر حساب الإدارة، كما أن مجموعة `/auditLogs` للقراءة والإضافة فقط ولا يمكن تعديلها أو حذفها.
- لإضافة مشرف إضافي لاحقاً: يمكن للمشرف الحالي إضافة مستند في `/admins/{uid}` يحتوي على `{ uid, email, grantedAt }`.

## 3. النشر على Firebase Hosting (خطة Spark المجانية)
ملف `firebase.json` جاهز للنشر كـ SPA:
```bash
npm run build
npx firebase-tools login
npx firebase-tools deploy --only hosting,firestore:rules --project gen-lang-client-0387679680
```

## 4. قيود الخطة المجانية (Spark Plan) وتحسين الاستهلاك
- **Cloud Firestore (Enterprise Spark):**
  - القراءة: حتى **50,000** وحدة قراءة يومياً.
  - الكتابة: حتى **40,000** وحدة كتابة يومياً.
  - التحديثات اللحظية: حتى **50,000** وحدة يومياً (تُجدَّد يومياً منتصف الليل بتوقيت المحيط الهادئ).
- **كيف تم تحسين الاستهلاك في التطبيق:**
  - جميع الاستعلامات محدودة بـ `limit(50)` أو `limit(25)`.
  - فصل البيانات الشخصية الحساسة (PII) في `/users/{uid}/private/info` وعدم فتح قراءتها للعامة.
  - الاعتماد على القراءة لمرة واحدة (`getDocs`) لكتالوج الدورات العام بدلاً من فتح مستمع دائم غير لازم.
  - عدم استخدام Firebase Storage للصور الثابتة الحالية؛ مما يوفر سعة التخزين والبيانات المجانية.
- **ملاحظة حول Cloud Functions:** لا يتطلب النظام تشغيل Cloud Functions مدفوعة (Blaze)، إذ يعمل بالكامل على Spark المجانية عبر قواعد أمان Firestore المحكمة والعمليات الذرية (`writeBatch`).
