import React, { useMemo, useState } from 'react';
import {
  Bell,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  LogOut,
  MessageSquare,
  Plus,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import { useAcademy } from '../context/AcademyContext';
import { CourseId, CourseMaterialKind, ProfileRecord } from '../types/academy';

type TeacherTab =
  | 'requests'
  | 'invite-teacher'
  | 'students'
  | 'enrollments'
  | 'materials'
  | 'lessons'
  | 'inquiries'
  | 'notifications';

export const TeacherDashboard: React.FC = () => {
  const {
    profile,
    courses,
    students,
    teachers,
    invitations,
    approvalLogs,
    enrollments,
    courseMaterials,
    lessons,
    inquiries,
    notifications,
    agoraUsage,
    decideStudentAccount,
    createTeacherInvitation,
    revokeTeacherInvitation,
    approveEnrollment,
    updateEnrollmentStatus,
    createLesson,
    completeLesson,
    createCourseMaterial,
    deleteCourseMaterial,
    updateInquiryStatus,
    markNotificationRead,
    openClassroomModal,
    signOut,
    navigate,
  } = useAcademy();

  const [tab, setTab] = useState<TeacherTab>('requests');
  const [bannerMsg, setBannerMsg] = useState('');
  const [bannerErr, setBannerErr] = useState('');

  // Student decision notes
  const [decisionNotes, setDecisionNotes] = useState<Record<string, string>>({});

  // Invite teacher state
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteDays, setInviteDays] = useState(7);
  const [generatedInviteUrl, setGeneratedInviteUrl] = useState('');
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Enrollment approval modal-less inline state
  const [selectedEnrollId, setSelectedEnrollId] = useState<string | null>(null);
  const [enrollPayAmount, setEnrollPayAmount] = useState(250);
  const [enrollFirstDate, setEnrollFirstDate] = useState('');
  const [enrollFirstTime, setEnrollFirstTime] = useState('');

  // Create lesson state
  const [lessonCourseId, setLessonCourseId] = useState<CourseId>('noor-albayan');
  const [lessonStudentId, setLessonStudentId] = useState('');
  const [lessonTitle, setLessonTitle] = useState('');
  const [lessonDate, setLessonDate] = useState('');
  const [lessonTime, setLessonTime] = useState('');
  const [lessonType, setLessonType] = useState<'one_to_one' | 'group'>('one_to_one');

  // Complete lesson state
  const [completingLessonId, setCompletingLessonId] = useState<string | null>(null);
  const [completeAttendance, setCompleteAttendance] = useState<'present' | 'absent'>('present');
  const [completeNote, setCompleteNote] = useState('');
  const [completeAssignment, setCompleteAssignment] = useState('');

  // Material upload state
  const [matCourseId, setMatCourseId] = useState<CourseId>('noor-albayan');
  const [matTitle, setMatTitle] = useState('');
  const [matOrder, setMatOrder] = useState(1);
  const [matType, setMatType] = useState<CourseMaterialKind>('pdf_resource');
  const [matSummary, setMatSummary] = useState('');
  const [matUrl, setMatUrl] = useState('');
  const [matFile, setMatFile] = useState<File | null>(null);

  const courseById = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);
  const profileById = useMemo(() => {
    const map = new Map<string, ProfileRecord>();
    students.forEach((s) => map.set(s.id, s));
    teachers.forEach((t) => map.set(t.id, t));
    return map;
  }, [students, teachers]);

  const pendingStudents = students.filter((s) => s.account_status === 'pending');
  const approvedStudents = students.filter((s) => s.account_status === 'approved');
  const unreadNotifs = notifications.filter((n) => !n.is_read).length;

  const flash = (ok: boolean, msg: string) => {
    if (ok) {
      setBannerMsg(msg);
      setBannerErr('');
    } else {
      setBannerErr(msg);
      setBannerMsg('');
    }
  };

  const handleDecision = async (
    studentId: string,
    action: 'approve' | 'reject' | 'suspend' | 'reactivate'
  ) => {
    const note = (decisionNotes[studentId] || '').trim();
    const res = await decideStudentAccount(studentId, action, note);
    if (!res.ok) flash(false, res.error || 'تعذر تنفيذ القرار.');
    else {
      const label =
        action === 'approve'
          ? 'تم قبول الطالب وتفعيل حسابه بنجاح.'
          : action === 'reject'
          ? 'تم رفض طلب الطالب وتحديث سجله.'
          : action === 'suspend'
          ? 'تم إيقاف حساب الطالب مؤقتاً.'
          : 'تم إعادة تفعيل حساب الطالب.';
      flash(true, label);
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneratedInviteUrl('');
    const res = await createTeacherInvitation(inviteEmail.trim(), inviteName.trim(), inviteDays);
    if (!res.ok) {
      flash(false, res.error || 'تعذر إنشاء رابط الدعوة.');
      return;
    }
    setGeneratedInviteUrl(res.inviteUrl || '');
    setInviteEmail('');
    setInviteName('');
    flash(true, res.message || 'تم إنشاء رابط الدعوة بنجاح.');
  };

  const handleCopyInvite = async () => {
    if (!generatedInviteUrl) return;
    try {
      await navigator.clipboard.writeText(generatedInviteUrl);
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleApproveEnrollment = async (enrollmentId: string) => {
    const res = await approveEnrollment(enrollmentId, {
      teacherId: profile?.id,
      amountPaidEgp: enrollPayAmount,
      firstLessonDate: enrollFirstDate,
      firstLessonTime: enrollFirstTime,
    });
    if (!res.ok) flash(false, res.error || 'تعذر اعتماد الطلب.');
    else {
      setSelectedEnrollId(null);
      setEnrollFirstDate('');
      setEnrollFirstTime('');
      flash(true, 'تم اعتماد الاشتراك وتفعيل صلاحية الوصول للمحتوى.');
    }
  };

  const handleCreateLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lessonStudentId) {
      flash(false, 'يرجى اختيار طالب معتمد أولاً.');
      return;
    }
    const res = await createLesson({
      courseId: lessonCourseId,
      studentId: lessonStudentId,
      studentIds: [lessonStudentId],
      lessonType,
      lessonTitle: lessonTitle.trim(),
      dateLabel: lessonDate.trim(),
      timeLabel: lessonTime.trim(),
    });
    if (!res.ok) flash(false, res.error || 'تعذر جدولة الحصة.');
    else {
      setLessonTitle('');
      setLessonDate('');
      setLessonTime('');
      flash(true, 'تمت جدولة الحصة وإشعار الطالب.');
    }
  };

  const handleCompleteLesson = async (lessonId: string) => {
    const res = await completeLesson(lessonId, {
      attendanceStatus: completeAttendance,
      tajweedNote: completeNote,
      nextAssignment: completeAssignment,
    });
    if (!res.ok) flash(false, res.error || 'تعذر حفظ نتيجة الحصة.');
    else {
      setCompletingLessonId(null);
      setCompleteNote('');
      setCompleteAssignment('');
      flash(true, 'تم إنهاء الحصة وتوثيق الحضور والملاحظات.');
    }
  };

  const handleUploadMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await createCourseMaterial(
      {
        courseId: matCourseId,
        title: matTitle,
        lessonOrder: matOrder,
        materialType: matType,
        summary: matSummary,
        contentUrl: matUrl,
        published: true,
      },
      matFile
    );
    if (!res.ok) flash(false, res.error || 'تعذر حفظ المادة التعليمية.');
    else {
      setMatTitle('');
      setMatSummary('');
      setMatUrl('');
      setMatFile(null);
      flash(true, 'تم رفع المادة التعليمية المحمية بنجاح.');
    }
  };

  const usagePercent = agoraUsage
    ? Math.min(100, Math.round((agoraUsage.usedMinutes / Math.max(1, agoraUsage.monthlyLimitMinutes)) * 100))
    : 0;

  return (
    <div className="min-h-[80vh] bg-[#FAF7F0] py-8 px-4 sm:px-8">
      <div className="max-w-[1320px] mx-auto space-y-6">
        {/* Header */}
        <div className="bg-[#0D4A38] text-[#FAF7F0] rounded-2xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-[#DFC99B]">لوحة المدرس المعتمدة</p>
            <h1 className="font-display text-3xl font-bold">{profile?.full_name}</h1>
            <p className="text-xs text-[#FAF7F0]/80">{profile?.email}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="bg-[#083628] border border-[#DFC99B]/30 rounded-xl px-4 py-2 text-xs">
              <span className="text-[#DFC99B] block">استهلاك البث الشهري (Agora)</span>
              <span className="font-bold tabular-nums">
                {agoraUsage?.usedMinutes ?? 0} / {agoraUsage?.monthlyLimitMinutes ?? 9500} دقيقة ({usagePercent}%)
              </span>
            </div>
            <button
              type="button"
              onClick={() => navigate('quran')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#DFC99B] text-[#14251C] text-xs font-bold hover:bg-[#E7D4AD] cursor-pointer"
            >
              <BookOpen className="w-4 h-4" />
              <span>المصحف</span>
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

        {/* Summary KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-xl p-4">
            <p className="text-xs text-[#5B6860]">طلبات طلاب بانتظار المراجعة</p>
            <p className="text-2xl font-bold text-[#B88E44] mt-1 tabular-nums">{pendingStudents.length}</p>
          </div>
          <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-xl p-4">
            <p className="text-xs text-[#5B6860]">الطلاب المعتمدون</p>
            <p className="text-2xl font-bold text-[#0D4A38] mt-1 tabular-nums">{approvedStudents.length}</p>
          </div>
          <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-xl p-4">
            <p className="text-xs text-[#5B6860]">المدرسون المعتمدون</p>
            <p className="text-2xl font-bold text-[#0D4A38] mt-1 tabular-nums">{teachers.length}</p>
          </div>
          <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-xl p-4">
            <p className="text-xs text-[#5B6860]">إجمالي الحصص المسجلة</p>
            <p className="text-2xl font-bold text-[#0D4A38] mt-1 tabular-nums">{lessons.length}</p>
          </div>
        </div>

        {/* Flash Messages */}
        {bannerMsg && (
          <div className="p-3.5 rounded-xl bg-[#E9F5EE] border border-[#A7D3B9] text-sm text-[#0D4A38] flex items-center justify-between">
            <span>{bannerMsg}</span>
            <button type="button" onClick={() => setBannerMsg('')} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {bannerErr && (
          <div className="p-3.5 rounded-xl bg-[#FDF0F0] border border-[#E5B8B8] text-sm text-[#8B2525] flex items-center justify-between">
            <span>{bannerErr}</span>
            <button type="button" onClick={() => setBannerErr('')} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-[#E2D9C5] pb-2">
          {[
            { id: 'requests' as const, label: `طلبات تسجيل الطلاب (${pendingStudents.length})`, icon: UserCheck },
            { id: 'invite-teacher' as const, label: 'إضافة مدرس جديد', icon: UserPlus },
            { id: 'students' as const, label: 'الطلاب', icon: Users },
            { id: 'enrollments' as const, label: `الاشتراكات (${enrollments.length})`, icon: BookOpen },
            { id: 'materials' as const, label: 'المواد التعليمية', icon: FileText },
            { id: 'lessons' as const, label: 'الحصص و Agora', icon: Calendar },
            { id: 'inquiries' as const, label: `الرسائل (${inquiries.length})`, icon: MessageSquare },
            {
              id: 'notifications' as const,
              label: `الإشعارات${unreadNotifs > 0 ? ` (${unreadNotifs})` : ''}`,
              icon: Bell,
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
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

        {/* 1. طلبات تسجيل الطلاب */}
        {tab === 'requests' && (
          <div className="space-y-6">
            <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-2xl font-bold text-[#0D4A38]">طلبات تسجيل الطلاب</h2>
              {pendingStudents.length === 0 ? (
                <p className="text-sm text-[#5B6860]">لا توجد طلبات طلاب بانتظار المراجعة حالياً.</p>
              ) : (
                <div className="space-y-4">
                  {pendingStudents.map((st) => (
                    <div
                      key={st.id}
                      className="p-4 rounded-xl border border-[#DFC99B] bg-[#FAF7F0] space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div className="space-y-1">
                          <h3 className="font-bold text-base text-[#18201C]">{st.full_name}</h3>
                          <p className="text-xs text-[#4B5851]" dir="ltr">
                            {st.email}
                          </p>
                          <p className="text-xs text-[#4B5851]">
                            الهاتف: <span dir="ltr">{st.phone || 'غير محدد'}</span> · تاريخ التسجيل:{' '}
                            {new Date(st.created_at).toLocaleDateString('ar-EG')}
                          </p>
                          {(st.age_group || st.learning_level) && (
                            <p className="text-xs text-[#5B6860]">
                              {st.age_group} {st.learning_level ? `— ${st.learning_level}` : ''}
                            </p>
                          )}
                        </div>
                        <span className="self-start text-xs font-bold px-2.5 py-1 rounded bg-[#FBF1DC] text-[#9A7126]">
                          قيد المراجعة
                        </span>
                      </div>

                      <input
                        type="text"
                        placeholder="ملاحظة اختيارية عند القبول أو سبب الرفض..."
                        value={decisionNotes[st.id] || ''}
                        onChange={(e) =>
                          setDecisionNotes((prev) => ({ ...prev, [st.id]: e.target.value }))
                        }
                        className="w-full px-3.5 py-2 rounded-lg border border-[#DFD5C0] bg-white text-xs"
                      />

                      <div className="flex flex-wrap gap-2.5">
                        <button
                          type="button"
                          onClick={() => void handleDecision(st.id, 'approve')}
                          className="px-5 py-2 rounded-lg bg-[#0D4A38] hover:bg-[#083628] text-[#FAF7F0] text-xs font-bold cursor-pointer"
                        >
                          قبول الطالب
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDecision(st.id, 'reject')}
                          className="px-5 py-2 rounded-lg bg-[#FDF0F0] hover:bg-[#F8DDDD] border border-[#E5B8B8] text-[#8B2525] text-xs font-bold cursor-pointer"
                        >
                          رفض الطالب
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {approvalLogs.length > 0 && (
              <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-3">
                <h3 className="font-display text-xl font-bold text-[#0D4A38]">سجل قرارات الموافقة والرفض</h3>
                <div className="space-y-2">
                  {approvalLogs.slice(0, 15).map((log) => (
                    <div key={log.id} className="text-xs p-3 rounded-lg bg-[#FAF7F0] border border-[#E2D9C5] flex flex-wrap justify-between gap-2">
                      <span>
                        الطالب: <strong>{profileById.get(log.student_id)?.full_name || log.student_id}</strong> — من{' '}
                        {log.previous_status} إلى <strong>{log.new_status}</strong>
                        {log.note ? ` (${log.note})` : ''}
                      </span>
                      <span className="text-[#6B7670]">{new Date(log.created_at).toLocaleString('ar-EG')}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 2. إضافة مدرس جديد (دعوات حصرية) */}
        {tab === 'invite-teacher' && (
          <div className="space-y-6">
            <form
              onSubmit={handleCreateInvite}
              className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4"
            >
              <div>
                <h2 className="font-display text-2xl font-bold text-[#0D4A38]">إضافة مدرس جديد عبر دعوة حصرية</h2>
                <p className="text-xs text-[#5B6860] mt-1">
                  يُولّد رابط دعوة فريد ومشفّر (SHA-256) صالح لمرة واحدة فقط ومرتبط بالبريد الإلكتروني للمدرس المدعو.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">اسم المدرس (اختياري)</label>
                  <input
                    type="text"
                    value={inviteName}
                    onChange={(e) => setInviteName(e.target.value)}
                    placeholder="أ. محمد أحمد"
                    className="w-full px-3.5 py-2 rounded-lg border border-[#DFD5C0] bg-white text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">البريد الإلكتروني للمدرس *</label>
                  <input
                    type="email"
                    required
                    dir="ltr"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="teacher@example.com"
                    className="w-full px-3.5 py-2 rounded-lg border border-[#DFD5C0] bg-white text-sm text-left"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">مدة صلاحية الدعوة (أيام)</label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={inviteDays}
                    onChange={(e) => setInviteDays(Number(e.target.value))}
                    className="w-full px-3.5 py-2 rounded-lg border border-[#DFD5C0] bg-white text-sm"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0D4A38] hover:bg-[#083628] text-[#FAF7F0] text-xs font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>إنشاء رابط دعوة لمرة واحدة</span>
              </button>

              {generatedInviteUrl && (
                <div className="p-4 rounded-xl bg-[#F3FAF6] border border-[#A7D3B9] space-y-2">
                  <p className="text-xs font-bold text-[#0D4A38]">
                    انسخ هذا الرابط وأرسله للمدرس (لن يظهر مرة أخرى لأسباب أمنية):
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      readOnly
                      dir="ltr"
                      value={generatedInviteUrl}
                      className="flex-1 px-3 py-2 rounded-lg border border-[#C6DFCF] bg-white text-xs text-left"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCopyInvite()}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#0D4A38] text-[#FAF7F0] text-xs font-bold cursor-pointer shrink-0"
                    >
                      {copiedInvite ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                      <span>{copiedInvite ? 'تم النسخ' : 'نسخ الرابط'}</span>
                    </button>
                  </div>
                </div>
              )}
            </form>

            <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4">
              <h3 className="font-display text-xl font-bold text-[#0D4A38]">سجل الدعوات الصادرة</h3>
              {invitations.length === 0 ? (
                <p className="text-sm text-[#5B6860]">لم تصدر أي دعوات بعد.</p>
              ) : (
                <div className="space-y-2.5">
                  {invitations.map((inv) => (
                    <div
                      key={inv.id}
                      className="p-3.5 rounded-xl bg-[#FAF7F0] border border-[#E2D9C5] flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-0.5">
                        <p className="font-bold text-[#18201C]">
                          {inv.invited_name || 'مدرس مدعو'} — <span dir="ltr">{inv.email}</span>
                        </p>
                        <p className="text-[#5B6860]">
                          الحالة:{' '}
                          <strong>
                            {inv.status === 'pending'
                              ? 'صالحة بانتظار الاستخدام'
                              : inv.status === 'accepted'
                              ? 'تم الاستخدام'
                              : inv.status === 'revoked'
                              ? 'ملغاة'
                              : 'منتهية الصلاحية'}
                          </strong>{' '}
                          · تنتهي: {new Date(inv.expires_at).toLocaleDateString('ar-EG')}
                        </p>
                      </div>
                      {inv.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => void revokeTeacherInvitation(inv.id)}
                          className="px-3 py-1.5 rounded-lg bg-[#FDF0F0] border border-[#E5B8B8] text-[#8B2525] font-semibold cursor-pointer"
                        >
                          إلغاء الدعوة
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 3. الطلاب */}
        {tab === 'students' && (
          <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-2xl font-bold text-[#0D4A38]">جميع حسابات الطلاب</h2>
            {students.length === 0 ? (
              <p className="text-sm text-[#5B6860]">لا يوجد طلاب مسجلون بعد.</p>
            ) : (
              <div className="space-y-3">
                {students.map((st) => (
                  <div
                    key={st.id}
                    className="p-4 rounded-xl bg-[#FAF7F0] border border-[#E2D9C5] flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5 text-xs">
                      <p className="font-bold text-sm text-[#18201C]">{st.full_name}</p>
                      <p className="text-[#4B5851]" dir="ltr">
                        {st.email}
                      </p>
                      <p className="text-[#5B6860]">
                        الحالة: <strong>{st.account_status}</strong> · الهاتف: {st.phone || '—'}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {st.account_status === 'approved' && (
                        <button
                          type="button"
                          onClick={() => void handleDecision(st.id, 'suspend')}
                          className="px-3 py-1.5 rounded-lg border border-[#E5B8B8] bg-[#FDF0F0] text-[#8B2525] text-xs font-semibold cursor-pointer"
                        >
                          إيقاف مؤقت
                        </button>
                      )}
                      {(st.account_status === 'suspended' || st.account_status === 'rejected') && (
                        <button
                          type="button"
                          onClick={() => void handleDecision(st.id, 'reactivate')}
                          className="px-3 py-1.5 rounded-lg bg-[#0D4A38] text-[#FAF7F0] text-xs font-semibold cursor-pointer"
                        >
                          إعادة التفعيل
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 4. الاشتراكات */}
        {tab === 'enrollments' && (
          <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-2xl font-bold text-[#0D4A38]">طلبات الالتحاق والاشتراكات</h2>
            {enrollments.length === 0 ? (
              <p className="text-sm text-[#5B6860]">لا توجد طلبات التحاق حالياً.</p>
            ) : (
              <div className="space-y-4">
                {enrollments.map((enr) => (
                  <div key={enr.id} className="p-4 rounded-xl bg-[#FAF7F0] border border-[#E2D9C5] space-y-3">
                    <div className="flex flex-wrap justify-between gap-2">
                      <div>
                        <h3 className="font-bold text-[#18201C]">
                          {profileById.get(enr.student_id)?.full_name || 'طالب'} —{' '}
                          {courseById.get(enr.course_id)?.title || enr.course_id}
                        </h3>
                        <p className="text-xs text-[#5B6860]">
                          الحالة: <strong>{enr.status}</strong> · الحصص المتبقية: {enr.remaining_lessons}/{enr.total_lessons} · الدفع: {enr.payment_status}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        {enr.status === 'pending' && (
                          <>
                            <button
                              type="button"
                              onClick={() => setSelectedEnrollId(enr.id)}
                              className="px-4 py-1.5 rounded-lg bg-[#0D4A38] text-[#FAF7F0] text-xs font-bold cursor-pointer"
                            >
                              اعتماد الاشتراك
                            </button>
                            <button
                              type="button"
                              onClick={() => void updateEnrollmentStatus(enr.id, 'rejected')}
                              className="px-3 py-1.5 rounded-lg bg-[#FDF0F0] border border-[#E5B8B8] text-[#8B2525] text-xs font-semibold cursor-pointer"
                            >
                              رفض
                            </button>
                          </>
                        )}
                        {enr.status === 'approved' && (
                          <button
                            type="button"
                            onClick={() => void updateEnrollmentStatus(enr.id, 'suspended')}
                            className="px-3 py-1.5 rounded-lg bg-[#FDF0F0] border border-[#E5B8B8] text-[#8B2525] text-xs font-semibold cursor-pointer"
                          >
                            تعليق
                          </button>
                        )}
                      </div>
                    </div>

                    {selectedEnrollId === enr.id && (
                      <div className="p-3.5 rounded-xl bg-white border border-[#DFC99B] grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                        <div>
                          <label className="block text-[11px] font-semibold mb-1">المبلغ المدفوع (ج.م)</label>
                          <input
                            type="number"
                            min={0}
                            value={enrollPayAmount}
                            onChange={(e) => setEnrollPayAmount(Number(e.target.value))}
                            className="w-full px-3 py-1.5 rounded border border-[#DFD5C0] text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold mb-1">تاريخ أول حصة (اختياري)</label>
                          <input
                            type="text"
                            placeholder="مثال: السبت 20 مايو"
                            value={enrollFirstDate}
                            onChange={(e) => setEnrollFirstDate(e.target.value)}
                            className="w-full px-3 py-1.5 rounded border border-[#DFD5C0] text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold mb-1">الوقت (اختياري)</label>
                          <input
                            type="text"
                            placeholder="مثال: 6:00 مساءً"
                            value={enrollFirstTime}
                            onChange={(e) => setEnrollFirstTime(e.target.value)}
                            className="w-full px-3 py-1.5 rounded border border-[#DFD5C0] text-xs"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleApproveEnrollment(enr.id)}
                          className="px-4 py-2 rounded-lg bg-[#0D4A38] text-[#FAF7F0] text-xs font-bold cursor-pointer"
                        >
                          تأكيد الاعتماد
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 5. المواد التعليمية المحمية */}
        {tab === 'materials' && (
          <div className="space-y-6">
            <form
              onSubmit={handleUploadMaterial}
              className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4"
            >
              <h2 className="font-display text-2xl font-bold text-[#0D4A38]">إضافة مادة تعليمية محمية</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <select
                  value={matCourseId}
                  onChange={(e) => setMatCourseId(e.target.value as CourseId)}
                  className="px-3.5 py-2 rounded-lg border border-[#DFD5C0] bg-white text-sm"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  placeholder="عنوان المادة"
                  value={matTitle}
                  onChange={(e) => setMatTitle(e.target.value)}
                  className="px-3.5 py-2 rounded-lg border border-[#DFD5C0] bg-white text-sm"
                />
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={1}
                    value={matOrder}
                    onChange={(e) => setMatOrder(Number(e.target.value))}
                    className="w-20 px-3 py-2 rounded-lg border border-[#DFD5C0] bg-white text-sm"
                    placeholder="ترتيب"
                  />
                  <select
                    value={matType}
                    onChange={(e) => setMatType(e.target.value as CourseMaterialKind)}
                    className="flex-1 px-3 py-2 rounded-lg border border-[#DFD5C0] bg-white text-sm"
                  >
                    <option value="pdf_resource">PDF / مذكرة</option>
                    <option value="lesson_guide">دليل درس</option>
                    <option value="audio_drill">تدريب صوتي</option>
                    <option value="assignment">واجب</option>
                  </select>
                </div>
              </div>
              <textarea
                rows={2}
                placeholder="ملخص قصير للمادة..."
                value={matSummary}
                onChange={(e) => setMatSummary(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg border border-[#DFD5C0] bg-white text-sm"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <input
                  type="file"
                  accept=".pdf,.mp3,.m4a,.wav,.png,.jpg,.jpeg,.webp"
                  onChange={(e) => setMatFile(e.target.files?.[0] || null)}
                  className="text-xs"
                />
                <input
                  type="url"
                  dir="ltr"
                  placeholder="أو رابط خارجي آمن https://..."
                  value={matUrl}
                  onChange={(e) => setMatUrl(e.target.value)}
                  className="px-3.5 py-2 rounded-lg border border-[#DFD5C0] bg-white text-sm text-left"
                />
              </div>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-lg bg-[#0D4A38] text-[#FAF7F0] text-xs font-bold cursor-pointer"
              >
                حفظ ورفع المادة
              </button>
            </form>

            <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-3">
              <h3 className="font-display text-xl font-bold text-[#0D4A38]">المواد المضافة ({courseMaterials.length})</h3>
              {courseMaterials.map((mat) => (
                <div key={mat.id} className="p-3.5 rounded-xl bg-[#FAF7F0] border border-[#E2D9C5] flex items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-bold text-sm text-[#18201C]">{mat.title}</p>
                    <p className="text-[#5B6860]">
                      {courseById.get(mat.course_id)?.title} · درس {mat.lesson_order}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void deleteCourseMaterial(mat)}
                    className="p-2 rounded-lg text-[#8B2525] hover:bg-[#FDF0F0] cursor-pointer"
                    aria-label="حذف المادة"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 6. الحصص وحلقات Agora */}
        {tab === 'lessons' && (
          <div className="space-y-6">
            <form
              onSubmit={handleCreateLesson}
              className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4"
            >
              <h2 className="font-display text-2xl font-bold text-[#0D4A38]">جدولة حصة جديدة</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <select
                  value={lessonStudentId}
                  onChange={(e) => setLessonStudentId(e.target.value)}
                  required
                  className="px-3.5 py-2 rounded-lg border border-[#DFD5C0] bg-white text-sm"
                >
                  <option value="">اختر طالباً معتمداً...</option>
                  {approvedStudents.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.full_name}
                    </option>
                  ))}
                </select>
                <select
                  value={lessonCourseId}
                  onChange={(e) => setLessonCourseId(e.target.value as CourseId)}
                  className="px-3.5 py-2 rounded-lg border border-[#DFD5C0] bg-white text-sm"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
                <select
                  value={lessonType}
                  onChange={(e) => setLessonType(e.target.value as 'one_to_one' | 'group')}
                  className="px-3.5 py-2 rounded-lg border border-[#DFD5C0] bg-white text-sm"
                >
                  <option value="one_to_one">حلقة فردية</option>
                  <option value="group">حلقة جماعية</option>
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <input
                  type="text"
                  required
                  placeholder="عنوان الحصة"
                  value={lessonTitle}
                  onChange={(e) => setLessonTitle(e.target.value)}
                  className="px-3.5 py-2 rounded-lg border border-[#DFD5C0] bg-white text-sm"
                />
                <input
                  type="text"
                  required
                  placeholder="التاريخ (مثال: الثلاثاء 23 مايو)"
                  value={lessonDate}
                  onChange={(e) => setLessonDate(e.target.value)}
                  className="px-3.5 py-2 rounded-lg border border-[#DFD5C0] bg-white text-sm"
                />
                <input
                  type="text"
                  required
                  placeholder="الوقت (مثال: 7:00 مساءً)"
                  value={lessonTime}
                  onChange={(e) => setLessonTime(e.target.value)}
                  className="px-3.5 py-2 rounded-lg border border-[#DFD5C0] bg-white text-sm"
                />
              </div>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-lg bg-[#0D4A38] text-[#FAF7F0] text-xs font-bold cursor-pointer"
              >
                حفظ وجدولة الحصة
              </button>
            </form>

            <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-3">
              <h3 className="font-display text-xl font-bold text-[#0D4A38]">جدول الحصص</h3>
              {lessons.length === 0 ? (
                <p className="text-sm text-[#5B6860]">لا توجد حصص مجدولة بعد.</p>
              ) : (
                lessons.map((lesson) => (
                  <div key={lesson.id} className="p-4 rounded-xl bg-[#FAF7F0] border border-[#E2D9C5] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-0.5 text-xs">
                        <p className="font-bold text-sm text-[#18201C]">{lesson.lessonTitle}</p>
                        <p className="text-[#5B6860]">
                          الطالب: {lesson.studentName} · {lesson.dateLabel} · {lesson.timeLabel} · الحالة: {lesson.status}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => openClassroomModal(lesson)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0D4A38] text-[#FAF7F0] text-xs font-bold cursor-pointer"
                        >
                          <Video className="w-3.5 h-3.5" />
                          <span>دخول الحلقة</span>
                        </button>
                        {lesson.status !== 'completed' && (
                          <button
                            type="button"
                            onClick={() => setCompletingLessonId(lesson.id)}
                            className="px-3 py-1.5 rounded-lg border border-[#0D4A38] text-[#0D4A38] text-xs font-semibold cursor-pointer"
                          >
                            تسجيل الحضور والإنهاء
                          </button>
                        )}
                      </div>
                    </div>

                    {completingLessonId === lesson.id && (
                      <div className="p-3 rounded-lg bg-white border border-[#DFC99B] space-y-2">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <select
                            value={completeAttendance}
                            onChange={(e) => setCompleteAttendance(e.target.value as 'present' | 'absent')}
                            className="px-3 py-1.5 rounded border border-[#DFD5C0] text-xs"
                          >
                            <option value="present">حاضر</option>
                            <option value="absent">غائب</option>
                          </select>
                          <input
                            type="text"
                            placeholder="ملاحظات التجويد"
                            value={completeNote}
                            onChange={(e) => setCompleteNote(e.target.value)}
                            className="px-3 py-1.5 rounded border border-[#DFD5C0] text-xs"
                          />
                          <input
                            type="text"
                            placeholder="الواجب القادم"
                            value={completeAssignment}
                            onChange={(e) => setCompleteAssignment(e.target.value)}
                            className="px-3 py-1.5 rounded border border-[#DFD5C0] text-xs"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCompleteLesson(lesson.id)}
                          className="px-4 py-1.5 rounded bg-[#0D4A38] text-[#FAF7F0] text-xs font-bold cursor-pointer"
                        >
                          حفظ التقرير وإنهاء الحصة
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* 7. الرسائل */}
        {tab === 'inquiries' && (
          <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-2xl font-bold text-[#0D4A38]">رسائل التواصل والاستفسارات</h2>
            {inquiries.length === 0 ? (
              <p className="text-sm text-[#5B6860]">لا توجد رسائل جديدة.</p>
            ) : (
              <div className="space-y-3">
                {inquiries.map((inq) => (
                  <div key={inq.id} className="p-4 rounded-xl bg-[#FAF7F0] border border-[#E2D9C5] space-y-2 text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="font-bold text-sm text-[#18201C]">{inq.sender_name}</span>
                      <span className="text-[#5B6860]">{inq.status}</span>
                    </div>
                    <p dir="ltr" className="text-right text-[#4B5851]">{inq.sender_email} · {inq.sender_phone}</p>
                    <p className="text-[#18201C] leading-6">{inq.message}</p>
                    {inq.status !== 'replied' && (
                      <button
                        type="button"
                        onClick={() => void updateInquiryStatus(inq.id, 'replied')}
                        className="px-3 py-1 rounded bg-[#0D4A38] text-[#FAF7F0] font-semibold cursor-pointer"
                      >
                        تحديد كمقروء ومجاب عليه
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 8. الإشعارات */}
        {tab === 'notifications' && (
          <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-3">
            <h2 className="font-display text-2xl font-bold text-[#0D4A38]">الإشعارات</h2>
            {notifications.length === 0 ? (
              <p className="text-sm text-[#5B6860]">لا توجد إشعارات.</p>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  className={`p-4 rounded-xl border ${
                    n.is_read ? 'bg-[#FAF7F0] border-[#E2D9C5]' : 'bg-[#F3FAF6] border-[#A7D3B9]'
                  } flex items-start justify-between gap-3 text-xs`}
                >
                  <div>
                    <p className="font-bold text-sm text-[#18201C]">{n.title}</p>
                    <p className="text-[#4B5851] mt-0.5">{n.body}</p>
                  </div>
                  {!n.is_read && (
                    <button
                      type="button"
                      onClick={() => void markNotificationRead(n.id)}
                      className="inline-flex items-center gap-1 text-[#0D4A38] font-bold cursor-pointer shrink-0"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>قراءة</span>
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
};
