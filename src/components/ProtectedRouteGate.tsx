import React, { useState } from 'react';
import { Lock, MailCheck, RefreshCw, ShieldAlert } from 'lucide-react';
import { useAcademy } from '../context/AcademyContext';
import { UserRole } from '../types/academy';
import { getFriendlyErrorMessage } from '../lib/firebase';

interface ProtectedRouteGateProps {
  allowedRoles: UserRole[];
  children: React.ReactNode;
}

export const ProtectedRouteGate: React.FC<ProtectedRouteGateProps> = ({
  allowedRoles,
  children,
}) => {
  const {
    authReady,
    firebaseUser,
    auth,
    navigate,
    focusHomepageLogin,
    signInWithGoogle,
    resendVerificationEmail,
    refreshAuthUser,
  } = useAcademy();

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  if (!authReady) {
    return (
      <div className="py-20 text-center text-sm text-[#4B5851]">
        جاري التحقق من جلسة الدخول الآمنة...
      </div>
    );
  }

  if (!firebaseUser || !auth) {
    return (
      <div className="py-16 px-5">
        <div className="max-w-lg mx-auto bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-8 text-center space-y-5">
          <Lock className="w-10 h-10 text-[#0D4A38] mx-auto" />
          <h1 className="font-display text-3xl font-bold text-[#18201C]">
            يتطلب هذا القسم تسجيل الدخول
          </h1>
          <p className="text-sm leading-7 text-[#4B5851]">
            لحماية بيانات الطلاب والمعلمين وسجلات الحصص، يرجى تسجيل الدخول بحسابك المصرح به أولاً.
          </p>
          {notice && <p className="text-xs font-medium text-[#8F2D2D] leading-6">{notice}</p>}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setNotice('');
                try {
                  await signInWithGoogle();
                } catch (err) {
                  setNotice(getFriendlyErrorMessage(err, 'تعذر تسجيل الدخول عبر Google.'));
                } finally {
                  setBusy(false);
                }
              }}
              className="px-5 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] disabled:opacity-60 cursor-pointer"
            >
              {busy ? 'جاري الدخول...' : 'تسجيل الدخول عبر Google'}
            </button>
            <button
              type="button"
              onClick={focusHomepageLogin}
              className="px-5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] text-[#18201C] text-sm font-medium rounded-lg hover:bg-[#F3EDE0] cursor-pointer"
            >
              تسجيل الدخول عبر الصفحة الرئيسية
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!firebaseUser.emailVerified) {
    return (
      <div className="py-16 px-5">
        <div className="max-w-lg mx-auto bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-8 text-center space-y-5">
          <MailCheck className="w-10 h-10 text-[#B88E44] mx-auto" />
          <h1 className="font-display text-3xl font-bold text-[#18201C]">
            تفعيل البريد الإلكتروني مطلوب
          </h1>
          <p className="text-sm leading-7 text-[#4B5851]">
            أرسلنا رابط التفعيل إلى بريدك <strong className="text-[#18201C]">{firebaseUser.email}</strong>. يرجى فتح الرابط لتفعيل صلاحيات الكتابة والقراءة في قاعدة البيانات.
          </p>
          {notice && <p className="text-xs font-medium text-[#0D4A38]">{notice}</p>}
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await refreshAuthUser();
                  setNotice('تم تحديث حالة الحساب.');
                } catch (err) {
                  setNotice(getFriendlyErrorMessage(err, 'تعذر تحديث حالة الحساب.'));
                } finally {
                  setBusy(false);
                }
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>تم التفعيل، تحديث الآن</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await resendVerificationEmail();
                  setNotice('أُعيد إرسال رابط التفعيل إلى بريدك.');
                } catch (err) {
                  setNotice(getFriendlyErrorMessage(err, 'تعذر إعادة إرسال رابط التفعيل.'));
                } finally {
                  setBusy(false);
                }
              }}
              className="px-4 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] text-sm font-medium rounded-lg hover:bg-[#F3EDE0] cursor-pointer"
            >
              إعادة إرسال الرابط
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (auth.accountStatus === 'suspended') {
    return (
      <div className="py-16 px-5">
        <div className="max-w-lg mx-auto bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-8 text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-[#8F2D2D] mx-auto" />
          <h1 className="font-display text-2xl font-bold text-[#18201C]">الحساب موقوف مؤقتاً</h1>
          <p className="text-sm text-[#4B5851] leading-7">
            يرجى التواصل مع إدارة الأكاديمية عبر واتساب لمراجعة حالة حسابك.
          </p>
        </div>
      </div>
    );
  }

  if (!allowedRoles.includes(auth.role)) {
    const ownDashboard =
      auth.role === 'super_admin' || auth.role === 'admin'
        ? 'admin-dashboard'
        : auth.role === 'teacher'
        ? 'teacher-dashboard'
        : 'student-dashboard';
    const roleTitle =
      auth.role === 'super_admin'
        ? 'المدير العام'
        : auth.role === 'admin'
        ? 'مدير'
        : auth.role === 'teacher'
        ? 'معلم'
        : 'طالب';
    return (
      <div className="py-16 px-5">
        <div className="max-w-lg mx-auto bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-8 text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-[#B88E44] mx-auto" />
          <h1 className="font-display text-2xl font-bold text-[#18201C]">
            لا تملك صلاحية الوصول إلى هذه اللوحة
          </h1>
          <p className="text-sm text-[#4B5851] leading-7">
            تم تسجيل دخولك بصفة <strong className="text-[#0D4A38]">{roleTitle}</strong>. يمكنك الانتقال إلى لوحتك المخصصة أدناه.
          </p>
          <button
            type="button"
            onClick={() => navigate(ownDashboard)}
            className="px-5 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] cursor-pointer"
          >
            الانتقال إلى لوحتي
          </button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};
