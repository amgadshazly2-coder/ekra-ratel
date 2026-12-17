import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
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
import { AcademyArchEmblem } from './GeometricOrnament';
import {
  AccountStatus,
  CourseId,
  ManagedAccountRecord,
  TeacherApplicationStatus,
  UserRole,
} from '../types/academy';

const AVAILABILITY_PRESETS = [
  'الفترة الصباحية (9 ص - 1 م)',
  'فترة الظهيرة (1 م - 5 م)',
  'الفترة المسائية (6 م - 10 م)',
  'عطلة نهاية الأسبوع',
];

const ROLE_LABELS: Record<UserRole, string> = {
  student: 'طالب',
  teacher: 'معلم',
  admin: 'مدير نظام',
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

export const AdminAccountManagerModal: React.FC = () => {
  const {
    auth,
    firebaseUser,
    secretAdminVerified,
    coursesCatalog,
    adminAccountModalOpen,
    closeAdminAccountModal,
    loginToSecretAdminPortal,
    fetchManagedAccounts,
    createManagedAccount,
    updateManagedAccount,
    resetManagedAccountPassword,
    deleteManagedAccount,
  } = useAcademy();

  const isAuthorizedAdmin = Boolean(
    adminAccountModalOpen &&
      auth?.role === 'admin' &&
      auth.accountStatus === 'approved' &&
      firebaseUser?.emailVerified &&
      secretAdminVerified
  );

  // Phase 1: Secret Admin Login Form State
  const [adminLoginUser, setAdminLoginUser] = useState('');
  const [adminLoginPassword, setAdminLoginPassword] = useState('');
  const [showAdminLoginPassword, setShowAdminLoginPassword] = useState(false);
  const [adminLoginBusy, setAdminLoginBusy] = useState(false);
  const [adminLoginError, setAdminLoginError] = useState('');

  // Phase 2: Account Management Console State
  const [activeTab, setActiveTab] = useState<'create' | 'manage'>('create');

  // Create Official Account Form State
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [accountRole, setAccountRole] = useState<'teacher' | 'admin'>('teacher');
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
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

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
    if (!isAuthorizedAdmin) return;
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
  }, [fetchManagedAccounts, isAuthorizedAdmin]);

  useEffect(() => {
    if (isAuthorizedAdmin) {
      void loadAccounts();
    }
  }, [isAuthorizedAdmin, loadAccounts]);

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
        if (acc.role !== 'admin' && acc.role !== 'teacher') return false;
      } else if (roleFilter !== 'all' && acc.role !== roleFilter) {
        return false;
      }
      if (statusFilter !== 'all' && acc.accountStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        acc.displayName.toLowerCase().includes(q) ||
        (acc.username || '').toLowerCase().includes(q) ||
        acc.email.toLowerCase().includes(q) ||
        acc.phone.toLowerCase().includes(q) ||
        acc.uid.toLowerCase().includes(q)
      );
    });
  }, [accounts, roleFilter, searchQuery, statusFilter]);

  if (!adminAccountModalOpen) return null;

  // Phase 1: Secret Admin Login Dialog
  if (!isAuthorizedAdmin) {
    const handleSecretAdminLogin = async (e: React.FormEvent) => {
      e.preventDefault();
      setAdminLoginError('');
      if (!adminLoginUser.trim() || !adminLoginPassword) {
        setAdminLoginError('يرجى إدخال اسم المستخدم وكلمة المرور.');
        return;
      }
      setAdminLoginBusy(true);
      try {
        await loginToSecretAdminPortal(adminLoginUser.trim(), adminLoginPassword);
        setAdminLoginPassword('');
        setAdminLoginUser('');
      } catch (err) {
        setAdminLoginError(
          err instanceof Error ? err.message : 'تعذر التحقق من صلاحيات المدير لهذا الحساب.'
        );
      } finally {
        setAdminLoginBusy(false);
      }
    };

    return (
      <div
        dir="rtl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="secret-admin-login-title"
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#071D15]/80 backdrop-blur-sm overflow-y-auto"
        onClick={(e) => {
          if (e.target === e.currentTarget) closeAdminAccountModal();
        }}
      >
        <div className="relative w-full max-w-md bg-[#FBF6EC] border border-[#DFC99B] rounded-2xl shadow-2xl overflow-hidden my-auto">
          <div className="px-6 py-5 bg-[#0D4A38] text-[#FAF7F0] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <AcademyArchEmblem className="w-10 h-10 shrink-0" />
              <div>
                <p className="text-[11px] font-medium text-[#E4C788]">بوابة التحقق الإداري</p>
                <h2 id="secret-admin-login-title" className="font-display text-xl font-bold">
                  تسجيل دخول الإدارة
                </h2>
              </div>
            </div>
            <button
              type="button"
              onClick={closeAdminAccountModal}
              aria-label="إغلاق"
              className="p-2 rounded-lg text-[#FAF7F0]/80 hover:text-[#FAF7F0] hover:bg-[#FAF7F0]/10 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSecretAdminLogin} className="p-6 space-y-4">
            {auth && auth.role !== 'admin' && (
              <div className="p-3 rounded-xl bg-[#FDF2F2] border border-[#E7B5B5] text-xs leading-5 text-[#8A2424]">
                أنت مسجل حالياً بحساب ({ROLE_LABELS[auth.role]}). هذا المدخل مقتصر على حسابات الإدارة المصرح لها فقط.
              </div>
            )}

            <div>
              <label
                htmlFor="secret-admin-username"
                className="block text-xs font-semibold text-[#18201C] mb-1.5"
              >
                اسم المستخدم أو البريد الإلكتروني
              </label>
              <input
                id="secret-admin-username"
                type="text"
                required
                dir="ltr"
                autoComplete="username"
                value={adminLoginUser}
                onChange={(e) => setAdminLoginUser(e.target.value)}
                placeholder="admin_username"
                className="w-full px-3.5 py-2.5 bg-white border border-[#DFC99B] focus:border-[#0D4A38] focus:outline-none rounded-xl text-sm text-left text-[#18201C]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="secret-admin-password"
                  className="block text-xs font-semibold text-[#18201C]"
                >
                  كلمة المرور
                </label>
                <button
                  type="button"
                  onClick={() => setShowAdminLoginPassword((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] text-[#0D4A38] cursor-pointer"
                >
                  {showAdminLoginPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>{showAdminLoginPassword ? 'إخفاء' : 'إظهار'}</span>
                </button>
              </div>
              <input
                id="secret-admin-password"
                type={showAdminLoginPassword ? 'text' : 'password'}
                required
                dir="ltr"
                autoComplete="current-password"
                value={adminLoginPassword}
                onChange={(e) => setAdminLoginPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 bg-white border border-[#DFC99B] focus:border-[#0D4A38] focus:outline-none rounded-xl text-sm text-left text-[#18201C]"
              />
            </div>

            {adminLoginError && (
              <div
                role="alert"
                className="p-3 bg-[#FDF0F0] border border-[#8F2D2D] rounded-xl text-xs leading-5 text-[#8F2D2D] font-medium"
              >
                {adminLoginError}
              </div>
            )}

            <button
              type="submit"
              disabled={adminLoginBusy}
              className="w-full py-2.5 px-5 bg-[#0D4A38] hover:bg-[#083628] text-[#FAF7F0] text-sm font-bold rounded-xl inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer min-h-[44px]"
            >
              <Lock className="w-4 h-4" />
              <span>{adminLoginBusy ? 'جاري التحقق من الخادم...' : 'تسجيل الدخول'}</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Phase 2 Helpers (Authorized & Server-Verified Admin Console)
  const toggleSpecialty = (courseId: CourseId) => {
    setSpecialties((prev) =>
      prev.includes(courseId) ? (prev.length > 1 ? prev.filter((c) => c !== courseId) : prev) : [...prev, courseId]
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

    const normUsername = username.trim().toLowerCase();
    if (fullName.trim().length < 2) {
      setError('يرجى إدخال الاسم الكامل (حرفين على الأقل).');
      return;
    }
    if (!/^[a-z0-9._-]{3,40}$/.test(normUsername)) {
      setError('اسم المستخدم يجب أن يتكون من 3 إلى 40 حرفاً باللغة الإنجليزية والأرقام أو (. _ -) فقط.');
      return;
    }
    if (email.trim() && !email.trim().includes('@')) {
      setError('يرجى إدخال بريد إلكتروني صحيح أو ترك الحقل فارغاً لتوليده تلقائياً.');
      return;
    }
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      setError('كلمة المرور يجب أن لا تقل عن 8 أحرف وأن تحتوي على حروف وأرقام.');
      return;
    }
    if (password !== confirmPassword) {
      setError('كلمتا المرور غير متطابقتين.');
      return;
    }

    setCreating(true);
    try {
      const created = await createManagedAccount({
        fullName: fullName.trim(),
        username: normUsername,
        email: email.trim() ? email.trim().toLowerCase() : undefined,
        password,
        confirmPassword,
        role: accountRole,
        requiresApproval: accountRole === 'teacher' ? requiresApproval : false,
        phone: phone.trim() || undefined,
        qualifications: accountRole === 'teacher' ? qualifications.trim() || undefined : undefined,
        specialties: accountRole === 'teacher' ? specialties : undefined,
        experienceSummary: accountRole === 'teacher' ? experienceSummary.trim() || undefined : undefined,
        weeklyHours: accountRole === 'teacher' ? weeklyHours.trim() || undefined : undefined,
        availabilityWindows: accountRole === 'teacher' ? availabilityWindows : undefined,
      });

      setNotice(
        accountRole === 'admin'
          ? `تم إنشاء حساب المدير (${created.displayName} — @${created.username}) وتفعيل صلاحيات الإدارة بالكامل.`
          : `تم إنشاء حساب المعلم (${created.displayName} — @${created.username}) بحالة ${
              created.accountStatus === 'pending' ? 'بانتظار الاعتماد' : 'معتمد ومفعّل'
            }.`
      );

      setFullName('');
      setUsername('');
      setEmail('');
      setPassword('');
      setConfirmPassword('');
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

  const handleToggleAccountStatus = async (acc: ManagedAccountRecord, nextStatus: AccountStatus) => {
    setError('');
    setNotice('');
    setBusyUid(acc.uid);
    try {
      const updated = await updateManagedAccount(acc.uid, { accountStatus: nextStatus });
      setAccounts((prev) => prev.map((item) => (item.uid === acc.uid ? updated : item)));
      setNotice(
        `تم تحديث حالة حساب ${updated.displayName} إلى (${STATUS_LABELS[updated.accountStatus]}).`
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
      setNotice(`تم تحديث دور ${updated.displayName} إلى (${ROLE_LABELS[updated.role]}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تعديل الدور.');
    } finally {
      setBusyUid(null);
    }
  };

  const startEditingAccount = (acc: ManagedAccountRecord) => {
    setEditingUid(acc.uid);
    setResettingPwUid(null);
    setConfirmDeleteUid(null);
    setEditFullName(acc.displayName);
    setEditUsername(acc.username || '');
    setEditEmail(acc.email || '');
    setEditPhone(acc.phone || '');
    setEditRole(acc.role);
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
      const updated = await updateManagedAccount(acc.uid, {
        fullName: editFullName.trim(),
        username: editUsername.trim() ? editUsername.trim().toLowerCase() : undefined,
        email: editEmail.trim() ? editEmail.trim().toLowerCase() : undefined,
        phone: editPhone.trim() || undefined,
        role: acc.uid === auth?.uid ? undefined : editRole,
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
      setNotice(`تم حفظ تعديلات حساب (${updated.displayName}) بنجاح.`);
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
      setNotice(`تمت إعادة تعيين كلمة مرور (${acc.displayName}) وإبطال الجلسات القديمة.`);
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
      setNotice(`تم حذف حساب (${acc.displayName}) نهائياً وتوثيق الإجراء في سجل التدقيق.`);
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
              <span>مركز إدارة حسابات الإدارة والمعلمين</span>
            </div>
            <h2 id="admin-account-manager-title" className="font-display text-xl sm:text-2xl font-bold">
              إنشاء وإدارة حسابات المديرين والمعلمين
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
          <div className="inline-flex items-center gap-1 p-1 bg-[#F3EDE0] border border-[#E2D9C5] rounded-xl">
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
              <span>إنشاء حساب جديد</span>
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
            <span>المدير المصرح: {auth?.username ? `@${auth.username}` : auth?.email}</span>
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

          {error && (
            <div className="p-3.5 bg-[#FDF0F0] border border-[#8F2D2D] rounded-xl text-xs sm:text-sm text-[#8F2D2D] font-medium leading-6">
              {error}
            </div>
          )}

          {activeTab === 'create' && (
            <form onSubmit={handleCreateAccount} className="space-y-5">
              {/* Role Selector */}
              <div className="p-4 bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl space-y-3">
                <label className="block text-xs font-bold text-[#0D4A38]">
                  نوع الحساب المراد إنشاؤه *
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                      صلاحيات المعلم والفصول الدراسية وإدارة التسميع
                    </p>
                  </button>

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
                      صلاحيات إدارة كاملة للأكاديمية والحسابات والمدفوعات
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
                    placeholder={accountRole === 'teacher' ? 'الشيخ / المعلمة ...' : 'اسم المدير الكامل'}
                    className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#18201C] mb-1">
                    اسم المستخدم للدخول (Username) *
                  </label>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="teacher.ahmad"
                    className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm text-left"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#18201C] mb-1">
                    البريد الإلكتروني (اختياري — يُولّد تلقائياً عند تركه فارغاً)
                  </label>
                  <input
                    type="email"
                    dir="ltr"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="account@iqra-academy.com"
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
                      {showPasswords ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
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

              {/* Teacher-Only Fields */}
              {accountRole === 'teacher' && (
                <div className="p-4 sm:p-5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#0D4A38]">بيانات المعلم الأساسية والتخصص</h3>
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
                  <option value="staff">المديرون والمعلمون</option>
                  <option value="admin">المديرون فقط</option>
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
                    const roleChoice = pendingRoleEdits[acc.uid] ?? acc.role;
                    const isEditingThis = editingUid === acc.uid;
                    const isResettingThisPw = resettingPwUid === acc.uid;
                    const isConfirmingDelete = confirmDeleteUid === acc.uid;

                    return (
                      <div key={acc.uid} className="p-4 space-y-3 bg-[#FFFDF9]">
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm sm:text-base font-bold text-[#18201C]">
                                {acc.displayName}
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
                                disabled={isBusy}
                                onClick={() => void handleToggleAccountStatus(acc, 'approved')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#0D4A38] text-[#FAF7F0] text-xs font-medium rounded-lg hover:bg-[#083628] disabled:opacity-50 cursor-pointer"
                              >
                                <PlayCircle className="w-3.5 h-3.5" />
                                <span>تفعيل</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy || isSelf}
                                title={isSelf ? 'لا يمكنك تعطيل حسابك الحالي' : undefined}
                                onClick={() => void handleToggleAccountStatus(acc, 'suspended')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#E2D9C5] text-[#8F2D2D] text-xs font-medium rounded-lg hover:bg-[#FDF0F0] disabled:opacity-40 cursor-pointer"
                              >
                                <PauseCircle className="w-3.5 h-3.5" />
                                <span>تعطيل</span>
                              </button>
                            )}

                            {/* Quick Role Selector */}
                            <div className="inline-flex items-center gap-1 border border-[#E2D9C5] rounded-lg p-1 bg-[#FAF7F0]">
                              <select
                                disabled={isBusy || isSelf}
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
                                <option value="admin">مدير</option>
                              </select>
                              <button
                                type="button"
                                disabled={isBusy || isSelf || roleChoice === acc.role}
                                onClick={() => void handleUpdateRole(acc)}
                                className="px-2 py-1 bg-[#0D4A38] text-[#FAF7F0] text-[11px] font-semibold rounded disabled:opacity-40 cursor-pointer"
                              >
                                حفظ الدور
                              </button>
                            </div>

                            {/* Edit Account */}
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                isEditingThis ? setEditingUid(null) : startEditingAccount(acc)
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#0D4A38] text-[#0D4A38] text-xs font-medium rounded-lg hover:bg-[#EEF5F1] cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>{isEditingThis ? 'إغلاق' : 'تعديل'}</span>
                            </button>

                            {/* Reset Password */}
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setEditingUid(null);
                                setConfirmDeleteUid(null);
                                setNewUserPassword('');
                                setConfirmNewUserPassword('');
                                setResettingPwUid(isResettingThisPw ? null : acc.uid);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#B88E44] text-[#8E621A] text-xs font-medium rounded-lg hover:bg-[#FAF7F0] cursor-pointer"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                              <span>كلمة المرور</span>
                            </button>

                            {/* Delete Account */}
                            <button
                              type="button"
                              disabled={isBusy || isSelf}
                              title={isSelf ? 'لا يمكنك حذف حسابك الحالي' : undefined}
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

                            {!isSelf && (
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
                                    <option value="admin">مدير نظام (Admin)</option>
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
                                        setEditTeacherStatus(e.target.value as TeacherApplicationStatus)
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
                                إعادة تعيين كلمة المرور لحساب: {acc.displayName}
                              </p>
                              <button
                                type="button"
                                onClick={() => setShowResetPw((v) => !v)}
                                className="inline-flex items-center gap-1 text-[11px] text-[#0D4A38] cursor-pointer"
                              >
                                {showResetPw ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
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
                                هل أنت متأكد من حذف حساب <strong>{acc.displayName}</strong> نهائياً؟ لا يمكن التراجع عن هذا الإجراء.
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
