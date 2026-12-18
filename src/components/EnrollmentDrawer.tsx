import React, { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, MessageCircle, X } from 'lucide-react';
import { useAcademy } from '../context/AcademyContext';
import { CourseId } from '../types/academy';

export const EnrollmentDrawer: React.FC = () => {
  const {
    enrollmentDrawerOpen,
    enrollmentDrawerCourseId,
    closeEnrollmentDrawer,
    coursesCatalog,
    profile,
    isApprovedStudent,
    isPendingStudent,
    submitEnrollmentRequest,
    navigate,
    focusLoginCard,
  } = useAcademy();

  const [courseId, setCourseId] = useState<CourseId>('noor-albayan');
  const [preferredSchedule, setPreferredSchedule] = useState('الفترة المسائية (6:00 - 10:00)');
  const [preferredDays, setPreferredDays] = useState<string[]>(['السبت', 'الثلاثاء']);
  const [currentLevel, setCurrentLevel] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (enrollmentDrawerOpen) {
      setCourseId(enrollmentDrawerCourseId);
      setSubmitted(false);
      setError('');
    }
  }, [enrollmentDrawerOpen, enrollmentDrawerCourseId]);

  if (!enrollmentDrawerOpen) return null;

  const selectedCourse = coursesCatalog.find((c) => c.id === courseId) ?? coursesCatalog[0];

  const toggleDay = (day: string) => {
    setPreferredDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    const res = await submitEnrollmentRequest({
      courseId,
      preferredTime: preferredSchedule,
      preferredDays,
      levelNote: currentLevel.trim(),
    });
    setSubmitting(false);

    if (!res.ok) {
      setError(res.error || 'تعذر إرسال طلب الالتحاق.');
      return;
    }
    setSubmitted(true);
  };

  const whatsappText = encodeURIComponent(
    `السلام عليكم، أرغب في الاستفسار عن الالتحاق بدورة ${selectedCourse.title} في أكاديمية اقرأ ورتّل.`
  );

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
              طلب الالتحاق بالدورة
            </h2>
            <p className="text-xs text-[#4B5851] mt-0.5">
              يُحفظ الطلب في قاعدة البيانات وتراجعه إدارة الأكاديمية لتأكيد الموعد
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
          {!profile ? (
            <div className="py-4 text-center space-y-4">
              <p className="text-sm leading-7 text-[#4B5851]">
                لتقديم طلب التحاق رسمي بدورة{' '}
                <strong className="text-[#0D4A38]">{selectedCourse.title}</strong> وحفظه في حسابك، يرجى تسجيل الدخول أو إنشاء حساب طالب جديد.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    closeEnrollmentDrawer();
                    navigate('register');
                  }}
                  className="px-5 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-semibold rounded-lg hover:bg-[#083628] cursor-pointer"
                >
                  إنشاء حساب طالب جديد
                </button>
                <button
                  type="button"
                  onClick={() => {
                    closeEnrollmentDrawer();
                    focusLoginCard();
                  }}
                  className="px-5 py-2.5 bg-[#F3EDE0] text-[#18201C] text-sm font-medium rounded-lg hover:bg-[#E2D9C5] cursor-pointer"
                >
                  تسجيل الدخول
                </button>
              </div>
              <a
                href={`https://wa.me/201272118488?text=${whatsappText}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 text-xs font-semibold text-[#0D4A38] hover:underline pt-2"
              >
                <MessageCircle className="w-4 h-4" />
                <span>أو استفسر مباشرة عبر واتساب</span>
              </a>
            </div>
          ) : isPendingStudent ? (
            <div className="py-6 text-center space-y-4">
              <p className="text-sm leading-7 text-[#4B5851]">
                تم إنشاء حسابك بنجاح. حسابك الآن قيد المراجعة، وسيتم تفعيل حسابك بعد موافقة المدرس، وبعدها يمكنك تقديم طلبات الالتحاق بالدورات مباشرة.
              </p>
              <button
                type="button"
                onClick={closeEnrollmentDrawer}
                className="px-5 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg cursor-pointer"
              >
                حسناً
              </button>
            </div>
          ) : !isApprovedStudent ? (
            <div className="py-6 text-center space-y-4">
              <p className="text-sm leading-7 text-[#4B5851]">
                تقديم طلبات الالتحاق بالدورات متاح لحسابات الطلاب المعتمدة فقط.
              </p>
              <button
                type="button"
                onClick={closeEnrollmentDrawer}
                className="px-5 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          ) : submitted ? (
            <div className="py-6 text-center space-y-4">
              <CheckCircle2 className="w-12 h-12 text-[#0D4A38] mx-auto" />
              <h3 className="font-display text-2xl font-bold text-[#18201C]">
                تم استلام طلب الالتحاق بنجاح
              </h3>
              <p className="text-sm leading-7 text-[#4B5851] max-w-md mx-auto">
                تم تسجيل طلبك لدورة <strong className="text-[#0D4A38]">{selectedCourse.title}</strong> وإرساله إلى المدرس للمراجعة وتحديد موعد الحصة الأولى.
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
                  متابعة الطلب في لوحة الطالب
                </button>
                <a
                  href={`https://wa.me/201272118488?text=${whatsappText}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#F3EDE0] text-[#0D4A38] text-sm font-medium rounded-lg hover:bg-[#E2D9C5]"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>التنسيق عبر واتساب</span>
                </a>
              </div>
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
                  className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm text-[#18201C]"
                >
                  {coursesCatalog.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title} — {c.priceEgp} ج.م ({c.billingLabel})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#18201C] mb-1.5">الفترة المفضلة للحصة</label>
                <select
                  value={preferredSchedule}
                  onChange={(e) => setPreferredSchedule(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm text-[#18201C]"
                >
                  <option value="الفترة الصباحية (9:00 - 12:00)">الفترة الصباحية (9:00 - 12:00)</option>
                  <option value="فترة العصر (3:00 - 6:00)">فترة العصر (3:00 - 6:00)</option>
                  <option value="الفترة المسائية (6:00 - 10:00)">الفترة المسائية (6:00 - 10:00)</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#18201C] mb-1.5">الأيام المناسبة</label>
                <div className="flex flex-wrap gap-2">
                  {['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'].map((day) => {
                    const active = preferredDays.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() => toggleDay(day)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                          active
                            ? 'bg-[#0D4A38] text-[#FAF7F0] border-[#0D4A38]'
                            : 'bg-white text-[#4B5851] border-[#E2D9C5]'
                        }`}
                      >
                        {day}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#18201C] mb-1.5">وصف المستوى الحالي</label>
                <textarea
                  rows={3}
                  maxLength={500}
                  value={currentLevel}
                  onChange={(e) => setCurrentLevel(e.target.value)}
                  placeholder="مثال: أقرأ من المصحف وأريد ضبط أحكام النون الساكنة والمدود"
                  className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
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
                  className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#0D4A38] disabled:opacity-60 text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] transition-colors cursor-pointer"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>إرسال طلب الالتحاق</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
