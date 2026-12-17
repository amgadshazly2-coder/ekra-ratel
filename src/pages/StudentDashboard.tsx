import React, { useEffect, useState } from 'react';
import {
  Bell,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  Lock,
  LogOut,
  Radio,
  Receipt,
  ShieldAlert,
  Unlock,
  User,
  Video,
} from 'lucide-react';
import { QURAN_SURAH_META, QURAN_TOTAL_AYAHS, QURAN_TOTAL_SURAHS } from '../data/quranCatalog';
import { computeQuranStats, toArabicIndic } from '../lib/quranClient';
import { isCourseAccessCurrentlyValid, useAcademy } from '../context/AcademyContext';
import { ProtectedRouteGate } from '../components/ProtectedRouteGate';
import { getFriendlyErrorMessage } from '../lib/firebase';
import { CourseId, CourseMaterialKind, EnrollmentStatus } from '../types/academy';

const STATUS_LABELS: Record<EnrollmentStatus, string> = {
  pending_review: 'بانتظار موافقة الإدارة',
  approved_assigned: 'تم الاعتماد وإسناد المعلم',
  suspended: 'الاشتراك موقوف مؤقتاً',
  rejected: 'مرفوض',
  completed: 'مكتمل',
};

const MATERIAL_KIND_LABELS: Record<CourseMaterialKind, string> = {
  lesson_guide: 'دليل الحصة والمنهج',
  pdf_resource: 'مذكرة / ملف تعليمي',
  audio_drill: 'تدريب وتوجيه صوتي',
  assignment: 'واجب وتدريب عملي',
};

export const StudentDashboard: React.FC = () => {
  const {
    auth,
    userPrivateInfo,
    coursesCatalog,
    enrollments,
    courseAccessGrants,
    courseMaterials,
    sessions,
    payments,
    notifications,
    markNotificationRead,
    surahProgress,
    quranState,
    quranBookmarks,
    quranRevisions,
    saveStudentProfile,
    openClassroom,
    navigate,
    openEnrollmentDrawer,
    logout,
  } = useAcademy();

  const [activeTab, setActiveTab] = useState<
    'overview' | 'materials' | 'sessions' | 'profile' | 'quran-progress'
  >('overview');

  // Personal info form state
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [ageGroup, setAgeGroup] = useState('ناشئ (11 - 17 سنة)');
  const [learningLevel, setLearningLevel] = useState('');
  const [profileSaved, setProfileSaved] = useState('');
  const [profileError, setProfileError] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    if (auth?.name) setDisplayName(auth.name);
    if (userPrivateInfo) {
      setPhone(userPrivateInfo.phone || '');
      if (userPrivateInfo.ageGroup) setAgeGroup(userPrivateInfo.ageGroup);
      if (userPrivateInfo.learningLevel) setLearningLevel(userPrivateInfo.learningLevel);
    }
  }, [auth, userPrivateInfo]);

  const upcomingSessions = sessions.filter(
    (s) => s.status === 'scheduled' || s.status === 'in_progress'
  );
  const liveSessions = sessions.filter((s) => s.status === 'in_progress');
  const completedSessions = sessions.filter((s) => s.status === 'completed');
  const attendedCount = completedSessions.filter((s) => s.attendanceStatus === 'present').length;
  const totalRemainingLessons = enrollments
    .filter((e) => e.status === 'approved_assigned')
    .reduce((acc, cur) => acc + cur.remainingLessons, 0);

  const quranStats = computeQuranStats(surahProgress);
  const memorizedCount = quranStats.memorizedSurahsCount;
  const lastSurahMeta =
    QURAN_SURAH_META.find((s) => s.number === quranState.lastSurah) ?? QURAN_SURAH_META[0];

  const primaryEnrollment = enrollments[0];
  const journeyIndex = !primaryEnrollment
    ? 1
    : completedSessions.length > 0
    ? 4
    : upcomingSessions.length > 0
    ? 3
    : primaryEnrollment.status === 'approved_assigned'
    ? 2
    : 1;

  const journeyMilestones = [
    'إنشاء الحساب وطلب الالتحاق',
    'موافقة الإدارة وإسناد المعلم',
    'تأكيد موعد الحصة القادمة',
    'حضور الحصة وتوثيق التقدم',
  ];

  const getLessonJoinAccess = (courseId: CourseId): { allowed: boolean; reason: string } => {
    if (auth?.role === 'super_admin' || auth?.role === 'admin') return { allowed: true, reason: '' };
    if (auth?.accountStatus !== 'approved') {
      return { allowed: false, reason: 'بانتظار اعتماد الحساب من الإدارة' };
    }
    const grant = courseAccessGrants.find((g) => g.courseId === courseId);
    if (!isCourseAccessCurrentlyValid(grant)) {
      if (!grant) {
        return { allowed: false, reason: 'الاشتراك غير مفعّل لهذه الدورة' };
      }
      if (grant.status === 'suspended') {
        return { allowed: false, reason: 'الاشتراك موقوف مؤقتاً' };
      }
      if (grant.status === 'expired') {
        return { allowed: false, reason: 'انتهت صلاحية الاشتراك' };
      }
      if (grant.remainingLessons <= 0) {
        return { allowed: false, reason: 'انتهى رصيد الحصص' };
      }
      return { allowed: false, reason: 'يلزم تأكيد السداد وتفعيل الاشتراك' };
    }
    return { allowed: true, reason: '' };
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileSaved('');
    setProfileError('');
    try {
      await saveStudentProfile({
        displayName: displayName.trim() || auth?.name || 'طالب',
        phone: phone.trim() || '0100000000',
        ageGroup,
        learningLevel: learningLevel.trim(),
      });
      setProfileSaved('تم حفظ بياناتك الشخصية ومستواك التعليمي في قاعدة البيانات.');
    } catch (err) {
      setProfileError(getFriendlyErrorMessage(err, 'تعذر حفظ البيانات الشخصية.'));
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <ProtectedRouteGate allowedRoles={['student', 'admin', 'super_admin']}>
      <div className="py-8 sm:py-12">
        <div className="max-w-[1280px] mx-auto px-5 sm:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Sidebar */}
            <aside className="lg:col-span-3 bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-5 space-y-6">
              <div className="pb-4 border-b border-[#E2D9C5] space-y-1">
                <div className="flex items-center gap-2 text-xs text-[#B88E44] font-medium">
                  <User className="w-4 h-4" />
                  <span>لوحة الطالب</span>
                </div>
                <h1 className="font-display text-2xl font-bold text-[#0D4A38] truncate">
                  {auth?.name}
                </h1>
                <p className="text-xs text-[#4B5851] truncate">{auth?.email}</p>
              </div>

              <nav className="space-y-1" aria-label="أقسام لوحة الطالب">
                {[
                  { id: 'overview', label: 'الاشتراكات والمعلم' },
                  { id: 'materials', label: 'المحتوى المحمي للدورات' },
                  { id: 'sessions', label: 'الحصص والحضور والتقييم' },
                  { id: 'profile', label: 'البيانات والمستوى' },
                  { id: 'quran-progress', label: 'سجل الحفظ بالمصحف' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id as typeof activeTab)}
                    className={`w-full text-right px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                      activeTab === tab.id
                        ? 'bg-[#0D4A38] text-[#FAF7F0]'
                        : 'text-[#18201C] hover:bg-[#F3EDE0]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </nav>

              <div className="pt-4 border-t border-[#E2D9C5] space-y-2">
                <button
                  type="button"
                  onClick={() => navigate('quran')}
                  className="w-full py-2.5 px-3 bg-[#F3EDE0] text-[#0D4A38] text-xs font-semibold rounded-lg hover:bg-[#E2D9C5] cursor-pointer"
                >
                  فتح المصحف التفاعلي
                </button>
                <button
                  type="button"
                  onClick={() => openEnrollmentDrawer('noor-albayan')}
                  className="w-full py-2.5 px-3 border border-[#E2D9C5] text-[#18201C] text-xs font-medium rounded-lg hover:bg-[#FAF7F0] cursor-pointer"
                >
                  طلب الالتحاق بدورة
                </button>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs text-[#8F2D2D] hover:underline cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>تسجيل الخروج</span>
                </button>
              </div>
            </aside>

            {/* Main Workspace */}
            <div className="lg:col-span-9 space-y-6">
              {notifications.some((n) => !n.read) && (
                <div className="p-4 bg-[#FFFDF9] border border-[#0D4A38]/40 rounded-2xl space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#0D4A38]">
                    <Bell className="w-4 h-4 text-[#B88E44]" />
                    <span>إشعارات الأكاديمية</span>
                  </div>
                  {notifications
                    .filter((n) => !n.read)
                    .slice(0, 3)
                    .map((n) => (
                      <div key={n.id} className="flex items-center justify-between gap-3 text-xs">
                        <span className="text-[#18201C]">{n.title} — {n.message}</span>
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

              {auth?.accountStatus === 'pending' && (
                <div className="p-4 bg-[#F3EDE0] border border-[#B88E44] rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
                  <div className="flex items-start gap-3">
                    <ShieldAlert className="w-5 h-5 text-[#B88E44] shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <p className="font-bold text-[#18201C]">
                        حسابك بانتظار موافقة إدارة الأكاديمية
                      </p>
                      <p className="text-xs text-[#4B5851] leading-6">
                        يمكنك الآن استكمال بياناتك الشخصية وإرسال طلب الالتحاق بالدورة المناسبة. وتُفتح غرف الفيديو المباشرة والمواد الدراسية المحمية فور اعتماد الحساب وتفعيل الاشتراك اليدوي من الإدارة.
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-bold px-3 py-1.5 rounded-lg bg-[#FFFDF9] border border-[#B88E44]/50 text-[#B88E44] shrink-0 self-start sm:self-center">
                    قيد المراجعة
                  </span>
                </div>
              )}

              {/* KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="p-4 bg-[#FFFDF9] border border-[#E2D9C5] rounded-xl">
                  <p className="text-xs text-[#4B5851]">الدورات المسجلة</p>
                  <p className="text-2xl font-bold text-[#0D4A38] tabular-nums mt-1">
                    {enrollments.length}
                  </p>
                </div>
                <div className="p-4 bg-[#FFFDF9] border border-[#E2D9C5] rounded-xl">
                  <p className="text-xs text-[#4B5851]">الحصص المتبقية</p>
                  <p className="text-2xl font-bold text-[#0D4A38] tabular-nums mt-1">
                    {totalRemainingLessons}
                  </p>
                </div>
                <div className="p-4 bg-[#FFFDF9] border border-[#E2D9C5] rounded-xl">
                  <p className="text-xs text-[#4B5851]">الحصص القادمة</p>
                  <p className="text-2xl font-bold text-[#B88E44] tabular-nums mt-1">
                    {upcomingSessions.length}
                  </p>
                </div>
                <div className="p-4 bg-[#FFFDF9] border border-[#E2D9C5] rounded-xl">
                  <p className="text-xs text-[#4B5851]">سور أُتمَّ حفظها</p>
                  <p className="text-2xl font-bold text-[#0D4A38] tabular-nums mt-1">
                    {memorizedCount}
                  </p>
                </div>
              </div>

              {activeTab === 'overview' && (
                <>
                  {enrollments.length === 0 ? (
                    <section className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-8 text-center space-y-4">
                      <h2 className="font-display text-2xl font-bold text-[#18201C]">
                        لم ترسل طلب التحاق بأي دورة بعد
                      </h2>
                      <p className="text-sm text-[#4B5851] max-w-md mx-auto leading-7">
                        اختر إحدى الدورات المعتمدة (نور البيان، تحفة الأطفال، أو تصحيح التلاوة) وأرسل طلبك لتراجعه الإدارة وتُسند لك المعلم.
                      </p>
                      <button
                        type="button"
                        onClick={() => openEnrollmentDrawer('noor-albayan')}
                        className="px-5 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] cursor-pointer"
                      >
                        تقديم طلب التحاق الآن
                      </button>
                    </section>
                  ) : (
                    <>
                      {/* Journey Progress */}
                      {primaryEnrollment && (
                        <section className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-5">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#E2D9C5]">
                            <div>
                              <p className="text-xs font-medium text-[#B88E44]">حالة المسار الدراسي</p>
                              <h2 className="font-display text-2xl font-bold text-[#18201C]">
                                {coursesCatalog.find((c) => c.id === primaryEnrollment.courseId)?.title}
                              </h2>
                            </div>
                            <span className="text-xs font-semibold text-[#0D4A38]">
                              {STATUS_LABELS[primaryEnrollment.status]}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                            {journeyMilestones.map((label, idx) => {
                              const completed = idx < journeyIndex;
                              return (
                                <div
                                  key={label}
                                  className={`p-3.5 rounded-xl border ${
                                    completed
                                      ? 'bg-[#FAF7F0] border-[#0D4A38]/40 text-[#18201C]'
                                      : 'bg-[#FAF7F0]/50 border-[#E2D9C5] text-[#4B5851]'
                                  }`}
                                >
                                  <div className="flex items-center justify-between text-xs mb-1.5">
                                    <span className="font-bold tabular-nums text-[#B88E44]">0{idx + 1}</span>
                                    {completed && <CheckCircle2 className="w-4 h-4 text-[#0D4A38]" />}
                                  </div>
                                  <p className="text-xs sm:text-sm font-medium">{label}</p>
                                </div>
                              );
                            })}
                          </div>

                          {primaryEnrollment.status === 'pending_review' ? (
                            <div className="p-4 bg-[#F3EDE0] border border-[#E2D9C5] rounded-xl text-sm text-[#18201C] leading-6">
                              طلبك قيد المراجعة لدى إدارة الأكاديمية. عند الموافقة وإسناد المعلم، ستظهر هنا تفاصيل المعلم وجدول الحصص المتبقية فوراً.
                            </div>
                          ) : primaryEnrollment.status === 'approved_assigned' ? (
                            <div className="p-4 bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                              <div className="space-y-1 text-sm">
                                <p className="font-semibold text-[#0D4A38]">
                                  المعلم المسند: {primaryEnrollment.assignedTeacherName}
                                </p>
                                <p className="text-[#4B5851]">
                                  الحصة القادمة: {primaryEnrollment.firstLessonDate} · {primaryEnrollment.firstLessonTime}
                                </p>
                                <p className="text-xs text-[#4B5851] tabular-nums">
                                  المنجز: {primaryEnrollment.lessonsCompleted} من {primaryEnrollment.totalLessonsAllocated} · المتبقي: {primaryEnrollment.remainingLessons} حصص
                                </p>
                              </div>
                              {upcomingSessions[0] &&
                                (() => {
                                  const access = getLessonJoinAccess(upcomingSessions[0].courseId);
                                  if (!access.allowed) {
                                    return (
                                      <span className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#F3EDE0] border border-[#E2D9C5] text-[#4B5851] text-xs font-semibold rounded-lg shrink-0">
                                        <Lock className="w-3.5 h-3.5 text-[#B88E44]" />
                                        <span>{access.reason}</span>
                                      </span>
                                    );
                                  }
                                  return (
                                    <button
                                      type="button"
                                      onClick={() => openClassroom(upcomingSessions[0])}
                                      className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] whitespace-nowrap shrink-0 cursor-pointer"
                                    >
                                      {upcomingSessions[0].status === 'in_progress' ? (
                                        <Radio className="w-4 h-4 text-[#D4B475] animate-pulse" />
                                      ) : (
                                        <Video className="w-4 h-4" />
                                      )}
                                      <span>
                                        {upcomingSessions[0].status === 'in_progress'
                                          ? 'دخول الحصة المباشرة الآن'
                                          : 'دخول غرفة الحصة (الفيديو)'}
                                      </span>
                                    </button>
                                  );
                                })()}
                            </div>
                          ) : null}
                        </section>
                      )}

                      {/* Enrollments & Payments */}
                      <section className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4">
                        <h2 className="font-display text-2xl font-bold text-[#18201C]">الاشتراكات والرصيد</h2>
                        <div className="divide-y divide-[#E2D9C5]">
                          {enrollments.map((enr) => {
                            const course = coursesCatalog.find((c) => c.id === enr.courseId);
                            const grant = courseAccessGrants.find(
                              (g) => g.courseId === enr.courseId
                            );
                            const validAccess =
                              auth?.accountStatus === 'approved' && isCourseAccessCurrentlyValid(grant);
                            return (
                              <div
                                key={enr.id}
                                className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                              >
                                <div className="space-y-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <p className="text-base font-semibold text-[#18201C]">{course?.title}</p>
                                    {validAccess ? (
                                      <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-[#EEF5F1] text-[#0D4A38]">
                                        اشتراك مفعّل
                                      </span>
                                    ) : (
                                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[#F3EDE0] text-[#B88E44]">
                                        {grant?.status === 'suspended'
                                          ? 'موقوف'
                                          : grant?.status === 'expired'
                                          ? 'منتهي الصلاحية'
                                          : 'غير مفعّل بعد'}
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#4B5851]">
                                    <span>{STATUS_LABELS[enr.status]}</span>
                                    <span aria-hidden="true">·</span>
                                    <span className="tabular-nums">
                                      المتبقي: {enr.remainingLessons} / {enr.totalLessonsAllocated} حصص
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span className="text-[#0D4A38] font-medium">
                                      {enr.paymentStatus === 'paid_manual'
                                        ? '✓ مسددة يدوياً'
                                        : 'بانتظار تأكيد السداد الإداري'}
                                    </span>
                                    {(grant?.expiresAt || enr.subscriptionExpiresAt) && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="tabular-nums">
                                          الصلاحية حتى: {grant?.expiresAt || enr.subscriptionExpiresAt}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                </div>
                                <span className="text-sm font-bold text-[#0D4A38] tabular-nums shrink-0">
                                  {course?.priceEgp} ج.م · {course?.billingLabel}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </section>

                      {payments.length > 0 && (
                        <section className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4">
                          <div className="flex items-center gap-2">
                            <Receipt className="w-5 h-5 text-[#0D4A38]" />
                            <h2 className="font-display text-2xl font-bold text-[#18201C]">
                              سجل المدفوعات المسجلة يدوياً
                            </h2>
                          </div>
                          <div className="divide-y divide-[#E2D9C5] text-sm">
                            {payments.map((p) => (
                              <div key={p.id} className="py-3 flex items-center justify-between gap-4">
                                <div>
                                  <p className="font-semibold text-[#18201C]">
                                    {coursesCatalog.find((c) => c.id === p.courseId)?.title}
                                  </p>
                                  <p className="text-xs text-[#4B5851]">
                                    الوسيلة: {p.paymentMethod} · التاريخ: {p.createdAt}
                                    {p.referenceNote ? ` · ${p.referenceNote}` : ''}
                                  </p>
                                </div>
                                <span className="font-bold text-[#0D4A38] tabular-nums">
                                  {p.amountEgp} ج.م
                                </span>
                              </div>
                            ))}
                          </div>
                        </section>
                      )}
                    </>
                  )}
                </>
              )}

              {activeTab === 'materials' && (
                <section className="space-y-5">
                  <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-2">
                    <h2 className="font-display text-2xl font-bold text-[#18201C]">
                      المواد الدراسية المحمية حسب الاشتراك
                    </h2>
                    <p className="text-sm text-[#4B5851]">
                      كل دورة معزولة بصلاحيتها المستقلة؛ لا يفتح الاشتراك في دورةٍ محتوى دورةٍ أخرى، ويُشترط اعتماد الحساب وسريان الاشتراك.
                    </p>
                  </div>

                  {coursesCatalog.map((c) => {
                    const grant = courseAccessGrants.find((g) => g.courseId === c.id);
                    const hasAccess =
                      auth?.role === 'super_admin' ||
                      auth?.role === 'admin' ||
                      (auth?.accountStatus === 'approved' && isCourseAccessCurrentlyValid(grant));
                    const mats = courseMaterials[c.id] ?? [];

                    return (
                      <div
                        key={c.id}
                        className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E2D9C5]">
                          <div className="flex items-center gap-2.5">
                            {hasAccess ? (
                              <Unlock className="w-5 h-5 text-[#0D4A38]" />
                            ) : (
                              <Lock className="w-5 h-5 text-[#B88E44]" />
                            )}
                            <div>
                              <h3 className="font-display text-xl font-bold text-[#18201C]">{c.title}</h3>
                              <p className="text-xs text-[#4B5851]">{c.subtitle}</p>
                            </div>
                          </div>

                          {hasAccess ? (
                            <span className="text-xs font-bold px-3 py-1 rounded-lg bg-[#EEF5F1] text-[#0D4A38] tabular-nums self-start sm:self-center">
                              مفعّل {grant ? `· المتبقي ${grant.remainingLessons} حصص` : ''}
                              {grant?.expiresAt ? ` · حتى ${grant.expiresAt}` : ''}
                            </span>
                          ) : (
                            <span className="text-xs font-semibold px-3 py-1 rounded-lg bg-[#F3EDE0] text-[#B88E44] self-start sm:self-center">
                              {grant?.status === 'suspended'
                                ? 'موقوف مؤقتاً'
                                : grant?.status === 'expired'
                                ? 'منتهي الصلاحية'
                                : 'غير مشترك / غير مفعّل'}
                            </span>
                          )}
                        </div>

                        {!hasAccess ? (
                          <div className="p-4 bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <p className="text-xs sm:text-sm text-[#4B5851]">
                              محتوى هذه الدورة محمي ولا يظهر إلا بعد اعتماد الحساب وتأكيد الاشتراك اليدوي لهذه الدورة بالتحديد.
                            </p>
                            <button
                              type="button"
                              onClick={() => openEnrollmentDrawer(c.id)}
                              className="px-4 py-2 bg-[#0D4A38] text-[#FAF7F0] text-xs font-medium rounded-lg hover:bg-[#083628] whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              طلب الالتحاق بهذه الدورة
                            </button>
                          </div>
                        ) : mats.length === 0 ? (
                          <p className="text-sm text-[#4B5851]">
                            اشتراكك مفعّل في هذه الدورة، ولم تُضَف مذكرات إضافية بعد.
                          </p>
                        ) : (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {mats.map((mat) => (
                              <div
                                key={mat.id}
                                className="p-4 bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl space-y-2"
                              >
                                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#B88E44]">
                                  <FileText className="w-3.5 h-3.5" />
                                  <span>
                                    المحور {mat.moduleNumber} · {MATERIAL_KIND_LABELS[mat.kind]}
                                  </span>
                                </div>
                                <h4 className="text-sm font-bold text-[#0D4A38]">{mat.title}</h4>
                                <p className="text-xs leading-6 text-[#4B5851]">{mat.content}</p>
                                {mat.resourceUrl && /^https:\/\//i.test(mat.resourceUrl) && (
                                  <a
                                    href={mat.resourceUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-block text-xs font-semibold text-[#0D4A38] underline"
                                  >
                                    فتح المرفق
                                  </a>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </section>
              )}

              {activeTab === 'sessions' && (
                <section className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E2D9C5]">
                    <div>
                      <h2 className="font-display text-2xl font-bold text-[#18201C]">
                        الحصص المباشرة وسجل الحضور والواجبات
                      </h2>
                      <p className="text-xs text-[#4B5851] mt-1 tabular-nums">
                        حضور موثق: {attendedCount} من أصل {completedSessions.length} حصص مكتملة
                        {liveSessions.length > 0 ? ` · ${liveSessions.length} حصة منعقدة الآن` : ''}
                      </p>
                    </div>
                  </div>

                  {sessions.length === 0 ? (
                    <p className="text-sm text-[#4B5851] py-8 text-center">
                      لا توجد حصص مجدولة بعد. ستظهر الحصص هنا بمجرد إسناد المعلم من الإدارة.
                    </p>
                  ) : (
                    <div className="space-y-4">
                      {sessions.map((ses) => (
                        <div
                          key={ses.id}
                          className={`p-5 border rounded-xl space-y-3 ${
                            ses.status === 'in_progress'
                              ? 'bg-[#EEF5F1] border-[#0D4A38]'
                              : 'bg-[#FAF7F0] border-[#E2D9C5]'
                          }`}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="text-base font-bold text-[#18201C]">
                                  <span className="text-[#B88E44] tabular-nums ml-1">
                                    #{ses.lessonNumber}
                                  </span>
                                  {ses.lessonTitle}
                                </h3>
                                <span className="text-[11px] text-[#0D4A38] font-medium">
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
                                <span>المعلم: {ses.teacherName}</span>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1">
                                  <Calendar className="w-3.5 h-3.5" />
                                  {ses.dateLabel}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="w-3.5 h-3.5" />
                                  {ses.timeLabel}
                                </span>
                                {ses.durationMinutes ? (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="tabular-nums">
                                      المدة: {ses.durationMinutes} دقيقة
                                    </span>
                                  </>
                                ) : null}
                                <span aria-hidden="true">·</span>
                                <span className="font-semibold text-[#0D4A38]">
                                  الحضور:{' '}
                                  {ses.attendanceStatus === 'present'
                                    ? 'حاضر'
                                    : ses.attendanceStatus === 'absent'
                                    ? 'غائب'
                                    : ses.status === 'in_progress'
                                    ? 'الحلقة جارية'
                                    : 'بانتظار الانعقاد'}
                                </span>
                              </div>
                            </div>

                            {ses.status === 'scheduled' || ses.status === 'in_progress' ? (
                              (() => {
                                const access = getLessonJoinAccess(ses.courseId);
                                if (!access.allowed) {
                                  return (
                                    <span className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#F3EDE0] border border-[#E2D9C5] text-[#4B5851] text-xs font-semibold rounded-lg shrink-0">
                                      <Lock className="w-3.5 h-3.5 text-[#B88E44]" />
                                      <span>{access.reason}</span>
                                    </span>
                                  );
                                }
                                return (
                                  <button
                                    type="button"
                                    onClick={() => openClassroom(ses)}
                                    className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-xs font-medium rounded-lg hover:bg-[#083628] whitespace-nowrap shrink-0 cursor-pointer"
                                  >
                                    <Video className="w-3.5 h-3.5" />
                                    <span>
                                      {ses.status === 'in_progress'
                                        ? 'انضمام للبث المباشر'
                                        : 'دخول غرفة الانتظار والفيديو'}
                                    </span>
                                  </button>
                                );
                              })()
                            ) : (
                              <span className="text-xs font-semibold text-[#0D4A38]">
                                {ses.evaluationScore ? `التقييم: ${ses.evaluationScore}` : '✓ مكتملة'}
                              </span>
                            )}
                          </div>

                          {ses.tajweedNote && (
                            <div className="pt-3 border-t border-[#E2D9C5] text-sm space-y-1">
                              <p className="font-semibold text-[#0D4A38]">ملاحظات المعلم:</p>
                              <p className="text-[#4B5851] leading-6">{ses.tajweedNote}</p>
                            </div>
                          )}
                          {ses.nextAssignment && (
                            <p className="text-xs text-[#B88E44] font-medium">
                              الواجب المطلوب: {ses.nextAssignment}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {activeTab === 'profile' && (
                <section className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-5">
                  <h2 className="font-display text-2xl font-bold text-[#18201C]">
                    البيانات الشخصية والمستوى التعليمي
                  </h2>
                  <form onSubmit={handleSaveProfile} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-[#18201C] mb-1.5">الاسم الكامل</label>
                        <input
                          type="text"
                          required
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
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
                      <label className="block text-sm font-medium text-[#18201C] mb-1.5">المستوى الحالي في القراءة والحفظ</label>
                      <textarea
                        rows={3}
                        value={learningLevel}
                        onChange={(e) => setLearningLevel(e.target.value)}
                        placeholder="صف مستواك الحالي ليطلع عليه المعلم"
                        className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                      />
                    </div>
                    {profileSaved && <p className="text-sm text-[#0D4A38] font-medium">{profileSaved}</p>}
                    {profileError && <p className="text-sm text-[#8F2D2D] font-medium">{profileError}</p>}
                    <button
                      type="submit"
                      disabled={savingProfile}
                      className="px-6 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] cursor-pointer"
                    >
                      {savingProfile ? 'جاري الحفظ...' : 'حفظ البيانات'}
                    </button>
                  </form>
                </section>
              )}

              {activeTab === 'quran-progress' && (
                <section className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-2xl font-bold text-[#18201C]">متابعة الحفظ والمراجعة</h2>
                      <p className="text-sm text-[#4B5851]">
                        محفوظة في Cloud Firestore · آخر موضع: {lastSurahMeta.name} (الآية{' '}
                        {toArabicIndic(quranState.lastAyah)})
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('quran')}
                      className="inline-flex items-center gap-2 px-4 py-2 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] cursor-pointer"
                    >
                      <BookOpen className="w-4 h-4" />
                      <span>فتح المصحف ولوحة الحفظ</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl">
                      <p className="text-[11px] text-[#4B5851]">نسبة حفظ المصحف</p>
                      <p className="text-xl font-bold text-[#0D4A38] tabular-nums">
                        {quranStats.memorizedPercent}%
                      </p>
                    </div>
                    <div className="p-3.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl">
                      <p className="text-[11px] text-[#4B5851]">آيات محفوظة</p>
                      <p className="text-xl font-bold text-[#0D4A38] tabular-nums">
                        {quranStats.memorizedAyahsCount} / {QURAN_TOTAL_AYAHS}
                      </p>
                    </div>
                    <div className="p-3.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl">
                      <p className="text-[11px] text-[#4B5851]">سور مكتملة</p>
                      <p className="text-xl font-bold text-[#B88E44] tabular-nums">
                        {quranStats.memorizedSurahsCount} / {QURAN_TOTAL_SURAHS}
                      </p>
                    </div>
                    <div className="p-3.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl">
                      <p className="text-[11px] text-[#4B5851]">إشارات ومراجعات</p>
                      <p className="text-xl font-bold text-[#0D4A38] tabular-nums">
                        {quranBookmarks.length} · {quranRevisions.length}
                      </p>
                    </div>
                  </div>

                  <div className="divide-y divide-[#E2D9C5]">
                    {QURAN_SURAH_META.filter(
                      (s) => surahProgress[s.number] || s.number <= 5 || s.number >= 110
                    )
                      .slice(0, 14)
                      .map((surah) => {
                        const prog = surahProgress[surah.number];
                        const statusLabel =
                          prog?.status === 'memorized'
                            ? 'تم الحفظ'
                            : prog?.status === 'in_progress'
                            ? 'قيد الحفظ والمراجعة'
                            : 'لم يبدأ بعد';
                        return (
                          <div
                            key={surah.number}
                            className="py-3 flex items-center justify-between gap-4 text-sm"
                          >
                            <div>
                              <span className="font-semibold text-[#18201C]">{surah.name}</span>
                              <span className="text-xs text-[#4B5851] mr-2 tabular-nums">
                                ({surah.ayahCount} آية)
                              </span>
                            </div>
                            <div className="flex items-center gap-4 text-xs">
                              <span className="text-[#4B5851] tabular-nums">
                                التكرار: {prog?.repetitions ?? 0}
                              </span>
                              <span
                                className={`font-semibold ${
                                  prog?.status === 'memorized'
                                    ? 'text-[#0D4A38]'
                                    : prog?.status === 'in_progress'
                                    ? 'text-[#B88E44]'
                                    : 'text-[#4B5851]'
                                }`}
                              >
                                {statusLabel}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </section>
              )}
            </div>
          </div>
        </div>
      </div>
    </ProtectedRouteGate>
  );
};
