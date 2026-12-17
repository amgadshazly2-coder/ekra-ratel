import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, MailCheck } from 'lucide-react';
import { useAcademy } from '../context/AcademyContext';
import { CourseId } from '../types/academy';
import { RubElHizbIcon } from '../components/GeometricOrnament';

export const StudentAuthPage: React.FC = () => {
  const {
    firebaseUser,
    auth,
    coursesCatalog,
    signInWithGoogle,
    registerWithEmail,
    loginWithEmail,
    submitEnrollment,
    resendVerificationEmail,
    refreshAuthUser,
    navigate,
  } = useAcademy();

  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [ageGroup, setAgeGroup] = useState('ناشئ (11 - 17 سنة)');
  const [courseId, setCourseId] = useState<CourseId>('noor-albayan');
  const [currentLevel, setCurrentLevel] = useState('');
  const [preferredSchedule, setPreferredSchedule] = useState('الفترة المسائية (6:00 - 10:00)');
  const [password, setPassword] = useState('');

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');

  const handleGoogleLogin = async () => {
    setError('');
    setLoading(true);
    try {
      const session = await signInWithGoogle('student');
      if (session.role === 'admin') navigate('admin-dashboard');
      else if (session.role === 'teacher') navigate('teacher-dashboard');
      else navigate('student-dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تسجيل الدخول بحساب Google.');
    } finally {
      setLoading(false);
    }
  };

  const handleEmailRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !email.trim() || phone.trim().length < 6 || password.length < 6) {
      setError('يرجى إدخال الاسم ورقم الهاتف الصحيح والبريد وكلمة مرور لا تقل عن 6 أحرف.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await registerWithEmail(fullName.trim(), email.trim(), password, 'student', {
        phone: phone.trim(),
        ageGroup,
        learningLevel: currentLevel.trim(),
      });
      setInfoMessage(
        'تم إنشاء الحساب وإرسال رابط التفعيل لبريدك الإلكتروني. فعّل الرابط ثم اضغط تحديث للانتقال للوحة الطالب.'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('operation-not-allowed')) {
        setError(
          'تسجيل البريد وكلمة المرور غير مفعّل بعد في Firebase Console (Authentication → Sign-in method → Email/Password). يمكنك استخدام الدخول الفوري بحساب Google أعلاه.'
        );
      } else {
        setError(msg || 'تعذر إنشاء الحساب.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginEmail.trim() || !loginPassword) {
      setError('يرجى إدخال البريد الإلكتروني وكلمة المرور.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const session = await loginWithEmail(loginEmail.trim(), loginPassword);
      if (session.role === 'admin') navigate('admin-dashboard');
      else if (session.role === 'teacher') navigate('teacher-dashboard');
      else navigate('student-dashboard');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('operation-not-allowed')) {
        setError('مزود البريد وكلمة المرور غير مفعّل في Firebase Console. استخدم زر Google أعلاه.');
      } else {
        setError('بيانات الدخول غير صحيحة أو الحساب غير موجود في Firebase Auth.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDemoStudentLogin = async () => {
    const demoEmail = 'student@iqraarattil.com';
    const demoPass = 'Student@123';
    setMode('login');
    setLoginEmail(demoEmail);
    setLoginPassword(demoPass);
    setError('');
    setInfoMessage('');
    setLoading(true);
    try {
      const session = await loginWithEmail(demoEmail, demoPass);
      if (session.role === 'teacher') navigate('teacher-dashboard');
      else navigate('student-dashboard');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('operation-not-allowed')) {
        setError(
          'يرجى تفعيل تسجيل الدخول بالبريد وكلمة المرور من Firebase Console (Authentication → Sign-in method) أولاً.'
        );
      } else {
        setError(
          'الحساب التجريبي غير مهيأ بعد في Firebase Authentication. شغّل سكربت الإدارة scripts/seed-demo-accounts.mjs أو راجع ملف DEMO_ACCOUNTS.md.'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSignedInEnrollment = async (e: React.FormEvent) => {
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
        notes: 'طلب التحاق من بوابة الطالب',
      });
      navigate('student-dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إرسال الطلب.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="py-12 sm:py-16">
      <div className="max-w-[1080px] mx-auto px-5 sm:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-5 space-y-6">
            <div className="flex items-center gap-2 text-sm font-medium text-[#B88E44]">
              <RubElHizbIcon className="w-4 h-4" />
              <span>بوابة الطالب الآمنة (Firebase Auth)</span>
            </div>
            <h1 className="font-display text-4xl font-bold text-[#18201C] leading-tight">
              ابدأ رحلتك في تعلم القرآن الكريم
            </h1>
            <p className="text-base leading-7 text-[#4B5851]">
              سجّل دخولك لحفظ بياناتك ومستواك التعليمي وإرسال طلب الالتحاق لإدارة الأكاديمية، ومتابعة الحصص المتبقية والواجبات من لوحتك.
            </p>

            <div className="p-5 bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl space-y-3">
              <h2 className="font-sans text-sm font-bold text-[#0D4A38]">خطوات الانطلاق</h2>
              <ol className="space-y-2.5 text-sm text-[#4B5851]">
                <li className="flex items-start gap-2">
                  <span className="font-bold text-[#B88E44] tabular-nums">1.</span>
                  <span>تسجيل الدخول بحساب Google المفعّل أو البريد الإلكتروني.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold text-[#B88E44] tabular-nums">2.</span>
                  <span>تحديد الدورة والمستوى والأوقات المفضلة وإرسال الطلب.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold text-[#B88E44] tabular-nums">3.</span>
                  <span>انتظار موافقة الإدارة وإسناد المعلم وجدولة الحصص.</span>
                </li>
              </ol>
            </div>
          </div>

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
                <div className="flex flex-wrap justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => void refreshAuthUser()}
                    className="px-5 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] cursor-pointer"
                  >
                    تحديث الحالة الآن
                  </button>
                  <button
                    type="button"
                    onClick={() => void resendVerificationEmail()}
                    className="px-4 py-2.5 border border-[#E2D9C5] text-sm rounded-lg hover:bg-[#F3EDE0] cursor-pointer"
                  >
                    إعادة إرسال الرابط
                  </button>
                </div>
              </div>
            ) : firebaseUser && firebaseUser.emailVerified ? (
              <form onSubmit={handleSignedInEnrollment} className="space-y-4">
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
            ) : (
              <>
                <div className="space-y-3">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleGoogleLogin}
                    className="w-full py-3 px-5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-semibold rounded-lg hover:bg-[#083628] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {loading ? 'جاري الاتصال...' : 'المتابعة الفورية بحساب Google (موصى به)'}
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleDemoStudentLogin()}
                    className="w-full py-3 px-5 bg-[#0F6E4B] hover:bg-[#0B593C] text-white text-sm font-bold rounded-full disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {loading && mode === 'login' ? 'جاري الدخول التجريبي...' : 'الدخول كطالب تجريبي'}
                  </button>
                  <p className="text-xs text-[#4B5851] text-center">
                    الدخول عبر Google يفعّل البريد تلقائياً، أو جرّب المنصة مباشرة عبر حساب الطالب التجريبي المعزول.
                  </p>
                </div>

                <div className="relative flex items-center py-1">
                  <div className="flex-grow border-t border-[#E2D9C5]" />
                  <span className="mx-3 text-xs text-[#4B5851]">أو عبر البريد الإلكتروني</span>
                  <div className="flex-grow border-t border-[#E2D9C5]" />
                </div>

                <div className="flex items-center gap-1 p-1 bg-[#F3EDE0] border border-[#E2D9C5] rounded-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setError('');
                    }}
                    className={`flex-1 py-2 text-sm font-medium rounded-lg cursor-pointer ${
                      mode === 'register' ? 'bg-[#FFFDF9] text-[#0D4A38] shadow-sm' : 'text-[#4B5851]'
                    }`}
                  >
                    إنشاء حساب جديد
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setError('');
                    }}
                    className={`flex-1 py-2 text-sm font-medium rounded-lg cursor-pointer ${
                      mode === 'login' ? 'bg-[#FFFDF9] text-[#0D4A38] shadow-sm' : 'text-[#4B5851]'
                    }`}
                  >
                    تسجيل الدخول
                  </button>
                </div>

                {mode === 'register' ? (
                  <form onSubmit={handleEmailRegister} className="space-y-4">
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
                          className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                    </div>

                    {error && <p className="text-sm text-[#8F2D2D] leading-6">{error}</p>}

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full py-2.5 px-5 border border-[#0D4A38] text-[#0D4A38] text-sm font-semibold rounded-lg hover:bg-[#F3EDE0] cursor-pointer"
                    >
                      إنشاء حساب بالبريد الإلكتروني
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleEmailLogin} className="space-y-4">
                    <div>
                      <label className="block text-sm font-medium text-[#18201C] mb-1.5">البريد الإلكتروني</label>
                      <input
                        type="email"
                        required
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[#18201C] mb-1.5">كلمة المرور</label>
                      <input
                        type="password"
                        required
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                      />
                    </div>

                    {error && <p className="text-sm text-[#8F2D2D] leading-6">{error}</p>}

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full py-2.5 px-5 border border-[#0D4A38] text-[#0D4A38] text-sm font-semibold rounded-lg hover:bg-[#F3EDE0] cursor-pointer"
                    >
                      دخول بالبريد الإلكتروني
                    </button>
                  </form>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
