import React, { useMemo, useState } from 'react';
import {
  Bell,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  GraduationCap,
  LogOut,
  Settings,
  Video,
} from 'lucide-react';
import { useAcademy } from '../context/AcademyContext';

type StudentTab = 'overview' | 'courses' | 'lessons' | 'notifications' | 'settings';

export const StudentDashboard: React.FC = () => {
  const {
    profile,
    courses,
    teachers,
    enrollments,
    courseAccess,
    courseMaterials,
    lessons,
    notifications,
    quranProgress,
    quranState,
    openEnrollmentDrawer,
    openClassroomModal,
    markNotificationRead,
    getMaterialSignedUrl,
    updateOwnProfile,
    updateOwnPassword,
    signOut,
    navigate,
  } = useAcademy();

  const [tab, setTab] = useState<StudentTab>('overview');
  const [fullName, setFullName] = useState(profile?.full_name || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [newPassword, setNewPassword] = useState('');
  const [settingsMsg, setSettingsMsg] = useState('');
  const [settingsErr, setSettingsErr] = useState('');

  const courseById = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);
  const teacherById = useMemo(() => new Map(teachers.map((t) => [t.id, t])), [teachers]);

  const activeCourseIds = useMemo(
    () => new Set(courseAccess.filter((a) => a.access_status === 'active').map((a) => a.course_id)),
    [courseAccess]
  );

  const upcomingLessons = lessons.filter((l) => l.status === 'scheduled' || l.status === 'in_progress');
  const completedLessons = lessons.filter((l) => l.status === 'completed');
  const unreadNotifs = notifications.filter((n) => !n.is_read).length;
  const memorizedSurahsCount = Object.values(quranProgress).filter(
    (s) => s.status === 'memorized'
  ).length;

  const handleOpenMaterial = async (storagePath: string, contentUrl: string) => {
    if (storagePath) {
      const signed = await getMaterialSignedUrl(storagePath);
      if (signed) {
        const a = document.createElement('a');
        a.href = signed;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.click();
      }
      return;
    }
    if (contentUrl && /^https?:\/\//i.test(contentUrl)) {
      const a = document.createElement('a');
      a.href = contentUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsErr('');
    setSettingsMsg('');
    const res = await updateOwnProfile({ fullName, phone });
    if (!res.ok) setSettingsErr(res.error || 'تعذر تحديث البيانات.');
    else setSettingsMsg('تم حفظ بياناتك بنجاح.');
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsErr('');
    setSettingsMsg('');
    if (newPassword.length < 8) {
      setSettingsErr('كلمة المرور يجب أن تكون 8 أحرف على الأقل.');
      return;
    }
    const res = await updateOwnPassword(newPassword);
    if (!res.ok) setSettingsErr(res.error || 'تعذر تحديث كلمة المرور.');
    else {
      setSettingsMsg('تم تغيير كلمة المرور بنجاح.');
      setNewPassword('');
    }
  };

  return (
    <div className="min-h-[80vh] bg-[#FAF7F0] py-8 px-4 sm:px-8">
      <div className="max-w-[1280px] mx-auto space-y-6">
        {/* Header */}
        <div className="bg-[#0D4A38] text-[#FAF7F0] rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-[#DFC99B]">لوحة الطالب المعتمدة</p>
            <h1 className="font-display text-3xl font-bold">{profile?.full_name}</h1>
            <p className="text-xs text-[#FAF7F0]/80">{profile?.email}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => navigate('quran')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#DFC99B] text-[#14251C] text-xs font-bold hover:bg-[#E7D4AD] cursor-pointer"
            >
              <BookOpen className="w-4 h-4" />
              <span>المصحف والحفظ</span>
            </button>
            <button
              type="button"
              onClick={() => openEnrollmentDrawer('noor-albayan')}
              className="px-4 py-2 rounded-lg bg-[#FAF7F0]/15 hover:bg-[#FAF7F0]/25 text-xs font-semibold cursor-pointer"
            >
              طلب دورة جديدة
            </button>
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FAF7F0]/10 hover:bg-[#FAF7F0]/20 text-xs cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>خروج</span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-[#E2D9C5] pb-2">
          {[
            { id: 'overview' as const, label: 'نظرة عامة', icon: GraduationCap },
            { id: 'courses' as const, label: 'دوراتي ومحتواها', icon: BookOpen },
            { id: 'lessons' as const, label: 'جدول الحصص والحضور', icon: Calendar },
            {
              id: 'notifications' as const,
              label: `الإشعارات${unreadNotifs > 0 ? ` (${unreadNotifs})` : ''}`,
              icon: Bell,
            },
            { id: 'settings' as const, label: 'إعدادات الحساب', icon: Settings },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  tab === item.id
                    ? 'bg-[#0D4A38] text-[#FAF7F0]'
                    : 'bg-[#FFFDF9] border border-[#E2D9C5] text-[#18201C] hover:bg-[#F3EDE0]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* OVERVIEW */}
        {tab === 'overview' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-xl p-5">
                <p className="text-xs text-[#5B6860]">الدورات الفعالة</p>
                <p className="text-2xl font-bold text-[#0D4A38] mt-1 tabular-nums">
                  {activeCourseIds.size}
                </p>
              </div>
              <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-xl p-5">
                <p className="text-xs text-[#5B6860]">الحصص القادمة</p>
                <p className="text-2xl font-bold text-[#0D4A38] mt-1 tabular-nums">
                  {upcomingLessons.length}
                </p>
              </div>
              <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-xl p-5">
                <p className="text-xs text-[#5B6860]">الحصص المكتملة</p>
                <p className="text-2xl font-bold text-[#0D4A38] mt-1 tabular-nums">
                  {completedLessons.length}
                </p>
              </div>
              <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-xl p-5">
                <p className="text-xs text-[#5B6860]">سور محفوظة (المصحف)</p>
                <p className="text-2xl font-bold text-[#B88E44] mt-1 tabular-nums">
                  {memorizedSurahsCount}
                </p>
              </div>
            </div>

            <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-2xl font-bold text-[#0D4A38]">الحصص القادمة</h2>
              {upcomingLessons.length === 0 ? (
                <p className="text-sm text-[#5B6860]">
                  لا توجد حصص مجدولة حالياً. عند اعتماد اشتراكك سيجدول المدرس حصتك الأولى هنا.
                </p>
              ) : (
                <div className="space-y-3">
                  {upcomingLessons.map((lesson) => (
                    <div
                      key={lesson.id}
                      className="p-4 rounded-xl border border-[#E2D9C5] bg-[#FAF7F0] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <h3 className="font-bold text-[#18201C]">{lesson.lessonTitle}</h3>
                        <p className="text-xs text-[#5B6860]">
                          {courseById.get(lesson.courseId)?.title} · المعلم: {lesson.teacherName}
                        </p>
                        <div className="flex flex-wrap items-center gap-3 text-xs text-[#0D4A38]">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5" /> {lesson.dateLabel}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" /> {lesson.timeLabel}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => openClassroomModal(lesson)}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#0D4A38] hover:bg-[#083628] text-[#FAF7F0] text-xs font-bold cursor-pointer shrink-0"
                      >
                        <Video className="w-4 h-4" />
                        <span>دخول غرفة الحلقة</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="font-display text-xl font-bold text-[#0D4A38]">تقدم الورد اليومي</h3>
                <p className="text-xs text-[#5B6860] mt-1">
                  السورة الأخيرة: سورة رقم {quranState.lastSurah} · الآية {quranState.lastAyah} · إنجاز اليوم: {quranState.completedToday}/{quranState.targetVersesPerDay} آيات
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('quran')}
                className="px-5 py-2.5 rounded-lg bg-[#0D4A38] text-[#FAF7F0] text-xs font-bold hover:bg-[#083628] cursor-pointer shrink-0"
              >
                متابعة القراءة والحفظ
              </button>
            </div>
          </div>
        )}

        {/* COURSES & PROTECTED MATERIALS */}
        {tab === 'courses' && (
          <div className="space-y-6">
            <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-2xl font-bold text-[#0D4A38]">طلبات الالتحاق والاشتراكات</h2>
                <button
                  type="button"
                  onClick={() => openEnrollmentDrawer('noor-albayan')}
                  className="px-4 py-2 rounded-lg bg-[#0D4A38] text-[#FAF7F0] text-xs font-bold cursor-pointer"
                >
                  + طلب التحاق جديد
                </button>
              </div>
              {enrollments.length === 0 ? (
                <p className="text-sm text-[#5B6860]">لم تقدّم أي طلب التحاق بعد.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {enrollments.map((enr) => {
                    const course = courseById.get(enr.course_id);
                    const assignedTeacher = enr.teacher_id ? teacherById.get(enr.teacher_id) : null;
                    return (
                      <div key={enr.id} className="p-4 rounded-xl border border-[#E2D9C5] bg-[#FAF7F0] space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-bold text-[#18201C]">{course?.title || enr.course_id}</h3>
                          <span className="text-xs font-semibold px-2 py-0.5 rounded bg-[#E9F5EE] text-[#0D4A38]">
                            {enr.status === 'pending'
                              ? 'قيد المراجعة'
                              : enr.status === 'approved'
                              ? 'نشط'
                              : enr.status === 'completed'
                              ? 'مكتمل'
                              : enr.status === 'suspended'
                              ? 'معلق'
                              : 'مرفوض'}
                          </span>
                        </div>
                        <p className="text-xs text-[#5B6860]">
                          المعلم المسؤول: {assignedTeacher?.full_name || 'سيتم التعيين عند الاعتماد'}
                        </p>
                        <p className="text-xs text-[#5B6860] tabular-nums">
                          الحصص المتبقية: {enr.remaining_lessons} من {enr.total_lessons} · الرسوم: {enr.price_egp} ج.م
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-2xl font-bold text-[#0D4A38]">المواد التعليمية المتاحة لك</h2>
              {courseMaterials.length === 0 ? (
                <p className="text-sm text-[#5B6860]">
                  لا توجد مواد تعليمية مفعّلة لك حالياً. تظهر المواد تلقائياً فور اعتماد اشتراكك في الدورة.
                </p>
              ) : (
                <div className="space-y-3">
                  {courseMaterials.map((mat) => (
                    <div
                      key={mat.id}
                      className="p-4 rounded-xl border border-[#E2D9C5] bg-[#FAF7F0] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <FileText className="w-4 h-4 text-[#0D4A38]" />
                          <h3 className="font-bold text-sm text-[#18201C]">{mat.title}</h3>
                        </div>
                        <p className="text-xs text-[#5B6860]">
                          {courseById.get(mat.course_id)?.title} · درس رقم {mat.lesson_order}
                        </p>
                        {mat.summary && <p className="text-xs text-[#4B5851]">{mat.summary}</p>}
                      </div>
                      {(mat.storage_path || mat.content_url) && (
                        <button
                          type="button"
                          onClick={() => void handleOpenMaterial(mat.storage_path, mat.content_url)}
                          className="px-4 py-2 rounded-lg bg-[#0D4A38] text-[#FAF7F0] text-xs font-semibold hover:bg-[#083628] cursor-pointer shrink-0"
                        >
                          فتح المادة
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* LESSONS & ATTENDANCE */}
        {tab === 'lessons' && (
          <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-2xl font-bold text-[#0D4A38]">سجل الحصص والحضور وملاحظات المعلم</h2>
            {lessons.length === 0 ? (
              <p className="text-sm text-[#5B6860]">لا توجد حصص مسجلة بعد.</p>
            ) : (
              <div className="space-y-3">
                {lessons.map((lesson) => (
                  <div key={lesson.id} className="p-4 rounded-xl border border-[#E2D9C5] bg-[#FAF7F0] space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-bold text-[#18201C]">{lesson.lessonTitle}</h3>
                        <p className="text-xs text-[#5B6860]">
                          {lesson.dateLabel} · {lesson.timeLabel} · المعلم: {lesson.teacherName}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs px-2.5 py-1 rounded bg-white border border-[#E2D9C5]">
                          {lesson.status === 'completed'
                            ? lesson.attendanceStatus === 'present'
                              ? 'حاضر'
                              : 'غائب'
                            : 'مجدولة'}
                        </span>
                        {lesson.status !== 'completed' && lesson.status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={() => openClassroomModal(lesson)}
                            className="px-3 py-1.5 rounded-lg bg-[#0D4A38] text-[#FAF7F0] text-xs font-semibold cursor-pointer"
                          >
                            دخول الحلقة
                          </button>
                        )}
                      </div>
                    </div>
                    {lesson.tajweedNote && (
                      <p className="text-xs text-[#18201C] bg-white p-2.5 rounded-lg border border-[#E2D9C5]">
                        <strong>ملاحظة التجويد:</strong> {lesson.tajweedNote}
                      </p>
                    )}
                    {lesson.nextAssignment && (
                      <p className="text-xs text-[#0D4A38] bg-[#E9F5EE] p-2.5 rounded-lg">
                        <strong>الواجب القادم:</strong> {lesson.nextAssignment}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* NOTIFICATIONS */}
        {tab === 'notifications' && (
          <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-2xl font-bold text-[#0D4A38]">الإشعارات</h2>
            {notifications.length === 0 ? (
              <p className="text-sm text-[#5B6860]">لا توجد إشعارات حالياً.</p>
            ) : (
              <div className="space-y-3">
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`p-4 rounded-xl border ${
                      n.is_read ? 'bg-[#FAF7F0] border-[#E2D9C5]' : 'bg-[#F3FAF6] border-[#A7D3B9]'
                    } flex items-start justify-between gap-3`}
                  >
                    <div className="space-y-1">
                      <h3 className="text-sm font-bold text-[#18201C]">{n.title}</h3>
                      <p className="text-xs text-[#4B5851] leading-6">{n.body}</p>
                      <p className="text-[11px] text-[#6B7670]">
                        {new Date(n.created_at).toLocaleString('ar-EG')}
                      </p>
                    </div>
                    {!n.is_read && (
                      <button
                        type="button"
                        onClick={() => void markNotificationRead(n.id)}
                        className="inline-flex items-center gap-1 text-xs text-[#0D4A38] font-semibold cursor-pointer shrink-0"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>تمت القراءة</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* SETTINGS */}
        {tab === 'settings' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <form
              onSubmit={handleSaveProfile}
              className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4"
            >
              <h2 className="font-display text-2xl font-bold text-[#0D4A38]">تحديث البيانات الشخصية</h2>
              {settingsMsg && (
                <div className="p-3 rounded-lg bg-[#E9F5EE] text-xs text-[#0D4A38]">{settingsMsg}</div>
              )}
              {settingsErr && (
                <div className="p-3 rounded-lg bg-[#FDF0F0] text-xs text-[#8B2525]">{settingsErr}</div>
              )}
              <div>
                <label className="block text-xs font-semibold mb-1">الاسم الكامل</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-[#DFD5C0] bg-white text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">رقم الهاتف</label>
                <input
                  type="tel"
                  dir="ltr"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-[#DFD5C0] bg-white text-sm text-left"
                />
              </div>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-lg bg-[#0D4A38] text-[#FAF7F0] text-xs font-bold cursor-pointer"
              >
                حفظ التغييرات
              </button>
            </form>

            <form
              onSubmit={handleSavePassword}
              className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4"
            >
              <h2 className="font-display text-2xl font-bold text-[#0D4A38]">تغيير كلمة المرور</h2>
              <div>
                <label className="block text-xs font-semibold mb-1">كلمة المرور الجديدة</label>
                <input
                  type="password"
                  minLength={8}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="8 أحرف على الأقل"
                  className="w-full px-3.5 py-2 rounded-lg border border-[#DFD5C0] bg-white text-sm"
                />
              </div>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-lg bg-[#0D4A38] text-[#FAF7F0] text-xs font-bold cursor-pointer"
              >
                تحديث كلمة المرور
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
