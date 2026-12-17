import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { useAcademy } from '../context/AcademyContext';

interface BootstrapStatusResponse {
  initialized: boolean;
  setupEnabled: boolean;
  secretConfigured?: boolean;
  code?: string;
  message?: string;
}

export const SecretAdminSetupPage: React.FC = () => {
  const { navigate, focusHomepageLogin } = useAcademy();

  const [checking, setChecking] = useState(true);
  const [initialized, setInitialized] = useState(false);
  const [secretConfigured, setSecretConfigured] = useState(true);
  const [statusError, setStatusError] = useState('');

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [setupSecret, setSetupSecret] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [showSecret, setShowSecret] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  useEffect(() => {
    let active = true;
    const checkStatus = async () => {
      setChecking(true);
      setStatusError('');
      try {
        const res = await fetch('/api/secret-admin-setup/status');
        const rawText = await res.text();
        let data: BootstrapStatusResponse = { initialized: false, setupEnabled: false };
        try {
          if (rawText) {
            data = JSON.parse(rawText) as BootstrapStatusResponse;
          }
        } catch {
          // Non-JSON response from gateway/server
        }
        if (!active) return;

        if (!res.ok) {
          const baseMessage =
            data.message ||
            `تعذر التحقق من حالة التأسيس على الخادم حالياً (رمز الاستجابة ${res.status}). تأكد من إعدادات وصلاحيات Firebase Admin SDK على الخادم.`;
          setStatusError(data.code ? `${baseMessage} [${data.code}]` : baseMessage);
          setChecking(false);
          return;
        }

        setInitialized(Boolean(data.initialized));
        setSecretConfigured(data.secretConfigured !== false);
      } catch {
        if (active) {
          setStatusError('تعذر الاتصال بالخادم للتحقق من حالة تأسيس المدير العام الأول.');
        }
      } finally {
        if (active) setChecking(false);
      }
    };
    void checkStatus();
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMessage('');

    const cleanedName = fullName.trim();
    const cleanedUsername = username.trim().toLowerCase();
    const cleanedEmail = email.trim().toLowerCase();
    const cleanedSecret = setupSecret.trim();

    if (cleanedName.length < 2) {
      setError('يرجى إدخال الاسم بالكامل (حرفين على الأقل).');
      return;
    }
    if (cleanedUsername && !/^[a-z0-9._-]{3,40}$/.test(cleanedUsername)) {
      setError('اسم المستخدم يجب أن يتكون من 3 إلى 40 حرفاً بالإنجليزية والأرقام أو (. _ -) فقط.');
      return;
    }
    if (!cleanedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanedEmail)) {
      setError('يرجى إدخال بريد إلكتروني صحيح.');
      return;
    }
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      setError('كلمة المرور يجب أن لا تقل عن 8 أحرف وأن تحتوي على حروف وأرقام.');
      return;
    }
    if (password !== confirmPassword) {
      setError('كلمة المرور وتأكيد كلمة المرور غير متطابقتين.');
      return;
    }
    if (!cleanedSecret) {
      setError('يرجى إدخال مفتاح التأسيس السري.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/secret-admin-setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: cleanedName,
          username: cleanedUsername || undefined,
          email: cleanedEmail,
          password,
          confirmPassword,
          setupSecret: cleanedSecret,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        code?: string;
        message?: string;
      };

      if (res.status === 409 && data.code === 'ADMIN_ALREADY_EXISTS') {
        setInitialized(true);
        setError(data.message || 'تم إغلاق مرحلة التأسيس، يرجى تسجيل الدخول.');
        return;
      }

      if (!res.ok) {
        setError(data.message || 'تعذر إنشاء حساب المدير العام الأول.');
        return;
      }

      setSuccessMessage(
        data.message || 'تم إنشاء حساب المدير العام الأول (Super Admin) بنجاح وإغلاق صفحة التأسيس نهائياً.'
      );
      setInitialized(true);
      setPassword('');
      setConfirmPassword('');
      setSetupSecret('');
    } catch {
      setError('تعذر الاتصال بالخادم أثناء تنفيذ التأسيس.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div dir="rtl" className="py-12 sm:py-16 bg-[#FAF7F0]">
      <div className="max-w-xl mx-auto px-5 sm:px-8">
        <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
          <div className="space-y-2 border-b border-[#E2D9C5] pb-5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#B88E44]">
              <ShieldCheck className="w-4 h-4" />
              <span>الإعداد التأسيسي المحمي للنظام (Super Admin)</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#18201C]">
              تأسيس أول حساب مدير عام للمنصة
            </h1>
            <p className="text-xs sm:text-sm text-[#4B5851] leading-6">
              تُستخدم هذه الصفحة مرة واحدة فقط عند خلو قاعدة البيانات من أي مدير عام معتمد، وتُغلق تلقائياً من الخادم فور إتمام الإنشاء.
            </p>
          </div>

          {checking ? (
            <div className="py-10 text-center text-sm text-[#4B5851]">
              جاري التحقق من حالة التأسيس عبر الخادم...
            </div>
          ) : statusError ? (
            <div className="p-4 bg-[#FDF0F0] border border-[#8F2D2D] rounded-xl space-y-3">
              <div className="flex items-start gap-2 text-sm text-[#8F2D2D] font-medium leading-6">
                <AlertTriangle className="w-4 h-4 mt-1 shrink-0" />
                <span>{statusError}</span>
              </div>
              <button
                type="button"
                onClick={() => navigate('home')}
                className="px-4 py-2 bg-[#0D4A38] text-[#FAF7F0] text-xs font-semibold rounded-lg hover:bg-[#083628] cursor-pointer"
              >
                العودة إلى الصفحة الرئيسية
              </button>
            </div>
          ) : successMessage ? (
            <div className="space-y-5">
              <div className="p-4 bg-[#EEF5F1] border border-[#0D4A38]/40 rounded-xl flex items-start gap-2.5 text-sm text-[#0D4A38] font-medium leading-6">
                <CheckCircle2 className="w-5 h-5 mt-0.5 shrink-0" />
                <div className="space-y-1">
                  <p>{successMessage}</p>
                  <p className="text-xs text-[#4B5851]">
                    يمكنك الآن تسجيل الدخول بالبريد الإلكتروني أو اسم المستخدم وكلمة المرور من نموذج الدخول الموحد في الصفحة الرئيسية.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={focusHomepageLogin}
                className="w-full py-3 bg-[#0D4A38] text-[#FAF7F0] text-sm font-semibold rounded-lg hover:bg-[#083628] cursor-pointer"
              >
                الانتقال إلى تسجيل الدخول
              </button>
            </div>
          ) : initialized ? (
            <div className="space-y-5">
              <div className="p-5 bg-[#FAF7F0] border border-[#DFC99B] rounded-xl flex items-start gap-3 text-sm text-[#18201C] font-semibold leading-6">
                <Lock className="w-5 h-5 text-[#B88E44] mt-0.5 shrink-0" />
                <span>تم إغلاق مرحلة التأسيس، يرجى تسجيل الدخول.</span>
              </div>
              <button
                type="button"
                onClick={focusHomepageLogin}
                className="w-full py-3 bg-[#0D4A38] text-[#FAF7F0] text-sm font-semibold rounded-lg hover:bg-[#083628] cursor-pointer"
              >
                الانتقال إلى تسجيل الدخول الموحد
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {!secretConfigured && (
                <div className="p-3.5 bg-[#FDF0F0] border border-[#8F2D2D] rounded-xl text-xs text-[#8F2D2D] leading-6 font-medium">
                  تنبيه: مفتاح التأسيس السري غير مهيأ على الخادم بعد. يرجى إعداده في متغيرات بيئة الخادم (مثل إعدادات Vercel أو ملف البيئة على السيرفر) قبل تنفيذ التأسيس.
                </div>
              )}

              {error && (
                <div className="p-3.5 bg-[#FDF0F0] border border-[#8F2D2D] rounded-xl text-xs sm:text-sm text-[#8F2D2D] font-medium leading-6">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#18201C] mb-1.5">
                  الاسم بالكامل *
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="الاسم الكامل للمدير العام الأول"
                  className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm focus:outline-none focus:border-[#0D4A38]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#18201C] mb-1.5">
                    البريد الإلكتروني *
                  </label>
                  <input
                    type="email"
                    required
                    dir="ltr"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="superadmin@iqra-academy.com"
                    className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm text-left focus:outline-none focus:border-[#0D4A38]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#18201C] mb-1.5">
                    اسم المستخدم (اختياري)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="super.admin"
                    className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm text-left focus:outline-none focus:border-[#0D4A38]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-medium text-[#18201C]">
                      كلمة المرور *
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowPasswords((v) => !v)}
                      className="inline-flex items-center gap-1 text-[11px] text-[#0D4A38] cursor-pointer"
                    >
                      {showPasswords ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                      <span>{showPasswords ? 'إخفاء' : 'إظهار'}</span>
                    </button>
                  </div>
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    required
                    minLength={8}
                    dir="ltr"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="8 أحرف وأرقام على الأقل"
                    className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm text-left focus:outline-none focus:border-[#0D4A38]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#18201C] mb-1.5">
                    تأكيد كلمة المرور *
                  </label>
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    required
                    minLength={8}
                    dir="ltr"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="إعادة إدخال كلمة المرور"
                    className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm text-left focus:outline-none focus:border-[#0D4A38]"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#18201C]">
                    <KeyRound className="w-3.5 h-3.5 text-[#B88E44]" />
                    <span>مفتاح التأسيس السري *</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowSecret((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] text-[#0D4A38] cursor-pointer"
                  >
                    {showSecret ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{showSecret ? 'إخفاء' : 'إظهار'}</span>
                  </button>
                </div>
                <input
                  type={showSecret ? 'text' : 'password'}
                  required
                  dir="ltr"
                  value={setupSecret}
                  onChange={(e) => setSetupSecret(e.target.value)}
                  placeholder="أدخل مفتاح التأسيس السري"
                  className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm text-left focus:outline-none focus:border-[#0D4A38]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting || !secretConfigured}
                className="w-full py-3 bg-[#0D4A38] text-[#FAF7F0] text-sm font-semibold rounded-lg hover:bg-[#083628] disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'جاري إنشاء حساب المدير...' : 'إنشاء حساب المدير'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
