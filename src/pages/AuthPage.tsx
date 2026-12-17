import React, { useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  updateProfile,
} from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  MailCheck,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useAcademy } from '../context/AcademyContext';
import { CourseId, UserRole, VerifiedInvitationInfo } from '../types/academy';
import { RubElHizbIcon } from '../components/GeometricOrnament';
import { auth as firebaseAuth, getFriendlyErrorMessage } from '../lib/firebase';

export const AuthPage: React.FC = () => {
  const {
    firebaseUser,
    auth,
    coursesCatalog,
    pendingInviteToken,
    clearPendingInviteToken,
    verifyInvitationToken,
    acceptInvitation,
    signInWithGoogle,
    registerWithEmail,
    submitEnrollment,
    resendVerificationEmail,
    refreshAuthUser,
    logout,
    focusHomepageLogin,
    navigate,
  } = useAcademy();

  // Invitation Activation State (Method B)
  const [inviteInfo, setInviteInfo] = useState<VerifiedInvitationInfo | null>(null);
  const [inviteChecking, setInviteChecking] = useState(false);
  const [inviteLoadError, setInviteLoadError] = useState('');
  const [inviteFullName, setInviteFullName] = useState('');
  const [invitePhone, setInvitePhone] = useState('');
  const [invitePassword, setInvitePassword] = useState('');
  const [inviteConfirmPassword, setInviteConfirmPassword] = useState('');

  // Public Student-Only Registration State
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [ageGroup, setAgeGroup] = useState('ناشئ (11 - 17 سنة)');
  const [courseId, setCourseId] = useState<CourseId>('noor-albayan');
  const [currentLevel, setCurrentLevel] = useState('');
  const [preferredSchedule, setPreferredSchedule] = useState('الفترة المسائية (6:00 - 10:00)');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');

  const isInviteMode = Boolean(pendingInviteToken);

  const redirectByRole = (role: UserRole) => {
    if (role === 'super_admin' || role === 'admin') navigate('admin-dashboard');
    else if (role === 'teacher') navigate('teacher-dashboard');
    else navigate('student-dashboard');
  };

  useEffect(() => {
    if (!pendingInviteToken) {
      setInviteInfo(null);
      setInviteLoadError('');
      return;
    }

    let active = true;
    setInviteChecking(true);
    setInviteLoadError('');
    setError('');
    setInfoMessage('');

    verifyInvitationToken(pendingInviteToken)
      .then((info) => {
        if (!active) return;
        setInviteInfo(info);
        setInviteFullName((prev) => prev || info.fullName || '');
      })
      .catch((err) => {
        if (!active) return;
        setInviteInfo(null);
        setInviteLoadError(
          err instanceof Error ? err.message : 'رابط الدعوة غير صالح أو منتهي الصلاحية.'
        );
      })
      .finally(() => {
        if (active) setInviteChecking(false);
      });

    return () => {
      active = false;
    };
  }, [pendingInviteToken, verifyInvitationToken]);

  const handleGoogleAction = async () => {
    setError('');
    setInfoMessage('');
    setLoading(true);
    try {
      const session = await signInWithGoogle();
      if (!isInviteMode) {
        redirectByRole(session.role);
      }
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'تعذر تسجيل الدخول بحساب Google.'));
    } finally {
      setLoading(false);
    }
  };

  const handleInviteCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteInfo) return;
    if (inviteFullName.trim().length < 2) {
      setError('يرجى إدخال الاسم الكامل (حرفين على الأقل).');
      return;
    }
    if (
      invitePassword.length < 8 ||
      !/[A-Za-z]/.test(invitePassword) ||
      !/\d/.test(invitePassword)
    ) {
      setError('كلمة المرور يجب أن لا تقل عن 8 أحرف وتشمل حروفاً وأرقاماً.');
      return;
    }
    if (invitePassword !== inviteConfirmPassword) {
      setError('كلمتا المرور غير متطابقتين.');
      return;
    }

    setError('');
    setInfoMessage('');
    setLoading(true);
    try {
      const cred = await createUserWithEmailAndPassword(
        firebaseAuth,
        inviteInfo.email.trim().toLowerCase(),
        invitePassword
      );
      await updateProfile(cred.user, {
        displayName: inviteFullName.trim().slice(0, 100),
      });
      await sendEmailVerification(cred.user);
      await refreshAuthUser();
      setInfoMessage(
        'تم إنشاء الحساب وإرسال رابط التفعيل إلى بريدك الإلكتروني. فعّل الرابط ثم اضغط "تحديث الحالة الآن" لإتمام تفعيل الدعوة.'
      );
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'تعذر إنشاء الحساب المرتبط بالدعوة.'));
    } finally {
      setLoading(false);
    }
  };

  const handleAcceptInvitation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingInviteToken || !inviteInfo) return;
    setError('');
    setInfoMessage('');
    setLoading(true);
    try {
      const res = await acceptInvitation({
        token: pendingInviteToken,
        fullName: inviteFullName.trim() || inviteInfo.fullName,
        phone: invitePhone.trim() || undefined,
      });
      redirectByRole(res.role);
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'تعذر تفعيل الدعوة وتعيين الصلاحيات.'));
    } finally {
      setLoading(false);
    }
  };

  const handleStudentRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !email.trim() || phone.trim().length < 6 || password.length < 6) {
      setError('يرجى إدخال الاسم ورقم الهاتف الصحيح والبريد وكلمة مرور لا تقل عن 6 أحرف.');
      return;
    }
    if (password !== confirmPassword) {
      setError('كلمتا المرور غير متطابقتين.');
      return;
    }
    setError('');
    setInfoMessage('');
    setLoading(true);
    try {
      await registerWithEmail(fullName.trim(), email.trim(), password, {
        phone: phone.trim(),
        ageGroup,
        learningLevel: currentLevel.trim(),
      });
      setInfoMessage(
        'تم إنشاء حساب الطالب وإرسال رابط التفعيل إلى بريدك الإلكتروني. فعّل الرابط ثم اضغط تحديث الآن للمتابعة.'
      );
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'تعذر إنشاء حساب الطالب.'));
    } finally {
      setLoading(false);
    }
  };

  const handleSignedInStudentEnrollment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !firebaseUser.emailVerified) return;
    if (!fullName.trim() && !auth?.name) {
      setError('يرجى كتابة اسم الطالب.');
      return;
    }
    if (phone.trim().length < 6) {
      setError('يرجى إدخال رقم الهاتف.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await submitEnrollment({
        studentName: fullName.trim() || auth?.name || 'طالب',
        studentEmail: firebaseUser.email || '',
        studentPhone: phone.trim(),
        ageGroup,
        courseId,
        currentLevel: currentLevel.trim() || 'يُحدَّد خلال الحصة التقييمية الأولى',
        preferredSchedule,
        notes: 'طلب التحاق من حساب الطالب',
      });
      navigate('student-dashboard');
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'تعذر إرسال الطلب.'));
    } finally {
      setLoading(false);
    }
  };

  const inviteEmailMatches = Boolean(
    inviteInfo &&
      firebaseUser?.email &&
      firebaseUser.email.trim().toLowerCase() === inviteInfo.email.trim().toLowerCase()
  );

  const inviteRoleLabel =
    inviteInfo?.role === 'admin' ? 'مدير بالأكاديمية (Admin)' : 'معلم معتمد (Teacher)';

  return (
    <div className="py-12 sm:py-16">
      <div className="max-w-[1080px] mx-auto px-5 sm:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          {/* Informational Column */}
          <div className="lg:col-span-5 space-y-6">
            <div className="flex items-center gap-2 text-sm font-medium text-[#B88E44]">
              <RubElHizbIcon className="w-4 h-4" />
              <span>
                {isInviteMode
                  ? 'تفعيل دعوة انضمام رسمية'
                  : 'تسجيل حساب طالب جديد'}
              </span>
            </div>

            <h1 className="font-display text-4xl font-bold text-[#18201C] leading-tight">
              {isInviteMode
                ? 'أكمل تفعيل دعوتك في أكاديمية اقرأ ورتّل'
                : 'أنشئ حساب الطالب وابدأ رحلتك القرآنية'}
            </h1>

            <p className="text-base leading-7 text-[#4B5851]">
              {isInviteMode
                ? 'رابط التفعيل المرسل إليك مخصص لاستخدام واحد فقط، ويتم ربط الصلاحيات المعتمدة تلقائياً بعد التحقق من تطابق البريد الإلكتروني المدعو.'
                : 'التسجيل العام مخصص لحسابات الطلاب فقط. بعد توثيق البريد وإرسال طلب الدورة، تراجع الإدارة الطلب وتعتمد الحساب وتفعّل الاشتراك.'}
            </p>

            <div className="p-5 bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0D4A38]">
                <ShieldCheck className="w-4 h-4 text-[#B88E44]" />
                <span>{isInviteMode ? 'ضوابط تفعيل الدعوة' : 'خطوات تسجيل الطالب'}</span>
              </div>
              {isInviteMode ? (
                <ul className="space-y-2.5 text-sm text-[#4B5851]">
                  <li>• يُشترط التسجيل أو المتابعة بنفس البريد الإلكتروني المدعو.</li>
                  <li>• لا يمكن إعادة استخدام رابط الدعوة بعد تفعيله أو انتهاء صلاحيته.</li>
                  <li>• يتم توجيهك تلقائياً إلى لوحتك المخصصة فور إتمام التفعيل.</li>
                </ul>
              ) : (
                <ol className="space-y-2.5 text-sm text-[#4B5851]">
                  <li className="flex items-start gap-2">
                    <span className="font-bold text-[#B88E44] tabular-nums">1.</span>
                    <span>إنشاء حساب طالب وتفعيل البريد الإلكتروني (أو المتابعة عبر Google).</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="font-bold text-[#B88E44] tabular-nums">2.</span>
                    <span>اختيار الدورة وإرسال طلب الالتحاق لإدارة الأكاديمية.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="font-bold text-[#B88E44] tabular-nums">3.</span>
                    <span>انتظار موافقة الإدارة وتأكيد الاشتراك لفتح الحصص والمنهج.</span>
                  </li>
                </ol>
              )}
            </div>
          </div>

          {/* Card Column */}
          <div className="lg:col-span-7 bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 sm:p-8 space-y-6">
            {isInviteMode ? (
              /* INVITATION ACTIVATION FLOW (METHOD B) */
              inviteChecking ? (
                <div className="py-10 text-center space-y-3">
                  <KeyRound className="w-8 h-8 text-[#0D4A38] mx-auto animate-pulse" />
                  <p className="text-sm text-[#4B5851]">جاري التحقق من صلاحية رابط الدعوة...</p>
                </div>
              ) : inviteLoadError || !inviteInfo ? (
                <div className="py-8 text-center space-y-4">
                  <AlertTriangle className="w-10 h-10 text-[#8F2D2D] mx-auto" />
                  <h2 className="font-display text-2xl font-bold text-[#18201C]">
                    رابط الدعوة غير متاح
                  </h2>
                  <p className="text-sm text-[#8F2D2D] leading-7">
                    {inviteLoadError || 'تعذر التحقق من رابط الدعوة.'}
                  </p>
                  <div className="flex flex-wrap justify-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        clearPendingInviteToken();
                        focusHomepageLogin();
                      }}
                      className="px-5 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] cursor-pointer"
                    >
                      العودة لتسجيل الدخول من الصفحة الرئيسية
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  {/* Invitation Summary */}
                  <div className="p-4 bg-[#FAF7F0] border border-[#DFC99B] rounded-xl space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0D4A38]">
                        <UserCheck className="w-4 h-4 text-[#B88E44]" />
                        <span>دعوة موثقة صالحة للاستخدام لمرة واحدة</span>
                      </span>
                      <span className="px-2.5 py-0.5 text-xs font-semibold rounded bg-[#0D4A38] text-[#FAF7F0]">
                        {inviteRoleLabel}
                      </span>
                    </div>
                    <div className="text-xs text-[#4B5851] space-y-1">
                      <p>
                        البريد المدعو:{' '}
                        <strong dir="ltr" className="text-[#18201C]">
                          {inviteInfo.email}
                        </strong>
                      </p>
                      {inviteInfo.expiresAt && (
                        <p>
                          تنتهي الصلاحية:{' '}
                          <span className="tabular-nums text-[#18201C]">
                            {new Date(inviteInfo.expiresAt).toLocaleString('ar-EG')}
                          </span>
                        </p>
                      )}
                    </div>
                  </div>

                  {!firebaseUser ? (
                    <div className="space-y-5">
                      <button
                        type="button"
                        disabled={loading}
                        onClick={handleGoogleAction}
                        className="w-full py-3 px-5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-semibold rounded-lg hover:bg-[#083628] disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        {loading ? 'جاري الاتصال...' : 'المتابعة وتفعيل الدعوة بحساب Google'}
                      </button>

                      <div className="relative flex items-center py-1">
                        <div className="flex-grow border-t border-[#E2D9C5]" />
                        <span className="mx-3 text-xs text-[#4B5851]">
                          أو أنشئ كلمة مرور جديدة للبريد المدعو
                        </span>
                        <div className="flex-grow border-t border-[#E2D9C5]" />
                      </div>

                      <form onSubmit={handleInviteCreateAccount} className="space-y-4">
                        <div>
                          <label className="block text-sm font-medium text-[#18201C] mb-1.5">
                            البريد الإلكتروني المدعو
                          </label>
                          <input
                            type="email"
                            readOnly
                            dir="ltr"
                            value={inviteInfo.email}
                            className="w-full px-3.5 py-2.5 bg-[#F3EDE0] border border-[#E2D9C5] rounded-lg text-sm text-left text-[#4B5851]"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-sm font-medium text-[#18201C] mb-1.5">
                              الاسم الكامل
                            </label>
                            <input
                              type="text"
                              required
                              value={inviteFullName}
                              onChange={(e) => setInviteFullName(e.target.value)}
                              className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-sm font-medium text-[#18201C] mb-1.5">
                              رقم الهاتف (اختياري)
                            </label>
                            <input
                              type="tel"
                              dir="ltr"
                              value={invitePhone}
                              onChange={(e) => setInvitePhone(e.target.value)}
                              placeholder="01xxxxxxxxx"
                              className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm text-left"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-sm font-medium text-[#18201C] mb-1.5">
                              كلمة المرور (8 أحرف تشمل حروفاً وأرقاماً)
                            </label>
                            <input
                              type="password"
                              required
                              minLength={8}
                              dir="ltr"
                              value={invitePassword}
                              onChange={(e) => setInvitePassword(e.target.value)}
                              className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm text-left"
                            />
                          </div>
                          <div>
                            <label className="block text-sm font-medium text-[#18201C] mb-1.5">
                              تأكيد كلمة المرور
                            </label>
                            <input
                              type="password"
                              required
                              minLength={8}
                              dir="ltr"
                              value={inviteConfirmPassword}
                              onChange={(e) => setInviteConfirmPassword(e.target.value)}
                              className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm text-left"
                            />
                          </div>
                        </div>

                        {infoMessage && (
                          <p className="text-sm text-[#0D4A38] font-medium">{infoMessage}</p>
                        )}
                        {error && <p className="text-sm text-[#8F2D2D] leading-6">{error}</p>}

                        <button
                          type="submit"
                          disabled={loading}
                          className="w-full py-3 px-5 border border-[#0D4A38] text-[#0D4A38] text-sm font-semibold rounded-lg hover:bg-[#F3EDE0] disabled:opacity-60 cursor-pointer"
                        >
                          {loading ? 'جاري إنشاء الحساب...' : 'إنشاء الحساب وتوثيق البريد'}
                        </button>
                      </form>

                      <div className="pt-2 border-t border-[#E2D9C5] flex flex-wrap items-center justify-between gap-2 text-xs">
                        <button
                          type="button"
                          onClick={focusHomepageLogin}
                          className="font-semibold text-[#0D4A38] hover:underline cursor-pointer"
                        >
                          لديك حساب بهذا البريد مسبقاً؟ سجّل الدخول من الصفحة الرئيسية
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            clearPendingInviteToken();
                            navigate('home');
                          }}
                          className="text-[#4B5851] hover:text-[#18201C] cursor-pointer"
                        >
                          إلغاء
                        </button>
                      </div>
                    </div>
                  ) : !inviteEmailMatches ? (
                    <div className="py-6 text-center space-y-4">
                      <AlertTriangle className="w-10 h-10 text-[#B88E44] mx-auto" />
                      <h2 className="font-display text-2xl font-bold text-[#18201C]">
                        تطابق البريد الإلكتروني مطلوب
                      </h2>
                      <p className="text-sm text-[#4B5851] leading-7">
                        أنت مسجل حالياً بالبريد <strong dir="ltr">{firebaseUser.email}</strong>، بينما
                        الدعوة صادرة للبريد <strong dir="ltr">{inviteInfo.email}</strong>.
                      </p>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={async () => {
                          setError('');
                          await logout();
                        }}
                        className="px-5 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] cursor-pointer"
                      >
                        تسجيل الخروج والدخول بالبريد المدعو
                      </button>
                    </div>
                  ) : !firebaseUser.emailVerified ? (
                    <div className="py-6 text-center space-y-4">
                      <MailCheck className="w-10 h-10 text-[#B88E44] mx-auto" />
                      <h2 className="font-display text-2xl font-bold text-[#18201C]">
                        بانتظار توثيق البريد الإلكتروني
                      </h2>
                      <p className="text-sm text-[#4B5851] leading-7">
                        افتح رابط التفعيل المرسل إلى <strong dir="ltr">{firebaseUser.email}</strong> ثم
                        اضغط تحديث الحالة لإكمال تفعيل الدعوة.
                      </p>
                      {infoMessage && (
                        <p className="text-xs text-[#0D4A38] font-medium">{infoMessage}</p>
                      )}
                      {error && <p className="text-xs text-[#8F2D2D] font-medium">{error}</p>}
                      <div className="flex flex-wrap justify-center gap-3">
                        <button
                          type="button"
                          disabled={loading}
                          onClick={async () => {
                            setError('');
                            setLoading(true);
                            try {
                              await refreshAuthUser();
                            } catch (err) {
                              setError(
                                getFriendlyErrorMessage(err, 'تعذر تحديث حالة الحساب.')
                              );
                            } finally {
                              setLoading(false);
                            }
                          }}
                          className="px-5 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] cursor-pointer"
                        >
                          تحديث الحالة الآن
                        </button>
                        <button
                          type="button"
                          disabled={loading}
                          onClick={async () => {
                            setError('');
                            setLoading(true);
                            try {
                              await resendVerificationEmail();
                              setInfoMessage('أُعيد إرسال رابط التفعيل إلى بريدك الإلكتروني.');
                            } catch (err) {
                              setError(getFriendlyErrorMessage(err, 'تعذر إعادة إرسال الرابط.'));
                            } finally {
                              setLoading(false);
                            }
                          }}
                          className="px-4 py-2.5 border border-[#E2D9C5] text-sm rounded-lg hover:bg-[#F3EDE0] cursor-pointer"
                        >
                          إعادة إرسال الرابط
                        </button>
                      </div>
                    </div>
                  ) : (
                    <form onSubmit={handleAcceptInvitation} className="space-y-4">
                      <div className="p-3.5 bg-[#EEF5F1] border border-[#0D4A38]/30 rounded-xl flex items-center gap-2 text-xs text-[#0D4A38] font-semibold">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>
                          تم التحقق من البريد <span dir="ltr">{firebaseUser.email}</span> — جاهز
                          لتفعيل الصلاحيات.
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-sm font-medium text-[#18201C] mb-1.5">
                            الاسم المعتمد
                          </label>
                          <input
                            type="text"
                            required
                            value={inviteFullName}
                            onChange={(e) => setInviteFullName(e.target.value)}
                            className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-[#18201C] mb-1.5">
                            رقم الهاتف (اختياري)
                          </label>
                          <input
                            type="tel"
                            dir="ltr"
                            value={invitePhone}
                            onChange={(e) => setInvitePhone(e.target.value)}
                            placeholder="01xxxxxxxxx"
                            className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm text-left"
                          />
                        </div>
                      </div>

                      {error && <p className="text-sm text-[#8F2D2D] leading-6">{error}</p>}

                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="submit"
                          disabled={loading}
                          className="flex-1 py-3 px-6 bg-[#0D4A38] text-[#FAF7F0] text-sm font-semibold rounded-lg hover:bg-[#083628] disabled:opacity-60 cursor-pointer"
                        >
                          {loading
                            ? 'جاري تفعيل الصلاحيات...'
                            : 'تفعيل الحساب وتعيين الصلاحيات'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            clearPendingInviteToken();
                            navigate('home');
                          }}
                          className="px-4 py-3 border border-[#E2D9C5] text-xs font-medium text-[#4B5851] rounded-lg hover:bg-[#F3EDE0] cursor-pointer"
                        >
                          إلغاء والعودة للصفحة الرئيسية
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )
            ) : firebaseUser && !firebaseUser.emailVerified ? (
              <div className="py-6 text-center space-y-4">
                <MailCheck className="w-10 h-10 text-[#B88E44] mx-auto" />
                <h2 className="font-display text-2xl font-bold text-[#18201C]">
                  بانتظار تفعيل البريد الإلكتروني
                </h2>
                <p className="text-sm text-[#4B5851] leading-7">
                  اضغط على رابط التحقق المرسل إلى <strong>{firebaseUser.email}</strong> ثم حدّث
                  الحالة.
                </p>
                {infoMessage && <p className="text-xs text-[#0D4A38] font-medium">{infoMessage}</p>}
                {error && <p className="text-xs text-[#8F2D2D] font-medium">{error}</p>}
                <div className="flex flex-wrap justify-center gap-3">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={async () => {
                      setError('');
                      setLoading(true);
                      try {
                        await refreshAuthUser();
                      } catch (err) {
                        setError(getFriendlyErrorMessage(err, 'تعذر تحديث حالة الحساب.'));
                      } finally {
                        setLoading(false);
                      }
                    }}
                    className="px-5 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] cursor-pointer"
                  >
                    تحديث الحالة الآن
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={async () => {
                      setError('');
                      setLoading(true);
                      try {
                        await resendVerificationEmail();
                        setInfoMessage('أُعيد إرسال رابط التفعيل إلى بريدك الإلكتروني.');
                      } catch (err) {
                        setError(getFriendlyErrorMessage(err, 'تعذر إعادة إرسال الرابط.'));
                      } finally {
                        setLoading(false);
                      }
                    }}
                    className="px-4 py-2.5 border border-[#E2D9C5] text-sm rounded-lg hover:bg-[#F3EDE0] cursor-pointer"
                  >
                    إعادة إرسال الرابط
                  </button>
                </div>
              </div>
            ) : firebaseUser && firebaseUser.emailVerified ? (
              auth && auth.role !== 'student' ? (
                <div className="py-8 text-center space-y-4">
                  <CheckCircle2 className="w-11 h-11 text-[#0D4A38] mx-auto" />
                  <h2 className="font-display text-2xl font-bold text-[#18201C]">
                    أهلاً بك، {auth.name}
                  </h2>
                  <p className="text-sm text-[#4B5851]">
                    تم التحقق من هويتك كـ{' '}
                    <strong className="text-[#0D4A38]">
                      {auth.role === 'super_admin'
                        ? 'مدير عام النظام'
                        : auth.role === 'admin'
                        ? 'مدير الأكاديمية'
                        : 'معلم معتمد'}
                    </strong>
                    .
                  </p>
                  <div className="flex flex-wrap justify-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => redirectByRole(auth.role)}
                      className="px-6 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] cursor-pointer"
                    >
                      الانتقال إلى لوحتي الآن
                    </button>
                    <button
                      type="button"
                      onClick={() => void logout()}
                      className="px-4 py-2.5 border border-[#E2D9C5] text-sm text-[#8F2D2D] rounded-lg hover:bg-[#F3EDE0] cursor-pointer"
                    >
                      تسجيل الخروج
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSignedInStudentEnrollment} className="space-y-4">
                  <div className="p-4 bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-sm text-[#0D4A38] font-semibold">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>مسجل الدخول: {auth?.name}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('student-dashboard')}
                      className="text-xs font-semibold text-[#0D4A38] underline cursor-pointer"
                    >
                      فتح لوحة الطالب مباشرة
                    </button>
                  </div>

                  <h2 className="font-display text-2xl font-bold text-[#18201C]">
                    تقديم طلب التحاق جديد
                  </h2>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-[#18201C] mb-1.5">
                        اسم الطالب
                      </label>
                      <input
                        type="text"
                        value={fullName || auth?.name || ''}
                        onChange={(e) => setFullName(e.target.value)}
                        required
                        className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[#18201C] mb-1.5">
                        رقم الواتساب
                      </label>
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="01xxxxxxxxx"
                        className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-[#18201C] mb-1.5">
                        الدورة
                      </label>
                      <select
                        value={courseId}
                        onChange={(e) => setCourseId(e.target.value as CourseId)}
                        className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                      >
                        {coursesCatalog.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.title} ({c.priceEgp} ج.م {c.billingLabel})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[#18201C] mb-1.5">
                        الفئة العمرية
                      </label>
                      <select
                        value={ageGroup}
                        onChange={(e) => setAgeGroup(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                      >
                        <option value="طفل (5 - 10 سنوات)">طفل (5 - 10 سنوات)</option>
                        <option value="ناشئ (11 - 17 سنة)">ناشئ (11 - 17 سنة)</option>
                        <option value="بالغ (18 سنة فأكثر)">بالغ (18 سنة فأكثر)</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-[#18201C] mb-1.5">
                      الأوقات المناسبة
                    </label>
                    <select
                      value={preferredSchedule}
                      onChange={(e) => setPreferredSchedule(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                    >
                      <option value="الفترة الصباحية (9:00 - 12:00)">
                        الفترة الصباحية (9:00 - 12:00)
                      </option>
                      <option value="فترة العصر (3:00 - 6:00)">فترة العصر (3:00 - 6:00)</option>
                      <option value="الفترة المسائية (6:00 - 10:00)">
                        الفترة المسائية (6:00 - 10:00)
                      </option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-[#18201C] mb-1.5">
                      المستوى الحالي
                    </label>
                    <textarea
                      rows={2}
                      value={currentLevel}
                      onChange={(e) => setCurrentLevel(e.target.value)}
                      placeholder="صف مستواك في القراءة أو الحفظ"
                      className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                    />
                  </div>

                  {error && <p className="text-sm text-[#8F2D2D] font-medium">{error}</p>}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full inline-flex items-center justify-center gap-2 py-3 px-6 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] cursor-pointer"
                  >
                    <span>
                      {loading ? 'جاري الإرسال...' : 'إرسال طلب الالتحاق لإدارة الأكاديمية'}
                    </span>
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                </form>
              )
            ) : (
              /* STUDENT-ONLY PUBLIC REGISTRATION VIEW */
              <div className="space-y-5">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E2D9C5]">
                  <div>
                    <h2 className="font-display text-2xl font-bold text-[#18201C]">
                      تسجيل طالب جديد
                    </h2>
                    <p className="text-xs text-[#4B5851] mt-0.5">
                      يُنشأ الحساب بصفة طالب وبانتظار موافقة إدارة الأكاديمية
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setInfoMessage('');
                      focusHomepageLogin();
                    }}
                    className="text-xs font-semibold text-[#0D4A38] hover:underline cursor-pointer"
                  >
                    لديك حساب؟ تسجيل الدخول من الصفحة الرئيسية
                  </button>
                </div>

                <button
                  type="button"
                  disabled={loading}
                  onClick={handleGoogleAction}
                  className="w-full py-3 px-5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-semibold rounded-lg hover:bg-[#083628] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {loading ? 'جاري الاتصال...' : 'التسجيل السريع بحساب Google'}
                </button>

                <div className="relative flex items-center py-1">
                  <div className="flex-grow border-t border-[#E2D9C5]" />
                  <span className="mx-3 text-xs text-[#4B5851]">
                    أو إنشاء حساب طالب بالبريد الإلكتروني
                  </span>
                  <div className="flex-grow border-t border-[#E2D9C5]" />
                </div>

                <form onSubmit={handleStudentRegister} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-[#18201C] mb-1.5">
                        الاسم الكامل
                      </label>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[#18201C] mb-1.5">
                        رقم الواتساب
                      </label>
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="01xxxxxxxxx"
                        className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-[#18201C] mb-1.5">
                      البريد الإلكتروني
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-[#18201C] mb-1.5">
                        كلمة المرور
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[#18201C] mb-1.5">
                        تأكيد كلمة المرور
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-[#18201C] mb-1.5">
                        الفئة العمرية
                      </label>
                      <select
                        value={ageGroup}
                        onChange={(e) => setAgeGroup(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                      >
                        <option value="طفل (5 - 10 سنوات)">طفل (5 - 10 سنوات)</option>
                        <option value="ناشئ (11 - 17 سنة)">ناشئ (11 - 17 سنة)</option>
                        <option value="بالغ (18 سنة فأكثر)">بالغ (18 سنة فأكثر)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[#18201C] mb-1.5">
                        المستوى الحالي (اختياري)
                      </label>
                      <input
                        type="text"
                        value={currentLevel}
                        onChange={(e) => setCurrentLevel(e.target.value)}
                        placeholder="مثال: مبتدئ / أقرأ من المصحف"
                        className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                      />
                    </div>
                  </div>

                  {infoMessage && (
                    <p className="text-sm text-[#0D4A38] font-medium">{infoMessage}</p>
                  )}
                  {error && <p className="text-sm text-[#8F2D2D] leading-6">{error}</p>}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 px-5 border border-[#0D4A38] text-[#0D4A38] text-sm font-semibold rounded-lg hover:bg-[#F3EDE0] disabled:opacity-60 cursor-pointer"
                  >
                    {loading ? 'جاري إنشاء الحساب...' : 'إنشاء حساب طالب جديد'}
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
