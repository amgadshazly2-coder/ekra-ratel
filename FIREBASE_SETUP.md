# دليل إعداد وتشغيل الإنتاج الكامل — أكاديمية «اقرأ ورتّل»

تم ربط المنصة بمشروع Firebase (`gen-lang-client-0387679680`) وقاعدة بيانات Cloud Firestore (`ai-studio-fc79b8ef-f04c-4506-b462-169f1f0e55f3`).

---

## 1. تفعيل مزوّدي الدخول ونطاقات التشغيل في Firebase Console

1. افتح [Firebase Console — Authentication Providers](https://console.firebase.google.com/project/gen-lang-client-0387679680/authentication/providers).
2. تأكد من تفعيل:
   - **Email/Password**
   - **Google**
3. انتقل إلى **Authentication ← Settings ← Authorized domains** وأضف نطاقات التشغيل (مثل نطاق Vercel المنشور و`localhost` ونطاقات AI Studio).

---

## 2. النسخ الاحتياطي وتنظيف بيانات الحسابات القديمة (اختياري عند الترقية)

قبل تشغيل التهيئة على بيئة تحتوي على بيانات سابقة، يمكن أخذ نسخة احتياطية كاملة دون المساس ببيانات الأكاديمية (الطلاب، المعلمين، الحلقات، الحضور، الاشتراكات، القرآن الكريم):

```bash
export FIREBASE_SERVICE_ACCOUNT_JSON='{"type":"service_account",...}'
npm run backup:auth
```

لتنظيف سجلات المصادقة القديمة المعطوبة فقط (`/admins` والوثائق القديمة خارج `/users/{uid}`):

```bash
npm run cleanup:legacy-auth -- --confirm-cleanup
```

---

## 3. تهيئة حساب Super Admin الأول (آلية خادم مستقلة لمرة واحدة)

- تم **إغلاق وتقاعد** آلية التأسيس القديمة عبر الويب (`/secret-admin-setup` يعرض صفحة إغلاق رسمية فقط، ونقطة `POST /api/secret-admin-setup` تُرجع `410 GONE`).
- لا يتم إنشاء Super Admin عند فتح الصفحة الرئيسية ولا توجد أي كلمات مرور في الكود المصدري.
- بيانات الحساب الأول:
  - الاسم: `Amgad Shazly`
  - البريد الإلكتروني: `amgadshazly1@gmail.com`
  - اسم المستخدم: `amgadshazly1`
  - الدور: `super_admin` (`active: true`, `mustChangePassword: true`, `permissions: ['*']`)

### التشغيل عبر سطر الأوامر (CLI — موصى به):

```bash
export FIREBASE_SERVICE_ACCOUNT_JSON='{"type":"service_account",...}'
export SUPER_ADMIN_INITIAL_PASSWORD='StrongTemporaryPassword123!'
npm run init:super-admin
```

### أو عبر نقطة التهيئة المحمية على الخادم:

`POST /api/internal/init-super-admin` مع ترويسة `x-system-init-secret` المطابقة لـ `SYSTEM_INIT_SECRET` (يتطلب أيضاً ضبط `SUPER_ADMIN_INITIAL_PASSWORD` و`FIREBASE_SERVICE_ACCOUNT_JSON` في البيئة).

فور أول تسجيل دخول في `#unified-login-card`، يفرض النظام تغيير كلمة المرور المؤقتة إجبارياً عبر الخادم (`/api/auth/complete-password-change`) قبل فتح لوحة التحكم.

---

## 4. البنية الجديدة للمستخدمين والصلاحيات (4-Role Granular RBAC)

- **مجموعة `/users/{uid}`** (المعرف = Firebase Auth `uid`):
  - `uid`, `name`, `username`, `email`, `role` (`super_admin | admin | teacher | student`), `active`, `mustChangePassword`, `permissions`, `accountStatus`, `createdAt`, `updatedAt`.
  - لا تُخزّن كلمات المرور مطلقاً داخل Firestore.
- **فهارس التفرد المحمية بالخادم فقط:** `/usernames/{sha256}` و`/userEmails/{sha256}` (`allow read, write: if false;`).
- **الأدوار والصلاحيات:**
  - `super_admin`: كامل الصلاحيات، وهو الوحيد المخوّل بإنشاء أو تعديل أو حذف حسابات `admin` ومنحها الصلاحيات التفصيلية العشر (`manage_students`, `manage_teachers`, `manage_courses`, `manage_enrollments`, `manage_payments`, `manage_schedule`, `manage_inquiries`, `manage_accounts`, `view_audit`, `manage_settings`).
  - `admin`: يصل فقط للأقسام والإجراءات المصرح له بها عبر مصفوفة `permissions`.
  - `teacher`: يدير حصصه وطلابه المسندين فقط.
  - `student`: يتابع دوراته ومواده المصرح بها والمصحف التفاعلي.

---

## 5. نشر قواعد الأمان والتحقق

```bash
npx firebase-tools login
npx firebase-tools deploy --only firestore:rules --project gen-lang-client-0387679680
npx eslint firestore.rules
npx tsx firestore.rules.test.ts
npm run lint
npm run build
```
