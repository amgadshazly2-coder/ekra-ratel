import React, { useEffect, useState } from 'react';
import { CheckCircle2, Lock, X } from 'lucide-react';
import { useAcademy } from '../context/AcademyContext';
import { CourseId } from '../types/academy';
import { getFriendlyErrorMessage } from '../lib/firebase';

export const EnrollmentDrawer: React.FC = () => {
  const {
    enrollmentDrawerCourseId,
    closeEnrollmentDrawer,
    coursesCatalog,
    firebaseUser,
    auth,
    userPrivateInfo,
    signInWithGoogle,
    submitEnrollment,
    navigate,
    focusHomepageLogin,
  } = useAcademy();

  const [courseId, setCourseId] = useState<CourseId>('noor-albayan');
  const [studentName, setStudentName] = useState('');
  const [studentEmail, setStudentEmail] = useState('');
  const [studentPhone, setStudentPhone] = useState('');
  const [ageGroup, setAgeGroup] = useState('طفل / ناشئ (7 - 14 سنة)');
  const [currentLevel, setCurrentLevel] = useState('');
  const [preferredSchedule, setPreferredSchedule] = useState('الفترة المسائية (6:00 - 9:00)');
  const [notes, setNotes] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (enrollmentDrawerCourseId) {
      setCourseId(enrollmentDrawerCourseId);
      setSubmitted(false);
      setError('');
      if (auth?.name) setStudentName((prev) => prev || auth.name);
      if (auth?.email) setStudentEmail((prev) => prev || auth.email);
      if (userPrivateInfo?.phone) setStudentPhone((prev) => prev || userPrivateInfo.phone);
      if (userPrivateInfo?.learningLevel) {
        setCurrentLevel((prev) => prev || userPrivateInfo.learningLevel || '');
      }
    }
  }, [enrollmentDrawerCourseId, auth, userPrivateInfo]);

  if (!enrollmentDrawerCourseId) return null;

  const selectedCourse = coursesCatalog.find((c) => c.id === courseId) ?? coursesCatalog[0];

  const handleGoogleQuickAuth = async () => {
    setError('');
    setSubmitting(true);
    try {
      const session = await signInWithGoogle();
      setStudentName(session.name);
      setStudentEmail(session.email);
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'تعذر تسجيل الدخول عبر Google.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !firebaseUser.emailVerified) {
      setError('يرجى تسجيل الدخول بحساب مفعّل أولاً لتأمين طلبك في قاعدة البيانات.');
      return;
    }
    if (!studentName.trim() || studentPhone.trim().length < 6) {
      setError('يرجى كتابة الاسم الكامل ورقم الهاتف الصحيح.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await submitEnrollment({
        studentName: studentName.trim(),
        studentEmail: (studentEmail || firebaseUser.email || '').trim(),
        studentPhone: studentPhone.trim(),
        ageGroup,
        courseId,
        currentLevel: currentLevel.trim() || 'يُحدَّد خلال الحصة التقييمية الأولى',
        preferredSchedule,
        notes: notes.trim(),
      });
      setSubmitted(true);
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'تعذر إرسال طلب الالتحاق.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#18201C]/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="enrollment-modal-title"
    >
      <div className="w-full max-w-xl bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl shadow-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-[#E2D9C5] sticky top-0 bg-[#FFFDF9]">
          <div>
            <h2 id="enrollment-modal-title" className="font-display text-2xl font-bold text-[#0D4A38]">
              نموذج الالتحاق بالدورة
            </h2>
            <p className="text-xs text-[#4B5851] mt-0.5">
              التسجيل بدون بوابة دفع إلكتروني — تُراجِع الإدارة الطلب وتُحدد الموعد
            </p>
          </div>
          <button
            type="button"
            onClick={closeEnrollmentDrawer}
            aria-label="إغلاق النافذة"
            className="p-2 rounded-lg text-[#4B5851] hover:bg-[#F3EDE0] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6">
          {submitted ? (
            <div className="py-6 text-center space-y-4">
              <CheckCircle2 className="w-12 h-12 text-[#0D4A38] mx-auto" />
              <h3 className="font-display text-2xl font-bold text-[#18201C]">
                تم تسجيل طلب التحاقك في قاعدة البيانات
              </h3>
              <p className="text-sm leading-7 text-[#4B5851] max-w-md mx-auto">
                طلبك في دورة <strong className="text-[#0D4A38]">{selectedCourse.title}</strong> قيد مراجعة الإدارة الآن. يمكنك متابعة الموافقة وإسناد المعلم والحصص المتبقية من لوحة الطالب.
              </p>
              <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    closeEnrollmentDrawer();
                    navigate('student-dashboard');
                  }}
                  className="px-5 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] cursor-pointer"
                >
                  الانتقال إلى لوحة الطالب
                </button>
                <button
                  type="button"
                  onClick={closeEnrollmentDrawer}
                  className="px-5 py-2.5 bg-[#F3EDE0] text-[#18201C] text-sm font-medium rounded-lg hover:bg-[#E2D9C5] cursor-pointer"
                >
                  إغلاق
                </button>
              </div>
            </div>
          ) : !firebaseUser ? (
            <div className="py-6 text-center space-y-4">
              <Lock className="w-10 h-10 text-[#0D4A38] mx-auto" />
              <h3 className="font-display text-2xl font-bold text-[#18201C]">
                سجّل الدخول أولاً لإرسال طلب الالتحاق
              </h3>
              <p className="text-sm text-[#4B5851] leading-7 max-w-md mx-auto">
                يرتبط كل طلب التحاق بحساب الطالب الآمن لضمان خصوصية البيانات ومتابعة الحصص المتبقية.
              </p>
              {error && <p className="text-sm text-[#8F2D2D] font-medium">{error}</p>}
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleGoogleQuickAuth}
                  className="px-5 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] cursor-pointer"
                >
                  {submitting ? 'جاري تسجيل الدخول...' : 'المتابعة بحساب Google'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    closeEnrollmentDrawer();
                    focusHomepageLogin();
                  }}
                  className="px-5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] text-[#18201C] text-sm font-medium rounded-lg hover:bg-[#F3EDE0] cursor-pointer"
                >
                  الدخول بالبريد الإلكتروني
                </button>
              </div>
            </div>
          ) : !firebaseUser.emailVerified ? (
            <div className="py-6 text-center space-y-4">
              <Lock className="w-10 h-10 text-[#B88E44] mx-auto" />
              <h3 className="font-display text-2xl font-bold text-[#18201C]">
                يرجى تفعيل بريدك الإلكتروني أولاً
              </h3>
              <p className="text-sm text-[#4B5851] leading-7 max-w-md mx-auto">
                تم إرسال رابط التفعيل إلى بريدك الإلكتروني. بعد تأكيد البريد يمكنك إرسال طلب الالتحاق بالدورة مباشرة.
              </p>
              <button
                type="button"
                onClick={() => {
                  closeEnrollmentDrawer();
                  navigate('register');
                }}
                className="px-5 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] cursor-pointer"
              >
                الانتقال لصفحة تأكيد البريد
              </button>
            </div>
          ) : auth?.accountStatus === 'suspended' ? (
            <div className="py-6 text-center space-y-4">
              <Lock className="w-10 h-10 text-[#8F2D2D] mx-auto" />
              <h3 className="font-display text-2xl font-bold text-[#8F2D2D]">
                الحساب موقوف حالياً
              </h3>
              <p className="text-sm text-[#4B5851] leading-7 max-w-md mx-auto">
                لا يمكن إرسال طلبات التحاق جديدة أثناء إيقاف الحساب. يرجى التواصل مع إدارة الأكاديمية.
              </p>
            </div>
          ) : auth?.role === 'teacher' ? (
            <div className="py-6 text-center space-y-4">
              <Lock className="w-10 h-10 text-[#B88E44] mx-auto" />
              <h3 className="font-display text-2xl font-bold text-[#18201C]">
                الحساب مسجل بصفة معلم
              </h3>
              <p className="text-sm text-[#4B5851] leading-7 max-w-md mx-auto">
                لا يمكن إرسال طلبات التحاق طلابية من حساب المعلم. يرجى تسجيل الخروج واستخدام حساب طالب.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="p-4 bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs text-[#4B5851]">الدورة المختارة</p>
                  <p className="text-base font-semibold text-[#18201C]">{selectedCourse.title}</p>
                </div>
                <div className="text-left shrink-0">
                  <p className="text-lg font-bold text-[#0D4A38] tabular-nums">{selectedCourse.priceEgp} ج.م</p>
                  <p className="text-xs text-[#4B5851]">{selectedCourse.billingLabel}</p>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#18201C] mb-1.5">اختر الدورة</label>
                <select
                  value={courseId}
                  onChange={(e) => setCourseId(e.target.value as CourseId)}
                  className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm text-[#18201C] focus:outline-none focus:border-[#0D4A38]"
                >
                  {coursesCatalog.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title} — {c.priceEgp} ج.م ({c.billingLabel})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-[#18201C] mb-1.5">اسم الطالب الكامل</label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder="مثال: عبد الله محمد"
                    className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm focus:outline-none focus:border-[#0D4A38]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#18201C] mb-1.5">رقم الهاتف / الواتساب</label>
                  <input
                    type="tel"
                    required
                    maxLength={30}
                    value={studentPhone}
                    onChange={(e) => setStudentPhone(e.target.value)}
                    placeholder="010xxxxxxxx"
                    className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm focus:outline-none focus:border-[#0D4A38]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-[#18201C] mb-1.5">الفئة العمرية</label>
                  <select
                    value={ageGroup}
                    onChange={(e) => setAgeGroup(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm focus:outline-none focus:border-[#0D4A38]"
                  >
                    <option value="طفل (5 - 10 سنوات)">طفل (5 - 10 سنوات)</option>
                    <option value="ناشئ (11 - 17 سنة)">ناشئ (11 - 17 سنة)</option>
                    <option value="بالغ (18 سنة فأكثر)">بالغ (18 سنة فأكثر)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#18201C] mb-1.5">الفترة المفضلة للحصة</label>
                  <select
                    value={preferredSchedule}
                    onChange={(e) => setPreferredSchedule(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm focus:outline-none focus:border-[#0D4A38]"
                  >
                    <option value="الفترة الصباحية (9:00 - 12:00)">الفترة الصباحية (9:00 - 12:00)</option>
                    <option value="فترة العصر (3:00 - 6:00)">فترة العصر (3:00 - 6:00)</option>
                    <option value="الفترة المسائية (6:00 - 10:00)">الفترة المسائية (6:00 - 10:00)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#18201C] mb-1.5">وصف المستوى الحالي</label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={currentLevel}
                  onChange={(e) => setCurrentLevel(e.target.value)}
                  placeholder="مثال: أقرأ من المصحف وأريد ضبط أحكام النون الساكنة والمدود"
                  className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm focus:outline-none focus:border-[#0D4A38]"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-[#18201C] mb-1.5">ملاحظات إضافية</label>
                <input
                  type="text"
                  maxLength={500}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="أي تفاصيل تساعد المعلم في الحصة الأولى"
                  className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm focus:outline-none focus:border-[#0D4A38]"
                />
              </div>

              {error && <p className="text-sm text-[#8F2D2D] font-medium">{error}</p>}

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={closeEnrollmentDrawer}
                  className="px-4 py-2.5 text-sm font-medium text-[#4B5851] hover:text-[#18201C] cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-6 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {submitting ? 'جاري الإرسال...' : 'إرسال طلب الالتحاق'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
