import React, { useEffect, useState } from 'react';
import {
  Bell,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  FileEdit,
  Lock,
  LogOut,
  Plus,
  Radio,
  Users,
  Video,
} from 'lucide-react';
import { useAcademy } from '../context/AcademyContext';
import { ProtectedRouteGate } from '../components/ProtectedRouteGate';
import { getFriendlyErrorMessage } from '../lib/firebase';
import {
  AttendanceStatus,
  CourseId,
  CourseMaterialKind,
  LessonSession,
  LessonType,
} from '../types/academy';

export const TeacherDashboard: React.FC = () => {
  const {
    auth,
    myTeacherApp,
    coursesCatalog,
    courseMaterials,
    enrollments,
    sessions,
    notifications,
    markNotificationRead,
    updateTeacherAvailability,
    scheduleLessonForEnrollment,
    completeSessionWithNote,
    saveCourseMaterial,
    openClassroom,
    navigate,
    logout,
  } = useAcademy();

  const [selectedSession, setSelectedSession] = useState<LessonSession | null>(null);
  const [attendanceStatus, setAttendanceStatus] = useState<AttendanceStatus>('present');
  const [tajweedNote, setTajweedNote] = useState('');
  const [nextAssignment, setNextAssignment] = useState('');
  const [evaluationScore, setEvaluationScore] = useState('ممتاز');

  // Availability management state
  const [availabilityWindows, setAvailabilityWindows] = useState<string[]>([]);
  const [weeklyHours, setWeeklyHours] = useState('10 - 15 ساعة أسبوعياً');
  const [recitationNote, setRecitationNote] = useState('');

  // Schedule new lesson (1-on-1 or group) for assigned students
  const [schedEnrollmentId, setSchedEnrollmentId] = useState('');
  const [schedLessonType, setSchedLessonType] = useState<LessonType>('one_to_one');
  const [schedExtraStudentIds, setSchedExtraStudentIds] = useState<string[]>([]);
  const [schedTitle, setSchedTitle] = useState('حلقة متابعة ومراجعة');
  const [schedDate, setSchedDate] = useState('الثلاثاء 22 ديسمبر 2026');
  const [schedTime, setSchedTime] = useState('7:00 مساءً بتوقيت القاهرة');

  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');

  // Course materials publisher for approved teacher specialties
  const [matCourseId, setMatCourseId] = useState<CourseId>('noor-albayan');
  const [matTitle, setMatTitle] = useState('');
  const [matModuleNumber, setMatModuleNumber] = useState('01');
  const [matKind, setMatKind] = useState<CourseMaterialKind>('lesson_guide');
  const [matContent, setMatContent] = useState('');
  const [savingMat, setSavingMat] = useState(false);

  const isTeacherApproved =
    auth?.role === 'super_admin' ||
    auth?.role === 'admin' ||
    (auth?.accountStatus === 'approved' && myTeacherApp?.status === 'approved');

  useEffect(() => {
    if (myTeacherApp) {
      setAvailabilityWindows(myTeacherApp.availabilityWindows || []);
      setWeeklyHours(myTeacherApp.weeklyHours || '10 - 15 ساعة أسبوعياً');
      setRecitationNote(myTeacherApp.recitationNote || '');
      if (myTeacherApp.specialties?.length > 0) {
        setMatCourseId(myTeacherApp.specialties[0]);
      }
    }
  }, [myTeacherApp]);

  useEffect(() => {
    if (enrollments.length > 0 && !schedEnrollmentId) {
      setSchedEnrollmentId(enrollments[0].id);
    }
  }, [enrollments, schedEnrollmentId]);

  const handleOpenEval = (ses: LessonSession) => {
    setSelectedSession(ses);
    setAttendanceStatus(ses.attendanceStatus === 'pending' ? 'present' : ses.attendanceStatus);
    setTajweedNote(ses.tajweedNote ?? '');
    setNextAssignment(ses.nextAssignment ?? '');
    setEvaluationScore(ses.evaluationScore ?? 'ممتاز');
    setNotice('');
  };

  const handleSaveEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSession) return;
    setActionError('');
    try {
      await completeSessionWithNote(
        selectedSession.id,
        attendanceStatus,
        tajweedNote.trim() || 'أداء منضبط مع الالتزام بالمخارج.',
        nextAssignment.trim() || 'مراجعة المقطع المقرر قبل الحصة القادمة.',
        evaluationScore
      );
      setNotice('تم تسجيل الحضور والتقييم وتحديث رصيد الحصص المتبقية للطالب.');
      setSelectedSession(null);
    } catch (err) {
      setActionError(getFriendlyErrorMessage(err, 'تعذر حفظ تقييم الحصة.'));
    }
  };

  const handleSaveAvailability = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError('');
    try {
      await updateTeacherAvailability(
        availabilityWindows.length > 0 ? availabilityWindows : ['المساء (6:00 - 10:00)'],
        weeklyHours,
        recitationNote
      );
      setNotice('تم تحديث أوقات التفرغ في قاعدة البيانات.');
    } catch (err) {
      setActionError(getFriendlyErrorMessage(err, 'تعذر حفظ أوقات التفرغ.'));
    }
  };

  const handleScheduleLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedEnrollmentId) return;
    const enr = enrollments.find((item) => item.id === schedEnrollmentId);
    if (!enr) return;

    const extraNames = enrollments
      .filter((item) => schedExtraStudentIds.includes(item.studentId) && item.studentId !== enr.studentId)
      .map((item) => item.studentName);
    const combinedLabel =
      schedLessonType === 'group' && extraNames.length > 0
        ? `${enr.studentName} + ${extraNames.length} طلاب`
        : enr.studentName;

    setActionError('');
    try {
      await scheduleLessonForEnrollment({
        enrollmentId: enr.id,
        lessonTitle: schedTitle.trim() || 'حصة تلاوة ومراجعة',
        lessonNumber: enr.lessonsCompleted + 1,
        dateLabel: schedDate.trim(),
        timeLabel: schedTime.trim(),
        lessonType: schedLessonType,
        extraStudentIds: schedLessonType === 'group' ? schedExtraStudentIds : [],
        combinedStudentLabel: combinedLabel,
      });
      setSchedExtraStudentIds([]);
      setNotice(`تمت جدولة الحصة (${schedLessonType === 'group' ? 'جماعية' : 'فردية'}) مع غرفة فيديو Agora للطالب ${combinedLabel}.`);
    } catch (err) {
      setActionError(getFriendlyErrorMessage(err, 'تعذر جدولة الحصة.'));
    }
  };

  return (
    <ProtectedRouteGate allowedRoles={['teacher', 'admin', 'super_admin']}>
      <div className="py-8 sm:py-12">
        <div className="max-w-[1280px] mx-auto px-5 sm:px-8 space-y-8">


          <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-medium text-[#B88E44]">لوحة المعلم</p>
              <h1 className="font-display text-3xl font-bold text-[#0D4A38]">
                {myTeacherApp?.fullName ?? auth?.name}
              </h1>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#4B5851]">
                <span>
                  الحالة:{' '}
                  {myTeacherApp?.status === 'approved'
                    ? 'معلم معتمد'
                    : myTeacherApp?.status === 'interview_scheduled'
                    ? `مقابلة التقييم: ${myTeacherApp.interviewDate ?? 'قريباً'}`
                    : myTeacherApp?.status === 'rejected'
                    ? 'الطلب مرفوض'
                    : 'بانتظار مراجعة واعتماد الإدارة'}
                </span>
                {myTeacherApp?.weeklyHours && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{myTeacherApp.weeklyHours}</span>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => navigate('quran')}
                className="px-4 py-2 bg-[#F3EDE0] text-[#0D4A38] text-sm font-medium rounded-lg hover:bg-[#E2D9C5] cursor-pointer"
              >
                فتح المصحف للشرح
              </button>
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex items-center gap-1.5 px-4 py-2 border border-[#E2D9C5] text-sm text-[#8F2D2D] rounded-lg hover:bg-[#FAF7F0] cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>خروج</span>
              </button>
            </div>
          </div>

          {!myTeacherApp ? (
            <div className="p-8 bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl text-center space-y-4">
              <h2 className="font-display text-2xl font-bold text-[#18201C]">
                ملف المعلم بانتظار استكمال الإدارة
              </h2>
              <p className="text-sm text-[#4B5851] max-w-md mx-auto">
                حسابات المعلمين تُدار وتُفعَّل عبر إدارة الأكاديمية. يرجى التواصل مع المشرف الأكاديمي لاستكمال التخصصات والموافقة على التفعيل.
              </p>
              <button
                type="button"
                onClick={() => navigate('contact')}
                className="px-5 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] cursor-pointer"
              >
                التواصل مع إدارة الأكاديمية
              </button>
            </div>
          ) : (
            <>
              {myTeacherApp.status !== 'approved' && (
                <div className="p-5 bg-[#F3EDE0] border border-[#E2D9C5] rounded-2xl text-sm text-[#18201C] leading-7">
                  طلبك محفوظ في Cloud Firestore وبانتظار اعتماد إدارة الأكاديمية. بعد الاعتماد ستتمكن من استقبال الطلاب المسندين وجدولة الحصص وتدوين التقييمات.
                </div>
              )}

              {notifications.some((n) => !n.read) && (
                <div className="p-4 bg-[#FFFDF9] border border-[#B88E44] rounded-2xl space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#0D4A38]">
                    <Bell className="w-4 h-4 text-[#B88E44]" />
                    <span>إشعارات الإدارة</span>
                  </div>
                  {notifications
                    .filter((n) => !n.read)
                    .slice(0, 3)
                    .map((n) => (
                      <div key={n.id} className="flex items-center justify-between gap-3 text-xs">
                        <span className="text-[#18201C]">{n.title}: {n.message}</span>
                        <button
                          type="button"
                          onClick={() => void markNotificationRead(n.id)}
                          className="text-[#0D4A38] font-semibold underline shrink-0 cursor-pointer"
                        >
                          تمت القراءة
                        </button>
                      </div>
                    ))}
                </div>
              )}

              {notice && (
                <div className="p-4 bg-[#FAF7F0] border border-[#0D4A38]/40 rounded-xl flex items-center gap-2 text-sm text-[#0D4A38] font-medium">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{notice}</span>
                </div>
              )}

              {actionError && (
                <div className="p-4 bg-[#FFFDF9] border border-[#8F2D2D] rounded-xl text-sm text-[#8F2D2D] font-medium">
                  {actionError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-5 bg-[#FFFDF9] border border-[#E2D9C5] rounded-xl">
                  <div className="flex items-center justify-between text-xs text-[#4B5851]">
                    <span>الطلاب المسندون</span>
                    <Users className="w-4 h-4 text-[#B88E44]" />
                  </div>
                  <p className="text-3xl font-bold text-[#0D4A38] tabular-nums mt-2">
                    {enrollments.length}
                  </p>
                </div>
                <div className="p-5 bg-[#FFFDF9] border border-[#E2D9C5] rounded-xl">
                  <div className="flex items-center justify-between text-xs text-[#4B5851]">
                    <span>الحصص المجدولة / المباشرة</span>
                    <Calendar className="w-4 h-4 text-[#B88E44]" />
                  </div>
                  <p className="text-3xl font-bold text-[#0D4A38] tabular-nums mt-2">
                    {sessions.filter((s) => s.status === 'scheduled' || s.status === 'in_progress').length}
                  </p>
                </div>
                <div className="p-5 bg-[#FFFDF9] border border-[#E2D9C5] rounded-xl">
                  <div className="flex items-center justify-between text-xs text-[#4B5851]">
                    <span>الحصص المكتملة</span>
                    <CheckCircle2 className="w-4 h-4 text-[#B88E44]" />
                  </div>
                  <p className="text-3xl font-bold text-[#0D4A38] tabular-nums mt-2">
                    {sessions.filter((s) => s.status === 'completed').length}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                {/* Schedule & Evaluation */}
                <div className="lg:col-span-7 space-y-6">
                  <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-5">
                    <h2 className="font-display text-2xl font-bold text-[#18201C]">
                      جدول الحلقات وتقارير الأداء
                    </h2>
                    {sessions.length === 0 ? (
                      <p className="text-sm text-[#4B5851] py-6">لا توجد حصص مجدولة حتى الآن.</p>
                    ) : (
                      <div className="space-y-4">
                        {sessions.map((ses) => {
                          const course = coursesCatalog.find((c) => c.id === ses.courseId);
                          const isActiveOrScheduled =
                            ses.status === 'scheduled' || ses.status === 'in_progress';
                          return (
                            <div
                              key={ses.id}
                              className={`p-4 border rounded-xl space-y-3 ${
                                ses.status === 'in_progress'
                                  ? 'bg-[#EEF5F1] border-[#0D4A38]'
                                  : 'bg-[#FAF7F0] border-[#E2D9C5]'
                              }`}
                            >
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <p className="text-base font-bold text-[#18201C]">
                                      {ses.studentName} — {ses.lessonTitle}
                                    </p>
                                    <span className="text-[11px] font-medium text-[#B88E44]">
                                      ({ses.lessonType === 'group' ? 'حلقة جماعية' : 'حلقة فردية 1:1'})
                                    </span>
                                    {ses.status === 'in_progress' && (
                                      <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0D4A38]">
                                        <Radio className="w-3.5 h-3.5 animate-pulse" />
                                        مباشر الآن
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#4B5851] mt-1">
                                    <span>{course?.title}</span>
                                    <span aria-hidden="true">·</span>
                                    <span>{ses.dateLabel}</span>
                                    <span aria-hidden="true">·</span>
                                    <span className="inline-flex items-center gap-1">
                                      <Clock className="w-3.5 h-3.5" />
                                      {ses.timeLabel}
                                    </span>
                                    {ses.durationMinutes ? (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="tabular-nums">
                                          المدة: {ses.durationMinutes} د
                                        </span>
                                      </>
                                    ) : null}
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                  {isActiveOrScheduled &&
                                    (isTeacherApproved ? (
                                      <button
                                        type="button"
                                        onClick={() => openClassroom(ses)}
                                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0D4A38] text-[#FAF7F0] text-xs font-medium rounded-lg hover:bg-[#083628] cursor-pointer"
                                      >
                                        <Video className="w-3.5 h-3.5" />
                                        <span>
                                          {ses.status === 'in_progress'
                                            ? 'العودة للبث المباشر'
                                            : 'بدء / دخول غرفة الفيديو'}
                                        </span>
                                      </button>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#F3EDE0] border border-[#E2D9C5] text-[#4B5851] text-xs rounded-lg">
                                        <Lock className="w-3.5 h-3.5 text-[#B88E44]" />
                                        <span>بانتظار اعتماد الإدارة للبث</span>
                                      </span>
                                    ))}
                                  {isActiveOrScheduled && isTeacherApproved ? (
                                    <button
                                      type="button"
                                      onClick={() => handleOpenEval(ses)}
                                      className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#E2D9C5] bg-[#FFFDF9] text-[#0D4A38] text-xs font-medium rounded-lg hover:bg-[#F3EDE0] cursor-pointer"
                                    >
                                      <FileEdit className="w-3.5 h-3.5" />
                                      <span>الحضور والتقييم</span>
                                    </button>
                                  ) : (
                                    <span className="text-xs font-semibold text-[#0D4A38]">
                                      ✓ {ses.attendanceStatus === 'present' ? 'حاضر' : 'غائب'} ({ses.evaluationScore})
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Schedule New Lesson (only if approved & has assigned students) */}
                  {myTeacherApp.status === 'approved' && enrollments.length > 0 && (
                    <form
                      onSubmit={handleScheduleLesson}
                      className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4"
                    >
                      <div className="flex items-center gap-2 text-[#0D4A38]">
                        <Plus className="w-5 h-5" />
                        <h2 className="font-display text-2xl font-bold">جدولة حصة فيديو جديدة</h2>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-medium text-[#4B5851] mb-1">نوع الحلقة</label>
                          <select
                            value={schedLessonType}
                            onChange={(e) => setSchedLessonType(e.target.value as LessonType)}
                            className="w-full px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                          >
                            <option value="one_to_one">حلقة فردية (1:1)</option>
                            <option value="group">حلقة جماعية (عدة طلاب)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#4B5851] mb-1">الطالب الأساسي</label>
                          <select
                            value={schedEnrollmentId}
                            onChange={(e) => setSchedEnrollmentId(e.target.value)}
                            className="w-full px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                          >
                            {enrollments.map((enr) => (
                              <option key={enr.id} value={enr.id}>
                                {enr.studentName} (المتبقي: {enr.remainingLessons})
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#4B5851] mb-1">عنوان الحصة</label>
                          <input
                            type="text"
                            required
                            value={schedTitle}
                            onChange={(e) => setSchedTitle(e.target.value)}
                            className="w-full px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#4B5851] mb-1">التاريخ</label>
                          <input
                            type="text"
                            required
                            value={schedDate}
                            onChange={(e) => setSchedDate(e.target.value)}
                            className="w-full px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#4B5851] mb-1">الساعة</label>
                          <input
                            type="text"
                            required
                            value={schedTime}
                            onChange={(e) => setSchedTime(e.target.value)}
                            className="w-full px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                          />
                        </div>
                      </div>

                      {schedLessonType === 'group' && enrollments.length > 1 && (
                        <div className="p-3.5 rounded-xl bg-[#FAF7F0] border border-[#E2D9C5] space-y-2">
                          <p className="text-xs font-semibold text-[#0D4A38]">
                            إضافة طلاب آخرين إلى الحلقة الجماعية:
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {enrollments
                              .filter((item) => item.id !== schedEnrollmentId)
                              .map((item) => {
                                const checked = schedExtraStudentIds.includes(item.studentId);
                                return (
                                  <label
                                    key={item.id}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FFFDF9] border border-[#E2D9C5] text-xs cursor-pointer"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() =>
                                        setSchedExtraStudentIds((prev) =>
                                          checked
                                            ? prev.filter((id) => id !== item.studentId)
                                            : [...prev, item.studentId]
                                        )
                                      }
                                      className="accent-[#0D4A38]"
                                    />
                                    <span>{item.studentName}</span>
                                  </label>
                                );
                              })}
                          </div>
                        </div>
                      )}

                      <p className="text-xs text-[#4B5851]">
                        يتم إنشاء قناة Agora مشفرة ومؤمَّنة تلقائياً لهذه الحصة دون الحاجة لأي روابط خارجية.
                      </p>

                      <button
                        type="submit"
                        className="px-5 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] cursor-pointer"
                      >
                        تأكيد جدولة الحصة
                      </button>
                    </form>
                  )}
                </div>

                {/* Right Column: Eval Form, Assigned Students, Availability */}
                <div className="lg:col-span-5 space-y-6">
                  {selectedSession && (
                    <form
                      onSubmit={handleSaveEvaluation}
                      className="bg-[#FFFDF9] border border-[#0D4A38] rounded-2xl p-6 space-y-4"
                    >
                      <h2 className="font-display text-2xl font-bold text-[#0D4A38]">
                        تسجيل الحضور والتقييم: {selectedSession.studentName}
                      </h2>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-[#18201C] mb-1">حالة الحضور</label>
                          <select
                            value={attendanceStatus}
                            onChange={(e) => setAttendanceStatus(e.target.value as AttendanceStatus)}
                            className="w-full px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                          >
                            <option value="present">حاضر (يُخصم من الرصيد)</option>
                            <option value="absent">غائب</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#18201C] mb-1">التقييم العام</label>
                          <select
                            value={evaluationScore}
                            onChange={(e) => setEvaluationScore(e.target.value)}
                            className="w-full px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                          >
                            <option value="ممتاز">ممتاز</option>
                            <option value="جيد جداً">جيد جداً</option>
                            <option value="جيد">جيد</option>
                            <option value="يحتاج مراجعة">يحتاج مراجعة</option>
                          </select>
                        </div>
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-[#18201C] mb-1">ملاحظات التجويد والمخارج</label>
                        <textarea
                          rows={3}
                          required
                          value={tajweedNote}
                          onChange={(e) => setTajweedNote(e.target.value)}
                          className="w-full px-3.5 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-[#18201C] mb-1">الواجب والورد القادم</label>
                        <input
                          type="text"
                          required
                          value={nextAssignment}
                          onChange={(e) => setNextAssignment(e.target.value)}
                          className="w-full px-3.5 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                        />
                      </div>
                      <div className="flex items-center justify-end gap-3">
                        <button
                          type="button"
                          onClick={() => setSelectedSession(null)}
                          className="px-4 py-2 text-sm text-[#4B5851] cursor-pointer"
                        >
                          إلغاء
                        </button>
                        <button
                          type="submit"
                          className="px-5 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] cursor-pointer"
                        >
                          حفظ وتحديث السجل
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4">
                    <h2 className="font-display text-2xl font-bold text-[#18201C]">الطلاب المسندون إليك</h2>
                    {enrollments.length === 0 ? (
                      <p className="text-sm text-[#4B5851]">لم يُسند طلاب إليك بعد.</p>
                    ) : (
                      <div className="divide-y divide-[#E2D9C5]">
                        {enrollments.map((st) => (
                          <div key={st.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                            <div className="flex items-center justify-between">
                              <p className="text-sm font-bold text-[#18201C]">{st.studentName}</p>
                              <span className="text-xs font-semibold text-[#0D4A38] tabular-nums">
                                المتبقي: {st.remainingLessons}
                              </span>
                            </div>
                            <p className="text-xs text-[#0D4A38]">
                              {coursesCatalog.find((c) => c.id === st.courseId)?.title} · {st.ageGroup}
                            </p>
                            <p className="text-xs text-[#4B5851] leading-5">{st.currentLevel}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Manage Availability */}
                  <form
                    onSubmit={handleSaveAvailability}
                    className="bg-[#F3EDE0] border border-[#E2D9C5] rounded-2xl p-5 space-y-3"
                  >
                    <h3 className="text-sm font-bold text-[#0D4A38]">إدارة أوقات التفرغ الأسبوعية</h3>
                    <div className="flex flex-wrap gap-2">
                      {[
                        'الصباح (9:00 - 12:00)',
                        'العصر (3:00 - 6:00)',
                        'المساء (6:00 - 10:00)',
                      ].map((w) => {
                        const active = availabilityWindows.includes(w);
                        return (
                          <button
                            key={w}
                            type="button"
                            onClick={() =>
                              setAvailabilityWindows((prev) =>
                                prev.includes(w) ? prev.filter((x) => x !== w) : [...prev, w]
                              )
                            }
                            className={`px-3 py-1.5 text-xs rounded-lg border cursor-pointer ${
                              active
                                ? 'bg-[#0D4A38] text-[#FAF7F0] border-[#0D4A38]'
                                : 'bg-[#FFFDF9] text-[#4B5851] border-[#E2D9C5]'
                            }`}
                          >
                            {w}
                          </button>
                        );
                      })}
                    </div>
                    <input
                      type="text"
                      value={weeklyHours}
                      onChange={(e) => setWeeklyHours(e.target.value)}
                      className="w-full px-3 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-xs"
                    />
                    <button
                      type="submit"
                      className="w-full py-2 bg-[#0D4A38] text-[#FAF7F0] text-xs font-semibold rounded-lg hover:bg-[#083628] cursor-pointer"
                    >
                      حفظ التفرغ
                    </button>
                  </form>

                  {/* Publish restricted materials for teacher's approved specialties */}
                  {isTeacherApproved && myTeacherApp.specialties.length > 0 && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!matTitle.trim() || !matContent.trim()) return;
                        setActionError('');
                        setSavingMat(true);
                        try {
                          await saveCourseMaterial({
                            courseId: matCourseId,
                            title: matTitle.trim(),
                            moduleNumber: matModuleNumber.trim() || '01',
                            kind: matKind,
                            content: matContent.trim(),
                          });
                          setMatTitle('');
                          setMatContent('');
                          setNotice('تم نشر المادة التعليمية المحمية لطلاب هذه الدورة.');
                        } catch (err) {
                          setActionError(getFriendlyErrorMessage(err, 'تعذر نشر المادة التعليمية.'));
                        } finally {
                          setSavingMat(false);
                        }
                      }}
                      className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-5 space-y-3"
                    >
                      <div className="flex items-center gap-2 text-[#0D4A38]">
                        <BookOpen className="w-4 h-4" />
                        <h3 className="text-sm font-bold">نشر مادة تعليمية لتخصصاتك</h3>
                      </div>
                      <select
                        value={matCourseId}
                        onChange={(e) => setMatCourseId(e.target.value as CourseId)}
                        className="w-full px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-xs"
                      >
                        {myTeacherApp.specialties.map((cid) => (
                          <option key={cid} value={cid}>
                            {coursesCatalog.find((c) => c.id === cid)?.title ?? cid}
                          </option>
                        ))}
                      </select>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          required
                          value={matModuleNumber}
                          onChange={(e) => setMatModuleNumber(e.target.value)}
                          placeholder="رقم المحور (01)"
                          className="px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-xs"
                        />
                        <select
                          value={matKind}
                          onChange={(e) => setMatKind(e.target.value as CourseMaterialKind)}
                          className="px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-xs"
                        >
                          <option value="lesson_guide">دليل الحصة</option>
                          <option value="assignment">واجب عملي</option>
                          <option value="audio_drill">تدريب صوتي</option>
                          <option value="pdf_resource">مذكرة / ملف</option>
                        </select>
                      </div>
                      <input
                        type="text"
                        required
                        value={matTitle}
                        onChange={(e) => setMatTitle(e.target.value)}
                        placeholder="عنوان الدرس أو الواجب"
                        className="w-full px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-xs"
                      />
                      <textarea
                        rows={3}
                        required
                        value={matContent}
                        onChange={(e) => setMatContent(e.target.value)}
                        placeholder="المحتوى التعليمي المحمي لطلاب هذه الدورة فقط..."
                        className="w-full px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-xs"
                      />
                      <button
                        type="submit"
                        disabled={savingMat}
                        className="w-full py-2 bg-[#0D4A38] text-[#FAF7F0] text-xs font-semibold rounded-lg hover:bg-[#083628] disabled:opacity-60 cursor-pointer"
                      >
                        {savingMat ? 'جاري النشر...' : 'حفظ ونشر المادة المحمية'}
                      </button>

                      {(courseMaterials[matCourseId] ?? []).length > 0 && (
                        <div className="pt-2 border-t border-[#E2D9C5] space-y-1.5">
                          <p className="text-[11px] font-semibold text-[#4B5851]">
                            المواد المنشورة حالياً ({courseMaterials[matCourseId]?.length}):
                          </p>
                          {(courseMaterials[matCourseId] ?? []).slice(0, 4).map((m) => (
                            <p key={m.id} className="text-[11px] text-[#0D4A38] truncate">
                              • {m.moduleNumber}: {m.title}
                            </p>
                          ))}
                        </div>
                      )}
                    </form>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </ProtectedRouteGate>
  );
};
