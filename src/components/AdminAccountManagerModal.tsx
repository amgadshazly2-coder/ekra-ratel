import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  MailPlus,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAcademy } from '../context/AcademyContext';
import {
  ADMIN_PERMISSION_LIST,
  AccountStatus,
  AdminPermission,
  CourseId,
  InvitationRecord,
  InvitationStatus,
  ManagedAccountRecord,
  TeacherApplicationStatus,
  UserRole,
} from '../types/academy';

const DEFAULT_ADMIN_PERMISSIONS: AdminPermission[] = [
  'manage_enrollments',
  'manage_students',
  'manage_schedule',
];

const AVAILABILITY_PRESETS = [
  'الفترة الصباحية (9 ص - 1 م)',
  'فترة الظهيرة (1 م - 5 م)',
  'الفترة المسائية (6 م - 10 م)',
  'عطلة نهاية الأسبوع',
];

const ROLE_LABELS: Record<UserRole, string> = {
  student: 'طالب',
  teacher: 'معلم',
  admin: 'مدير أكاديمية',
  super_admin: 'مدير عام النظام',
};

const STATUS_LABELS: Record<AccountStatus, string> = {
  approved: 'مفعّل',
  pending: 'بانتظار الاعتماد',
  suspended: 'معطل',
};

const TEACHER_STATUS_LABELS: Record<TeacherApplicationStatus, string> = {
  pending_interview: 'بانتظار المقابلة / الاعتماد',
  interview_scheduled: 'مقابلة مجدولة',
  approved: 'معلم معتمد',
  rejected: 'مرفوض',
};

const INVITE_STATUS_LABELS: Record<InvitationStatus, string> = {
  pending: 'بانتظار التفعيل',
  accepted: 'تم التفعيل',
  revoked: 'ملغاة',
  expired: 'منتهية الصلاحية',
};

export const AdminAccountManagerModal: React.FC = () => {
  const {
    auth,
    firebaseUser,
    coursesCatalog,
    hasPermission,
    adminAccountModalOpen,
    closeAdminAccountModal,
    fetchManagedAccounts,
    createManagedAccount,
    updateManagedAccount,
    resetManagedAccountPassword,
    generateManagedAccountSetupLink,
    deleteManagedAccount,
    fetchInvitations,
    createInvitation,
    revokeInvitation,
  } = useAcademy();

  const isSuperAdminCaller = Boolean(auth?.isSuperAdmin || auth?.role === 'super_admin');

  const isAuthorizedStaff = Boolean(
    adminAccountModalOpen &&
      (auth?.role === 'super_admin' || auth?.role === 'admin') &&
      auth.accountStatus === 'approved' &&
      auth.active !== false &&
      !auth.mustChangePassword &&
      firebaseUser?.emailVerified &&
      (isSuperAdminCaller || hasPermission('manage_accounts') || hasPermission('manage_teachers'))
  );

  const [activeTab, setActiveTab] = useState<'create' | 'invite' | 'manage'>('create');

  // Method A: Direct Account Creation Form State (NEVER allows creating super_admin)
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [provisioningMode, setProvisioningMode] = useState<'direct_password' | 'setup_link'>(
    'setup_link'
  );
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [accountRole, setAccountRole] = useState<'teacher' | 'admin'>('teacher');
  const [createPermissions, setCreatePermissions] =
    useState<AdminPermission[]>(DEFAULT_ADMIN_PERMISSIONS);
  const [requiresApproval, setRequiresApproval] = useState(false);

  // Teacher-specific fields
  const [phone, setPhone] = useState('');
  const [qualifications, setQualifications] = useState('');
  const [specialties, setSpecialties] = useState<CourseId[]>(['noor-albayan']);
  const [experienceSummary, setExperienceSummary] = useState('');
  const [weeklyHours, setWeeklyHours] = useState('15 ساعة أسبوعياً');
  const [availabilityWindows, setAvailabilityWindows] = useState<string[]>([
    'الفترة المسائية (6 م - 10 م)',
  ]);

  const [creating, setCreating] = useState(false);
  const [generatedSetupLink, setGeneratedSetupLink] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Method B: Single-Use Invitation Form & List State
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteFullName, setInviteFullName] = useState('');
  const [inviteRole, setInviteRole] = useState<'teacher' | 'admin'>('teacher');
  const [invitePermissions, setInvitePermissions] =
    useState<AdminPermission[]>(DEFAULT_ADMIN_PERMISSIONS);
  const [inviteExpiresInHours, setInviteExpiresInHours] = useState<number>(72);
  const [invitePhone, setInvitePhone] = useState('');
  const [inviteQualifications, setInviteQualifications] = useState('');
  const [inviteSpecialties, setInviteSpecialties] = useState<CourseId[]>(['noor-albayan']);
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [createdActivationUrl, setCreatedActivationUrl] = useState('');
  const [invitations, setInvitations] = useState<InvitationRecord[]>([]);
  const [loadingInvitations, setLoadingInvitations] = useState(false);
  const [revokingInviteId, setRevokingInviteId] = useState<string | null>(null);

  // Account Management Tab State
  const [accounts, setAccounts] = useState<ManagedAccountRecord[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'staff' | 'all' | UserRole>('staff');
  const [statusFilter, setStatusFilter] = useState<'all' | AccountStatus>('all');
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [pendingRoleEdits, setPendingRoleEdits] = useState<Record<string, UserRole>>({});

  // Inline Edit User / Teacher Info State
  const [editingUid, setEditingUid] = useState<string | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('teacher');
  const [editPermissions, setEditPermissions] = useState<AdminPermission[]>([]);
  const [editQualifications, setEditQualifications] = useState('');
  const [editExperience, setEditExperience] = useState('');
  const [editSpecialties, setEditSpecialties] = useState<CourseId[]>(['noor-albayan']);
  const [editWeeklyHours, setEditWeeklyHours] = useState('');
  const [editTeacherStatus, setEditTeacherStatus] =
    useState<TeacherApplicationStatus>('pending_interview');

  // Inline Password Reset State
  const [resettingPwUid, setResettingPwUid] = useState<string | null>(null);
  const [newUserPassword, setNewUserPassword] = useState('');
  const [confirmNewUserPassword, setConfirmNewUserPassword] = useState('');
  const [showResetPw, setShowResetPw] = useState(false);

  // Inline Delete Confirmation State
  const [confirmDeleteUid, setConfirmDeleteUid] = useState<string | null>(null);

  const loadAccounts = useCallback(async () => {
    if (!isAuthorizedStaff) return;
    setLoadingAccounts(true);
    setError('');
    try {
      const list = await fetchManagedAccounts();
      setAccounts(list);
      const initialRoles: Record<string, UserRole> = {};
      list.forEach((acc) => {
        initialRoles[acc.uid] = acc.role;
      });
      setPendingRoleEdits(initialRoles);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل قائمة الحسابات من الخادم.');
    } finally {
      setLoadingAccounts(false);
    }
  }, [fetchManagedAccounts, isAuthorizedStaff]);

  const loadInvitations = useCallback(async () => {
    if (!isAuthorizedStaff) return;
    setLoadingInvitations(true);
    setError('');
    try {
      const list = await fetchInvitations();
      setInvitations(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل قائمة الدعوات.');
    } finally {
      setLoadingInvitations(false);
    }
  }, [fetchInvitations, isAuthorizedStaff]);

  useEffect(() => {
    if (isAuthorizedStaff) {
      void loadAccounts();
      void loadInvitations();
    }
  }, [isAuthorizedStaff, loadAccounts, loadInvitations]);

  useEffect(() => {
    if (!adminAccountModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeAdminAccountModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [adminAccountModalOpen, closeAdminAccountModal]);

  const filteredAccounts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return accounts.filter((acc) => {
      if (roleFilter === 'staff') {
        if (acc.role !== 'super_admin' && acc.role !== 'admin' && acc.role !== 'teacher') return false;
      } else if (roleFilter !== 'all' && acc.role !== roleFilter) {
        return false;
      }
      if (statusFilter !== 'all' && acc.accountStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        acc.name.toLowerCase().includes(q) ||
        (acc.username || '').toLowerCase().includes(q) ||
        acc.email.toLowerCase().includes(q) ||
        acc.phone.toLowerCase().includes(q) ||
        acc.uid.toLowerCase().includes(q)
      );
    });
  }, [accounts, roleFilter, searchQuery, statusFilter]);

  if (!isAuthorizedStaff) return null;

  const copyLink = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2500);
    } catch {
      setError('تعذر النسخ التلقائي للحافظة؛ يرجى نسخ الرابط يدوياً.');
    }
  };

  const toggleSpecialty = (courseId: CourseId) => {
    setSpecialties((prev) =>
      prev.includes(courseId)
        ? prev.length > 1
          ? prev.filter((c) => c !== courseId)
          : prev
        : [...prev, courseId]
    );
  };

  const toggleInviteSpecialty = (courseId: CourseId) => {
    setInviteSpecialties((prev) =>
      prev.includes(courseId)
        ? prev.length > 1
          ? prev.filter((c) => c !== courseId)
          : prev
        : [...prev, courseId]
    );
  };

  const toggleAvailability = (windowLabel: string) => {
    setAvailabilityWindows((prev) =>
      prev.includes(windowLabel)
        ? prev.length > 1
          ? prev.filter((w) => w !== windowLabel)
          : prev
        : [...prev, windowLabel]
    );
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setGeneratedSetupLink('');

    const normUsername = username.trim().toLowerCase();
    const normEmail = email.trim().toLowerCase();

    if (fullName.trim().length < 2) {
      setError('يرجى إدخال الاسم الكامل (حرفين على الأقل).');
      return;
    }
    if (!normUsername && !normEmail) {
      setError('يرجى إدخال اسم المستخدم أو البريد الإلكتروني.');
      return;
    }
    if (normUsername && !/^[a-z0-9._-]{3,40}$/.test(normUsername)) {
      setError('اسم المستخدم يجب أن يتكون من 3 إلى 40 حرفاً بالإنجليزية والأرقام أو (. _ -) فقط.');
      return;
    }
    if (normEmail && !normEmail.includes('@')) {
      setError('يرجى إدخال بريد إلكتروني صحيح.');
      return;
    }
    if (provisioningMode === 'setup_link' && (!normEmail || normEmail.endsWith('.local'))) {
      setError('إصدار رابط إعداد كلمة المرور يتطلب بريداً إلكترونياً حقيقياً لصاحب الحساب.');
      return;
    }
    if (provisioningMode === 'direct_password') {
      if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
        setError('كلمة المرور يجب أن لا تقل عن 8 أحرف وأن تحتوي على حروف وأرقام.');
        return;
      }
      if (password !== confirmPassword) {
        setError('كلمتا المرور غير متطابقتين.');
        return;
      }
    }

    setCreating(true);
    try {
      const result = await createManagedAccount({
        fullName: fullName.trim(),
        username: normUsername || undefined,
        email: normEmail || undefined,
        provisioningMode,
        password: provisioningMode === 'direct_password' ? password : undefined,
        confirmPassword: provisioningMode === 'direct_password' ? confirmPassword : undefined,
        role: accountRole,
        permissions: isSuperAdminCaller && accountRole === 'admin' ? createPermissions : undefined,
        requiresApproval: accountRole === 'teacher' ? requiresApproval : false,
        phone: phone.trim() || undefined,
        qualifications: accountRole === 'teacher' ? qualifications.trim() || undefined : undefined,
        specialties: accountRole === 'teacher' ? specialties : undefined,
        experienceSummary:
          accountRole === 'teacher' ? experienceSummary.trim() || undefined : undefined,
        weeklyHours: accountRole === 'teacher' ? weeklyHours.trim() || undefined : undefined,
        availabilityWindows: accountRole === 'teacher' ? availabilityWindows : undefined,
      });

      const created = result.account;
      if (result.passwordSetupLink) {
        setGeneratedSetupLink(result.passwordSetupLink);
      }

      setNotice(
        accountRole === 'admin'
          ? `تم إنشاء حساب المدير (${created.name}${created.username ? ` — @${created.username}` : ''}).`
          : `تم إنشاء حساب المعلم (${created.name}${created.username ? ` — @${created.username}` : ''}) بحالة ${
              created.accountStatus === 'pending' ? 'بانتظار الاعتماد' : 'معتمد ومفعّل'
            }.`
      );

      setFullName('');
      setUsername('');
      setEmail('');
      setPassword('');
      setConfirmPassword('');
      setCreatePermissions(DEFAULT_ADMIN_PERMISSIONS);
      setPhone('');
      setQualifications('');
      setExperienceSummary('');
      await loadAccounts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إنشاء الحساب.');
    } finally {
      setCreating(false);
    }
  };

  const handleCreateInvitation = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setCreatedActivationUrl('');

    const normEmail = inviteEmail.trim().toLowerCase();
    if (!normEmail || !normEmail.includes('@')) {
      setError('يرجى إدخال بريد إلكتروني صحيح للمدعو.');
      return;
    }
    if (inviteFullName.trim().length < 2) {
      setError('يرجى إدخال الاسم الكامل للمدعو.');
      return;
    }

    setCreatingInvite(true);
    try {
      const res = await createInvitation({
        email: normEmail,
        fullName: inviteFullName.trim(),
        role: inviteRole,
        permissions: isSuperAdminCaller && inviteRole === 'admin' ? invitePermissions : undefined,
        expiresInHours: inviteExpiresInHours,
        phone: invitePhone.trim() || undefined,
        qualifications:
          inviteRole === 'teacher' ? inviteQualifications.trim() || undefined : undefined,
        specialties: inviteRole === 'teacher' ? inviteSpecialties : undefined,
      });

      setCreatedActivationUrl(res.activationUrl);
      setNotice(
        `تم إنشاء دعوة موثقة لمرة واحدة للبريد ${res.invitation.email} بدور (${ROLE_LABELS[res.invitation.role]}).`
      );
      setInviteEmail('');
      setInviteFullName('');
      setInvitePhone('');
      setInviteQualifications('');
      setInvitePermissions(DEFAULT_ADMIN_PERMISSIONS);
      await loadInvitations();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إنشاء الدعوة.');
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleRevokeInvitation = async (inv: InvitationRecord) => {
    setError('');
    setNotice('');
    setRevokingInviteId(inv.id);
    try {
      await revokeInvitation(inv.id);
      setNotice(`تم إلغاء الدعوة المرسلة إلى (${inv.email}).`);
      await loadInvitations();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إلغاء الدعوة.');
    } finally {
      setRevokingInviteId(null);
    }
  };

  const handleToggleAccountStatus = async (acc: ManagedAccountRecord, nextStatus: AccountStatus) => {
    setError('');
    setNotice('');
    setBusyUid(acc.uid);
    try {
      const updated = await updateManagedAccount(acc.uid, { accountStatus: nextStatus });
      setAccounts((prev) => prev.map((item) => (item.uid === acc.uid ? updated : item)));
      setNotice(
        `تم تحديث حالة حساب ${updated.name} إلى (${STATUS_LABELS[updated.accountStatus]}).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحديث حالة الحساب.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleUpdateRole = async (acc: ManagedAccountRecord) => {
    const nextRole = pendingRoleEdits[acc.uid];
    if (!nextRole || nextRole === acc.role) return;
    setError('');
    setNotice('');
    setBusyUid(acc.uid);
    try {
      const updated = await updateManagedAccount(acc.uid, { role: nextRole });
      setAccounts((prev) => prev.map((item) => (item.uid === acc.uid ? updated : item)));
      setNotice(`تم تحديث دور ${updated.name} إلى (${ROLE_LABELS[updated.role]}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تعديل الدور.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleGenerateSetupLinkForAccount = async (acc: ManagedAccountRecord) => {
    setError('');
    setNotice('');
    setGeneratedSetupLink('');
    setBusyUid(acc.uid);
    try {
      const link = await generateManagedAccountSetupLink(acc.uid);
      setGeneratedSetupLink(link);
      setNotice(`تم إصدار رابط إعداد كلمة المرور لحساب (${acc.name}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إنشاء رابط إعداد كلمة المرور.');
    } finally {
      setBusyUid(null);
    }
  };

  const startEditingAccount = (acc: ManagedAccountRecord) => {
    setEditingUid(acc.uid);
    setResettingPwUid(null);
    setConfirmDeleteUid(null);
    setEditFullName(acc.name);
    setEditUsername(acc.username || '');
    setEditEmail(acc.email || '');
    setEditPhone(acc.phone || '');
    setEditRole(acc.role);
    setEditPermissions(Array.isArray(acc.permissions) ? acc.permissions : []);
    setEditQualifications(acc.teacherProfile?.qualifications || '');
    setEditExperience(acc.teacherProfile?.experienceSummary || '');
    setEditSpecialties(
      acc.teacherProfile?.specialties && acc.teacherProfile.specialties.length > 0
        ? acc.teacherProfile.specialties
        : ['noor-albayan']
    );
    setEditWeeklyHours(acc.teacherProfile?.weeklyHours || '15 ساعة أسبوعياً');
    setEditTeacherStatus(acc.teacherProfile?.status || 'pending_interview');
    setError('');
    setNotice('');
  };

  const handleSaveAccountInfo = async (e: React.FormEvent, acc: ManagedAccountRecord) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusyUid(acc.uid);
    try {
      const isTeacher = editRole === 'teacher' || Boolean(acc.teacherProfile);
      const isTargetSuperAdmin = Boolean(acc.isSuperAdmin || acc.role === 'super_admin');
      const canModifyRole = acc.uid !== auth?.uid && !isTargetSuperAdmin;
      const updated = await updateManagedAccount(acc.uid, {
        name: editFullName.trim(),
        fullName: editFullName.trim(),
        username: editUsername.trim() ? editUsername.trim().toLowerCase() : undefined,
        email: editEmail.trim() ? editEmail.trim().toLowerCase() : undefined,
        phone: editPhone.trim() || undefined,
        role: canModifyRole ? editRole : undefined,
        permissions:
          isSuperAdminCaller && !isTargetSuperAdmin && editRole === 'admin'
            ? editPermissions
            : undefined,
        ...(isTeacher
          ? {
              qualifications: editQualifications.trim() || undefined,
              experienceSummary: editExperience.trim() || undefined,
              specialties: editSpecialties,
              weeklyHours: editWeeklyHours.trim() || undefined,
              teacherStatus: editTeacherStatus,
            }
          : {}),
      });
      setAccounts((prev) => prev.map((item) => (item.uid === acc.uid ? updated : item)));
      setPendingRoleEdits((prev) => ({ ...prev, [acc.uid]: updated.role }));
      setEditingUid(null);
      setNotice(`تم حفظ تعديلات حساب (${updated.name}) بنجاح.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ تعديلات الحساب.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent, acc: ManagedAccountRecord) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (
      newUserPassword.length < 8 ||
      !/[A-Za-z]/.test(newUserPassword) ||
      !/\d/.test(newUserPassword)
    ) {
      setError('كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل وتشمل حروفاً وأرقاماً.');
      return;
    }
    if (newUserPassword !== confirmNewUserPassword) {
      setError('كلمتا المرور غير متطابقتين.');
      return;
    }
    setBusyUid(acc.uid);
    try {
      await resetManagedAccountPassword(acc.uid, newUserPassword, confirmNewUserPassword);
      setResettingPwUid(null);
      setNewUserPassword('');
      setConfirmNewUserPassword('');
      setNotice(`تمت إعادة تعيين كلمة مرور (${acc.name}) وإبطال الجلسات القديمة.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إعادة تعيين كلمة المرور.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleDeleteConfirmed = async (acc: ManagedAccountRecord) => {
    setError('');
    setNotice('');
    setBusyUid(acc.uid);
    try {
      await deleteManagedAccount(acc.uid);
      setAccounts((prev) => prev.filter((item) => item.uid !== acc.uid));
      setConfirmDeleteUid(null);
      setNotice(`تم حذف حساب (${acc.name}) نهائياً وتوثيق الإجراء في سجل التدقيق.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حذف الحساب.');
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-account-manager-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#18201C]/75 backdrop-blur-xs overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeAdminAccountModal();
      }}
    >
      <div className="w-full max-w-4xl max-h-[92vh] flex flex-col bg-[#FFFDF9] border border-[#B88E44] rounded-2xl shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="px-6 py-4 bg-[#0D4A38] text-[#FAF7F0] flex items-center justify-between gap-4 shrink-0">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 text-xs text-[#E8D5A8]">
              <KeyRound className="w-3.5 h-3.5" />
              <span>مركز إدارة حسابات المديرين والمعلمين</span>
            </div>
            <h2 id="admin-account-manager-title" className="font-display text-xl sm:text-2xl font-bold">
              التفويض والإنشاء المباشر والدعوات الموثقة
            </h2>
          </div>

          <button
            type="button"
            onClick={closeAdminAccountModal}
            aria-label="إغلاق نافذة إدارة الحسابات"
            className="p-2 rounded-lg text-[#FAF7F0]/80 hover:text-[#FAF7F0] hover:bg-[#FAF7F0]/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-6 pt-4 pb-3 border-b border-[#E2D9C5] bg-[#FAF7F0] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#F3EDE0] border border-[#E2D9C5] rounded-xl">
            <button
              type="button"
              onClick={() => {
                setActiveTab('create');
                setError('');
              }}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
                activeTab === 'create'
                  ? 'bg-[#0D4A38] text-[#FAF7F0]'
                  : 'text-[#4B5851] hover:text-[#18201C]'
              }`}
            >
              <UserPlus className="w-4 h-4" />
              <span>إنشاء حساب مباشر</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('invite');
                setError('');
                void loadInvitations();
              }}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
                activeTab === 'invite'
                  ? 'bg-[#0D4A38] text-[#FAF7F0]'
                  : 'text-[#4B5851] hover:text-[#18201C]'
              }`}
            >
              <MailPlus className="w-4 h-4" />
              <span>نظام الدعوات ({invitations.filter((i) => i.status === 'pending').length})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('manage');
                setError('');
                void loadAccounts();
              }}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
                activeTab === 'manage'
                  ? 'bg-[#0D4A38] text-[#FAF7F0]'
                  : 'text-[#4B5851] hover:text-[#18201C]'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>الحسابات المسجلة ({accounts.length})</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 text-xs text-[#4B5851]">
            <ShieldCheck className="w-4 h-4 text-[#0D4A38]" />
            <span>
              {isSuperAdminCaller ? 'مدير عام:' : 'مدير مصرح:'}{' '}
              {auth?.username ? `@${auth.username}` : auth?.email}
            </span>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {notice && (
            <div className="p-3.5 bg-[#EEF5F1] border border-[#0D4A38]/40 rounded-xl flex items-start justify-between gap-3 text-xs sm:text-sm text-[#0D4A38] font-medium">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{notice}</span>
              </div>
              <button
                type="button"
                onClick={() => setNotice('')}
                className="text-xs underline shrink-0 cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          )}

          {generatedSetupLink && (
            <div className="p-4 bg-[#FAF7F0] border border-[#B88E44] rounded-xl space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0D4A38]">
                  <Link2 className="w-4 h-4 text-[#B88E44]" />
                  <span>رابط إعداد كلمة المرور الموثق (يُرسل لصاحب الحساب)</span>
                </span>
                <button
                  type="button"
                  onClick={() => void copyLink(generatedSetupLink, 'setup')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#0D4A38] text-[#FAF7F0] text-xs font-medium rounded-lg cursor-pointer"
                >
                  {copiedKey === 'setup' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'setup' ? 'تم النسخ' : 'نسخ الرابط'}</span>
                </button>
              </div>
              <p dir="ltr" className="text-[11px] font-mono break-all text-[#18201C] bg-white p-2 rounded border border-[#E2D9C5]">
                {generatedSetupLink}
              </p>
            </div>
          )}

          {createdActivationUrl && (
            <div className="p-4 bg-[#FAF7F0] border border-[#B88E44] rounded-xl space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0D4A38]">
                  <Link2 className="w-4 h-4 text-[#B88E44]" />
                  <span>رابط التفعيل الموثق (يُستخدم لمرة واحدة فقط)</span>
                </span>
                <button
                  type="button"
                  onClick={() => void copyLink(createdActivationUrl, 'invite')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#0D4A38] text-[#FAF7F0] text-xs font-medium rounded-lg cursor-pointer"
                >
                  {copiedKey === 'invite' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'invite' ? 'تم النسخ' : 'نسخ رابط الدعوة'}</span>
                </button>
              </div>
              <p dir="ltr" className="text-[11px] font-mono break-all text-[#18201C] bg-white p-2 rounded border border-[#E2D9C5]">
                {createdActivationUrl}
              </p>
            </div>
          )}

          {error && (
            <div className="p-3.5 bg-[#FDF0F0] border border-[#8F2D2D] rounded-xl text-xs sm:text-sm text-[#8F2D2D] font-medium leading-6">
              {error}
            </div>
          )}

          {/* TAB 1: METHOD A — DIRECT CREATION */}
          {activeTab === 'create' && (
            <form onSubmit={handleCreateAccount} className="space-y-5">
              {/* Role Selector (NEVER Super Admin promotion) */}
              <div className="p-4 bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl space-y-3">
                <label className="block text-xs font-bold text-[#0D4A38]">
                  نوع الحساب المراد إنشاؤه *
                </label>
                <div
                  className={`grid grid-cols-1 ${isSuperAdminCaller ? 'sm:grid-cols-2' : ''} gap-3`}
                >
                  <button
                    type="button"
                    onClick={() => setAccountRole('teacher')}
                    className={`p-3.5 rounded-xl border text-right transition-colors cursor-pointer ${
                      accountRole === 'teacher'
                        ? 'bg-[#0D4A38] text-[#FAF7F0] border-[#0D4A38]'
                        : 'bg-[#FFFDF9] text-[#18201C] border-[#E2D9C5] hover:border-[#0D4A38]'
                    }`}
                  >
                    <p className="text-sm font-bold">إنشاء حساب معلم (Teacher)</p>
                    <p
                      className={`text-xs mt-1 ${
                        accountRole === 'teacher' ? 'text-[#FAF7F0]/80' : 'text-[#4B5851]'
                      }`}
                    >
                      صلاحيات المجموعات المخصصة والحصص المباشرة وتوثيق الحضور
                    </p>
                  </button>

                  {isSuperAdminCaller && (
                    <button
                      type="button"
                      onClick={() => setAccountRole('admin')}
                      className={`p-3.5 rounded-xl border text-right transition-colors cursor-pointer ${
                        accountRole === 'admin'
                          ? 'bg-[#0D4A38] text-[#FAF7F0] border-[#0D4A38]'
                          : 'bg-[#FFFDF9] text-[#18201C] border-[#E2D9C5] hover:border-[#0D4A38]'
                      }`}
                    >
                      <p className="text-sm font-bold">إنشاء حساب مدير (Admin)</p>
                      <p
                        className={`text-xs mt-1 ${
                          accountRole === 'admin' ? 'text-[#FAF7F0]/80' : 'text-[#4B5851]'
                        }`}
                      >
                        تعيين صلاحيات تفصيلية دقيقة عبر المدير العام فقط
                      </p>
                    </button>
                  )}
                </div>

                {!isSuperAdminCaller && (
                  <p className="text-[11px] text-[#4B5851]">
                    إنشاء أو ترقية حسابات المديرين متاح حصرياً للمدير العام للنظام (Super Admin).
                  </p>
                )}

                {isSuperAdminCaller && accountRole === 'admin' && (
                  <div className="pt-2 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#0D4A38]">
                        الصلاحيات الممنوحة لهذا المدير:
                      </span>
                      <div className="flex items-center gap-2 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setCreatePermissions(ADMIN_PERMISSION_LIST.map((p) => p.key))}
                          className="text-[#0D4A38] underline cursor-pointer"
                        >
                          تحديد الكل
                        </button>
                        <button
                          type="button"
                          onClick={() => setCreatePermissions([])}
                          className="text-[#4B5851] underline cursor-pointer"
                        >
                          مسح الكل
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {ADMIN_PERMISSION_LIST.map((perm) => {
                        const checked = createPermissions.includes(perm.key);
                        return (
                          <label
                            key={perm.key}
                            className="flex items-start gap-2 p-2 rounded-lg bg-[#FFFDF9] border border-[#E2D9C5] text-xs cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setCreatePermissions((prev) =>
                                  e.target.checked
                                    ? Array.from(new Set([...prev, perm.key]))
                                    : prev.filter((item) => item !== perm.key)
                                )
                              }
                              className="mt-0.5 accent-[#0D4A38]"
                            />
                            <div>
                              <p className="font-semibold text-[#18201C]">{perm.label}</p>
                              <p className="text-[11px] text-[#4B5851]">{perm.description}</p>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Provisioning Mode Toggle */}
              <div className="p-4 bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl space-y-2.5">
                <label className="block text-xs font-bold text-[#0D4A38]">
                  طريقة إعداد كلمة المرور
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setProvisioningMode('setup_link')}
                    className={`p-3 rounded-xl border text-right cursor-pointer ${
                      provisioningMode === 'setup_link'
                        ? 'bg-[#0D4A38] text-[#FAF7F0] border-[#0D4A38]'
                        : 'bg-[#FFFDF9] text-[#18201C] border-[#E2D9C5]'
                    }`}
                  >
                    <p className="text-xs sm:text-sm font-bold">إصدار رابط إعداد آمن (موصى به)</p>
                    <p
                      className={`text-[11px] mt-0.5 ${
                        provisioningMode === 'setup_link' ? 'text-[#FAF7F0]/80' : 'text-[#4B5851]'
                      }`}
                    >
                      يُنشئ رابطاً موثقاً ليحدد صاحب الحساب كلمة مروره بنفسه
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setProvisioningMode('direct_password')}
                    className={`p-3 rounded-xl border text-right cursor-pointer ${
                      provisioningMode === 'direct_password'
                        ? 'bg-[#0D4A38] text-[#FAF7F0] border-[#0D4A38]'
                        : 'bg-[#FFFDF9] text-[#18201C] border-[#E2D9C5]'
                    }`}
                  >
                    <p className="text-xs sm:text-sm font-bold">تعيين كلمة مرور أولية مباشرة</p>
                    <p
                      className={`text-[11px] mt-0.5 ${
                        provisioningMode === 'direct_password'
                          ? 'text-[#FAF7F0]/80'
                          : 'text-[#4B5851]'
                      }`}
                    >
                      تحديد كلمة مرور أولية قسماً من الإدارة مباشرة
                    </p>
                  </button>
                </div>
              </div>

              {/* Base Identity Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#18201C] mb-1">
                    الاسم الكامل *
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={
                      accountRole === 'teacher' ? 'الشيخ / المعلمة ...' : 'اسم المدير الكامل'
                    }
                    className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#18201C] mb-1">
                    البريد الإلكتروني {provisioningMode === 'setup_link' ? '*' : '(أو اسم المستخدم)'}
                  </label>
                  <input
                    type="email"
                    required={provisioningMode === 'setup_link'}
                    dir="ltr"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="account@iqra-academy.com"
                    className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm text-left"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#18201C] mb-1">
                    اسم المستخدم (Username — اختياري عند إدخال البريد)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="teacher.ahmad"
                    className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm text-left"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#18201C] mb-1">
                    رقم الهاتف / التواصل {accountRole === 'teacher' ? '(اختياري / مفضل)' : '(اختياري)'}
                  </label>
                  <input
                    type="tel"
                    dir="ltr"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+20 100 000 0000"
                    className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm text-left"
                  />
                </div>
              </div>

              {provisioningMode === 'direct_password' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-medium text-[#18201C]">
                        كلمة المرور (8 أحرف تشمل حروفاً وأرقاماً) *
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowPasswords((v) => !v)}
                        className="inline-flex items-center gap-1 text-[11px] text-[#0D4A38] cursor-pointer"
                      >
                        {showPasswords ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                        <span>{showPasswords ? 'إخفاء' : 'إظهار'}</span>
                      </button>
                    </div>
                    <input
                      type={showPasswords ? 'text' : 'password'}
                      required
                      minLength={8}
                      dir="ltr"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm text-left"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#18201C] mb-1">
                      تأكيد كلمة المرور *
                    </label>
                    <input
                      type={showPasswords ? 'text' : 'password'}
                      required
                      minLength={8}
                      dir="ltr"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm text-left"
                    />
                  </div>
                </div>
              )}

              {/* Teacher-Only Fields */}
              {accountRole === 'teacher' && (
                <div className="p-4 sm:p-5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#0D4A38]">
                      بيانات المعلم الأساسية والتخصص
                    </h3>
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-[#18201C] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={requiresApproval}
                        onChange={(e) => setRequiresApproval(e.target.checked)}
                        className="accent-[#0D4A38]"
                      />
                      <span>حفظ بانتظار المراجعة قبل التفعيل</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#18201C] mb-1">
                        المؤهلات والإجازات
                      </label>
                      <input
                        type="text"
                        value={qualifications}
                        onChange={(e) => setQualifications(e.target.value)}
                        placeholder="مثال: إجازة برواية حفص عن عاصم"
                        className="w-full px-3.5 py-2.5 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#18201C] mb-1">
                        الساعات الأسبوعية المتاحة
                      </label>
                      <input
                        type="text"
                        value={weeklyHours}
                        onChange={(e) => setWeeklyHours(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#18201C] mb-1.5">
                      التخصصات التعليمية
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {coursesCatalog.map((c) => {
                        const active = specialties.includes(c.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => toggleSpecialty(c.id)}
                            className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                              active
                                ? 'bg-[#0D4A38] text-[#FAF7F0] border-[#0D4A38]'
                                : 'bg-[#FFFDF9] text-[#4B5851] border-[#E2D9C5] hover:border-[#0D4A38]'
                            }`}
                          >
                            {c.title}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#18201C] mb-1.5">
                      نوافذ التفرغ المقترحة
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {AVAILABILITY_PRESETS.map((win) => {
                        const active = availabilityWindows.includes(win);
                        return (
                          <button
                            key={win}
                            type="button"
                            onClick={() => toggleAvailability(win)}
                            className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                              active
                                ? 'bg-[#0D4A38] text-[#FAF7F0] border-[#0D4A38]'
                                : 'bg-[#FFFDF9] text-[#4B5851] border-[#E2D9C5] hover:border-[#0D4A38]'
                            }`}
                          >
                            {win}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#18201C] mb-1">
                      ملخص الخبرة التعليمية
                    </label>
                    <textarea
                      rows={2}
                      value={experienceSummary}
                      onChange={(e) => setExperienceSummary(e.target.value)}
                      placeholder="خبرة تدريس القرآن الكريم، نور البيان، أو التجويد..."
                      className="w-full px-3.5 py-2.5 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-sm"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={closeAdminAccountModal}
                  className="px-4 py-2.5 border border-[#E2D9C5] rounded-lg text-xs sm:text-sm text-[#4B5851] hover:text-[#18201C] cursor-pointer"
                >
                  إغلاق
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-xs sm:text-sm font-semibold rounded-lg hover:bg-[#083628] disabled:opacity-60 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>
                    {creating
                      ? 'جاري إنشاء الحساب...'
                      : accountRole === 'admin'
                      ? 'إنشاء حساب المدير'
                      : 'إنشاء حساب المعلم'}
                  </span>
                </button>
              </div>
            </form>
          )}

          {/* TAB 2: METHOD B — SINGLE-USE INVITATIONS */}
          {activeTab === 'invite' && (
            <div className="space-y-6">
              <form
                onSubmit={handleCreateInvitation}
                className="p-4 sm:p-5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl space-y-4"
              >
                <div>
                  <h3 className="text-sm font-bold text-[#0D4A38]">
                    إصدار دعوة انضمام رسمية صالحة لاستخدام واحد
                  </h3>
                  <p className="text-xs text-[#4B5851] mt-0.5">
                    يُربط الدور بالبريد الإلكتروني المدعو وينتهي مفعول الرابط تلقائياً بعد التفعيل
                    أو انتهاء المدة.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#18201C] mb-1">
                      البريد الإلكتروني المدعو *
                    </label>
                    <input
                      type="email"
                      required
                      dir="ltr"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      placeholder="teacher@example.com"
                      className="w-full px-3.5 py-2.5 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-sm text-left"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#18201C] mb-1">
                      الاسم الكامل *
                    </label>
                    <input
                      type="text"
                      required
                      value={inviteFullName}
                      onChange={(e) => setInviteFullName(e.target.value)}
                      placeholder="الاسم الثلاثي"
                      className="w-full px-3.5 py-2.5 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#18201C] mb-1">
                      الدور المصرح به *
                    </label>
                    <select
                      value={inviteRole}
                      onChange={(e) => setInviteRole(e.target.value as 'teacher' | 'admin')}
                      className="w-full px-3.5 py-2.5 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-sm"
                    >
                      <option value="teacher">معلم معتمد (Teacher)</option>
                      {isSuperAdminCaller && (
                        <option value="admin">مدير أكاديمية (Admin)</option>
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#18201C] mb-1">
                      مدة صلاحية الدعوة
                    </label>
                    <select
                      value={inviteExpiresInHours}
                      onChange={(e) => setInviteExpiresInHours(Number(e.target.value))}
                      className="w-full px-3.5 py-2.5 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-sm"
                    >
                      <option value={24}>24 ساعة</option>
                      <option value={72}>72 ساعة (3 أيام)</option>
                      <option value={168}>168 ساعة (أسبوع)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#18201C] mb-1">
                      رقم الهاتف (اختياري)
                    </label>
                    <input
                      type="tel"
                      dir="ltr"
                      value={invitePhone}
                      onChange={(e) => setInvitePhone(e.target.value)}
                      placeholder="+20 100 000 0000"
                      className="w-full px-3.5 py-2.5 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-sm text-left"
                    />
                  </div>
                </div>

                {isSuperAdminCaller && inviteRole === 'admin' && (
                  <div className="space-y-2 pt-1">
                    <span className="block text-xs font-bold text-[#0D4A38]">
                      صلاحيات المدير المدعو:
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {ADMIN_PERMISSION_LIST.map((perm) => {
                        const checked = invitePermissions.includes(perm.key);
                        return (
                          <label
                            key={perm.key}
                            className="flex items-start gap-2 p-2 rounded-lg bg-[#FFFDF9] border border-[#E2D9C5] text-xs cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setInvitePermissions((prev) =>
                                  e.target.checked
                                    ? Array.from(new Set([...prev, perm.key]))
                                    : prev.filter((item) => item !== perm.key)
                                )
                              }
                              className="mt-0.5 accent-[#0D4A38]"
                            />
                            <span className="font-semibold text-[#18201C]">{perm.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                {inviteRole === 'teacher' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                    <div>
                      <label className="block text-xs font-medium text-[#18201C] mb-1">
                        المؤهلات / الإجازة (اختياري)
                      </label>
                      <input
                        type="text"
                        value={inviteQualifications}
                        onChange={(e) => setInviteQualifications(e.target.value)}
                        placeholder="إجازة برواية حفص..."
                        className="w-full px-3.5 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-xs sm:text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#18201C] mb-1.5">
                        التخصصات المبدئية
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {coursesCatalog.map((c) => {
                          const active = inviteSpecialties.includes(c.id);
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => toggleInviteSpecialty(c.id)}
                              className={`px-2.5 py-1 text-[11px] font-medium rounded border cursor-pointer ${
                                active
                                  ? 'bg-[#0D4A38] text-[#FAF7F0] border-[#0D4A38]'
                                  : 'bg-[#FFFDF9] text-[#4B5851] border-[#E2D9C5]'
                              }`}
                            >
                              {c.title}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={creatingInvite}
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-xs sm:text-sm font-semibold rounded-lg hover:bg-[#083628] disabled:opacity-60 cursor-pointer"
                  >
                    <MailPlus className="w-4 h-4" />
                    <span>{creatingInvite ? 'جاري إنشاء الدعوة...' : 'إنشاء رابط التفعيل'}</span>
                  </button>
                </div>
              </form>

              {/* Invitations List */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#18201C]">سجل الدعوات الصادرة</h3>
                  <button
                    type="button"
                    onClick={() => void loadInvitations()}
                    disabled={loadingInvitations}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#0D4A38] text-[#0D4A38] rounded-lg text-xs font-semibold hover:bg-[#EEF5F1] disabled:opacity-60 cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${loadingInvitations ? 'animate-spin' : ''}`}
                    />
                    <span>تحديث</span>
                  </button>
                </div>

                {loadingInvitations ? (
                  <div className="p-6 text-center text-sm text-[#4B5851]">جاري تحميل الدعوات...</div>
                ) : invitations.length === 0 ? (
                  <div className="p-6 text-center text-sm text-[#4B5851] bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl">
                    لا توجد دعوات صادرة حتى الآن.
                  </div>
                ) : (
                  <div className="divide-y divide-[#E2D9C5] border border-[#E2D9C5] rounded-xl overflow-hidden bg-[#FFFDF9]">
                    {invitations.map((inv) => (
                      <div
                        key={inv.id}
                        className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-[#18201C]">
                              {inv.fullName}
                            </span>
                            <span className="px-2 py-0.5 text-[11px] font-semibold rounded bg-[#F3EDE0] text-[#0D4A38] border border-[#E2D9C5]">
                              {ROLE_LABELS[inv.role]}
                            </span>
                            {inv.role === 'admin' && inv.permissions && inv.permissions.length > 0 && (
                              <span className="px-2 py-0.5 text-[11px] font-semibold rounded bg-[#EEF5F1] text-[#0D4A38] border border-[#0D4A38]/20">
                                {inv.permissions.length} صلاحية إدارية
                              </span>
                            )}
                            <span
                              className={`px-2 py-0.5 text-[11px] font-semibold rounded ${
                                inv.status === 'accepted'
                                  ? 'bg-[#EEF5F1] text-[#0D4A38]'
                                  : inv.status === 'pending'
                                  ? 'bg-[#F3EDE0] text-[#B88E44]'
                                  : 'bg-[#FDF0F0] text-[#8F2D2D]'
                              }`}
                            >
                              {INVITE_STATUS_LABELS[inv.status]}
                            </span>
                          </div>
                          <p dir="ltr" className="text-xs text-[#4B5851]">
                            {inv.email}
                          </p>
                          {inv.expiresAt && (
                            <p className="text-[11px] text-[#4B5851]">
                              تنتهي الصلاحية:{' '}
                              <span className="tabular-nums">
                                {new Date(inv.expiresAt).toLocaleString('ar-EG')}
                              </span>
                            </p>
                          )}
                        </div>

                        {inv.status === 'pending' && (
                          <button
                            type="button"
                            disabled={revokingInviteId === inv.id}
                            onClick={() => void handleRevokeInvitation(inv)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#E7B5B5] text-[#8F2D2D] text-xs font-semibold rounded-lg hover:bg-[#FDF0F0] disabled:opacity-50 cursor-pointer self-start sm:self-center"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>
                              {revokingInviteId === inv.id ? 'جاري الإلغاء...' : 'إلغاء الدعوة'}
                            </span>
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: ACCOUNT MANAGEMENT */}
          {activeTab === 'manage' && (
            <div className="space-y-4">
              {/* Search & Filters */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-5 relative">
                  <Search className="w-4 h-4 text-[#4B5851] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="بحث بالاسم، اسم المستخدم، البريد أو الهاتف..."
                    className="w-full pr-9 pl-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-xs sm:text-sm"
                  />
                </div>
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value as 'staff' | 'all' | UserRole)}
                  className="sm:col-span-3 px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-xs sm:text-sm"
                >
                  <option value="staff">الإدارة والمعلمون</option>
                  <option value="admin">المديرون</option>
                  <option value="teacher">المعلمون فقط</option>
                  <option value="student">الطلاب</option>
                  <option value="all">جميع المستخدمين</option>
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'all' | AccountStatus)}
                  className="sm:col-span-2 px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-xs sm:text-sm"
                >
                  <option value="all">كل الحالات</option>
                  <option value="approved">المفعّلة</option>
                  <option value="pending">بانتظار الاعتماد</option>
                  <option value="suspended">المعطّلة</option>
                </select>
                <button
                  type="button"
                  onClick={() => void loadAccounts()}
                  disabled={loadingAccounts}
                  className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 border border-[#0D4A38] text-[#0D4A38] rounded-lg text-xs font-semibold hover:bg-[#EEF5F1] disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingAccounts ? 'animate-spin' : ''}`} />
                  <span>تحديث</span>
                </button>
              </div>

              {/* Accounts List */}
              {loadingAccounts ? (
                <div className="p-8 text-center text-sm text-[#4B5851]">
                  جاري تحميل قائمة الحسابات...
                </div>
              ) : filteredAccounts.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#4B5851] bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl">
                  لا توجد حسابات مطابقة لمعايير البحث الحالية.
                </div>
              ) : (
                <div className="divide-y divide-[#E2D9C5] border border-[#E2D9C5] rounded-xl bg-[#FAF7F0]/50 overflow-hidden">
                  {filteredAccounts.map((acc) => {
                    const isSelf = acc.uid === auth?.uid;
                    const isBusy = busyUid === acc.uid;
                    const isTargetSuperAdmin = Boolean(acc.isSuperAdmin || acc.role === 'super_admin');
                    const targetLocked =
                      Boolean(isTargetSuperAdmin && !isSuperAdminCaller) ||
                      Boolean(acc.role === 'admin' && !isSuperAdminCaller);
                    const disableRoleOrDelete = isSelf || isTargetSuperAdmin || targetLocked;

                    const roleChoice = pendingRoleEdits[acc.uid] ?? acc.role;
                    const isEditingThis = editingUid === acc.uid;
                    const isResettingThisPw = resettingPwUid === acc.uid;
                    const isConfirmingDelete = confirmDeleteUid === acc.uid;
                    const hasRealEmail = Boolean(acc.email && !acc.email.endsWith('.local'));

                    return (
                      <div key={acc.uid} className="p-4 space-y-3 bg-[#FFFDF9]">
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm sm:text-base font-bold text-[#18201C]">
                                {acc.name}
                              </span>
                              {acc.username && (
                                <span
                                  dir="ltr"
                                  className="px-2 py-0.5 text-[11px] font-mono font-semibold rounded bg-[#EEF5F1] text-[#0D4A38] border border-[#0D4A38]/20"
                                >
                                  @{acc.username}
                                </span>
                              )}
                              <span className="px-2 py-0.5 text-[11px] font-semibold rounded bg-[#F3EDE0] text-[#0D4A38] border border-[#E2D9C5]">
                                {ROLE_LABELS[acc.role]}
                              </span>
                              {isTargetSuperAdmin && (
                                <span className="px-2 py-0.5 text-[11px] font-bold rounded bg-[#0D4A38] text-[#FAF7F0]">
                                  مدير عام محمي
                                </span>
                              )}
                              {acc.role === 'admin' && (
                                <span className="px-2 py-0.5 text-[11px] font-semibold rounded bg-[#EEF5F1] text-[#0D4A38] border border-[#0D4A38]/20">
                                  {acc.permissions?.length || 0} صلاحية
                                </span>
                              )}
                              {acc.mustChangePassword && (
                                <span className="px-2 py-0.5 text-[11px] font-semibold rounded bg-[#FDF5E4] text-[#8E621A] border border-[#DFC99B]">
                                  تغيير كلمة المرور مطلوب
                                </span>
                              )}
                              <span
                                className={`px-2 py-0.5 text-[11px] font-semibold rounded ${
                                  acc.accountStatus === 'approved'
                                    ? 'bg-[#EEF5F1] text-[#0D4A38]'
                                    : acc.accountStatus === 'pending'
                                    ? 'bg-[#F3EDE0] text-[#B88E44]'
                                    : 'bg-[#FDF0F0] text-[#8F2D2D]'
                                }`}
                              >
                                {STATUS_LABELS[acc.accountStatus]}
                              </span>
                            </div>

                            <p className="text-xs text-[#4B5851]" dir="ltr">
                              {acc.email || '—'} {acc.phone ? `· ${acc.phone}` : ''}
                            </p>

                            {acc.teacherProfile && (
                              <p className="text-xs text-[#0D4A38]">
                                {acc.teacherProfile.qualifications} ·{' '}
                                {TEACHER_STATUS_LABELS[acc.teacherProfile.status]}
                              </p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {/* Activate / Suspend */}
                            {acc.accountStatus !== 'approved' ? (
                              <button
                                type="button"
                                disabled={isBusy || targetLocked || isTargetSuperAdmin}
                                onClick={() => void handleToggleAccountStatus(acc, 'approved')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#0D4A38] text-[#FAF7F0] text-xs font-medium rounded-lg hover:bg-[#083628] disabled:opacity-40 cursor-pointer"
                              >
                                <PlayCircle className="w-3.5 h-3.5" />
                                <span>تفعيل</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy || isSelf || targetLocked || isTargetSuperAdmin}
                                title={
                                  isSelf
                                    ? 'لا يمكنك تعطيل حسابك الحالي'
                                    : isTargetSuperAdmin
                                    ? 'حساب المدير العام محمي'
                                    : undefined
                                }
                                onClick={() => void handleToggleAccountStatus(acc, 'suspended')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#E2D9C5] text-[#8F2D2D] text-xs font-medium rounded-lg hover:bg-[#FDF0F0] disabled:opacity-40 cursor-pointer"
                              >
                                <PauseCircle className="w-3.5 h-3.5" />
                                <span>تعطيل</span>
                              </button>
                            )}

                            {/* Quick Role Selector (NEVER offers Super Admin promotion) */}
                            {!isTargetSuperAdmin && (
                              <div className="inline-flex items-center gap-1 border border-[#E2D9C5] rounded-lg p-1 bg-[#FAF7F0]">
                                <select
                                  disabled={isBusy || disableRoleOrDelete}
                                  value={roleChoice}
                                  onChange={(e) =>
                                    setPendingRoleEdits((prev) => ({
                                      ...prev,
                                      [acc.uid]: e.target.value as UserRole,
                                    }))
                                  }
                                  className="bg-transparent text-xs px-1.5 py-0.5 text-[#18201C] disabled:opacity-50"
                                >
                                  <option value="student">طالب</option>
                                  <option value="teacher">معلم</option>
                                  {(isSuperAdminCaller || acc.role === 'admin') && (
                                    <option value="admin">مدير أكاديمية</option>
                                  )}
                                </select>
                                <button
                                  type="button"
                                  disabled={
                                    isBusy || disableRoleOrDelete || roleChoice === acc.role
                                  }
                                  onClick={() => void handleUpdateRole(acc)}
                                  className="px-2 py-1 bg-[#0D4A38] text-[#FAF7F0] text-[11px] font-semibold rounded disabled:opacity-40 cursor-pointer"
                                >
                                  حفظ الدور
                                </button>
                              </div>
                            )}

                            {/* Edit Account */}
                            <button
                              type="button"
                              disabled={isBusy || targetLocked}
                              onClick={() =>
                                isEditingThis ? setEditingUid(null) : startEditingAccount(acc)
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#0D4A38] text-[#0D4A38] text-xs font-medium rounded-lg hover:bg-[#EEF5F1] disabled:opacity-40 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>{isEditingThis ? 'إغلاق' : 'تعديل'}</span>
                            </button>

                            {/* Reset Password */}
                            <button
                              type="button"
                              disabled={isBusy || targetLocked}
                              onClick={() => {
                                setEditingUid(null);
                                setConfirmDeleteUid(null);
                                setNewUserPassword('');
                                setConfirmNewUserPassword('');
                                setResettingPwUid(isResettingThisPw ? null : acc.uid);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#B88E44] text-[#8E621A] text-xs font-medium rounded-lg hover:bg-[#FAF7F0] disabled:opacity-40 cursor-pointer"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                              <span>كلمة المرور</span>
                            </button>

                            {/* Setup Link */}
                            {hasRealEmail && !targetLocked && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleGenerateSetupLinkForAccount(acc)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#E2D9C5] text-[#0D4A38] text-xs font-medium rounded-lg hover:bg-[#FAF7F0] disabled:opacity-40 cursor-pointer"
                              >
                                <Link2 className="w-3.5 h-3.5" />
                                <span>رابط الإعداد</span>
                              </button>
                            )}

                            {/* Delete Account */}
                            <button
                              type="button"
                              disabled={isBusy || disableRoleOrDelete}
                              title={
                                isSelf
                                  ? 'لا يمكنك حذف حسابك الحالي'
                                  : isTargetSuperAdmin
                                  ? 'لا يمكن حذف حساب المدير العام'
                                  : undefined
                              }
                              onClick={() => {
                                setEditingUid(null);
                                setResettingPwUid(null);
                                setConfirmDeleteUid(isConfirmingDelete ? null : acc.uid);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#E7B5B5] text-[#8F2D2D] text-xs font-medium rounded-lg hover:bg-[#FDF0F0] disabled:opacity-40 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>حذف</span>
                            </button>
                          </div>
                        </div>

                        {/* Inline Edit User / Teacher Form */}
                        {isEditingThis && (
                          <form
                            onSubmit={(e) => void handleSaveAccountInfo(e, acc)}
                            className="mt-3 p-4 bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl space-y-3"
                          >
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                              <div>
                                <label className="block text-[11px] font-medium text-[#18201C] mb-1">
                                  الاسم الكامل
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={editFullName}
                                  onChange={(e) => setEditFullName(e.target.value)}
                                  className="w-full px-3 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-xs"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-medium text-[#18201C] mb-1">
                                  اسم المستخدم
                                </label>
                                <input
                                  type="text"
                                  dir="ltr"
                                  value={editUsername}
                                  onChange={(e) => setEditUsername(e.target.value)}
                                  placeholder="username"
                                  className="w-full px-3 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-xs text-left"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-medium text-[#18201C] mb-1">
                                  البريد الإلكتروني
                                </label>
                                <input
                                  type="email"
                                  dir="ltr"
                                  value={editEmail}
                                  onChange={(e) => setEditEmail(e.target.value)}
                                  className="w-full px-3 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-xs text-left"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-medium text-[#18201C] mb-1">
                                  الهاتف
                                </label>
                                <input
                                  type="text"
                                  dir="ltr"
                                  value={editPhone}
                                  onChange={(e) => setEditPhone(e.target.value)}
                                  className="w-full px-3 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-xs text-left"
                                />
                              </div>
                            </div>

                            {!isSelf && !isTargetSuperAdmin && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                  <label className="block text-[11px] font-medium text-[#18201C] mb-1">
                                    الصلاحية / الدور
                                  </label>
                                  <select
                                    value={editRole}
                                    onChange={(e) => setEditRole(e.target.value as UserRole)}
                                    className="w-full px-3 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-xs"
                                  >
                                    <option value="teacher">معلم (Teacher)</option>
                                    {(isSuperAdminCaller || acc.role === 'admin') && (
                                      <option value="admin">مدير أكاديمية (Admin)</option>
                                    )}
                                    <option value="student">طالب (Student)</option>
                                  </select>
                                </div>
                                {(editRole === 'teacher' || acc.teacherProfile) && (
                                  <div>
                                    <label className="block text-[11px] font-medium text-[#18201C] mb-1">
                                      حالة الاعتماد التدريسي
                                    </label>
                                    <select
                                      value={editTeacherStatus}
                                      onChange={(e) =>
                                        setEditTeacherStatus(
                                          e.target.value as TeacherApplicationStatus
                                        )
                                      }
                                      className="w-full px-3 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-xs"
                                    >
                                      <option value="pending_interview">بانتظار الاعتماد</option>
                                      <option value="interview_scheduled">مقابلة مجدولة</option>
                                      <option value="approved">معلم معتمد</option>
                                      <option value="rejected">مرفوض</option>
                                    </select>
                                  </div>
                                )}
                              </div>
                            )}

                            {isSuperAdminCaller && !isTargetSuperAdmin && editRole === 'admin' && (
                              <div className="space-y-1.5">
                                <span className="block text-[11px] font-bold text-[#0D4A38]">
                                  صلاحيات المدير:
                                </span>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                  {ADMIN_PERMISSION_LIST.map((perm) => {
                                    const checked = editPermissions.includes(perm.key);
                                    return (
                                      <label
                                        key={perm.key}
                                        className="flex items-center gap-2 p-2 rounded-lg bg-[#FFFDF9] border border-[#E2D9C5] text-xs cursor-pointer"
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
                              </div>
                            )}

                            {(editRole === 'teacher' || acc.teacherProfile) && (
                              <>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                  <div>
                                    <label className="block text-[11px] font-medium text-[#18201C] mb-1">
                                      المؤهلات
                                    </label>
                                    <input
                                      type="text"
                                      value={editQualifications}
                                      onChange={(e) => setEditQualifications(e.target.value)}
                                      className="w-full px-3 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-xs"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-medium text-[#18201C] mb-1">
                                      الساعات الأسبوعية
                                    </label>
                                    <input
                                      type="text"
                                      value={editWeeklyHours}
                                      onChange={(e) => setEditWeeklyHours(e.target.value)}
                                      className="w-full px-3 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-xs"
                                    />
                                  </div>
                                </div>

                                <div>
                                  <label className="block text-[11px] font-medium text-[#18201C] mb-1">
                                    التخصصات
                                  </label>
                                  <div className="flex flex-wrap gap-1.5">
                                    {coursesCatalog.map((c) => {
                                      const active = editSpecialties.includes(c.id);
                                      return (
                                        <button
                                          key={c.id}
                                          type="button"
                                          onClick={() =>
                                            setEditSpecialties((prev) =>
                                              prev.includes(c.id)
                                                ? prev.length > 1
                                                  ? prev.filter((item) => item !== c.id)
                                                  : prev
                                                : [...prev, c.id]
                                            )
                                          }
                                          className={`px-2.5 py-1 text-[11px] rounded border cursor-pointer ${
                                            active
                                              ? 'bg-[#0D4A38] text-[#FAF7F0] border-[#0D4A38]'
                                              : 'bg-[#FFFDF9] text-[#4B5851] border-[#E2D9C5]'
                                          }`}
                                        >
                                          {c.title}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>

                                <div>
                                  <label className="block text-[11px] font-medium text-[#18201C] mb-1">
                                    الخبرة التعليمية
                                  </label>
                                  <textarea
                                    rows={2}
                                    value={editExperience}
                                    onChange={(e) => setEditExperience(e.target.value)}
                                    className="w-full px-3 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-xs"
                                  />
                                </div>
                              </>
                            )}

                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingUid(null)}
                                className="px-3 py-1.5 text-xs text-[#4B5851] cursor-pointer"
                              >
                                إلغاء
                              </button>
                              <button
                                type="submit"
                                disabled={isBusy}
                                className="px-4 py-1.5 bg-[#0D4A38] text-[#FAF7F0] text-xs font-semibold rounded-lg hover:bg-[#083628] disabled:opacity-60 cursor-pointer"
                              >
                                {isBusy ? 'جاري الحفظ...' : 'حفظ التعديلات'}
                              </button>
                            </div>
                          </form>
                        )}

                        {/* Inline Reset Password Form */}
                        {isResettingThisPw && (
                          <form
                            onSubmit={(e) => void handleResetPasswordSubmit(e, acc)}
                            className="mt-3 p-4 bg-[#FAF7F0] border border-[#DFC99B] rounded-xl space-y-3"
                          >
                            <div className="flex items-center justify-between">
                              <p className="text-xs font-bold text-[#0D4A38]">
                                إعادة تعيين كلمة المرور لحساب: {acc.name}
                              </p>
                              <button
                                type="button"
                                onClick={() => setShowResetPw((v) => !v)}
                                className="inline-flex items-center gap-1 text-[11px] text-[#0D4A38] cursor-pointer"
                              >
                                {showResetPw ? (
                                  <EyeOff className="w-3.5 h-3.5" />
                                ) : (
                                  <Eye className="w-3.5 h-3.5" />
                                )}
                                <span>{showResetPw ? 'إخفاء' : 'إظهار'}</span>
                              </button>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <input
                                type={showResetPw ? 'text' : 'password'}
                                required
                                minLength={8}
                                dir="ltr"
                                value={newUserPassword}
                                onChange={(e) => setNewUserPassword(e.target.value)}
                                placeholder="كلمة المرور الجديدة (8+ أحرف وأرقام)"
                                className="w-full px-3 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-xs text-left"
                              />
                              <input
                                type={showResetPw ? 'text' : 'password'}
                                required
                                minLength={8}
                                dir="ltr"
                                value={confirmNewUserPassword}
                                onChange={(e) => setConfirmNewUserPassword(e.target.value)}
                                placeholder="تأكيد كلمة المرور الجديدة"
                                className="w-full px-3 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-xs text-left"
                              />
                            </div>
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setResettingPwUid(null)}
                                className="px-3 py-1.5 text-xs text-[#4B5851] cursor-pointer"
                              >
                                إلغاء
                              </button>
                              <button
                                type="submit"
                                disabled={isBusy}
                                className="px-4 py-1.5 bg-[#0D4A38] text-[#FAF7F0] text-xs font-semibold rounded-lg hover:bg-[#083628] disabled:opacity-60 cursor-pointer"
                              >
                                {isBusy ? 'جاري التحديث...' : 'تعيين كلمة المرور'}
                              </button>
                            </div>
                          </form>
                        )}

                        {/* Inline Delete Confirmation */}
                        {isConfirmingDelete && (
                          <div className="mt-3 p-4 bg-[#FDF2F2] border border-[#E7B5B5] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="flex items-start gap-2 text-xs text-[#8A2424]">
                              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                              <span>
                                هل أنت متأكد من حذف حساب <strong>{acc.name}</strong> نهائياً؟
                                لا يمكن التراجع عن هذا الإجراء.
                              </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteUid(null)}
                                className="px-3 py-1.5 bg-white border border-[#E2D9C5] text-xs rounded-lg text-[#4B5851] cursor-pointer"
                              >
                                تراجع
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDeleteConfirmed(acc)}
                                className="px-3.5 py-1.5 bg-[#8F2D2D] text-white text-xs font-semibold rounded-lg hover:bg-[#732121] disabled:opacity-60 cursor-pointer"
                              >
                                {isBusy ? 'جاري الحذف...' : 'تأكيد الحذف النهائي'}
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
        </div>
      </div>
    </div>
  );
};
