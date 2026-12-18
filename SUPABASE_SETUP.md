# دليل إعداد Supabase لمنصة «اقرأ ورتّل»

تم تحويل البنية الخلفية للمنصة بالكامل إلى **Supabase** (PostgreSQL + Supabase Auth + Storage + Realtime) مع الإبقاء على نظام الحلقات المرئية عبر **Agora** وقارئ المصحف الشريف كما هما.

## 1. إنشاء مشروع Supabase
1. أنشئ مشروعاً جديداً في [Supabase Dashboard](https://supabase.com/dashboard).
2. من **Project Settings → API** احصل على:
   - `Project URL` → `SUPABASE_URL` و `VITE_SUPABASE_URL`
   - `anon public key` → `SUPABASE_ANON_KEY` و `VITE_SUPABASE_ANON_KEY`
   - `service_role secret key` → `SUPABASE_SERVICE_ROLE_KEY` (**للخادم فقط — يُمنع وضعه في الواجهة الأمامية أو بادئة `VITE_`**).

## 2. تنفيذ ملفات SQL Migrations بالترتيب
من **SQL Editor** داخل لوحة تحكم Supabase، نفّذ الملفات التالية بالترتيب الدقيق:

1. `supabase/migrations/001_initial_schema.sql` — إنشاء الجداول الـ 20 والقيود والفهارس ومشغّلات الحماية ضد تصعيد الصلاحيات.
2. `supabase/migrations/002_rls_policies.sql` — تفعيل Row Level Security (RLS) على جميع الجداول الـ 20 وتطبيق سياسات `teacher` و `student`.
3. `supabase/migrations/003_storage_and_seed.sql` — إنشاء حاوية `course-materials` الخاصة مع سياسات الوصول وإدراج الدورات الرسمية الثلاث فقط (بدون أي بيانات وهمية).

## 3. إعداد Supabase Auth
من **Authentication → URL Configuration**:
- `Site URL`: رابط الإنتاج (مثل `https://your-domain.vercel.app`)
- `Redirect URLs`: أضف رابط الإنتاج وروابط المعاينة المحلية مثل:
  - `https://your-domain.vercel.app/**`
  - `http://localhost:3000/**`

## 4. إنشاء أول حساب مدرّس معتمد
لأن تسجيل المدرسين يتم عبر **دعوة حصرية فقط** ولا يوجد دور `admin`، يتم إنشاء أول مدرس معتمد عبر السكربت الآمن من جهازك أو بيئة التشغيل بدون كتابة كلمات مرور داخل الكود:

```bash
SUPABASE_URL=https://YOUR_PROJECT.supabase.co \
SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVICE_ROLE_KEY \
INITIAL_TEACHER_EMAIL=teacher@your-domain.com \
INITIAL_TEACHER_PASSWORD='YourStrongPassword123!' \
INITIAL_TEACHER_NAME='اسم المعلم' \
npx tsx scripts/bootstrap-teacher.ts
```

بعد ذلك يمكن لهذا المدرس تسجيل الدخول من الصفحة الرئيسية، ومن داخل **لوحة المعلم ← إضافة مدرس جديد** إصدار روابط دعوة صالحة لمرة واحدة ومرتبطة بالبريد الإلكتروني للمدرسين الجدد.

## 5. متغيرات البيئة المطلوبة في Vercel
أضف المتغيرات التالية في **Vercel → Project Settings → Environment Variables**:

| المتغير | النطاق | الوصف |
|---|---|---|
| `SUPABASE_URL` | Server | رابط مشروع Supabase |
| `SUPABASE_ANON_KEY` | Server | المفتاح العام لـ Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server Only** | المفتاح السري لإدارة Auth/الدعوات/موافقات الطلاب |
| `VITE_SUPABASE_URL` | Client | رابط مشروع Supabase |
| `VITE_SUPABASE_ANON_KEY` | Client | المفتاح العام لـ Supabase |
| `AGORA_APP_ID` | Server | معرّف تطبيق Agora |
| `AGORA_APP_CERTIFICATE` | Server | شهادة تطبيق Agora |
| `AGORA_MONTHLY_LIMIT_MINUTES` | Server | الحد الشهري لدقائق البث (افتراضي `9500`) |
| `APP_URL` | Server | رابط الموقع الأساسي لتوليد روابط الدعوات |

## 6. المسارات الرئيسية في المنصة
- `/` — الصفحة الرئيسية مع بطاقة تسجيل الدخول الموحدة (بدون أي حسابات تجريبية).
- `/register` — تسجيل الطلاب الجدد (ينشئ الحساب بحالة `pending` حتى يوافق المدرس).
- `/teacher-register?invite=<TOKEN>` — تسجيل المدرسين بدعوة حصرية لمرة واحدة.
- `/student-dashboard` — لوحة الطالب (للطلاب المعتمدين فقط `approved`).
- `/teacher-dashboard` — لوحة المدرس (للمدرسين المعتمدين فقط `approved`).
- `/quran` — المصحف الشريف ونظام الحفظ والتكرار.
- `/courses` — الدورات والمناهج (المواد التعليمية محمية بالصلاحيات).
