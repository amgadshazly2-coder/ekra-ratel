import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Edit3,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Link2,
  Mail,
  PauseCircle,
  PlayCircle,
  Radio,
  Receipt,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  Video,
} from 'lucide-react';
import { isCourseAccessCurrentlyValid, useAcademy } from '../context/AcademyContext';
import { ProtectedRouteGate } from '../components/ProtectedRouteGate';
import { getFriendlyErrorMessage } from '../lib/firebase';
import {
  ADMIN_PERMISSION_LIST,
  AccountStatus,
  AdminPermission,
  CourseId,
  CourseMaterialKind,
  LessonType,
  ManagedAccountRecord,
  ManualPaymentMethod,
  StudentEnrollment,
  UserRole,
} from '../types/academy';

const DEFAULT_ADMIN_PERMISSIONS: AdminPermission[] = [
  'manage_enrollments',
  'manage_students',
  'manage_schedule',
];

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export const AdminDashboard: React.FC = () => {
  const {
    auth: sessionAuth,
    coursesCatalog,
    enrollments,
    courseAccessGrants,
    courseMaterials,
    teachers,
    allUsers,
    sessions,
    payments,
    auditLogs,
    inquiries,
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
    agoraUsage,
    hasPermission,
    assignTeacherAndSchedule,
    activateCourseSubscription,
    suspendCourseSubscription,
    rejectEnrollment,
    updateTeacherApplicationStatus,
    updateUserAccountStatus,
    recordManualPayment,
    syncDefaultCoursesToFirestore,
    toggleCourseActive,
    saveCourseMaterial,
    deleteCourseMaterial,
    seedDefaultCourseMaterials,
    cleanupLegacyDemoRecords,
    markInquiryReplied,
    openClassroom,
    updateAgoraQuotaConfig,
    openAdminAccountModal,
    fetchManagedAccounts,
    createManagedAccount,
    updateManagedAccount,
    resetManagedAccountPassword,
    generateManagedAccountSetupLink,
    deleteManagedAccount,
  } = useAcademy();

  const [tab, setTab] = useState<
    | 'enrollments'
    | 'classrooms'
    | 'teachers'
    | 'payments'
    | 'accounts'
    | 'students'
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
  const [assignSubStartDate, setAssignSubStartDate] = useState(getTodayIso());
  const [assignSubExpiresDate, setAssignSubExpiresDate] = useState('');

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
  const [payTotalLessons, setPayTotalLessons] = useState<number>(10);
  const [payMethod, setPayMethod] = useState<ManualPaymentMethod>('vodafone_cash');
  const [payRefNote, setPayRefNote] = useState('');
  const [payStartDate, setPayStartDate] = useState(getTodayIso());
  const [payExpiresDate, setPayExpiresDate] = useState('');

  // Account filter & full user management state
  const [accountFilter, setAccountFilter] = useState<'all' | AccountStatus>('all');
  const [accountRoleFilter, setAccountRoleFilter] = useState<'all' | UserRole>('all');
  const [accountSearch, setAccountSearch] = useState('');
  const [studentSearch, setStudentSearch] = useState('');
  const [cleaningDemo, setCleaningDemo] = useState(false);

  const [managedAccounts, setManagedAccounts] = useState<ManagedAccountRecord[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(false);
  const [accountsFallbackNotice, setAccountsFallbackNotice] = useState('');
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [setupLinkGenerated, setSetupLinkGenerated] = useState('');

  // Inline Add Admin form state
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminUsername, setNewAdminUsername] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [newAdminConfirmPassword, setNewAdminConfirmPassword] = useState('');
  const [newAdminPermissions, setNewAdminPermissions] =
    useState<AdminPermission[]>(DEFAULT_ADMIN_PERMISSIONS);
  const [showNewAdminPw, setShowNewAdminPw] = useState(false);
  const [creatingAdmin, setCreatingAdmin] = useState(false);

  // Inline Add Teacher form state
  const [newTeacherName, setNewTeacherName] = useState('');
  const [newTeacherEmail, setNewTeacherEmail] = useState('');
  const [newTeacherPhone, setNewTeacherPhone] = useState('');
  const [newTeacherPassword, setNewTeacherPassword] = useState('');
  const [newTeacherConfirmPassword, setNewTeacherConfirmPassword] = useState('');
  const [newTeacherSpecialties, setNewTeacherSpecialties] = useState<CourseId[]>(['noor-albayan']);
  const [showNewTeacherPw, setShowNewTeacherPw] = useState(false);
  const [creatingTeacher, setCreatingTeacher] = useState(false);

  // Inline Edit / Password Reset / Delete confirmation for Accounts & Students
  const [editingUid, setEditingUid] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('student');
  const [editPermissions, setEditPermissions] = useState<AdminPermission[]>([]);

  const [resetPwUid, setResetPwUid] = useState<string | null>(null);
  const [resetPwValue, setResetPwValue] = useState('');
  const [resetPwConfirm, setResetPwConfirm] = useState('');

  const [confirmDeleteUid, setConfirmDeleteUid] = useState<string | null>(null);

  // Course protected materials manager state
  const [matCourseId, setMatCourseId] = useState<CourseId>('noor-albayan');
  const [matTitle, setMatTitle] = useState('');
  const [matModuleNumber, setMatModuleNumber] = useState('01');
  const [matKind, setMatKind] = useState<CourseMaterialKind>('lesson_guide');
  const [matContent, setMatContent] = useState('');
  const [matResourceUrl, setMatResourceUrl] = useState('');
  const [savingMat, setSavingMat] = useState(false);
  const [seedingMats, setSeedingMats] = useState(false);

  const [actionNotice, setActionNotice] = useState('');
  const [actionError, setActionError] = useState('');

  const isSuperAdmin = Boolean(sessionAuth?.isSuperAdmin || sessionAuth?.role === 'super_admin');
  const canOpenAccountModal =
    isSuperAdmin || hasPermission('manage_accounts') || hasPermission('manage_teachers');
  const canManageTeachersStaff =
    isSuperAdmin || hasPermission('manage_accounts') || hasPermission('manage_teachers');
  const canManageSettings = isSuperAdmin || hasPermission('manage_settings');

  const loadFullAccounts = useCallback(async () => {
    setLoadingAccounts(true);
    setAccountsFallbackNotice('');
    try {
      const list = await fetchManagedAccounts();
      setManagedAccounts(list);
    } catch (err) {
      setAccountsFallbackNotice(
        err instanceof Error
          ? err.message
          : 'تعذر جلب القائمة الكاملة من الخادم؛ يتم عرض السجلات المتاحة من قاعدة البيانات.'
      );
    } finally {
      setLoadingAccounts(false);
    }
  }, [fetchManagedAccounts]);

  useEffect(() => {
    if (tab === 'accounts' || tab === 'students') {
      void loadFullAccounts();
    }
  }, [tab, loadFullAccounts]);

  const effectiveUsersList = useMemo<ManagedAccountRecord[]>(() => {
    if (managedAccounts.length > 0) return managedAccounts;
    return allUsers.map((u) => ({
      uid: u.uid,
      username: u.username,
      name: u.name,
      email: u.email || '',
      phone: '',
      role: u.role,
      active: u.active,
      mustChangePassword: Boolean(u.mustChangePassword),
      permissions: Array.isArray(u.permissions) ? u.permissions : [],
      accountStatus: u.accountStatus,
      emailVerified: true,
      disabled: !u.active || u.accountStatus === 'suspended',
      isSuperAdmin: u.role === 'super_admin',
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
    }));
  }, [managedAccounts, allUsers]);

  const filteredManagedUsers = useMemo(() => {
    const q = accountSearch.trim().toLowerCase();
    return effectiveUsersList.filter((u) => {
      if (accountFilter !== 'all' && u.accountStatus !== accountFilter) return false;
      if (accountRoleFilter !== 'all' && u.role !== accountRoleFilter) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q) ||
        u.phone.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
      );
    });
  }, [effectiveUsersList, accountFilter, accountRoleFilter, accountSearch]);

  const studentAccountsList = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return effectiveUsersList.filter((u) => {
      if (u.role !== 'student') return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.phone.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
      );
    });
  }, [effectiveUsersList, studentSearch]);

  const approvedTeachers = teachers.filter((t) => t.status === 'approved');
  const pendingEnrollmentsCount = enrollments.filter((e) => e.status === 'pending_review').length;
  const pendingTeachersCount = teachers.filter((t) => t.status === 'pending_interview').length;
  const pendingAccountsCount = allUsers.filter((u) => u.accountStatus === 'pending').length;
  const studentsCount = effectiveUsersList.filter((u) => u.role === 'student').length;
  const totalCollectedEgp = payments.reduce((sum, p) => sum + p.amountEgp, 0);

  const permittedTabs = useMemo(() => {
    const allTabs: { id: typeof tab; label: string; allowed: boolean }[] = [
      {
        id: 'enrollments',
        label: `الالتحاق (${pendingEnrollmentsCount})`,
        allowed: hasPermission('manage_enrollments'),
      },
      {
        id: 'students',
        label: `الطلاب (${studentsCount})`,
        allowed: hasPermission('manage_students'),
      },
      {
        id: 'classrooms',
        label: `فصول الفيديو (${sessions.length})`,
        allowed: hasPermission('manage_schedule'),
      },
      {
        id: 'teachers',
        label: `المعلمون (${pendingTeachersCount})`,
        allowed: hasPermission('manage_teachers'),
      },
      {
        id: 'payments',
        label: 'المدفوعات اليدوية',
        allowed: hasPermission('manage_payments'),
      },
      {
        id: 'accounts',
        label: `إدارة المستخدمين (${pendingAccountsCount})`,
        allowed:
          isSuperAdmin ||
          hasPermission('manage_accounts') ||
          hasPermission('manage_teachers') ||
          hasPermission('manage_students'),
      },
      {
        id: 'courses',
        label: 'الدورات والمواد',
        allowed: hasPermission('manage_courses'),
      },
      {
        id: 'audit',
        label: 'سجل التدقيق',
        allowed: hasPermission('view_audit'),
      },
      {
        id: 'inquiries',
        label: 'الرسائل',
        allowed: hasPermission('manage_inquiries'),
      },
    ];
    return allTabs.filter((item) => item.allowed);
  }, [
    hasPermission,
    isSuperAdmin,
    pendingAccountsCount,
    pendingEnrollmentsCount,
    pendingTeachersCount,
    sessions.length,
    studentsCount,
  ]);

  useEffect(() => {
    if (permittedTabs.length > 0 && !permittedTabs.some((t) => t.id === tab)) {
      setTab(permittedTabs[0].id);
    }
  }, [permittedTabs, tab]);

  const handleOpenAssign = (enr: StudentEnrollment) => {
    setAssigningEnr(enr);
    setSelectedTeacherId(enr.assignedTeacherId || approvedTeachers[0]?.id || '');
    setAssignLessonType('one_to_one');
    setExtraStudentIds([]);
    setAssignSubStartDate(getTodayIso());
    setAssignSubExpiresDate(enr.courseId === 'tajweed-correction' ? addDaysIso(30) : '');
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

    try {
      await assignTeacherAndSchedule(
        assigningEnr.id,
        selectedTeacherId,
        lessonDate,
        lessonTime,
        assignLessonType,
        assignLessonType === 'group' ? extraStudentIds : [],
        label,
        {
          startsAtDate: assignSubStartDate || undefined,
          expiresAtDate: assignSubExpiresDate || undefined,
        }
      );
      setActionNotice(
        'تم اعتماد الطالب وإسناد المعلم وتفعيل تصريح الدورة وإنشاء غرفة البث المباشر عبر Agora وتوثيق الإجراء في سجل التدقيق.'
      );
      setAssigningEnr(null);
    } catch (err) {
      setActionError(getFriendlyErrorMessage(err, 'تعذر اعتماد الطالب وإسناد المعلم.'));
    }
  };

  const handleSaveAgoraQuota = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError('');
    try {
      await updateAgoraQuotaConfig({
        monthlyLimitMinutes: Math.min(10000, Math.max(100, Number(quotaLimit) || 9500)),
        alertThresholdPercent: Math.min(99, Math.max(50, Number(alertPercent) || 80)),
        hardStopEnabled,
      });
      setActionNotice('تم تحديث حد استهلاك دقائق البث المجانية (Agora 10,000 دقيقة) وحفظه في Firestore.');
    } catch (err) {
      setActionError(getFriendlyErrorMessage(err, 'تعذر حفظ إعدادات الحد المجاني.'));
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = payEnrollmentId || enrollments[0]?.id;
    if (!targetId) {
      setActionError('لا يوجد طلب التحاق محدد.');
      return;
    }
    setActionError('');
    try {
      await recordManualPayment({
        enrollmentId: targetId,
        amountEgp: Number(payAmount) || 250,
        paymentMethod: payMethod,
        referenceNote: payRefNote.trim(),
        startsAtDate: payStartDate || undefined,
        expiresAtDate: payExpiresDate || null,
        totalLessons: Number(payTotalLessons) || undefined,
      });
      setPayRefNote('');
      setActionNotice(
        'تم تسجيل السداد اليدوي وتفعيل صلاحية الدورة للطالب وتحديث تواريخ الاشتراك في سجل التدقيق.'
      );
    } catch (err) {
      setActionError(getFriendlyErrorMessage(err, 'تعذر تسجيل السداد اليدوي.'));
    }
  };

  return (
    <ProtectedRouteGate allowedRoles={['super_admin', 'admin']}>
      <div className="py-8 sm:py-12">
        <div className="max-w-[1280px] mx-auto px-5 sm:px-8 space-y-8">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-6 border-b border-[#E2D9C5]">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-medium text-[#B88E44]">
                <ShieldCheck className="w-4 h-4" />
                <span>لوحة الإدارة المحمية (RBAC + Audit Trail)</span>
              </div>
              <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#18201C] mt-1">
                إدارة القبول والاشتراكات والتقارير
              </h1>
              {canOpenAccountModal && (
                <div>
                  <button
                    type="button"
                    onClick={openAdminAccountModal}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-[#0D4A38] text-[#FAF7F0] text-xs sm:text-sm font-semibold rounded-lg hover:bg-[#083628] cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>
                      {isSuperAdmin
                        ? 'إدارة وإنشاء حسابات المديرين والمعلمين'
                        : 'إدارة حسابات المعلمين والدعوات'}
                    </span>
                  </button>
                </div>
              )}
            </div>

            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#F3EDE0] border border-[#E2D9C5] rounded-xl">
              {permittedTabs.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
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

          {permittedTabs.length === 0 && (
            <div className="p-8 bg-[#FFFDF9] border border-[#DFC99B] rounded-2xl text-center space-y-2">
              <p className="font-display text-2xl font-bold text-[#18201C]">
                لم تُمنح صلاحيات إدارية لهذا الحساب بعد
              </p>
              <p className="text-sm text-[#4B5851]">
                يرجى مراجعة المدير العام (Super Admin) لتفعيل الصلاحيات المناسبة لحسابك.
              </p>
            </div>
          )}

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

          {notifications.some((n) => !n.read) && (
            <div className="p-4 bg-[#FFFDF9] border border-[#B88E44] rounded-2xl space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-[#0D4A38]">
                  <Bell className="w-4 h-4 text-[#B88E44]" />
                  <span>
                    إشعارات إدارية جديدة ({notifications.filter((n) => !n.read).length})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void markAllNotificationsRead()}
                  className="text-xs font-semibold text-[#0D4A38] hover:underline cursor-pointer"
                >
                  تحديد الكل كمقروء
                </button>
              </div>
              <div className="divide-y divide-[#E2D9C5]">
                {notifications
                  .filter((n) => !n.read)
                  .slice(0, 5)
                  .map((notif) => (
                    <div
                      key={notif.id}
                      className="py-2.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <p className="font-bold text-[#18201C]">{notif.title}</p>
                        <p className="text-[#4B5851]">{notif.message}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            void markNotificationRead(notif.id);
                            if (notif.relatedCollection === 'teacherApplications') {
                              setTab('teachers');
                            } else if (notif.relatedCollection === 'enrollments') {
                              setTab('enrollments');
                            }
                          }}
                          className="px-3 py-1.5 bg-[#0D4A38] text-[#FAF7F0] rounded-lg font-medium cursor-pointer"
                        >
                          مراجعة الطلب
                        </button>
                        <button
                          type="button"
                          onClick={() => void markNotificationRead(notif.id)}
                          className="px-2.5 py-1.5 border border-[#E2D9C5] rounded-lg text-[#4B5851] cursor-pointer"
                        >
                          إغفاء
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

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
          {tab === 'enrollments' && hasPermission('manage_enrollments') && (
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
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#18201C] mb-1">
                        تاريخ بدء الاشتراك
                      </label>
                      <input
                        type="date"
                        value={assignSubStartDate}
                        onChange={(e) => setAssignSubStartDate(e.target.value)}
                        className="w-full px-3 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#18201C] mb-1">
                        تاريخ انتهاء الاشتراك (مهم للاشتراك الشهري)
                      </label>
                      <input
                        type="date"
                        value={assignSubExpiresDate}
                        onChange={(e) => setAssignSubExpiresDate(e.target.value)}
                        className="w-full px-3 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm tabular-nums"
                      />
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
                          const grant = courseAccessGrants.find(
                            (g) => g.enrollmentId === enr.id || g.id === `${enr.studentId}__${enr.courseId}`
                          );
                          const grantValid = isCourseAccessCurrentlyValid(grant);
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
                                {(grant?.expiresAt || enr.subscriptionExpiresAt) && (
                                  <p className="text-[11px] text-[#B88E44] tabular-nums">
                                    ينتهي: {grant?.expiresAt || enr.subscriptionExpiresAt}
                                  </p>
                                )}
                              </td>
                              <td className="py-4 px-4 text-xs space-y-1">
                                {enr.paymentStatus === 'paid_manual' ? (
                                  <span className="block font-semibold text-[#0D4A38]">مسدد يدوياً</span>
                                ) : (
                                  <span className="block text-[#B88E44] font-semibold">غير مسدد</span>
                                )}
                                <span
                                  className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold ${
                                    grantValid
                                      ? 'bg-[#EEF5F1] text-[#0D4A38]'
                                      : 'bg-[#F3EDE0] text-[#8F2D2D]'
                                  }`}
                                >
                                  {grantValid
                                    ? 'تصريح نشط'
                                    : grant?.status === 'suspended'
                                    ? 'موقوف'
                                    : grant?.status === 'expired'
                                    ? 'منتهي'
                                    : 'غير مفعّل'}
                                </span>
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
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenAssign(enr)}
                                    className="px-3 py-1.5 bg-[#0D4A38] text-[#FAF7F0] text-xs font-medium rounded-lg hover:bg-[#083628] cursor-pointer"
                                  >
                                    اعتماد وإسناد
                                  </button>
                                  {!grantValid ? (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        setActionError('');
                                        try {
                                          await activateCourseSubscription({
                                            enrollmentId: enr.id,
                                            startsAtDate: getTodayIso(),
                                            expiresAtDate:
                                              enr.courseId === 'tajweed-correction'
                                                ? addDaysIso(30)
                                                : null,
                                            amountEgp: course?.priceEgp ?? 250,
                                            paymentMethod: 'cash',
                                            referenceNote: 'تفعيل مباشر من الإدارة',
                                          });
                                          setActionNotice(`تم تفعيل اشتراك ${enr.studentName} في ${course?.title}.`);
                                        } catch (err) {
                                          setActionError(getFriendlyErrorMessage(err, 'تعذر تفعيل الاشتراك.'));
                                        }
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#0D4A38] text-[#0D4A38] text-xs font-medium rounded-lg hover:bg-[#EEF5F1] cursor-pointer"
                                    >
                                      <PlayCircle className="w-3.5 h-3.5" />
                                      <span>تفعيل الاشتراك</span>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        setActionError('');
                                        try {
                                          await suspendCourseSubscription(
                                            enr.id,
                                            'suspended',
                                            'إيقاف مؤقت من الإدارة'
                                          );
                                          setActionNotice(`تم إيقاف اشتراك ${enr.studentName} مؤقتاً.`);
                                        } catch (err) {
                                          setActionError(getFriendlyErrorMessage(err, 'تعذر إيقاف الاشتراك.'));
                                        }
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#E2D9C5] text-[#8F2D2D] text-xs font-medium rounded-lg hover:bg-[#FAF7F0] cursor-pointer"
                                    >
                                      <PauseCircle className="w-3.5 h-3.5" />
                                      <span>إيقاف الاشتراك</span>
                                    </button>
                                  )}
                                  {enr.status === 'pending_review' && (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        setActionError('');
                                        try {
                                          await rejectEnrollment(enr.id);
                                          setActionNotice(`تم رفض طلب ${enr.studentName}.`);
                                        } catch (err) {
                                          setActionError(getFriendlyErrorMessage(err, 'تعذر رفض الطلب.'));
                                        }
                                      }}
                                      className="px-2.5 py-1.5 border border-[#E2D9C5] text-[#8F2D2D] text-xs font-medium rounded-lg hover:bg-[#FAF7F0] cursor-pointer"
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
          {tab === 'classrooms' && hasPermission('manage_schedule') && (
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
          {tab === 'teachers' && hasPermission('manage_teachers') && (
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
                            onClick={async () => {
                              setActionError('');
                              try {
                                await updateTeacherApplicationStatus(
                                  t.id,
                                  'interview_scheduled',
                                  'الأربعاء 4:00 مساءً'
                                );
                                setActionNotice(`تمت جدولة مقابلة المعلم ${t.fullName}.`);
                              } catch (err) {
                                setActionError(getFriendlyErrorMessage(err, 'تعذر تحديث حالة المعلم.'));
                              }
                            }}
                            className="px-3 py-2 border border-[#E2D9C5] bg-[#FAF7F0] text-xs font-medium rounded-lg cursor-pointer"
                          >
                            جدولة مقابلة
                          </button>
                        )}
                        {t.status !== 'approved' && (
                          <button
                            type="button"
                            onClick={async () => {
                              setActionError('');
                              try {
                                await updateTeacherApplicationStatus(t.id, 'approved');
                                setActionNotice(`تم اعتماد المعلم ${t.fullName} وتفعيل حسابه.`);
                              } catch (err) {
                                setActionError(getFriendlyErrorMessage(err, 'تعذر اعتماد المعلم.'));
                              }
                            }}
                            className="px-4 py-2 bg-[#0D4A38] text-[#FAF7F0] text-xs font-medium rounded-lg hover:bg-[#083628] cursor-pointer"
                          >
                            اعتماد المعلم
                          </button>
                        )}
                        {t.status !== 'rejected' && (
                          <button
                            type="button"
                            onClick={async () => {
                              setActionError('');
                              try {
                                await updateTeacherApplicationStatus(t.id, 'rejected');
                                setActionNotice(`تم رفض طلب المعلم ${t.fullName}.`);
                              } catch (err) {
                                setActionError(getFriendlyErrorMessage(err, 'تعذر رفض الطلب.'));
                              }
                            }}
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
          {tab === 'payments' && hasPermission('manage_payments') && (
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
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setPayEnrollmentId(nextId);
                      const enr = enrollments.find((item) => item.id === nextId);
                      if (enr) {
                        const c = coursesCatalog.find((item) => item.id === enr.courseId);
                        if (c) {
                          setPayAmount(c.priceEgp);
                          setPayTotalLessons(c.totalLessons);
                        }
                        setPayExpiresDate(enr.courseId === 'tajweed-correction' ? addDaysIso(30) : '');
                      }
                    }}
                    className="w-full px-3 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                  >
                    {enrollments.map((enr) => (
                      <option key={enr.id} value={enr.id}>
                        {enr.studentName} — {coursesCatalog.find((c) => c.id === enr.courseId)?.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-3">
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
                    <label className="block text-xs font-medium text-[#18201C] mb-1">رصيد الحصص</label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      required
                      value={payTotalLessons}
                      onChange={(e) => setPayTotalLessons(Number(e.target.value))}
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
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#18201C] mb-1">تاريخ البدء</label>
                    <input
                      type="date"
                      value={payStartDate}
                      onChange={(e) => setPayStartDate(e.target.value)}
                      className="w-full px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#18201C] mb-1">تاريخ الانتهاء (اختياري)</label>
                    <input
                      type="date"
                      value={payExpiresDate}
                      onChange={(e) => setPayExpiresDate(e.target.value)}
                      className="w-full px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-xs tabular-nums"
                    />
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

          {/* Accounts & Direct Staff Creation Tab */}
          {tab === 'accounts' &&
            (isSuperAdmin ||
              hasPermission('manage_accounts') ||
              hasPermission('manage_teachers') ||
              hasPermission('manage_students')) && (
            <div className="space-y-6">
              {/* 2. Add Admin (Super Admin Only) & 3. Add Teacher Forms */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Add Admin Form — Super Admin Only */}
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setActionError('');
                    setActionNotice('');
                    if (!isSuperAdmin) {
                      setActionError('إنشاء حساب مدير جديد متاح حصرياً للمدير العام (Super Admin).');
                      return;
                    }
                    if (newAdminName.trim().length < 2) {
                      setActionError('يرجى إدخال اسم المدير (حرفين على الأقل).');
                      return;
                    }
                    if (!newAdminEmail.trim().includes('@')) {
                      setActionError('يرجى إدخال بريد إلكتروني صحيح للمدير.');
                      return;
                    }
                    if (
                      newAdminPassword.length < 8 ||
                      !/[A-Za-z]/.test(newAdminPassword) ||
                      !/\d/.test(newAdminPassword)
                    ) {
                      setActionError('كلمة مرور المدير يجب أن لا تقل عن 8 أحرف وتشمل حروفاً وأرقاماً.');
                      return;
                    }
                    if (newAdminPassword !== newAdminConfirmPassword) {
                      setActionError('كلمة مرور المدير وتأكيدها غير متطابقتين.');
                      return;
                    }
                    setCreatingAdmin(true);
                    try {
                      const targetRole: 'admin' = 'admin';
                      const res = await createManagedAccount({
                        fullName: newAdminName.trim(),
                        username: newAdminUsername.trim().toLowerCase() || undefined,
                        email: newAdminEmail.trim().toLowerCase(),
                        password: newAdminPassword,
                        confirmPassword: newAdminConfirmPassword,
                        role: targetRole,
                        permissions: newAdminPermissions,
                        provisioningMode: 'direct_password',
                      });
                      setNewAdminName('');
                      setNewAdminUsername('');
                      setNewAdminEmail('');
                      setNewAdminPassword('');
                      setNewAdminConfirmPassword('');
                      setNewAdminPermissions(DEFAULT_ADMIN_PERMISSIONS);
                      setActionNotice(
                        `تم إنشاء حساب المدير (${res.account.name} — ${res.account.email}) وتعيين الصلاحيات من الخادم بنجاح.`
                      );
                      await loadFullAccounts();
                    } catch (err) {
                      setActionError(
                        err instanceof Error ? err.message : 'تعذر إنشاء حساب المدير.'
                      );
                    } finally {
                      setCreatingAdmin(false);
                    }
                  }}
                  className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[#0D4A38]">
                      <ShieldCheck className="w-5 h-5" />
                      <h3 className="font-display text-2xl font-bold">إضافة مدير</h3>
                    </div>
                    <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded bg-[#EEF5F1] text-[#0D4A38]">
                      مدير أكاديمية (Admin)
                    </span>
                  </div>

                  {!isSuperAdmin ? (
                    <p className="text-xs text-[#4B5851] leading-6">
                      إنشاء وتفويض حسابات المديرين الجدد مقتصر حصرياً على المدير العام للنظام (Super Admin).
                    </p>
                  ) : (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-[#18201C] mb-1">
                            الاسم *
                          </label>
                          <input
                            type="text"
                            required
                            value={newAdminName}
                            onChange={(e) => setNewAdminName(e.target.value)}
                            placeholder="اسم المدير الكامل"
                            className="w-full px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#18201C] mb-1">
                            اسم المستخدم (اختياري)
                          </label>
                          <input
                            type="text"
                            dir="ltr"
                            value={newAdminUsername}
                            onChange={(e) => setNewAdminUsername(e.target.value)}
                            placeholder="admin.user"
                            className="w-full px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm text-left"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#18201C] mb-1">
                            البريد الإلكتروني *
                          </label>
                          <input
                            type="email"
                            required
                            dir="ltr"
                            value={newAdminEmail}
                            onChange={(e) => setNewAdminEmail(e.target.value)}
                            placeholder="admin@iqra-academy.com"
                            className="w-full px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm text-left"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="block text-xs font-medium text-[#18201C]">
                              كلمة المرور *
                            </label>
                            <button
                              type="button"
                              onClick={() => setShowNewAdminPw((v) => !v)}
                              className="inline-flex items-center gap-1 text-[11px] text-[#0D4A38] cursor-pointer"
                            >
                              {showNewAdminPw ? (
                                <EyeOff className="w-3 h-3" />
                              ) : (
                                <Eye className="w-3 h-3" />
                              )}
                              <span>{showNewAdminPw ? 'إخفاء' : 'إظهار'}</span>
                            </button>
                          </div>
                          <input
                            type={showNewAdminPw ? 'text' : 'password'}
                            required
                            minLength={8}
                            dir="ltr"
                            value={newAdminPassword}
                            onChange={(e) => setNewAdminPassword(e.target.value)}
                            placeholder="8 أحرف وأرقام"
                            className="w-full px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm text-left"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#18201C] mb-1">
                            تأكيد كلمة المرور *
                          </label>
                          <input
                            type={showNewAdminPw ? 'text' : 'password'}
                            required
                            minLength={8}
                            dir="ltr"
                            value={newAdminConfirmPassword}
                            onChange={(e) => setNewAdminConfirmPassword(e.target.value)}
                            placeholder="تأكيد كلمة المرور"
                            className="w-full px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm text-left"
                          />
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <span className="block text-xs font-bold text-[#0D4A38]">
                          الصلاحيات الممنوحة:
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          {ADMIN_PERMISSION_LIST.map((perm) => {
                            const checked = newAdminPermissions.includes(perm.key);
                            return (
                              <label
                                key={perm.key}
                                className="flex items-center gap-2 px-2.5 py-1.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-xs cursor-pointer"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) =>
                                    setNewAdminPermissions((prev) =>
                                      e.target.checked
                                        ? Array.from(new Set([...prev, perm.key]))
                                        : prev.filter((item) => item !== perm.key)
                                    )
                                  }
                                  className="accent-[#0D4A38]"
                                />
                                <span>{perm.label}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                      <button
                        type="submit"
                        disabled={creatingAdmin}
                        className="w-full py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-semibold rounded-lg hover:bg-[#083628] disabled:opacity-60 cursor-pointer"
                      >
                        {creatingAdmin ? 'جاري إنشاء المدير...' : 'إنشاء حساب المدير'}
                      </button>
                    </>
                  )}
                </form>

                {/* Add Teacher Form */}
                {canManageTeachersStaff ? (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setActionError('');
                    setActionNotice('');
                    if (newTeacherName.trim().length < 2) {
                      setActionError('يرجى إدخال اسم المعلم (حرفين على الأقل).');
                      return;
                    }
                    if (!newTeacherEmail.trim().includes('@')) {
                      setActionError('يرجى إدخال بريد إلكتروني صحيح للمعلم.');
                      return;
                    }
                    if (
                      newTeacherPassword.length < 8 ||
                      !/[A-Za-z]/.test(newTeacherPassword) ||
                      !/\d/.test(newTeacherPassword)
                    ) {
                      setActionError('كلمة مرور المعلم يجب أن لا تقل عن 8 أحرف وتشمل حروفاً وأرقاماً.');
                      return;
                    }
                    if (newTeacherPassword !== newTeacherConfirmPassword) {
                      setActionError('كلمة مرور المعلم وتأكيدها غير متطابقتين.');
                      return;
                    }
                    setCreatingTeacher(true);
                    try {
                      const res = await createManagedAccount({
                        fullName: newTeacherName.trim(),
                        email: newTeacherEmail.trim().toLowerCase(),
                        phone: newTeacherPhone.trim() || undefined,
                        password: newTeacherPassword,
                        confirmPassword: newTeacherConfirmPassword,
                        role: 'teacher',
                        provisioningMode: 'direct_password',
                        specialties: newTeacherSpecialties,
                      });
                      setNewTeacherName('');
                      setNewTeacherEmail('');
                      setNewTeacherPhone('');
                      setNewTeacherPassword('');
                      setNewTeacherConfirmPassword('');
                      setActionNotice(
                        `تم إنشاء وتفعيل حساب المعلم (${res.account.name} — ${res.account.email}) بنجاح.`
                      );
                      await loadFullAccounts();
                    } catch (err) {
                      setActionError(
                        err instanceof Error ? err.message : 'تعذر إنشاء حساب المعلم.'
                      );
                    } finally {
                      setCreatingTeacher(false);
                    }
                  }}
                  className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[#0D4A38]">
                      <UserPlus className="w-5 h-5" />
                      <h3 className="font-display text-2xl font-bold">إضافة معلم</h3>
                    </div>
                    <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded bg-[#F3EDE0] text-[#B88E44]">
                      اعتماد مباشر (Teacher)
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#18201C] mb-1">
                        اسم المعلم *
                      </label>
                      <input
                        type="text"
                        required
                        value={newTeacherName}
                        onChange={(e) => setNewTeacherName(e.target.value)}
                        placeholder="الشيخ / المعلمة"
                        className="w-full px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#18201C] mb-1">
                        البريد الإلكتروني *
                      </label>
                      <input
                        type="email"
                        required
                        dir="ltr"
                        value={newTeacherEmail}
                        onChange={(e) => setNewTeacherEmail(e.target.value)}
                        placeholder="teacher@iqra-academy.com"
                        className="w-full px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm text-left"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#18201C] mb-1">
                        الهاتف (اختياري)
                      </label>
                      <input
                        type="tel"
                        dir="ltr"
                        value={newTeacherPhone}
                        onChange={(e) => setNewTeacherPhone(e.target.value)}
                        placeholder="+20 100 ..."
                        className="w-full px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm text-left"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-xs font-medium text-[#18201C]">
                          كلمة المرور *
                        </label>
                        <button
                          type="button"
                          onClick={() => setShowNewTeacherPw((v) => !v)}
                          className="inline-flex items-center gap-1 text-[11px] text-[#0D4A38] cursor-pointer"
                        >
                          {showNewTeacherPw ? (
                            <EyeOff className="w-3 h-3" />
                          ) : (
                            <Eye className="w-3 h-3" />
                          )}
                          <span>{showNewTeacherPw ? 'إخفاء' : 'إظهار'}</span>
                        </button>
                      </div>
                      <input
                        type={showNewTeacherPw ? 'text' : 'password'}
                        required
                        minLength={8}
                        dir="ltr"
                        value={newTeacherPassword}
                        onChange={(e) => setNewTeacherPassword(e.target.value)}
                        placeholder="8 أحرف وأرقام"
                        className="w-full px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm text-left"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#18201C] mb-1">
                        تأكيد كلمة المرور *
                      </label>
                      <input
                        type={showNewTeacherPw ? 'text' : 'password'}
                        required
                        minLength={8}
                        dir="ltr"
                        value={newTeacherConfirmPassword}
                        onChange={(e) => setNewTeacherConfirmPassword(e.target.value)}
                        placeholder="تأكيد كلمة المرور"
                        className="w-full px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm text-left"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {coursesCatalog.map((c) => {
                      const active = newTeacherSpecialties.includes(c.id);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() =>
                            setNewTeacherSpecialties((prev) =>
                              prev.includes(c.id)
                                ? prev.length > 1
                                  ? prev.filter((item) => item !== c.id)
                                  : prev
                                : [...prev, c.id]
                            )
                          }
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer ${
                            active
                              ? 'bg-[#0D4A38] text-[#FAF7F0] border-[#0D4A38]'
                              : 'bg-[#FAF7F0] text-[#4B5851] border-[#E2D9C5]'
                          }`}
                        >
                          {c.title}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="submit"
                    disabled={creatingTeacher}
                    className="w-full py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-semibold rounded-lg hover:bg-[#083628] disabled:opacity-60 cursor-pointer"
                  >
                    {creatingTeacher ? 'جاري إنشاء المعلم...' : 'إنشاء حساب المعلم'}
                  </button>
                </form>
                ) : (
                  <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 flex items-center text-xs text-[#4B5851] leading-6">
                    إنشاء حسابات المعلمين متاح للمدير العام أو لمن لديه صلاحية إدارة المعلمين أو الحسابات.
                  </div>
                )}
              </div>

              {/* 1. Full Users Management Table */}
              <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <h2 className="font-display text-2xl font-bold text-[#18201C]">
                      إدارة المستخدمين ({filteredManagedUsers.length})
                    </h2>
                    <p className="text-xs text-[#4B5851]">
                      عرض، بحث، تعديل البيانات، تفعيل أو إيقاف الحساب، إعادة تعيين كلمة المرور، وحذف المستخدمين.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void loadFullAccounts()}
                      disabled={loadingAccounts}
                      className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#E2D9C5] bg-[#FAF7F0] text-xs font-medium text-[#18201C] rounded-lg hover:border-[#0D4A38] cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loadingAccounts ? 'animate-spin' : ''}`} />
                      <span>تحديث</span>
                    </button>
                    {canOpenAccountModal && (
                      <button
                        type="button"
                        onClick={openAdminAccountModal}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0D4A38] text-[#FAF7F0] text-xs font-semibold rounded-lg hover:bg-[#083628] cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>الدعوات والإعدادات المتقدمة (F8)</span>
                      </button>
                    )}
                  </div>
                </div>

                {accountsFallbackNotice && (
                  <div className="p-3 bg-[#FAF7F0] border border-[#DFC99B] rounded-xl text-xs text-[#4B5851]">
                    {accountsFallbackNotice}
                  </div>
                )}

                {setupLinkGenerated && (
                  <div className="p-3.5 bg-[#FAF7F0] border border-[#B88E44] rounded-xl space-y-1.5">
                    <p className="text-xs font-bold text-[#0D4A38]">
                      رابط إعادة تعيين / إعداد كلمة المرور الآمن:
                    </p>
                    <p dir="ltr" className="text-[11px] font-mono break-all bg-white p-2 rounded border border-[#E2D9C5]">
                      {setupLinkGenerated}
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  <div className="md:col-span-5 relative">
                    <Search className="w-4 h-4 text-[#4B5851] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={accountSearch}
                      onChange={(e) => setAccountSearch(e.target.value)}
                      placeholder="بحث بالاسم أو البريد الإلكتروني أو الهاتف..."
                      className="w-full pr-9 pl-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-xs"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <select
                      value={accountRoleFilter}
                      onChange={(e) => setAccountRoleFilter(e.target.value as 'all' | UserRole)}
                      className="w-full px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-xs"
                    >
                      <option value="all">كل الأدوار</option>
                      <option value="super_admin">المدير العام (Super Admin)</option>
                      <option value="admin">مدير أكاديمية (Admin)</option>
                      <option value="teacher">معلم (Teacher)</option>
                      <option value="student">طالب (Student)</option>
                    </select>
                  </div>
                  <div className="md:col-span-4 inline-flex items-center gap-1 p-1 bg-[#F3EDE0] border border-[#E2D9C5] rounded-lg text-xs overflow-x-auto">
                    {[
                      { id: 'all', label: `الكل (${effectiveUsersList.length})` },
                      { id: 'pending', label: `انتظار (${pendingAccountsCount})` },
                      { id: 'approved', label: 'مفعّل' },
                      { id: 'suspended', label: 'موقوف' },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setAccountFilter(f.id as typeof accountFilter)}
                        className={`px-2.5 py-1 rounded font-medium whitespace-nowrap cursor-pointer ${
                          accountFilter === f.id
                            ? 'bg-[#0D4A38] text-[#FAF7F0]'
                            : 'text-[#4B5851] hover:text-[#18201C]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredManagedUsers.length === 0 ? (
                  <p className="py-8 text-center text-sm text-[#4B5851]">
                    لا توجد حسابات مطابقة لمعايير البحث الحالية.
                  </p>
                ) : (
                  <div className="divide-y divide-[#E2D9C5] text-sm">
                    {filteredManagedUsers.map((u) => {
                      const isSelf = u.uid === sessionAuth?.uid;
                      const isBusy = busyUid === u.uid;
                      const isTargetSuperAdmin = Boolean(u.isSuperAdmin || u.role === 'super_admin');
                      const targetProtected =
                        Boolean(isTargetSuperAdmin && !isSuperAdmin) ||
                        Boolean(u.role === 'admin' && !isSuperAdmin);
                      const isEditing = editingUid === u.uid;
                      const isResettingPw = resetPwUid === u.uid;
                      const isConfirmDel = confirmDeleteUid === u.uid;

                      return (
                        <div key={u.uid} className="py-4 first:pt-0 last:pb-0 space-y-3">
                          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="font-semibold text-[#18201C]">{u.name}</p>
                                {u.username && (
                                  <span dir="ltr" className="text-[11px] font-mono text-[#0D4A38]">
                                    @{u.username}
                                  </span>
                                )}
                                <span
                                  className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                                    u.role === 'super_admin'
                                      ? 'bg-[#0D4A38] text-[#FAF7F0]'
                                      : u.role === 'admin'
                                      ? 'bg-[#EEF5F1] text-[#0D4A38]'
                                      : u.role === 'teacher'
                                      ? 'bg-[#F3EDE0] text-[#B88E44]'
                                      : 'bg-[#FAF7F0] text-[#4B5851] border border-[#E2D9C5]'
                                  }`}
                                >
                                  {u.role === 'super_admin'
                                    ? 'مدير عام'
                                    : u.role === 'admin'
                                    ? 'مدير'
                                    : u.role === 'teacher'
                                    ? 'معلم'
                                    : 'طالب'}
                                </span>
                                {u.role === 'admin' && (
                                  <span className="text-[11px] px-2 py-0.5 rounded bg-[#EEF5F1] text-[#0D4A38]">
                                    {u.permissions?.length || 0} صلاحية
                                  </span>
                                )}
                                <span
                                  className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                                    u.accountStatus === 'approved'
                                      ? 'bg-[#EEF5F1] text-[#0D4A38]'
                                      : u.accountStatus === 'pending'
                                      ? 'bg-[#F3EDE0] text-[#B88E44]'
                                      : 'bg-[#FDF0F0] text-[#8F2D2D]'
                                  }`}
                                >
                                  {u.accountStatus === 'approved'
                                    ? 'مفعّل'
                                    : u.accountStatus === 'pending'
                                    ? 'بانتظار الاعتماد'
                                    : 'موقوف'}
                                </span>
                              </div>
                              <p className="text-xs text-[#4B5851] flex flex-wrap items-center gap-2">
                                {u.email && <span dir="ltr">{u.email}</span>}
                                {u.phone && <span dir="ltr">· {u.phone}</span>}
                                <span className="font-mono text-[11px]">· {u.uid.slice(0, 12)}</span>
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              {u.accountStatus !== 'approved' ? (
                                <button
                                  type="button"
                                  disabled={isBusy || targetProtected}
                                  onClick={async () => {
                                    setActionError('');
                                    setBusyUid(u.uid);
                                    try {
                                      if (managedAccounts.length > 0) {
                                        const upd = await updateManagedAccount(u.uid, {
                                          accountStatus: 'approved',
                                        });
                                        setManagedAccounts((prev) =>
                                          prev.map((item) => (item.uid === u.uid ? upd : item))
                                        );
                                      } else {
                                        await updateUserAccountStatus(u.uid, 'approved');
                                      }
                                      setActionNotice(`تم تفعيل حساب ${u.name}.`);
                                    } catch (err) {
                                      setActionError(
                                        err instanceof Error ? err.message : 'تعذر تفعيل الحساب.'
                                      );
                                    } finally {
                                      setBusyUid(null);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#0D4A38] text-[#FAF7F0] text-xs rounded-lg cursor-pointer disabled:opacity-50"
                                >
                                  <PlayCircle className="w-3.5 h-3.5" />
                                  <span>اعتماد وتفعيل</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isBusy || isSelf || targetProtected}
                                  onClick={async () => {
                                    setActionError('');
                                    setBusyUid(u.uid);
                                    try {
                                      if (managedAccounts.length > 0) {
                                        const upd = await updateManagedAccount(u.uid, {
                                          accountStatus: 'suspended',
                                        });
                                        setManagedAccounts((prev) =>
                                          prev.map((item) => (item.uid === u.uid ? upd : item))
                                        );
                                      } else {
                                        await updateUserAccountStatus(u.uid, 'suspended');
                                      }
                                      setActionNotice(`تم إيقاف حساب ${u.name}.`);
                                    } catch (err) {
                                      setActionError(
                                        err instanceof Error ? err.message : 'تعذر إيقاف الحساب.'
                                      );
                                    } finally {
                                      setBusyUid(null);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#E2D9C5] text-[#8F2D2D] text-xs rounded-lg cursor-pointer disabled:opacity-40"
                                >
                                  <PauseCircle className="w-3.5 h-3.5" />
                                  <span>إيقاف</span>
                                </button>
                              )}

                              {managedAccounts.length > 0 && !targetProtected && (
                                <>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => {
                                      if (isEditing) {
                                        setEditingUid(null);
                                      } else {
                                        setEditingUid(u.uid);
                                        setResetPwUid(null);
                                        setConfirmDeleteUid(null);
                                        setEditName(u.name);
                                        setEditEmail(u.email);
                                        setEditPhone(u.phone);
                                        setEditRole(u.role);
                                        setEditPermissions(Array.isArray(u.permissions) ? u.permissions : []);
                                      }
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#E2D9C5] text-[#18201C] text-xs rounded-lg hover:bg-[#FAF7F0] cursor-pointer"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                    <span>تعديل</span>
                                  </button>

                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => {
                                      setEditingUid(null);
                                      setConfirmDeleteUid(null);
                                      setResetPwUid(isResettingPw ? null : u.uid);
                                      setResetPwValue('');
                                      setResetPwConfirm('');
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#E2D9C5] text-[#0D4A38] text-xs rounded-lg hover:bg-[#FAF7F0] cursor-pointer"
                                  >
                                    <KeyRound className="w-3.5 h-3.5" />
                                    <span>كلمة المرور</span>
                                  </button>

                                  {u.email && !u.email.endsWith('.local') && (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={async () => {
                                        setActionError('');
                                        setBusyUid(u.uid);
                                        try {
                                          const link = await generateManagedAccountSetupLink(u.uid);
                                          setSetupLinkGenerated(link);
                                          setActionNotice(
                                            `تم إنشاء رابط إعادة تعيين كلمة المرور لـ ${u.name}.`
                                          );
                                        } catch (err) {
                                          setActionError(
                                            err instanceof Error
                                              ? err.message
                                              : 'تعذر إصدار رابط إعادة التعيين.'
                                          );
                                        } finally {
                                          setBusyUid(null);
                                        }
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#E2D9C5] text-[#0D4A38] text-xs rounded-lg hover:bg-[#FAF7F0] cursor-pointer"
                                    >
                                      <Link2 className="w-3.5 h-3.5" />
                                      <span>رابط تعيين</span>
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    disabled={isBusy || isSelf}
                                    onClick={() => {
                                      setEditingUid(null);
                                      setResetPwUid(null);
                                      setConfirmDeleteUid(isConfirmDel ? null : u.uid);
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#E7B5B5] text-[#8F2D2D] text-xs rounded-lg hover:bg-[#FDF0F0] disabled:opacity-40 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span>حذف</span>
                                  </button>
                                </>
                              )}
                            </div>
                          </div>

                          {isEditing && (
                            <form
                              onSubmit={async (e) => {
                                e.preventDefault();
                                setActionError('');
                                setBusyUid(u.uid);
                                try {
                                  const upd = await updateManagedAccount(u.uid, {
                                    name: editName.trim(),
                                    fullName: editName.trim(),
                                    email: editEmail.trim() ? editEmail.trim().toLowerCase() : undefined,
                                    phone: editPhone.trim() || undefined,
                                    role: !isSelf && !isTargetSuperAdmin ? editRole : undefined,
                                    permissions:
                                      isSuperAdmin && !isTargetSuperAdmin && editRole === 'admin'
                                        ? editPermissions
                                        : undefined,
                                  });
                                  setManagedAccounts((prev) =>
                                    prev.map((item) => (item.uid === u.uid ? upd : item))
                                  );
                                  setEditingUid(null);
                                  setActionNotice(`تم حفظ تعديلات ${upd.name}.`);
                                } catch (err) {
                                  setActionError(
                                    err instanceof Error ? err.message : 'تعذر حفظ التعديلات.'
                                  );
                                } finally {
                                  setBusyUid(null);
                                }
                              }}
                              className="p-4 bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl space-y-3"
                            >
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                                <input
                                  type="text"
                                  required
                                  value={editName}
                                  onChange={(e) => setEditName(e.target.value)}
                                  placeholder="الاسم الكامل"
                                  className="px-3 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-xs"
                                />
                                <input
                                  type="email"
                                  dir="ltr"
                                  value={editEmail}
                                  onChange={(e) => setEditEmail(e.target.value)}
                                  placeholder="البريد الإلكتروني"
                                  className="px-3 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-xs text-left"
                                />
                                <input
                                  type="text"
                                  dir="ltr"
                                  value={editPhone}
                                  onChange={(e) => setEditPhone(e.target.value)}
                                  placeholder="الهاتف"
                                  className="px-3 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-xs text-left"
                                />
                                <div className="flex items-center gap-2">
                                  {!isSelf && !isTargetSuperAdmin && (
                                    <select
                                      value={editRole}
                                      onChange={(e) => setEditRole(e.target.value as UserRole)}
                                      className="flex-1 px-2.5 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-xs"
                                    >
                                      <option value="student">طالب</option>
                                      <option value="teacher">معلم</option>
                                      {(isSuperAdmin || u.role === 'admin') && (
                                        <option value="admin">مدير</option>
                                      )}
                                    </select>
                                  )}
                                  <button
                                    type="submit"
                                    disabled={isBusy}
                                    className="px-3.5 py-2 bg-[#0D4A38] text-[#FAF7F0] text-xs font-semibold rounded-lg cursor-pointer"
                                  >
                                    حفظ
                                  </button>
                                </div>
                              </div>
                              {isSuperAdmin && !isTargetSuperAdmin && editRole === 'admin' && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 pt-1">
                                  {ADMIN_PERMISSION_LIST.map((perm) => {
                                    const checked = editPermissions.includes(perm.key);
                                    return (
                                      <label
                                        key={perm.key}
                                        className="flex items-center gap-2 px-2.5 py-1.5 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-xs cursor-pointer"
                                      >
                                        <input
                                          type="checkbox"
                                          checked={checked}
                                          onChange={(e) =>
                                            setEditPermissions((prev) =>
                                              e.target.checked
                                                ? Array.from(new Set([...prev, perm.key]))
                                                : prev.filter((item) => item !== perm.key)
                                            )
                                          }
                                          className="accent-[#0D4A38]"
                                        />
                                        <span>{perm.label}</span>
                                      </label>
                                    );
                                  })}
                                </div>
                              )}
                            </form>
                          )}

                          {isResettingPw && (
                            <form
                              onSubmit={async (e) => {
                                e.preventDefault();
                                setActionError('');
                                if (
                                  resetPwValue.length < 8 ||
                                  !/[A-Za-z]/.test(resetPwValue) ||
                                  !/\d/.test(resetPwValue)
                                ) {
                                  setActionError(
                                    'كلمة المرور يجب أن تكون 8 أحرف على الأقل وتشمل حروفاً وأرقاماً.'
                                  );
                                  return;
                                }
                                if (resetPwValue !== resetPwConfirm) {
                                  setActionError('كلمتا المرور غير متطابقتين.');
                                  return;
                                }
                                setBusyUid(u.uid);
                                try {
                                  await resetManagedAccountPassword(
                                    u.uid,
                                    resetPwValue,
                                    resetPwConfirm
                                  );
                                  setResetPwUid(null);
                                  setActionNotice(`تم تحديث كلمة مرور ${u.name} بنجاح.`);
                                } catch (err) {
                                  setActionError(
                                    err instanceof Error
                                      ? err.message
                                      : 'تعذر تعيين كلمة المرور.'
                                  );
                                } finally {
                                  setBusyUid(null);
                                }
                              }}
                              className="p-4 bg-[#FAF7F0] border border-[#DFC99B] rounded-xl flex flex-col sm:flex-row items-stretch sm:items-center gap-3"
                            >
                              <input
                                type="password"
                                required
                                minLength={8}
                                dir="ltr"
                                value={resetPwValue}
                                onChange={(e) => setResetPwValue(e.target.value)}
                                placeholder="كلمة المرور الجديدة"
                                className="flex-1 px-3 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-xs text-left"
                              />
                              <input
                                type="password"
                                required
                                minLength={8}
                                dir="ltr"
                                value={resetPwConfirm}
                                onChange={(e) => setResetPwConfirm(e.target.value)}
                                placeholder="تأكيد كلمة المرور"
                                className="flex-1 px-3 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-xs text-left"
                              />
                              <button
                                type="submit"
                                disabled={isBusy}
                                className="px-4 py-2 bg-[#0D4A38] text-[#FAF7F0] text-xs font-semibold rounded-lg cursor-pointer"
                              >
                                تعيين
                              </button>
                            </form>
                          )}

                          {isConfirmDel && (
                            <div className="p-4 bg-[#FDF2F2] border border-[#E7B5B5] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div className="flex items-center gap-2 text-xs text-[#8A2424]">
                                <AlertTriangle className="w-4 h-4 shrink-0" />
                                <span>
                                  تأكيد حذف حساب <strong>{u.name}</strong> وتنظيف صلاحياته المرتبطة؟
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteUid(null)}
                                  className="px-3 py-1.5 bg-white border border-[#E2D9C5] text-xs rounded-lg cursor-pointer"
                                >
                                  تراجع
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={async () => {
                                    setActionError('');
                                    setBusyUid(u.uid);
                                    try {
                                      await deleteManagedAccount(u.uid);
                                      setManagedAccounts((prev) =>
                                        prev.filter((item) => item.uid !== u.uid)
                                      );
                                      setConfirmDeleteUid(null);
                                      setActionNotice(`تم حذف حساب ${u.name} بنجاح.`);
                                    } catch (err) {
                                      setActionError(
                                        err instanceof Error ? err.message : 'تعذر حذف الحساب.'
                                      );
                                    } finally {
                                      setBusyUid(null);
                                    }
                                  }}
                                  className="px-3.5 py-1.5 bg-[#8F2D2D] text-white text-xs font-semibold rounded-lg cursor-pointer"
                                >
                                  تأكيد الحذف
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {canManageSettings && (
                <div className="bg-[#F3EDE0] border border-[#E2D9C5] rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1 max-w-2xl">
                    <h3 className="font-display text-xl font-bold text-[#0D4A38]">
                      تنظيف السجلات التجريبية القديمة من قاعدة البيانات
                    </h3>
                    <p className="text-xs text-[#4B5851] leading-6">
                      يفحص هذا الإجراء مجموعات البيانات ويزيل فقط الوثائق الموسومة سابقاً كسجلات تجريبية قديمة دون المساس بأي حسابات أو بيانات حقيقية.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={cleaningDemo}
                    onClick={async () => {
                      setActionError('');
                      setCleaningDemo(true);
                      try {
                        const res = await cleanupLegacyDemoRecords();
                        setActionNotice(
                          res.deletedCount > 0
                            ? `تمت إزالة ${res.deletedCount} سجل تجريبي قديم دون المساس بالبيانات الحقيقية.`
                            : 'لا توجد أي سجلات تجريبية قديمة في قاعدة البيانات؛ المنصة نظيفة بالكامل.'
                        );
                      } catch (err) {
                        setActionError(
                          err instanceof Error ? err.message : 'تعذر تنفيذ تنظيف السجلات القديمة.'
                        );
                      } finally {
                        setCleaningDemo(false);
                      }
                    }}
                    className="px-4 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-xs font-semibold rounded-lg hover:bg-[#083628] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {cleaningDemo ? 'جاري الفحص والتنظيف...' : 'تنظيف السجلات التجريبية القديمة'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* 4. Students Management Tab */}
          {tab === 'students' && hasPermission('manage_students') && (
            <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-[#0D4A38]">
                    <GraduationCap className="w-5 h-5" />
                    <h2 className="font-display text-2xl font-bold text-[#18201C]">
                      إدارة الطلاب ({studentAccountsList.length})
                    </h2>
                  </div>
                  <p className="text-xs text-[#4B5851]">
                    متابعة الطلاب المسجلين، الدورات المشتركون بها، الرصيد المتبقي، وتفعيل أو إيقاف حساب الطالب.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#4B5851] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={studentSearch}
                      onChange={(e) => setStudentSearch(e.target.value)}
                      placeholder="بحث عن طالب بالاسم أو البريد..."
                      className="pr-9 pl-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadFullAccounts()}
                    className="p-2 border border-[#E2D9C5] bg-[#FAF7F0] rounded-lg text-[#0D4A38] cursor-pointer"
                    aria-label="تحديث قائمة الطلاب"
                  >
                    <RefreshCw className={`w-4 h-4 ${loadingAccounts ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              {studentAccountsList.length === 0 ? (
                <p className="py-8 text-center text-sm text-[#4B5851]">
                  لا توجد حسابات طلاب مطابقة بعد.
                </p>
              ) : (
                <div className="divide-y divide-[#E2D9C5] text-sm">
                  {studentAccountsList.map((stu) => {
                    const stuEnrollments = enrollments.filter((e) => e.studentId === stu.uid);
                    const stuGrants = courseAccessGrants.filter((g) => g.studentId === stu.uid);
                    const isBusy = busyUid === stu.uid;
                    const isEditing = editingUid === stu.uid;
                    const isResettingPw = resetPwUid === stu.uid;
                    const isConfirmDel = confirmDeleteUid === stu.uid;

                    return (
                      <div key={stu.uid} className="py-4 first:pt-0 last:pb-0 space-y-3">
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-bold text-[#18201C]">{stu.name}</p>
                              <span
                                className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                                  stu.accountStatus === 'approved'
                                    ? 'bg-[#EEF5F1] text-[#0D4A38]'
                                    : stu.accountStatus === 'pending'
                                    ? 'bg-[#F3EDE0] text-[#B88E44]'
                                    : 'bg-[#FDF0F0] text-[#8F2D2D]'
                                }`}
                              >
                                {stu.accountStatus === 'approved'
                                  ? 'حساب مفعّل'
                                  : stu.accountStatus === 'pending'
                                  ? 'بانتظار الاعتماد'
                                  : 'موقوف'}
                              </span>
                            </div>
                            <p className="text-xs text-[#4B5851] flex flex-wrap items-center gap-2">
                              {stu.email && <span dir="ltr">{stu.email}</span>}
                              {stu.phone && <span dir="ltr">· {stu.phone}</span>}
                              <span>· طلبات الالتحاق: {stuEnrollments.length}</span>
                            </p>

                            {stuEnrollments.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 pt-1">
                                {stuEnrollments.map((enr) => {
                                  const courseTitle =
                                    coursesCatalog.find((c) => c.id === enr.courseId)?.title ||
                                    enr.courseId;
                                  const grant = stuGrants.find((g) => g.courseId === enr.courseId);
                                  const activeGrant = isCourseAccessCurrentlyValid(grant);
                                  return (
                                    <span
                                      key={enr.id}
                                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] border ${
                                        activeGrant
                                          ? 'bg-[#EEF5F1] border-[#0D4A38]/30 text-[#0D4A38]'
                                          : 'bg-[#FAF7F0] border-[#E2D9C5] text-[#4B5851]'
                                      }`}
                                    >
                                      <span>{courseTitle}</span>
                                      <span className="tabular-nums">
                                        ({enr.remainingLessons} حصة متبقية)
                                      </span>
                                    </span>
                                  );
                                })}
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            {stu.accountStatus !== 'approved' ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={async () => {
                                  setActionError('');
                                  setBusyUid(stu.uid);
                                  try {
                                    if (managedAccounts.length > 0) {
                                      const upd = await updateManagedAccount(stu.uid, {
                                        accountStatus: 'approved',
                                      });
                                      setManagedAccounts((prev) =>
                                        prev.map((item) => (item.uid === stu.uid ? upd : item))
                                      );
                                    } else {
                                      await updateUserAccountStatus(stu.uid, 'approved');
                                    }
                                    setActionNotice(`تم تفعيل حساب الطالب ${stu.name}.`);
                                  } catch (err) {
                                    setActionError(
                                      err instanceof Error ? err.message : 'تعذر تفعيل الطالب.'
                                    );
                                  } finally {
                                    setBusyUid(null);
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#0D4A38] text-[#FAF7F0] text-xs font-medium rounded-lg cursor-pointer"
                              >
                                <PlayCircle className="w-3.5 h-3.5" />
                                <span>تفعيل الحساب</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={async () => {
                                  setActionError('');
                                  setBusyUid(stu.uid);
                                  try {
                                    if (managedAccounts.length > 0) {
                                      const upd = await updateManagedAccount(stu.uid, {
                                        accountStatus: 'suspended',
                                      });
                                      setManagedAccounts((prev) =>
                                        prev.map((item) => (item.uid === stu.uid ? upd : item))
                                      );
                                    } else {
                                      await updateUserAccountStatus(stu.uid, 'suspended');
                                    }
                                    setActionNotice(`تم إيقاف حساب الطالب ${stu.name}.`);
                                  } catch (err) {
                                    setActionError(
                                      err instanceof Error ? err.message : 'تعذر إيقاف الطالب.'
                                    );
                                  } finally {
                                    setBusyUid(null);
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-3 py-1.5 border border-[#E2D9C5] text-[#8F2D2D] text-xs font-medium rounded-lg cursor-pointer"
                              >
                                <PauseCircle className="w-3.5 h-3.5" />
                                <span>إيقاف الحساب</span>
                              </button>
                            )}

                            {managedAccounts.length > 0 && (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    setResetPwUid(null);
                                    setConfirmDeleteUid(null);
                                    if (isEditing) {
                                      setEditingUid(null);
                                    } else {
                                      setEditingUid(stu.uid);
                                      setEditName(stu.name);
                                      setEditEmail(stu.email);
                                      setEditPhone(stu.phone);
                                      setEditRole('student');
                                      setEditPermissions([]);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#E2D9C5] text-[#18201C] text-xs rounded-lg hover:bg-[#FAF7F0] cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  <span>تعديل</span>
                                </button>

                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    setEditingUid(null);
                                    setConfirmDeleteUid(null);
                                    setResetPwUid(isResettingPw ? null : stu.uid);
                                    setResetPwValue('');
                                    setResetPwConfirm('');
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#E2D9C5] text-[#0D4A38] text-xs rounded-lg hover:bg-[#FAF7F0] cursor-pointer"
                                >
                                  <KeyRound className="w-3.5 h-3.5" />
                                  <span>كلمة المرور</span>
                                </button>

                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    setEditingUid(null);
                                    setResetPwUid(null);
                                    setConfirmDeleteUid(isConfirmDel ? null : stu.uid);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#E7B5B5] text-[#8F2D2D] text-xs rounded-lg hover:bg-[#FDF0F0] cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>حذف</span>
                                </button>
                              </>
                            )}

                            {stuEnrollments.length > 0 && hasPermission('manage_enrollments') && (
                              <button
                                type="button"
                                onClick={() => setTab('enrollments')}
                                className="px-2.5 py-1.5 border border-[#0D4A38] text-[#0D4A38] text-xs rounded-lg hover:bg-[#EEF5F1] cursor-pointer"
                              >
                                إدارة دوراته
                              </button>
                            )}
                          </div>
                        </div>

                        {isEditing && (
                          <form
                            onSubmit={async (e) => {
                              e.preventDefault();
                              setActionError('');
                              setBusyUid(stu.uid);
                              try {
                                const upd = await updateManagedAccount(stu.uid, {
                                  name: editName.trim(),
                                  fullName: editName.trim(),
                                  email: editEmail.trim() ? editEmail.trim().toLowerCase() : undefined,
                                  phone: editPhone.trim() || undefined,
                                });
                                setManagedAccounts((prev) =>
                                  prev.map((item) => (item.uid === stu.uid ? upd : item))
                                );
                                setEditingUid(null);
                                setActionNotice(`تم حفظ بيانات الطالب ${upd.name}.`);
                              } catch (err) {
                                setActionError(
                                  err instanceof Error ? err.message : 'تعذر تعديل بيانات الطالب.'
                                );
                              } finally {
                                setBusyUid(null);
                              }
                            }}
                            className="p-4 bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl grid grid-cols-1 sm:grid-cols-4 gap-3"
                          >
                            <input
                              type="text"
                              required
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              placeholder="اسم الطالب"
                              className="px-3 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-xs"
                            />
                            <input
                              type="email"
                              dir="ltr"
                              value={editEmail}
                              onChange={(e) => setEditEmail(e.target.value)}
                              placeholder="البريد الإلكتروني"
                              className="px-3 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-xs text-left"
                            />
                            <input
                              type="text"
                              dir="ltr"
                              value={editPhone}
                              onChange={(e) => setEditPhone(e.target.value)}
                              placeholder="رقم الهاتف"
                              className="px-3 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-xs text-left"
                            />
                            <button
                              type="submit"
                              disabled={isBusy}
                              className="px-4 py-2 bg-[#0D4A38] text-[#FAF7F0] text-xs font-semibold rounded-lg cursor-pointer"
                            >
                              حفظ بيانات الطالب
                            </button>
                          </form>
                        )}

                        {isResettingPw && (
                          <form
                            onSubmit={async (e) => {
                              e.preventDefault();
                              setActionError('');
                              if (
                                resetPwValue.length < 8 ||
                                !/[A-Za-z]/.test(resetPwValue) ||
                                !/\d/.test(resetPwValue)
                              ) {
                                setActionError(
                                  'كلمة المرور يجب أن تكون 8 أحرف على الأقل وتشمل حروفاً وأرقاماً.'
                                );
                                return;
                              }
                              if (resetPwValue !== resetPwConfirm) {
                                setActionError('كلمتا المرور غير متطابقتين.');
                                return;
                              }
                              setBusyUid(stu.uid);
                              try {
                                await resetManagedAccountPassword(
                                  stu.uid,
                                  resetPwValue,
                                  resetPwConfirm
                                );
                                setResetPwUid(null);
                                setActionNotice(`تم تحديث كلمة مرور الطالب ${stu.name} بنجاح.`);
                              } catch (err) {
                                setActionError(
                                  err instanceof Error ? err.message : 'تعذر تعيين كلمة المرور.'
                                );
                              } finally {
                                setBusyUid(null);
                              }
                            }}
                            className="p-4 bg-[#FAF7F0] border border-[#DFC99B] rounded-xl flex flex-col sm:flex-row items-stretch sm:items-center gap-3"
                          >
                            <input
                              type="password"
                              required
                              minLength={8}
                              dir="ltr"
                              value={resetPwValue}
                              onChange={(e) => setResetPwValue(e.target.value)}
                              placeholder="كلمة المرور الجديدة"
                              className="flex-1 px-3 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-xs text-left"
                            />
                            <input
                              type="password"
                              required
                              minLength={8}
                              dir="ltr"
                              value={resetPwConfirm}
                              onChange={(e) => setResetPwConfirm(e.target.value)}
                              placeholder="تأكيد كلمة المرور"
                              className="flex-1 px-3 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-xs text-left"
                            />
                            <button
                              type="submit"
                              disabled={isBusy}
                              className="px-4 py-2 bg-[#0D4A38] text-[#FAF7F0] text-xs font-semibold rounded-lg cursor-pointer"
                            >
                              تعيين
                            </button>
                          </form>
                        )}

                        {isConfirmDel && (
                          <div className="p-4 bg-[#FDF2F2] border border-[#E7B5B5] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="flex items-center gap-2 text-xs text-[#8A2424]">
                              <AlertTriangle className="w-4 h-4 shrink-0" />
                              <span>
                                تأكيد حذف حساب الطالب <strong>{stu.name}</strong> وإلغاء صلاحيات دوراته المرتبطة؟
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteUid(null)}
                                className="px-3 py-1.5 bg-white border border-[#E2D9C5] text-xs rounded-lg cursor-pointer"
                              >
                                تراجع
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={async () => {
                                  setActionError('');
                                  setBusyUid(stu.uid);
                                  try {
                                    await deleteManagedAccount(stu.uid);
                                    setManagedAccounts((prev) =>
                                      prev.filter((item) => item.uid !== stu.uid)
                                    );
                                    setConfirmDeleteUid(null);
                                    setActionNotice(`تم حذف حساب الطالب ${stu.name} بنجاح.`);
                                  } catch (err) {
                                    setActionError(
                                      err instanceof Error ? err.message : 'تعذر حذف الطالب.'
                                    );
                                  } finally {
                                    setBusyUid(null);
                                  }
                                }}
                                className="px-3.5 py-1.5 bg-[#8F2D2D] text-white text-xs font-semibold rounded-lg cursor-pointer"
                              >
                                تأكيد الحذف
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Courses & Protected Materials Tab */}
          {tab === 'courses' && hasPermission('manage_courses') && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={async () => {
                    setActionError('');
                    try {
                      await syncDefaultCoursesToFirestore();
                      setActionNotice('تم حفظ ومزامنة الدورات الثلاث في Firestore.');
                    } catch (err) {
                      setActionError(getFriendlyErrorMessage(err, 'تعذر مزامنة الدورات.'));
                    }
                  }}
                  className="px-4 py-2 bg-[#0D4A38] text-[#FAF7F0] text-xs font-medium rounded-lg hover:bg-[#083628] cursor-pointer"
                >
                  مزامنة الدورات الافتراضية مع Firestore
                </button>
                <button
                  type="button"
                  disabled={seedingMats}
                  onClick={async () => {
                    setActionError('');
                    setSeedingMats(true);
                    try {
                      const count = await seedDefaultCourseMaterials();
                      setActionNotice(`تم نشر ${count} مادة تعليمية محمية للدورات الثلاث بنجاح.`);
                    } catch (err) {
                      setActionError(getFriendlyErrorMessage(err, 'تعذر نشر المواد المبدئية.'));
                    } finally {
                      setSeedingMats(false);
                    }
                  }}
                  className="px-4 py-2 border border-[#0D4A38] text-[#0D4A38] bg-[#FFFDF9] text-xs font-semibold rounded-lg hover:bg-[#EEF5F1] disabled:opacity-60 cursor-pointer"
                >
                  {seedingMats ? 'جاري النشر...' : 'نشر المواد المبدئية للدورات الثلاث'}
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

              {/* Protected Materials Editor */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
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
                        resourceUrl: matResourceUrl.trim() || undefined,
                      });
                      setMatTitle('');
                      setMatContent('');
                      setMatResourceUrl('');
                      setActionNotice('تم حفظ المادة المحمية للدورة المحددة بنجاح.');
                    } catch (err) {
                      setActionError(getFriendlyErrorMessage(err, 'تعذر حفظ المادة التعليمية.'));
                    } finally {
                      setSavingMat(false);
                    }
                  }}
                  className="lg:col-span-5 bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4"
                >
                  <div className="flex items-center gap-2 text-[#0D4A38]">
                    <BookOpen className="w-5 h-5" />
                    <h3 className="font-display text-2xl font-bold">إضافة مادة محمية لدورة</h3>
                  </div>
                  <select
                    value={matCourseId}
                    onChange={(e) => setMatCourseId(e.target.value as CourseId)}
                    className="w-full px-3 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                  >
                    {coursesCatalog.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      value={matModuleNumber}
                      onChange={(e) => setMatModuleNumber(e.target.value)}
                      placeholder="رقم المحور (01)"
                      className="px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                    />
                    <select
                      value={matKind}
                      onChange={(e) => setMatKind(e.target.value as CourseMaterialKind)}
                      className="px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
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
                    placeholder="عنوان المادة التعليمية"
                    className="w-full px-3 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                  />
                  <textarea
                    rows={3}
                    required
                    value={matContent}
                    onChange={(e) => setMatContent(e.target.value)}
                    placeholder="نص الشرح أو التوجيهات المحمية..."
                    className="w-full px-3 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                  />
                  <input
                    type="url"
                    value={matResourceUrl}
                    onChange={(e) => setMatResourceUrl(e.target.value)}
                    placeholder="رابط مرفق خارجي آمن https:// (اختياري)"
                    dir="ltr"
                    className="w-full px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-xs text-left"
                  />
                  <button
                    type="submit"
                    disabled={savingMat}
                    className="w-full py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] disabled:opacity-60 cursor-pointer"
                  >
                    {savingMat ? 'جاري الحفظ...' : 'نشر المادة المحمية'}
                  </button>
                </form>

                <div className="lg:col-span-7 bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4">
                  <h3 className="font-display text-2xl font-bold text-[#18201C]">
                    المواد المنشورة لدورة: {coursesCatalog.find((c) => c.id === matCourseId)?.title}
                  </h3>
                  {(courseMaterials[matCourseId] ?? []).length === 0 ? (
                    <p className="text-sm text-[#4B5851] py-6">
                      لا توجد مواد منشورة لهذه الدورة بعد. يمكنك إضافتها يدوياً أو استخدام زر نشر المواد المبدئية أعلاه.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#E2D9C5]">
                      {(courseMaterials[matCourseId] ?? []).map((mat) => (
                        <div key={mat.id} className="py-3.5 flex items-start justify-between gap-4">
                          <div className="space-y-1">
                            <p className="text-sm font-bold text-[#0D4A38]">
                              {mat.moduleNumber} · {mat.title}
                            </p>
                            <p className="text-xs text-[#4B5851] leading-6">{mat.content}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void deleteCourseMaterial(matCourseId, mat.id)}
                            aria-label="حذف المادة"
                            className="p-2 text-[#8F2D2D] hover:bg-[#FDF0F0] rounded-lg shrink-0 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Audit Logs Tab */}
          {tab === 'audit' && hasPermission('view_audit') && (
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
          {tab === 'inquiries' && hasPermission('manage_inquiries') && (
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
