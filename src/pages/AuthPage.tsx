import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, Lock, MailCheck, ShieldCheck } from 'lucide-react';
import { useAcademy } from '../context/AcademyContext';
import { CourseId, UserRole } from '../types/academy';
import { RubElHizbIcon } from '../components/GeometricOrnament';
import { getFriendlyErrorMessage } from '../lib/firebase';

interface AuthPageProps {
  initialView: 'login' | 'register';
}

export const AuthPage: React.FC<AuthPageProps> = ({ initialView }) => {
  const {
    firebaseUser,
    auth,
    coursesCatalog,
    signInWithGoogle,
    registerWithEmail,
    loginWithEmail,
    resetPassword,
    submitEnrollment,
    resendVerificationEmail,
    refreshAuthUser,
    logout,
    navigate,
  } = useAcademy();

  const isRegisterView = initialView === 'register';

  // Unified Login State (Students, Teachers, Administrators)
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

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

  const redirectByRole = (role: UserRole) => {
    if (role === 'admin') navigate('admin-dashboard');
    else if (role === 'teacher') navigate('teacher-dashboard');
    else navigate('student-dashboard');
  };

  const handleGoogleLogin = async () => {
    setError('');
    setInfoMessage('');
    setLoading(true);
    try {
      const session = await signInWithGoogle();
      redirectByRole(session.role);
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'تعذر تسجيل الدخول بحساب Google.'));
    } finally {
      setLoading(false);
    }
  };

  const handleUnifiedLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginEmail.trim() || !loginPassword) {
      setError('يرجى إدخال اسم المستخدم أو البريد الإلكتروني وكلمة المرور.');
      return;
    }
    setError('');
    setInfoMessage('');
    setLoading(true);
    try {
      const session = await loginWithEmail(loginEmail.trim(), loginPassword);
      redirectByRole(session.role);
    } catch (err) {
      setError(
        getFriendlyErrorMessage(
          err,
          'بيانات الدخول غير صحيحة أو الحساب غير مفعّل.'
        )
      );
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!loginEmail.trim() || !loginEmail.includes('@')) {
      setError('أدخل بريدك الإلكتروني في خانة البريد أولاً لاستعادة كلمة المرور.');
      return;
    }
    setError('');
    setInfoMessage('');
    setLoading(true);
    try {
      await resetPassword(loginEmail.trim());
      setInfoMessage('تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني.');
    } catch (err) {
      setError(
        getFriendlyErrorMessage(
          err,
          'تعذر إرسال رسالة استعادة كلمة المرور؛ تحقق من صحة البريد الإلكتروني.'
        )
      );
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

  return (
    <div className="py-12 sm:py-16">
      <div className="max-w-[1080px] mx-auto px-5 sm:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          {/* Informational Column */}
          <div className="lg:col-span-5 space-y-6">
            <div className="flex items-center gap-2 text-sm font-medium text-[#B88E44]">
              <RubElHizbIcon className="w-4 h-4" />
              <span>
                {isRegisterView
                  ? 'تسجيل حساب طالب جديد'
                  : 'بوابة الدخول الموحدة (طلاب · معلمون · إدارة)'}
              </span>
            </div>

            <h1 className="font-display text-4xl font-bold text-[#18201C] leading-tight">
              {isRegisterView
                ? 'أنشئ حساب الطالب وابدأ رحلتك القرآنية'
                : 'تسجيل الدخول إلى منصة اقرأ ورتّل'}
            </h1>

            <p className="text-base leading-7 text-[#4B5851]">
              {isRegisterView
                ? 'التسجيل العام مخصص لحسابات الطلاب فقط. بعد توثيق البريد وإرسال طلب الدورة، تراجع الإدارة الطلب وتعتمد الحساب وتفعل الاشتراك يدوياً.'
                : 'بوابة دخول موحدة وآمنة لجميع أعضاء المنصة (الطلاب والمعلمين والإدارة). يتم تحديد صلاحياتك ولوحتك تلقائياً بعد التحقق من هويتك.'}
            </p>

            <div className="p-5 bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0D4A38]">
                <ShieldCheck className="w-4 h-4 text-[#B88E44]" />
                <span>{isRegisterView ? 'خطوات تسجيل الطالب' : 'أمان وتوجيه تلقائي'}</span>
              </div>
              {isRegisterView ? (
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
              ) : (
                <ul className="space-y-2.5 text-sm text-[#4B5851]">
                  <li>• نموذج دخول واحد لجميع الحسابات المعتمدة (الطلاب، المعلمون، الإدارة).</li>
                  <li>• يتم توجيه كل مستخدم تلقائياً إلى لوحته حسب الصلاحيات الموثقة.</li>
                  <li>• حسابات المعلمين والإدارة تُنشأ وتُعتمد حصرياً عبر إدارة الأكاديمية.</li>
                </ul>
              )}
            </div>
          </div>

          {/* Auth Card Column */}
          <div className="lg:col-span-7 bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 sm:p-8 space-y-6">
            {firebaseUser && !firebaseUser.emailVerified ? (
              <div className="py-6 text-center space-y-4">
                <MailCheck className="w-10 h-10 text-[#B88E44] mx-auto" />
                <h2 className="font-display text-2xl font-bold text-[#18201C]">
                  بانتظار تفعيل البريد الإلكتروني
                </h2>
                <p className="text-sm text-[#4B5851] leading-7">
                  اضغط على رابط التحقق المرسل إلى <strong>{firebaseUser.email}</strong> ثم حدّث الحالة.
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
                      {auth.role === 'admin' ? 'مدير النظام' : 'معلم معتمد'}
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
                      <label className="block text-sm font-medium text-[#18201C] mb-1.5">اسم الطالب</label>
                      <input
                        type="text"
                        value={fullName || auth?.name || ''}
                        onChange={(e) => setFullName(e.target.value)}
                        required
                        className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[#18201C] mb-1.5">رقم الواتساب</label>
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
                      <label className="block text-sm font-medium text-[#18201C] mb-1.5">الدورة</label>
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
                      <label className="block text-sm font-medium text-[#18201C] mb-1.5">الفئة العمرية</label>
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
                    <label className="block text-sm font-medium text-[#18201C] mb-1.5">الأوقات المناسبة</label>
                    <select
                      value={preferredSchedule}
                      onChange={(e) => setPreferredSchedule(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                    >
                      <option value="الفترة الصباحية (9:00 - 12:00)">الفترة الصباحية (9:00 - 12:00)</option>
                      <option value="فترة العصر (3:00 - 6:00)">فترة العصر (3:00 - 6:00)</option>
                      <option value="الفترة المسائية (6:00 - 10:00)">الفترة المسائية (6:00 - 10:00)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-[#18201C] mb-1.5">المستوى الحالي</label>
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
                    <span>{loading ? 'جاري الإرسال...' : 'إرسال طلب الالتحاق لإدارة الأكاديمية'}</span>
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                </form>
              )
            ) : !isRegisterView ? (
              /* UNIFIED LOGIN VIEW FOR ALL USERS (STUDENTS, TEACHERS, ADMINS) */
              <div className="space-y-5">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E2D9C5]">
                  <div className="flex items-center gap-2">
                    <Lock className="w-5 h-5 text-[#0D4A38]" />
                    <h2 className="font-display text-2xl font-bold text-[#18201C]">تسجيل الدخول</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setInfoMessage('');
                      navigate('register');
                    }}
                    className="text-xs font-semibold text-[#0D4A38] hover:underline cursor-pointer"
                  >
                    طالب جديد؟ أنشئ حساباً
                  </button>
                </div>

                <form onSubmit={handleUnifiedLogin} className="space-y-4">
                  <div>
                    <label htmlFor="unified-login-email" className="block text-sm font-medium text-[#18201C] mb-1.5">
                      اسم المستخدم أو البريد الإلكتروني
                    </label>
                    <input
                      id="unified-login-email"
                      type="text"
                      required
                      autoComplete="username"
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      placeholder="username أو name@example.com"
                      className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                    />
                  </div>

                  <div>
                    <label htmlFor="unified-login-password" className="block text-sm font-medium text-[#18201C] mb-1.5">
                      كلمة المرور
                    </label>
                    <input
                      id="unified-login-password"
                      type="password"
                      required
                      autoComplete="current-password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                    />
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void handleForgotPassword()}
                      className="text-xs font-semibold text-[#0D4A38] hover:underline cursor-pointer"
                    >
                      نسيت كلمة المرور؟
                    </button>
                  </div>

                  {infoMessage && <p className="text-sm text-[#0D4A38] font-medium">{infoMessage}</p>}
                  {error && <p className="text-sm text-[#8F2D2D] leading-6">{error}</p>}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 px-5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-semibold rounded-lg hover:bg-[#083628] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {loading ? 'جاري التحقق من الحساب...' : 'تسجيل الدخول'}
                  </button>
                </form>

                <div className="relative flex items-center py-1">
                  <div className="flex-grow border-t border-[#E2D9C5]" />
                  <span className="mx-3 text-xs text-[#4B5851]">أو</span>
                  <div className="flex-grow border-t border-[#E2D9C5]" />
                </div>

                <button
                  type="button"
                  disabled={loading}
                  onClick={handleGoogleLogin}
                  className="w-full py-3 px-5 border border-[#0D4A38] text-[#0D4A38] text-sm font-semibold rounded-lg hover:bg-[#F3EDE0] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  المتابعة بحساب Google
                </button>
              </div>
            ) : (
              /* STUDENT-ONLY PUBLIC REGISTRATION VIEW */
              <div className="space-y-5">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E2D9C5]">
                  <div>
                    <h2 className="font-display text-2xl font-bold text-[#18201C]">تسجيل طالب جديد</h2>
                    <p className="text-xs text-[#4B5851] mt-0.5">
                      يُنشأ الحساب بصفة طالب وبانتظار موافقة إدارة الأكاديمية
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setInfoMessage('');
                      navigate('auth');
                    }}
                    className="text-xs font-semibold text-[#0D4A38] hover:underline cursor-pointer"
                  >
                    لديك حساب؟ تسجيل الدخول
                  </button>
                </div>

                <button
                  type="button"
                  disabled={loading}
                  onClick={handleGoogleLogin}
                  className="w-full py-3 px-5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-semibold rounded-lg hover:bg-[#083628] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {loading ? 'جاري الاتصال...' : 'التسجيل السريع بحساب Google'}
                </button>

                <div className="relative flex items-center py-1">
                  <div className="flex-grow border-t border-[#E2D9C5]" />
                  <span className="mx-3 text-xs text-[#4B5851]">أو إنشاء حساب طالب بالبريد الإلكتروني</span>
                  <div className="flex-grow border-t border-[#E2D9C5]" />
                </div>

                <form onSubmit={handleStudentRegister} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-[#18201C] mb-1.5">الاسم الكامل</label>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[#18201C] mb-1.5">رقم الواتساب</label>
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
                    <label className="block text-sm font-medium text-[#18201C] mb-1.5">البريد الإلكتروني</label>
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
                      <label className="block text-sm font-medium text-[#18201C] mb-1.5">كلمة المرور</label>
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
                      <label className="block text-sm font-medium text-[#18201C] mb-1.5">تأكيد كلمة المرور</label>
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
                      <label className="block text-sm font-medium text-[#18201C] mb-1.5">الفئة العمرية</label>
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
                      <label className="block text-sm font-medium text-[#18201C] mb-1.5">المستوى الحالي (اختياري)</label>
                      <input
                        type="text"
                        value={currentLevel}
                        onChange={(e) => setCurrentLevel(e.target.value)}
                        placeholder="مثال: مبتدئ / أقرأ من المصحف"
                        className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                      />
                    </div>
                  </div>

                  {infoMessage && <p className="text-sm text-[#0D4A38] font-medium">{infoMessage}</p>}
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
