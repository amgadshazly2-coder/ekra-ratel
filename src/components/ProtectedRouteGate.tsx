import React, { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  MailCheck,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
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
    completeMandatoryPasswordChange,
    logout,
  } = useAcademy();

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  // Mandatory password change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [pwError, setPwError] = useState('');
  const [pwSuccess, setPwSuccess] = useState('');
  const [changingPw, setChangingPw] = useState(false);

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

  if (!auth.active || auth.accountStatus === 'suspended') {
    return (
      <div className="py-16 px-5">
        <div className="max-w-lg mx-auto bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-8 text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-[#8F2D2D] mx-auto" />
          <h1 className="font-display text-2xl font-bold text-[#18201C]">الحساب موقوف مؤقتاً</h1>
          <p className="text-sm text-[#4B5851] leading-7">
            تم تعطيل هذا الحساب من قِبل الإدارة. يرجى التواصل مع إدارة الأكاديمية لمراجعة حالة حسابك.
          </p>
          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex items-center gap-2 px-4 py-2 border border-[#E2D9C5] text-xs font-semibold text-[#8F2D2D] rounded-lg hover:bg-[#FAF7F0] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </div>
    );
  }

  if (auth.mustChangePassword) {
    const handleMandatoryChange = async (e: React.FormEvent) => {
      e.preventDefault();
      setPwError('');
      setPwSuccess('');

      if (!currentPassword) {
        setPwError('يرجى إدخال كلمة المرور الحالية / المؤقتة.');
        return;
      }
      if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
        setPwError('كلمة المرور الجديدة يجب أن لا تقل عن 8 أحرف وأن تحتوي على حروف وأرقام.');
        return;
      }
      if (newPassword === currentPassword) {
        setPwError('يجب اختيار كلمة مرور جديدة تختلف عن كلمة المرور المؤقتة.');
        return;
      }
      if (newPassword !== confirmPassword) {
        setPwError('كلمة المرور الجديدة وتأكيدها غير متطابقتين.');
        return;
      }

      setChangingPw(true);
      try {
        await completeMandatoryPasswordChange(currentPassword, newPassword);
        setPwSuccess('تم تحديث كلمة المرور وتفعيل الجلسة الدائمة بنجاح.');
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
      } catch (err) {
        setPwError(
          err instanceof Error ? err.message : 'تعذر تحديث كلمة المرور. تأكد من صحة كلمة المرور الحالية.'
        );
      } finally {
        setChangingPw(false);
      }
    };

    return (
      <div dir="rtl" className="py-12 sm:py-16 px-5">
        <div className="max-w-lg mx-auto bg-[#FFFDF9] border border-[#B88E44] rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
          <div className="space-y-2 border-b border-[#E2D9C5] pb-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#B88E44]">
              <KeyRound className="w-4 h-4" />
              <span>إجراء أمني إلزامي قبل الدخول للوحة التحكم</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#18201C]">
              تغيير كلمة المرور الإلزامي
            </h1>
            <p className="text-xs sm:text-sm text-[#4B5851] leading-6">
              أهلاً بك يا <strong className="text-[#0D4A38]">{auth.name}</strong>. يتطلب حسابك تعيين كلمة مرور شخصية قوية ودائمة قبل استعراض بيانات المنصة.
            </p>
          </div>

          {pwError && (
            <div className="p-3.5 bg-[#FDF0F0] border border-[#8F2D2D] rounded-xl text-xs sm:text-sm text-[#8F2D2D] font-medium">
              {pwError}
            </div>
          )}

          {pwSuccess && (
            <div className="p-3.5 bg-[#EEF5F1] border border-[#0D4A38]/40 rounded-xl flex items-center gap-2 text-xs sm:text-sm text-[#0D4A38] font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{pwSuccess}</span>
            </div>
          )}

          <form onSubmit={handleMandatoryChange} className="space-y-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-medium text-[#18201C]">
                  كلمة المرور الحالية / المؤقتة *
                </label>
                <button
                  type="button"
                  onClick={() => setShowPasswords((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] text-[#0D4A38] cursor-pointer"
                >
                  {showPasswords ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>{showPasswords ? 'إخفاء' : 'إظهار'}</span>
                </button>
              </div>
              <input
                type={showPasswords ? 'text' : 'password'}
                required
                dir="ltr"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="أدخل كلمة المرور التي سجّلت الدخول بها"
                className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm text-left focus:outline-none focus:border-[#0D4A38]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#18201C] mb-1.5">
                كلمة المرور الجديدة (8 أحرف تشمل حروفاً وأرقاماً) *
              </label>
              <input
                type={showPasswords ? 'text' : 'password'}
                required
                minLength={8}
                dir="ltr"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="مثال: StrongPass2026"
                className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm text-left focus:outline-none focus:border-[#0D4A38]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#18201C] mb-1.5">
                تأكيد كلمة المرور الجديدة *
              </label>
              <input
                type={showPasswords ? 'text' : 'password'}
                required
                minLength={8}
                dir="ltr"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="أعد إدخال كلمة المرور الجديدة"
                className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm text-left focus:outline-none focus:border-[#0D4A38]"
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              <button
                type="submit"
                disabled={changingPw}
                className="flex-1 py-3 px-4 bg-[#0D4A38] text-[#FAF7F0] text-sm font-semibold rounded-lg hover:bg-[#083628] disabled:opacity-60 cursor-pointer"
              >
                {changingPw ? 'جاري التحديث...' : 'حفظ كلمة المرور الجديدة والدخول'}
              </button>
              <button
                type="button"
                onClick={() => void logout()}
                className="py-3 px-4 border border-[#E2D9C5] text-xs font-semibold text-[#8F2D2D] rounded-lg hover:bg-[#FAF7F0] cursor-pointer"
              >
                تسجيل الخروج
              </button>
            </div>
          </form>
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
