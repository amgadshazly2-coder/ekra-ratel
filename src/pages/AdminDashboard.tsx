import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Mail,
  Radio,
  Receipt,
  ShieldCheck,
  Users,
  Video,
} from 'lucide-react';
import { useAcademy } from '../context/AcademyContext';
import { ProtectedRouteGate } from '../components/ProtectedRouteGate';
import { LessonType, ManualPaymentMethod, StudentEnrollment } from '../types/academy';

export const AdminDashboard: React.FC = () => {
  const {
    coursesCatalog,
    enrollments,
    teachers,
    allUsers,
    sessions,
    payments,
    auditLogs,
    inquiries,
    agoraUsage,
    assignTeacherAndSchedule,
    rejectEnrollment,
    updateTeacherApplicationStatus,
    updateUserAccountStatus,
    recordManualPayment,
    syncDefaultCoursesToFirestore,
    toggleCourseActive,
    markInquiryReplied,
    openClassroom,
    updateAgoraQuotaConfig,
    seedDemoRecordsAsAdmin,
  } = useAcademy();

  const [tab, setTab] = useState<
    | 'enrollments'
    | 'classrooms'
    | 'teachers'
    | 'payments'
    | 'accounts'
    | 'courses'
    | 'audit'
    | 'inquiries'
  >('enrollments');

  // Teacher assignment modal state
  const [assigningEnr, setAssigningEnr] = useState<StudentEnrollment | null>(null);
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>('');
  const [lessonDate, setLessonDate] = useState('السبت 26 ديسمبر 2026');
  const [lessonTime, setLessonTime] = useState('6:30 مساءً بتوقيت القاهرة');
  const [assignLessonType, setAssignLessonType] = useState<LessonType>('one_to_one');
  const [extraStudentIds, setExtraStudentIds] = useState<string[]>([]);

  // Agora Quota Form State (10,000 free monthly minutes protection)
  const [quotaLimit, setQuotaLimit] = useState<number>(9500);
  const [alertPercent, setAlertPercent] = useState<number>(80);
  const [hardStopEnabled, setHardStopEnabled] = useState<boolean>(true);

  useEffect(() => {
    if (agoraUsage) {
      setQuotaLimit(agoraUsage.monthlyLimitMinutes);
      setAlertPercent(agoraUsage.alertThresholdPercent);
      setHardStopEnabled(agoraUsage.hardStopEnabled);
    }
  }, [agoraUsage]);

  // Manual payment form state
  const [payEnrollmentId, setPayEnrollmentId] = useState('');
  const [payAmount, setPayAmount] = useState(250);
  const [payMethod, setPayMethod] = useState<ManualPaymentMethod>('vodafone_cash');
  const [payRefNote, setPayRefNote] = useState('');

  const [actionNotice, setActionNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const [demoStudentUidInput, setDemoStudentUidInput] = useState('');
  const [demoTeacherUidInput, setDemoTeacherUidInput] = useState('');

  const approvedTeachers = teachers.filter((t) => t.status === 'approved');
  const pendingEnrollmentsCount = enrollments.filter((e) => e.status === 'pending_review').length;
  const pendingTeachersCount = teachers.filter((t) => t.status === 'pending_interview').length;
  const totalCollectedEgp = payments.reduce((sum, p) => sum + p.amountEgp, 0);

  const handleOpenAssign = (enr: StudentEnrollment) => {
    setAssigningEnr(enr);
    setSelectedTeacherId(enr.assignedTeacherId || approvedTeachers[0]?.id || '');
    setAssignLessonType('one_to_one');
    setExtraStudentIds([]);
    setActionError('');
  };

  const handleConfirmAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assigningEnr || !selectedTeacherId) {
      setActionError('يرجى اعتماد معلم أولاً قبل إسناد الطلاب.');
      return;
    }
    setActionError('');
    const extraCount = extraStudentIds.filter((id) => id !== assigningEnr.studentId).length;
    const label =
      assignLessonType === 'group' && extraCount > 0
        ? `${assigningEnr.studentName} + ${extraCount} طلاب`
        : assigningEnr.studentName;

    await assignTeacherAndSchedule(
      assigningEnr.id,
      selectedTeacherId,
      lessonDate,
      lessonTime,
      assignLessonType,
      assignLessonType === 'group' ? extraStudentIds : [],
      label
    );
    setActionNotice(
      'تم اعتماد الطلب وإسناد المعلم وإنشاء غرفة البث المباشر عبر Agora وتوثيق الإجراء في سجل التدقيق.'
    );
    setAssigningEnr(null);
  };

  const handleSaveAgoraQuota = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError('');
    await updateAgoraQuotaConfig({
      monthlyLimitMinutes: Math.min(10000, Math.max(100, Number(quotaLimit) || 9500)),
      alertThresholdPercent: Math.min(99, Math.max(50, Number(alertPercent) || 80)),
      hardStopEnabled,
    });
    setActionNotice('تم تحديث حد استهلاك دقائق البث المجانية (Agora 10,000 دقيقة) وحفظه في Firestore.');
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = payEnrollmentId || enrollments[0]?.id;
    if (!targetId) {
      setActionError('لا يوجد طلب التحاق محدد.');
      return;
    }
    setActionError('');
    await recordManualPayment({
      enrollmentId: targetId,
      amountEgp: Number(payAmount) || 250,
      paymentMethod: payMethod,
      referenceNote: payRefNote.trim(),
    });
    setPayRefNote('');
    setActionNotice('تم تسجيل السداد اليدوي وتحديث حالة الاشتراك وتوثيق العملية في سجل التدقيق.');
  };

  return (
    <ProtectedRouteGate allowedRoles={['admin']}>
      <div className="py-8 sm:py-12">
        <div className="max-w-[1280px] mx-auto px-5 sm:px-8 space-y-8">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-6 border-b border-[#E2D9C5]">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-[#B88E44]">
                <ShieldCheck className="w-4 h-4" />
                <span>لوحة الإدارة المحمية (RBAC + Audit Trail)</span>
              </div>
              <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#18201C] mt-1">
                إدارة القبول والاشتراكات والتقارير
              </h1>
            </div>

            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#F3EDE0] border border-[#E2D9C5] rounded-xl">
              {[
                { id: 'enrollments', label: `الالتحاق (${pendingEnrollmentsCount})` },
                { id: 'classrooms', label: `فصول الفيديو (${sessions.length})` },
                { id: 'teachers', label: `المعلمون (${pendingTeachersCount})` },
                { id: 'payments', label: 'المدفوعات اليدوية' },
                { id: 'accounts', label: 'الحسابات' },
                { id: 'courses', label: 'الدورات' },
                { id: 'audit', label: 'سجل التدقيق' },
                { id: 'inquiries', label: 'الرسائل' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id as typeof tab)}
                  className={`px-3 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    tab === item.id
                      ? 'bg-[#0D4A38] text-[#FAF7F0]'
                      : 'text-[#4B5851] hover:text-[#18201C]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* KPI Reports & Notifications Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="p-4 bg-[#FFFDF9] border border-[#E2D9C5] rounded-xl">
              <p className="text-xs text-[#4B5851]">طلبات بانتظار الاعتماد</p>
              <p className="text-2xl font-bold text-[#B88E44] tabular-nums mt-1">
                {pendingEnrollmentsCount}
              </p>
            </div>
            <div className="p-4 bg-[#FFFDF9] border border-[#E2D9C5] rounded-xl">
              <p className="text-xs text-[#4B5851]">المعلمون المعتمدون</p>
              <p className="text-2xl font-bold text-[#0D4A38] tabular-nums mt-1">
                {approvedTeachers.length}
              </p>
            </div>
            <div className="p-4 bg-[#FFFDF9] border border-[#E2D9C5] rounded-xl">
              <p className="text-xs text-[#4B5851]">الحصص المجدولة/المكتملة</p>
              <p className="text-2xl font-bold text-[#0D4A38] tabular-nums mt-1">
                {sessions.length}
              </p>
            </div>
            <div className="p-4 bg-[#FFFDF9] border border-[#E2D9C5] rounded-xl">
              <p className="text-xs text-[#4B5851]">إجمالي التحصيل اليدوي</p>
              <p className="text-2xl font-bold text-[#0D4A38] tabular-nums mt-1">
                {totalCollectedEgp} ج.م
              </p>
            </div>
            <div className="p-4 bg-[#FFFDF9] border border-[#E2D9C5] rounded-xl">
              <p className="text-xs text-[#4B5851]">رسائل غير مجابة</p>
              <p className="text-2xl font-bold text-[#B88E44] tabular-nums mt-1">
                {inquiries.filter((i) => !i.replied).length}
              </p>
            </div>
          </div>

          {actionNotice && (
            <div className="p-4 bg-[#FAF7F0] border border-[#0D4A38]/40 rounded-xl flex items-center justify-between gap-4 text-sm text-[#0D4A38] font-medium">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{actionNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setActionNotice('')}
                className="text-xs underline cursor-pointer"
              >
                إغفاء
              </button>
            </div>
          )}

          {actionError && (
            <div className="p-4 bg-[#FFFDF9] border border-[#8F2D2D] rounded-xl text-sm text-[#8F2D2D] font-medium">
              {actionError}
            </div>
          )}

          {/* Enrollments Tab */}
          {tab === 'enrollments' && (
            <div className="space-y-6">
              {assigningEnr && (
                <form
                  onSubmit={handleConfirmAssign}
                  className="p-6 bg-[#FFFDF9] border border-[#0D4A38] rounded-2xl space-y-4"
                >
                  <h2 className="font-display text-2xl font-bold text-[#0D4A38]">
                    اعتماد وإسناد معلم للطالب: {assigningEnr.studentName}
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#18201C] mb-1">المعلم المعتمد</label>
                      <select
                        value={selectedTeacherId}
                        onChange={(e) => setSelectedTeacherId(e.target.value)}
                        className="w-full px-3 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                      >
                        {approvedTeachers.length === 0 ? (
                          <option value="">لا يوجد معلم معتمد بعد</option>
                        ) : (
                          approvedTeachers.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.fullName}
                            </option>
                          ))
                        )}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#18201C] mb-1">تاريخ الحصة الأولى</label>
                      <input
                        type="text"
                        required
                        value={lessonDate}
                        onChange={(e) => setLessonDate(e.target.value)}
                        className="w-full px-3 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#18201C] mb-1">الساعة</label>
                      <input
                        type="text"
                        required
                        value={lessonTime}
                        onChange={(e) => setLessonTime(e.target.value)}
                        className="w-full px-3 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#18201C] mb-1">نوع الحلقة</label>
                      <select
                        value={assignLessonType}
                        onChange={(e) => setAssignLessonType(e.target.value as LessonType)}
                        className="w-full px-3 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                      >
                        <option value="one_to_one">حلقة فردية (1:1)</option>
                        <option value="group">حلقة جماعية</option>
                      </select>
                    </div>
                  </div>
                  {assignLessonType === 'group' && enrollments.length > 1 && (
                    <div className="p-3.5 rounded-xl bg-[#FAF7F0] border border-[#E2D9C5] space-y-2">
                      <p className="text-xs font-semibold text-[#0D4A38]">
                        إشراك طلاب إضافيين في نفس الحلقة الجماعية (اختياري):
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {enrollments
                          .filter((item) => item.studentId !== assigningEnr.studentId)
                          .map((item) => {
                            const checked = extraStudentIds.includes(item.studentId);
                            return (
                              <label
                                key={item.id}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FFFDF9] border border-[#E2D9C5] text-xs cursor-pointer"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    setExtraStudentIds((prev) =>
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
                    تُنشأ غرفة بث الفيديو عبر Agora محمية برمز مؤقت تلقائياً عند اعتماد الطلب.
                  </p>
                  <div className="flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => setAssigningEnr(null)}
                      className="px-4 py-2 text-sm text-[#4B5851] cursor-pointer"
                    >
                      إلغاء
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] cursor-pointer"
                    >
                      اعتماد وإسناد الموعد
                    </button>
                  </div>
                </form>
              )}

              <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl overflow-hidden">
                {enrollments.length === 0 ? (
                  <p className="p-8 text-center text-sm text-[#4B5851]">
                    لا توجد طلبات التحاق مسجلة بعد.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-right border-collapse text-sm">
                      <thead>
                        <tr className="bg-[#FAF7F0] border-b border-[#E2D9C5] text-[#4B5851]">
                          <th className="py-3.5 px-4 font-semibold">الطالب</th>
                          <th className="py-3.5 px-4 font-semibold">الدورة والرصيد</th>
                          <th className="py-3.5 px-4 font-semibold">السداد</th>
                          <th className="py-3.5 px-4 font-semibold">المعلم / الحالة</th>
                          <th className="py-3.5 px-4 font-semibold">الإجراءات</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2D9C5]">
                        {enrollments.map((enr) => {
                          const course = coursesCatalog.find((c) => c.id === enr.courseId);
                          return (
                            <tr key={enr.id} className="hover:bg-[#FAF7F0]">
                              <td className="py-4 px-4">
                                <p className="font-semibold text-[#18201C]">{enr.studentName}</p>
                                <p className="text-xs text-[#4B5851] tabular-nums">{enr.studentPhone}</p>
                              </td>
                              <td className="py-4 px-4">
                                <p className="font-medium text-[#0D4A38]">{course?.title}</p>
                                <p className="text-xs text-[#4B5851] tabular-nums">
                                  المتبقي: {enr.remainingLessons} / {enr.totalLessonsAllocated}
                                </p>
                              </td>
                              <td className="py-4 px-4 text-xs">
                                {enr.paymentStatus === 'paid_manual' ? (
                                  <span className="font-semibold text-[#0D4A38]">مسدد يدوياً</span>
                                ) : (
                                  <span className="text-[#B88E44] font-semibold">غير مسدد</span>
                                )}
                              </td>
                              <td className="py-4 px-4 text-xs">
                                {enr.assignedTeacherName ? (
                                  <div>
                                    <p className="font-semibold text-[#0D4A38]">{enr.assignedTeacherName}</p>
                                    <p className="text-[#4B5851]">{enr.firstLessonDate}</p>
                                  </div>
                                ) : (
                                  <span className="text-[#4B5851]">{enr.status}</span>
                                )}
                              </td>
                              <td className="py-4 px-4">
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenAssign(enr)}
                                    className="px-3 py-1.5 bg-[#0D4A38] text-[#FAF7F0] text-xs font-medium rounded-lg hover:bg-[#083628] cursor-pointer"
                                  >
                                    اعتماد وإسناد
                                  </button>
                                  {enr.status === 'pending_review' && (
                                    <button
                                      type="button"
                                      onClick={() => void rejectEnrollment(enr.id)}
                                      className="px-3 py-1.5 border border-[#E2D9C5] text-[#8F2D2D] text-xs font-medium rounded-lg hover:bg-[#FAF7F0] cursor-pointer"
                                    >
                                      رفض
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Classrooms & Agora Free-Tier Quota Tab */}
          {tab === 'classrooms' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              <form
                onSubmit={handleSaveAgoraQuota}
                className="lg:col-span-5 bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4"
              >
                <div className="flex items-center gap-2 text-[#0D4A38]">
                  <Video className="w-5 h-5" />
                  <h2 className="font-display text-2xl font-bold">
                    مراقبة باقة Agora المجانية
                  </h2>
                </div>
                <p className="text-xs text-[#4B5851] leading-6">
                  توفر Agora رصيد 10,000 دقيقة بث شهرياً ضمن الباقة المجانية. يضمن هذا الإعداد إيقاف فتح غرف جديدة تلقائياً عند بلوغ الحد المعيّن لمنع أي ترقية مدفوعة غير متوقعة.
                </p>

                {(() => {
                  const used = agoraUsage?.usedMinutes ?? 0;
                  const limit = agoraUsage?.monthlyLimitMinutes ?? quotaLimit;
                  const pct = Math.min(100, Math.round((used / Math.max(1, limit)) * 100));
                  return (
                    <div className="p-4 rounded-xl bg-[#FAF7F0] border border-[#E2D9C5] space-y-2">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span className="text-[#0D4A38]">
                          الاستهلاك الشهري ({agoraUsage?.monthKey || new Date().toISOString().slice(0, 7)})
                        </span>
                        <span className="tabular-nums text-[#B88E44]">
                          {used} / {limit} دقيقة ({pct}%)
                        </span>
                      </div>
                      <div className="h-2.5 bg-[#E2D9C5] rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all ${
                            pct >= alertPercent ? 'bg-[#8F2D2D]' : 'bg-[#0D4A38]'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <p className="text-[11px] text-[#4B5851] tabular-nums">
                        عدد الجلسات المسجلة هذا الشهر: {agoraUsage?.totalSessionsCount ?? 0}
                      </p>
                    </div>
                  );
                })()}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#18201C] mb-1">
                      الحد الشهري (بحد أقصى 10,000)
                    </label>
                    <input
                      type="number"
                      min={100}
                      max={10000}
                      value={quotaLimit}
                      onChange={(e) => setQuotaLimit(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#18201C] mb-1">
                      نسبة التنبيه (%)
                    </label>
                    <input
                      type="number"
                      min={50}
                      max={99}
                      value={alertPercent}
                      onChange={(e) => setAlertPercent(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm tabular-nums"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs font-medium text-[#18201C] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hardStopEnabled}
                    onChange={(e) => setHardStopEnabled(e.target.checked)}
                    className="accent-[#0D4A38]"
                  />
                  <span>إيقاف إصدار تصاريح غرف جديدة تلقائياً عند بلوغ الحد المجاني</span>
                </label>

                <button
                  type="submit"
                  className="w-full py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] cursor-pointer"
                >
                  حفظ إعدادات الحد المجاني
                </button>
              </form>

              <div className="lg:col-span-7 bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4">
                <h2 className="font-display text-2xl font-bold text-[#18201C]">
                  غرف البث والحصص (مباشرة / مجدولة / مكتملة)
                </h2>
                {sessions.length === 0 ? (
                  <p className="text-sm text-[#4B5851] py-6">لا توجد حصص مسجلة بعد.</p>
                ) : (
                  <div className="divide-y divide-[#E2D9C5]">
                    {sessions.map((ses) => (
                      <div
                        key={ses.id}
                        className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-bold text-[#18201C]">
                              {ses.lessonTitle} — {ses.studentName}
                            </p>
                            <span className="text-[11px] text-[#B88E44]">
                              ({ses.lessonType === 'group' ? 'جماعية' : 'فردية'})
                            </span>
                            {ses.status === 'in_progress' && (
                              <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0D4A38]">
                                <Radio className="w-3.5 h-3.5 animate-pulse" />
                                مباشر
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#4B5851]">
                            المعلم: {ses.teacherName} · {ses.dateLabel} · {ses.timeLabel} · القناة:{' '}
                            <span className="font-mono">{ses.agoraChannel || `iqra_${ses.id}`}</span>
                          </p>
                        </div>

                        {ses.status === 'scheduled' || ses.status === 'in_progress' ? (
                          <button
                            type="button"
                            onClick={() => openClassroom(ses)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0D4A38] text-[#FAF7F0] text-xs font-medium rounded-lg hover:bg-[#083628] shrink-0 cursor-pointer"
                          >
                            <Video className="w-3.5 h-3.5" />
                            <span>دخول / متابعة الغرفة</span>
                          </button>
                        ) : (
                          <span className="text-xs font-semibold text-[#0D4A38] shrink-0">
                            ✓ مكتملة ({ses.durationMinutes ?? 0} د)
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Teachers Tab */}
          {tab === 'teachers' && (
            <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-[#0D4A38]" />
                <h2 className="font-display text-2xl font-bold text-[#18201C]">طلبات وهيئة التدريس</h2>
              </div>

              {teachers.length === 0 ? (
                <p className="text-sm text-[#4B5851] py-6">لا توجد طلبات معلمين مسجلة بعد.</p>
              ) : (
                <div className="divide-y divide-[#E2D9C5]">
                  {teachers.map((t) => (
                    <div
                      key={t.id}
                      className="py-5 first:pt-0 last:pb-0 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    >
                      <div className="space-y-1.5 max-w-2xl">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-base font-bold text-[#18201C]">{t.fullName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="text-xs text-[#4B5851] tabular-nums">{t.phone}</span>
                          <span aria-hidden="true">·</span>
                          <span className="text-xs font-semibold text-[#0D4A38]">{t.status}</span>
                        </div>
                        <p className="text-xs text-[#0D4A38] font-medium">المؤهلات: {t.qualifications}</p>
                        <p className="text-sm text-[#4B5851] leading-6">{t.experienceSummary}</p>
                        <p className="text-xs text-[#B88E44]">
                          {t.weeklyHours} · {t.availabilityWindows.join(' / ')}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {t.status === 'pending_interview' && (
                          <button
                            type="button"
                            onClick={() =>
                              void updateTeacherApplicationStatus(
                                t.id,
                                'interview_scheduled',
                                'الأربعاء 4:00 مساءً'
                              )
                            }
                            className="px-3 py-2 border border-[#E2D9C5] bg-[#FAF7F0] text-xs font-medium rounded-lg cursor-pointer"
                          >
                            جدولة مقابلة
                          </button>
                        )}
                        {t.status !== 'approved' && (
                          <button
                            type="button"
                            onClick={() => void updateTeacherApplicationStatus(t.id, 'approved')}
                            className="px-4 py-2 bg-[#0D4A38] text-[#FAF7F0] text-xs font-medium rounded-lg hover:bg-[#083628] cursor-pointer"
                          >
                            اعتماد المعلم
                          </button>
                        )}
                        {t.status !== 'rejected' && (
                          <button
                            type="button"
                            onClick={() => void updateTeacherApplicationStatus(t.id, 'rejected')}
                            className="px-3 py-2 border border-[#E2D9C5] text-[#8F2D2D] text-xs font-medium rounded-lg cursor-pointer"
                          >
                            رفض
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Manual Payments Tab */}
          {tab === 'payments' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              <form
                onSubmit={handleRecordPayment}
                className="lg:col-span-5 bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4"
              >
                <div className="flex items-center gap-2">
                  <Receipt className="w-5 h-5 text-[#0D4A38]" />
                  <h2 className="font-display text-2xl font-bold text-[#18201C]">
                    تسجيل سداد يدوي (بدون بوابة دفع)
                  </h2>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#18201C] mb-1">طلب الالتحاق</label>
                  <select
                    value={payEnrollmentId || enrollments[0]?.id || ''}
                    onChange={(e) => setPayEnrollmentId(e.target.value)}
                    className="w-full px-3 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                  >
                    {enrollments.map((enr) => (
                      <option key={enr.id} value={enr.id}>
                        {enr.studentName} — {coursesCatalog.find((c) => c.id === enr.courseId)?.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#18201C] mb-1">المبلغ (ج.م)</label>
                    <input
                      type="number"
                      min={1}
                      max={10000}
                      required
                      value={payAmount}
                      onChange={(e) => setPayAmount(Number(e.target.value))}
                      className="w-full px-3 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#18201C] mb-1">وسيلة الاستلام</label>
                    <select
                      value={payMethod}
                      onChange={(e) => setPayMethod(e.target.value as ManualPaymentMethod)}
                      className="w-full px-3 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                    >
                      <option value="vodafone_cash">فودافون كاش</option>
                      <option value="instapay">إنستاباي</option>
                      <option value="bank_transfer">تحويل بنكي</option>
                      <option value="cash">نقدي</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#18201C] mb-1">رقم المرجع / ملاحظة</label>
                  <input
                    type="text"
                    maxLength={200}
                    value={payRefNote}
                    onChange={(e) => setPayRefNote(e.target.value)}
                    placeholder="رقم العملية أو تاريخ الاستلام"
                    className="w-full px-3 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={enrollments.length === 0}
                  className="w-full py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] disabled:opacity-50 cursor-pointer"
                >
                  حفظ السداد وتفعيل الاشتراك
                </button>
              </form>

              <div className="lg:col-span-7 bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4">
                <h2 className="font-display text-2xl font-bold text-[#18201C]">سجل المدفوعات اليدوية</h2>
                {payments.length === 0 ? (
                  <p className="text-sm text-[#4B5851]">لم تُسجَّل مدفوعات بعد.</p>
                ) : (
                  <div className="divide-y divide-[#E2D9C5] text-sm">
                    {payments.map((p) => (
                      <div key={p.id} className="py-3.5 flex items-center justify-between gap-4">
                        <div>
                          <p className="font-semibold text-[#18201C]">{p.studentName}</p>
                          <p className="text-xs text-[#4B5851]">
                            {p.paymentMethod} · {p.createdAt} · بواسطة {p.recordedByEmail}
                          </p>
                        </div>
                        <span className="font-bold text-[#0D4A38] tabular-nums">{p.amountEgp} ج.م</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Accounts Tab */}
          {tab === 'accounts' && (
            <div className="space-y-6">
              <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4">
                <h2 className="font-display text-2xl font-bold text-[#18201C]">إدارة حسابات المستخدمين</h2>
                <div className="divide-y divide-[#E2D9C5] text-sm">
                  {allUsers.map((u) => (
                    <div key={u.uid} className="py-3.5 flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <p className="font-semibold text-[#18201C]">
                          {u.displayName}{' '}
                          {u.isDemo && (
                            <span className="text-[11px] font-bold text-[#B88E44]">(DEMO)</span>
                          )}
                        </p>
                        <p className="text-xs text-[#4B5851]">
                          الدور: {u.role} · الحالة: {u.accountStatus} · UID:{' '}
                          <span className="font-mono">{u.uid}</span>
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void updateUserAccountStatus(u.uid, 'approved')}
                          className="px-3 py-1.5 bg-[#0D4A38] text-[#FAF7F0] text-xs rounded-lg cursor-pointer"
                        >
                          تفعيل
                        </button>
                        <button
                          type="button"
                          onClick={() => void updateUserAccountStatus(u.uid, 'suspended')}
                          className="px-3 py-1.5 border border-[#E2D9C5] text-[#8F2D2D] text-xs rounded-lg cursor-pointer"
                        >
                          إيقاف
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setActionError('');
                  try {
                    await seedDemoRecordsAsAdmin(demoStudentUidInput, demoTeacherUidInput);
                    setActionNotice('تمت تهيئة بيانات الحسابات التجريبية المعزولة (DEMO) في Firestore بنجاح.');
                  } catch (err) {
                    setActionError(err instanceof Error ? err.message : 'تعذر تهيئة البيانات التجريبية.');
                  }
                }}
                className="bg-[#F3EDE0] border border-[#E2D9C5] rounded-2xl p-6 space-y-4"
              >
                <h3 className="font-display text-xl font-bold text-[#0D4A38]">
                  تهيئة بيانات الحسابات التجريبية المعزولة (DEMO)
                </h3>
                <p className="text-xs text-[#4B5851] leading-6">
                  بعد إنشاء حسابَي <span className="font-mono">student@iqraarattil.com</span> و
                  <span className="font-mono">teacher@iqraarattil.com</span> في Firebase Authentication (أو عبر سكربت <span className="font-mono">scripts/seed-demo-accounts.mjs</span>)، أدخل معرف UID لكل حساب لتهيئة بياناتهما التجريبية المعزولة في Firestore:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    value={demoStudentUidInput}
                    onChange={(e) => setDemoStudentUidInput(e.target.value)}
                    placeholder="UID للطالب التجريبي (student@iqraarattil.com)"
                    className="px-3 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-xs font-mono"
                  />
                  <input
                    type="text"
                    required
                    value={demoTeacherUidInput}
                    onChange={(e) => setDemoTeacherUidInput(e.target.value)}
                    placeholder="UID للمعلم التجريبي (teacher@iqraarattil.com)"
                    className="px-3 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-xs font-mono"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#0D4A38] text-[#FAF7F0] text-xs font-semibold rounded-lg hover:bg-[#083628] cursor-pointer"
                >
                  حفظ وتهيئة البيانات التجريبية المعزولة
                </button>
              </form>
            </div>
          )}

          {/* Courses Tab */}
          {tab === 'courses' && (
            <div className="space-y-4">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={async () => {
                    await syncDefaultCoursesToFirestore();
                    setActionNotice('تم حفظ ومزامنة الدورات الثلاث في Firestore.');
                  }}
                  className="px-4 py-2 bg-[#0D4A38] text-[#FAF7F0] text-xs font-medium rounded-lg hover:bg-[#083628] cursor-pointer"
                >
                  مزامنة الدورات الافتراضية مع Firestore
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {coursesCatalog.map((c) => (
                  <div key={c.id} className="p-6 bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl space-y-3">
                    <p className="text-xs font-medium text-[#B88E44]">{c.categoryLabel}</p>
                    <h2 className="font-display text-2xl font-bold text-[#18201C]">{c.title}</h2>
                    <p className="text-sm text-[#4B5851]">{c.lessonsCountText}</p>
                    <div className="pt-3 border-t border-[#E2D9C5] flex items-center justify-between text-sm">
                      <span className="font-bold text-[#0D4A38] tabular-nums">
                        {c.priceEgp} ج.م ({c.billingLabel})
                      </span>
                      <button
                        type="button"
                        onClick={() => void toggleCourseActive(c.id, !(c.active ?? true))}
                        className="px-3 py-1 border border-[#E2D9C5] text-xs rounded-lg cursor-pointer"
                      >
                        {c.active === false ? 'تفعيل' : 'مفعّلة'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Audit Logs Tab */}
          {tab === 'audit' && (
            <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4">
              <div className="flex items-center gap-2">
                <ClipboardList className="w-5 h-5 text-[#0D4A38]" />
                <h2 className="font-display text-2xl font-bold text-[#18201C]">
                  سجل التدقيق الإداري غير القابل للتعديل
                </h2>
              </div>
              {auditLogs.length === 0 ? (
                <p className="text-sm text-[#4B5851]">لم تُسجَّل عمليات إدارية بعد.</p>
              ) : (
                <div className="divide-y divide-[#E2D9C5] text-sm">
                  {auditLogs.map((log) => (
                    <div key={log.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-[#18201C]">{log.summary}</p>
                        <p className="text-xs text-[#4B5851]">
                          {log.actionType} · {log.actorEmail}
                        </p>
                      </div>
                      <span className="text-xs text-[#B88E44] tabular-nums shrink-0">{log.createdAt}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Inquiries Tab */}
          {tab === 'inquiries' && (
            <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Mail className="w-5 h-5 text-[#0D4A38]" />
                <h2 className="font-display text-2xl font-bold text-[#18201C]">رسائل صفحة التواصل</h2>
              </div>
              {inquiries.length === 0 ? (
                <p className="text-sm text-[#4B5851]">لا توجد رسائل واردة.</p>
              ) : (
                <div className="divide-y divide-[#E2D9C5]">
                  {inquiries.map((inq) => (
                    <div
                      key={inq.id}
                      className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#4B5851]">
                          <span className="font-bold text-sm text-[#18201C]">{inq.name}</span>
                          <span aria-hidden="true">·</span>
                          <span>{inq.contactInfo}</span>
                          <span aria-hidden="true">·</span>
                          <span>{inq.topic}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{inq.createdAt}</span>
                        </div>
                        <p className="text-sm text-[#18201C] leading-6">{inq.message}</p>
                      </div>

                      {inq.replied ? (
                        <span className="text-xs font-semibold text-[#0D4A38] shrink-0">✓ تم الرد</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void markInquiryReplied(inq.id)}
                          className="px-4 py-2 bg-[#0D4A38] text-[#FAF7F0] text-xs font-medium rounded-lg hover:bg-[#083628] whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          تحديد كمُجاب عليها
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </ProtectedRouteGate>
  );
};
