import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { useAcademy } from '../context/AcademyContext';
import { CourseId } from '../types/academy';
import { RubElHizbIcon } from '../components/GeometricOrnament';

export const TeacherAuthPage: React.FC = () => {
  const {
    firebaseUser,
    auth,
    coursesCatalog,
    myTeacherApp,
    signInWithGoogle,
    registerWithEmail,
    loginWithEmail,
    submitTeacherApplication,
    navigate,
  } = useAcademy();

  const [mode, setMode] = useState<'apply' | 'login'>('apply');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [qualifications, setQualifications] = useState('');
  const [specialties, setSpecialties] = useState<CourseId[]>(['noor-albayan']);
  const [experienceSummary, setExperienceSummary] = useState('');
  const [weeklyHours, setWeeklyHours] = useState('10 - 15 ساعة أسبوعياً');
  const [availabilityWindows, setAvailabilityWindows] = useState<string[]>(['المساء (6:00 - 10:00)']);
  const [recitationNote, setRecitationNote] = useState('');

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');

  const toggleSpecialty = (cid: CourseId) => {
    setSpecialties((prev) =>
      prev.includes(cid) ? prev.filter((item) => item !== cid) : [...prev, cid]
    );
  };

  const toggleWindow = (win: string) => {
    setAvailabilityWindows((prev) =>
      prev.includes(win) ? prev.filter((item) => item !== win) : [...prev, win]
    );
  };

  const handleGoogleTeacher = async () => {
    setError('');
    setLoading(true);
    try {
      const session = await signInWithGoogle('teacher');
      if (session.role === 'admin') navigate('admin-dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تسجيل الدخول عبر Google.');
    } finally {
      setLoading(false);
    }
  };

  const handleEmailRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !email.trim() || phone.trim().length < 6 || password.length < 6) {
      setError('يرجى استكمال الاسم ورقم الهاتف والبريد وكلمة المرور (6 أحرف فأكثر).');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await registerWithEmail(fullName.trim(), email.trim(), password, 'teacher', {
        phone: phone.trim(),
      });
      setInfoMessage('تم إنشاء الحساب وإرسال رابط التفعيل لبريدك الإلكتروني.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('operation-not-allowed')) {
        setError('مزود البريد وكلمة المرور غير مفعّل في Firebase Console. استخدم زر Google أعلاه.');
      } else {
        setError(msg || 'تعذر التسجيل.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const session = await loginWithEmail(loginEmail.trim(), loginPassword);
      if (session.role === 'admin') navigate('admin-dashboard');
      else if (session.role === 'student') navigate('student-dashboard');
      else navigate('teacher-dashboard');
    } catch {
      setError('تعذر الدخول. تأكد من صحة البيانات أو استخدم تسجيل الدخول عبر Google.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoTeacherLogin = async () => {
    const demoEmail = 'teacher@iqraarattil.com';
    const demoPass = 'Teacher@123';
    setMode('login');
    setLoginEmail(demoEmail);
    setLoginPassword(demoPass);
    setError('');
    setInfoMessage('');
    setLoading(true);
    try {
      const session = await loginWithEmail(demoEmail, demoPass);
      if (session.role === 'student') navigate('student-dashboard');
      else navigate('teacher-dashboard');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('operation-not-allowed')) {
        setError(
          'يرجى تفعيل تسجيل الدخول بالبريد وكلمة المرور من Firebase Console (Authentication → Sign-in method) أولاً.'
        );
      } else {
        setError(
          'حساب المعلم التجريبي غير مهيأ بعد في Firebase Authentication. شغّل سكربت الإدارة scripts/seed-demo-accounts.mjs أو راجع ملف DEMO_ACCOUNTS.md.'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !firebaseUser.emailVerified) return;
    if (
      !(fullName.trim() || auth?.name) ||
      phone.trim().length < 6 ||
      !qualifications.trim() ||
      experienceSummary.trim().length < 5 ||
      specialties.length === 0
    ) {
      setError('يرجى استكمال المؤهلات والخبرة ورقم الهاتف واختيار مسار تدريسي واحد على الأقل.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await submitTeacherApplication({
        fullName: fullName.trim() || auth?.name || 'معلم',
        email: firebaseUser.email || '',
        phone: phone.trim(),
        qualifications: qualifications.trim(),
        experienceSummary: experienceSummary.trim(),
        specialties,
        weeklyHours,
        recitationNote: recitationNote.trim(),
        availabilityWindows:
          availabilityWindows.length > 0 ? availabilityWindows : ['المساء (6:00 - 10:00)'],
      });
      navigate('teacher-dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إرسال طلب الانضمام.');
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
              <span>بوابة المعلمين الآمنة</span>
            </div>
            <h1 className="font-display text-4xl font-bold text-[#18201C] leading-tight">
              انضم إلى هيئة التدريس في اقرأ ورتّل
            </h1>
            <p className="text-base leading-7 text-[#4B5851]">
              يخضع كل طلب انضمام لمراجعة الإدارة ومقابلة التقييم قبل اعتماد الحساب. لا يمكن لأي مستخدم تفعيل صلاحيات المعلم أو الإدارة ذاتياً.
            </p>

            <div className="p-5 bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl space-y-3">
              <h2 className="font-sans text-sm font-bold text-[#0D4A38]">آلية الاعتماد</h2>
              <ol className="space-y-2.5 text-sm text-[#4B5851]">
                <li className="flex items-start gap-2">
                  <span className="font-bold text-[#B88E44] tabular-nums">1.</span>
                  <span>توثيق الحساب ثم تعبئة المؤهلات والخبرة والتخصصات وساعات التفرغ.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold text-[#B88E44] tabular-nums">2.</span>
                  <span>مراجعة الطلب من المشرف الأكاديمي وتحديد موعد مقابلة التلاوة.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold text-[#B88E44] tabular-nums">3.</span>
                  <span>اعتماد الحساب وإسناد الطلاب وتفعيل أدوات تسجيل الحضور والتقييم.</span>
                </li>
              </ol>
            </div>
          </div>

          <div className="lg:col-span-7 bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 sm:p-8 space-y-6">
            {firebaseUser && firebaseUser.emailVerified ? (
              myTeacherApp ? (
                <div className="py-6 text-center space-y-4">
                  <CheckCircle2 className="w-10 h-10 text-[#0D4A38] mx-auto" />
                  <h2 className="font-display text-2xl font-bold text-[#18201C]">
                    طلبك مسجل بالفعل
                  </h2>
                  <p className="text-sm text-[#4B5851]">
                    حالة الطلب الحالية: <strong className="text-[#0D4A38]">{myTeacherApp.status}</strong>
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate('teacher-dashboard')}
                    className="px-6 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] cursor-pointer"
                  >
                    الانتقال إلى لوحة المعلم
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmitApplication} className="space-y-4">
                  <div className="p-3.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl text-xs text-[#0D4A38] font-medium">
                    تم توثيق الحساب ({firebaseUser.email}) — أكمل استمارة المعلم لإرسالها للإدارة.
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-[#18201C] mb-1.5">الاسم الكامل</label>
                      <input
                        type="text"
                        required
                        value={fullName || auth?.name || ''}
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

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-[#18201C] mb-1.5">المؤهلات العلمية والقرآنية</label>
                      <input
                        type="text"
                        required
                        maxLength={300}
                        value={qualifications}
                        onChange={(e) => setQualifications(e.target.value)}
                        placeholder="مثال: إجازة في القراءة / شهادة نور البيان"
                        className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[#18201C] mb-1.5">ساعات التفرغ الأسبوعية</label>
                      <select
                        value={weeklyHours}
                        onChange={(e) => setWeeklyHours(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                      >
                        <option value="5 - 10 ساعات أسبوعياً">5 - 10 ساعات أسبوعياً</option>
                        <option value="10 - 15 ساعة أسبوعياً">10 - 15 ساعة أسبوعياً</option>
                        <option value="15 - 25 ساعة أسبوعياً">15 - 25 ساعة أسبوعياً</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <span className="block text-sm font-medium text-[#18201C] mb-2">التخصصات التي تُدرّسها</span>
                    <div className="flex flex-wrap gap-2">
                      {coursesCatalog.map((c) => {
                        const active = specialties.includes(c.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => toggleSpecialty(c.id)}
                            className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg border cursor-pointer ${
                              active
                                ? 'bg-[#0D4A38] text-[#FAF7F0] border-[#0D4A38]'
                                : 'bg-[#FAF7F0] text-[#18201C] border-[#E2D9C5]'
                            }`}
                          >
                            {c.categoryLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <span className="block text-sm font-medium text-[#18201C] mb-2">فترات التفرغ</span>
                    <div className="flex flex-wrap gap-2">
                      {[
                        'الصباح (9:00 - 12:00)',
                        'العصر (3:00 - 6:00)',
                        'المساء (6:00 - 10:00)',
                      ].map((win) => {
                        const active = availabilityWindows.includes(win);
                        return (
                          <button
                            key={win}
                            type="button"
                            onClick={() => toggleWindow(win)}
                            className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                              active
                                ? 'bg-[#B88E44] text-[#FAF7F0] border-[#B88E44]'
                                : 'bg-[#FAF7F0] text-[#4B5851] border-[#E2D9C5]'
                            }`}
                          >
                            {win}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-[#18201C] mb-1.5">الخبرة العملية في التدريس</label>
                    <textarea
                      rows={3}
                      required
                      maxLength={800}
                      value={experienceSummary}
                      onChange={(e) => setExperienceSummary(e.target.value)}
                      placeholder="اذكر خبرتك في تدريس نور البيان أو تحفة الأطفال أو تصحيح التلاوة"
                      className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-[#18201C] mb-1.5">ملاحظات لجلسة التقييم</label>
                    <input
                      type="text"
                      maxLength={500}
                      value={recitationNote}
                      onChange={(e) => setRecitationNote(e.target.value)}
                      placeholder="الموعد الأنسب لك لإجراء جلسة السماع"
                      className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                    />
                  </div>

                  {error && <p className="text-sm text-[#8F2D2D] font-medium">{error}</p>}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full inline-flex items-center justify-center gap-2 py-3 px-6 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] cursor-pointer"
                  >
                    <span>{loading ? 'جاري الإرسال...' : 'إرسال طلب المعلم للمراجعة'}</span>
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                </form>
              )
            ) : (
              <>
                <div className="space-y-3">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleGoogleTeacher}
                    className="w-full py-3 px-5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-semibold rounded-lg hover:bg-[#083628] disabled:opacity-60 cursor-pointer"
                  >
                    {loading ? 'جاري الاتصال...' : 'تسجيل الدخول بحساب Google للتقديم / المتابعة'}
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleDemoTeacherLogin()}
                    className="w-full py-3 px-5 bg-[#2F6FE4] hover:bg-[#235AC2] text-white text-sm font-bold rounded-full disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {loading && mode === 'login' ? 'جاري الدخول التجريبي...' : 'الدخول كمعلم تجريبي'}
                  </button>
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
                      setMode('apply');
                      setError('');
                    }}
                    className={`flex-1 py-2 text-sm font-medium rounded-lg cursor-pointer ${
                      mode === 'apply' ? 'bg-[#FFFDF9] text-[#0D4A38]' : 'text-[#4B5851]'
                    }`}
                  >
                    حساب معلم جديد
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setError('');
                    }}
                    className={`flex-1 py-2 text-sm font-medium rounded-lg cursor-pointer ${
                      mode === 'login' ? 'bg-[#FFFDF9] text-[#0D4A38]' : 'text-[#4B5851]'
                    }`}
                  >
                    دخول المعلمين
                  </button>
                </div>

                {infoMessage && <p className="text-sm text-[#0D4A38] font-medium">{infoMessage}</p>}

                {mode === 'apply' ? (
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
                      إنشاء حساب المعلم بالبريد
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
                      دخول المعلمين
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
