import React from 'react';
import { Clock, Loader2, LogOut, RefreshCw, ShieldAlert, XCircle } from 'lucide-react';
import { useAcademy } from '../context/AcademyContext';
import { resolveRouteGuardDecision } from '../lib/supabase';
import { UserRole } from '../types/academy';

interface ProtectedRouteGateProps {
  requiredRole: UserRole;
  children: React.ReactNode;
}

export const ProtectedRouteGate: React.FC<ProtectedRouteGateProps> = ({
  requiredRole,
  children,
}) => {
  const {
    authLoading,
    accessToken,
    profile,
    profileError,
    signOut,
    focusLoginCard,
    navigate,
    refreshSessionData,
  } = useAcademy();

  const decision = resolveRouteGuardDecision({
    authLoading,
    sessionActive: Boolean(accessToken),
    profileError,
    profile,
    requiredRole,
  });

  if (decision.state === 'loading') {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 px-4 py-16">
        <Loader2 className="w-8 h-8 animate-spin text-[#0D4A38]" />
        <p className="text-sm text-[#4B5851]">جارٍ التحقق من جلسة الدخول والصلاحيات...</p>
      </div>
    );
  }

  if (decision.state === 'profile_error') {
    return (
      <div className="max-w-lg mx-auto px-5 py-20 text-center space-y-5">
        <div className="w-16 h-16 rounded-2xl bg-[#FDF0F0] border border-[#E5B8B8] flex items-center justify-center mx-auto text-[#A33333]">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <h1 className="font-display text-3xl font-bold text-[#7A2020]">
          تعذر تحميل بيانات الحساب
        </h1>
        <p className="text-sm leading-7 text-[#4B5851]">{decision.message}</p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => void refreshSessionData()}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-[#0D4A38] text-[#FAF7F0] text-sm font-semibold hover:bg-[#083628] cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>إعادة المحاولة</span>
          </button>
          <button
            type="button"
            onClick={() => void signOut()}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg border border-[#E2D9C5] bg-[#FFFDF9] text-[#18201C] text-sm font-medium hover:bg-[#F3EDE0] cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </div>
    );
  }

  if (decision.state === 'unauthenticated' || !profile) {
    return (
      <div className="max-w-lg mx-auto px-5 py-20 text-center space-y-5">
        <div className="w-16 h-16 rounded-2xl bg-[#F3EDE0] border border-[#DFC99B] flex items-center justify-center mx-auto text-[#0D4A38]">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <h1 className="font-display text-3xl font-bold text-[#0D4A38]">
          تسجيل الدخول مطلوب
        </h1>
        <p className="text-sm leading-7 text-[#4B5851]">
          يرجى تسجيل الدخول بحسابك المعتمد للوصول إلى هذه الصفحة.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={focusLoginCard}
            className="px-6 py-2.5 rounded-lg bg-[#0D4A38] text-[#FAF7F0] text-sm font-semibold hover:bg-[#083628] cursor-pointer"
          >
            الانتقال إلى تسجيل الدخول
          </button>
          <button
            type="button"
            onClick={() => navigate('register')}
            className="px-6 py-2.5 rounded-lg border border-[#E2D9C5] bg-[#FFFDF9] text-[#18201C] text-sm font-medium hover:bg-[#F3EDE0] cursor-pointer"
          >
            تسجيل طالب جديد
          </button>
        </div>
      </div>
    );
  }

  // Account status enforcement (pending / rejected / suspended)
  if (decision.state === 'pending') {
    return (
      <div className="max-w-xl mx-auto px-5 py-16">
        <div className="bg-[#FFFDF9] border border-[#DFC99B] rounded-2xl p-8 text-center space-y-4 shadow-sm">
          <div className="w-16 h-16 rounded-full bg-[#FBF1DC] border border-[#DFC99B] flex items-center justify-center mx-auto text-[#B88E44]">
            <Clock className="w-8 h-8" />
          </div>
          <h1 className="font-display text-3xl font-bold text-[#0D4A38]">
            حسابك قيد المراجعة
          </h1>
          <p className="text-sm leading-7 text-[#4B5851]">
            {decision.role === 'teacher'
              ? 'حساب المدرس قيد المراجعة حالياً، وسيتم تفعيله بعد اعتماد إدارة الأكاديمية.'
              : 'تم إنشاء حسابك بنجاح. حسابك الآن قيد المراجعة، وسيتم تفعيل حسابك بعد موافقة المدرس.'}
          </p>
          <div className="bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl p-4 text-right text-xs text-[#4B5851] space-y-1">
            <p>
              <strong className="text-[#18201C]">الاسم:</strong> {profile.full_name}
            </p>
            <p>
              <strong className="text-[#18201C]">البريد الإلكتروني:</strong> {profile.email}
            </p>
            <p>
              <strong className="text-[#18201C]">الحالة الحالية:</strong> قيد المراجعة (pending)
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => void refreshSessionData()}
              className="px-5 py-2.5 rounded-lg bg-[#0D4A38] text-[#FAF7F0] text-sm font-semibold hover:bg-[#083628] cursor-pointer"
            >
              التحقق من حالة التفعيل
            </button>
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-[#E2D9C5] bg-white text-[#18201C] text-sm font-medium hover:bg-[#F3EDE0] cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>تسجيل الخروج</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (decision.state === 'rejected' || decision.state === 'suspended') {
    const isRejected = decision.state === 'rejected';
    return (
      <div className="max-w-xl mx-auto px-5 py-16">
        <div className="bg-[#FFFDF9] border border-[#E5B8B8] rounded-2xl p-8 text-center space-y-4 shadow-sm">
          <div className="w-16 h-16 rounded-full bg-[#FDF0F0] border border-[#E5B8B8] flex items-center justify-center mx-auto text-[#A33333]">
            <XCircle className="w-8 h-8" />
          </div>
          <h1 className="font-display text-3xl font-bold text-[#7A2020]">
            {isRejected ? 'لم تتم الموافقة على الحساب' : 'تم إيقاف الحساب مؤقتاً'}
          </h1>
          <p className="text-sm leading-7 text-[#4B5851]">
            {isRejected
              ? 'نعتذر، لم تتم الموافقة على طلب تسجيل هذا الحساب في الوقت الحالي.'
              : 'تم تعليق صلاحية الدخول لهذا الحساب مؤقتاً من قِبَل إدارة الأكاديمية.'}
          </p>
          {profile.rejection_reason && (
            <div className="bg-[#FDF5F5] border border-[#EED0D0] rounded-xl p-4 text-sm text-[#7A2020]">
              <strong>ملاحظة المدرس:</strong> {profile.rejection_reason}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate('contact')}
              className="px-5 py-2.5 rounded-lg bg-[#0D4A38] text-[#FAF7F0] text-sm font-semibold hover:bg-[#083628] cursor-pointer"
            >
              تواصل مع الأكاديمية
            </button>
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-[#E2D9C5] bg-white text-[#18201C] text-sm font-medium hover:bg-[#F3EDE0] cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>تسجيل الخروج</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Enforce strict role separation
  if (decision.state === 'wrong_role') {
    return (
      <div className="max-w-lg mx-auto px-5 py-20 text-center space-y-4">
        <ShieldAlert className="w-12 h-12 text-[#B88E44] mx-auto" />
        <h1 className="font-display text-2xl font-bold text-[#0D4A38]">
          غير مصرح بالوصول لهذه اللوحة
        </h1>
        <p className="text-sm text-[#4B5851]">
          هذا القسم مخصص لحسابات{' '}
          {decision.requiredRole === 'teacher' ? 'المدرسين المعتمدين' : 'الطلاب المعتمدين'} فقط.
        </p>
        <button
          type="button"
          onClick={() => navigate(decision.correctDashboard)}
          className="px-6 py-2.5 rounded-lg bg-[#0D4A38] text-[#FAF7F0] text-sm font-semibold hover:bg-[#083628] cursor-pointer"
        >
          {decision.actualRole === 'teacher'
            ? 'الانتقال إلى لوحة المدرس'
            : 'الانتقال إلى لوحة الطالب'}
        </button>
      </div>
    );
  }

  return <>{children}</>;
};
