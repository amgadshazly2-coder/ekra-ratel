# دليل إعداد متغيرات البيئة والنشر على Vercel — أكاديمية «اقرأ ورتّل»

يوضح هذا الدليل متغيرات البيئة الآمنة اللازمة لتشغيل نظام الحسابات الجديد والصلاحيات التفصيلية وتهيئة أول `Super Admin` بشكل مستقل على **Vercel** أو عبر الطرفية.

---

## 1. متغيرات البيئة المطلوبة (Environment Variables)

> **تنبيه أمني مهم:**
> - لا تضع أبداً `FIREBASE_SERVICE_ACCOUNT_JSON` أو `SUPER_ADMIN_INITIAL_PASSWORD` أو `SYSTEM_INIT_SECRET` أو `SESSION_SECRET` في كود الواجهة أو بلاحقة `VITE_`.
> - لا تُخزّن أي كلمات مرور أولية أو أسرار في الكود المصدري أو مستودع GitHub.

| المتغير | الغرض | أين يُستخدم | ملاحظات |
|---|---|---|---|
| `FIREBASE_SERVICE_ACCOUNT_JSON` | بيانات حساب خدمة Firebase Admin SDK | الخادم وCLI فقط | محتوى JSON كاملاً (أو Base64) |
| `FIREBASE_API_KEY` | التحقق من كلمة المرور في `/api/auth/login` و`/api/auth/complete-password-change` | الخادم فقط | Web API Key للمشروع |
| `SUPER_ADMIN_INITIAL_PASSWORD` | كلمة المرور المؤقتة لتهيئة أول `Super Admin` لمرة واحدة فقط | الخادم / CLI وقت التهيئة فقط | 8+ أحرف تشمل حروفاً وأرقاماً (يُستحسن إزالته بعد إتمام التهيئة وتغيير كلمة المرور عند أول دخول) |
| `SYSTEM_INIT_SECRET` | مفتاح تفويض نقطة التهيئة المحمية `POST /api/internal/init-super-admin` | الخادم فقط (عند الاستخدام عبر HTTP) | سلسلة عشوائية طويلة (`openssl rand -hex 32`) |
| `SESSION_SECRET` | سر التوقيع على الخادم | الخادم فقط | سلسلة عشوائية طويلة |
| `APP_URL` | رابط المنصة المنشور لتوليد روابط الدعوات وإعادة التعيين | الخادم فقط | مثال: `https://ekra11.vercel.app` |
| `AGORA_APP_ID` | معرّف تطبيق Agora للبث المباشر | الخادم فقط | من لوحة Agora |
| `AGORA_APP_CERTIFICATE` | شهادة Agora لتوقيع رموز الغرف | الخادم فقط | من لوحة Agora |
| `AGORA_MONTHLY_LIMIT_MINUTES` | الحد الشهري لدقائق البث المجانية | الخادم فقط | `10000` |

---

## 2. حالة رابط `/secret-admin-setup`

- تم الاحتفاظ بالرابط `/secret-admin-setup` كصفحة إعلامية مغلقة للقراءة فقط، بينما ترفض نقطة الخادم `POST /api/secret-admin-setup` أي طلب برمز `410 GONE`.
- لا يعتمد النظام على أي نموذج ويب لإنشاء المدير العام الأول.

---

## 3. تهيئة أول Super Admin بعد إعداد البيئة

1. شغّل أولاً النسخ الاحتياطي وتنظيف أي بقايا قديمة (إن وُجدت):
   ```bash
   npm run backup:auth
   npm run cleanup:legacy-auth -- --confirm-cleanup
   ```
2. شغّل سكربت التهيئة الآمن لمرة واحدة:
   ```bash
   npm run init:super-admin
   ```
   أو استدعِ `POST /api/internal/init-super-admin` مع `x-system-init-secret: <SYSTEM_INIT_SECRET>`.
3. ادخل من الصفحة الرئيسية (`#unified-login-card`) بالبريد `amgadshazly1@gmail.com` أو باسم المستخدم `amgadshazly1`.
4. سيطلب منك النظام تلقائياً تعيين كلمة مرور دائمة جديدة في أول تسجيل دخول قبل فتح لوحة التحكم.

---

## 4. خطوات النشر على Vercel

1. **Framework Preset:** `Vite`
2. **Build Command:** `npm run build`
3. **Output Directory:** `dist`
4. أضف متغيرات البيئة في **Vercel → Settings → Environment Variables**.
5. أضف نطاق Vercel إلى **Firebase Console → Authentication → Settings → Authorized domains**.
6. انشر قواعد أمان Firestore الحديثة:
   ```bash
   npx firebase-tools deploy --only firestore:rules --project gen-lang-client-0387679680
   ```
