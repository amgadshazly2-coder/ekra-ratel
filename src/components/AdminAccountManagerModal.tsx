import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Search,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAcademy } from '../context/AcademyContext';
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
  admin: 'مسؤول إدارة',
};

const STATUS_LABELS: Record<AccountStatus, string> = {
  approved: 'معتمد ومفعّل',
  pending: 'بانتظار الاعتماد',
  suspended: 'موقوف',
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
    coursesCatalog,
    adminAccountModalOpen,
    closeAdminAccountModal,
    fetchManagedAccounts,
    createManagedAccount,
    updateManagedAccount,
  } = useAcademy();

  const isAuthorizedAdmin = Boolean(
    adminAccountModalOpen &&
      auth?.role === 'admin' &&
      auth.accountStatus === 'approved' &&
      firebaseUser?.emailVerified
  );

  const [activeTab, setActiveTab] = useState<'create' | 'manage'>('create');

  // Create Official Account Form State
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [accountRole, setAccountRole] = useState<'teacher' | 'admin'>('teacher');
  const [requiresApproval, setRequiresApproval] = useState(true);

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
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | AccountStatus>('all');
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [pendingRoleEdits, setPendingRoleEdits] = useState<Record<string, UserRole>>({});

  // Inline Teacher Edit State
  const [editingUid, setEditingUid] = useState<string | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editQualifications, setEditQualifications] = useState('');
  const [editExperience, setEditExperience] = useState('');
  const [editSpecialties, setEditSpecialties] = useState<CourseId[]>(['noor-albayan']);
  const [editWeeklyHours, setEditWeeklyHours] = useState('');
  const [editAvailability, setEditAvailability] = useState<string[]>([]);
  const [editTeacherStatus, setEditTeacherStatus] =
    useState<TeacherApplicationStatus>('pending_interview');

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

  // Close cleanly on Escape key without leaking or conflicting
  useEffect(() => {
    if (!isAuthorizedAdmin) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeAdminAccountModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isAuthorizedAdmin, closeAdminAccountModal]);

  const filteredAccounts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return accounts.filter((acc) => {
      if (roleFilter !== 'all' && acc.role !== roleFilter) return false;
      if (statusFilter !== 'all' && acc.accountStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        acc.displayName.toLowerCase().includes(q) ||
        acc.email.toLowerCase().includes(q) ||
        acc.phone.toLowerCase().includes(q) ||
        acc.uid.toLowerCase().includes(q)
      );
    });
  }, [accounts, roleFilter, searchQuery, statusFilter]);

  if (!isAuthorizedAdmin) return null;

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

    if (fullName.trim().length < 2) {
      setError('يرجى إدخال الاسم الكامل (حرفان على الأقل).');
      return;
    }
    if (!email.trim().includes('@')) {
      setError('يرجى إدخال بريد إلكتروني صحيح.');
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

    if (accountRole === 'teacher') {
      if (phone.trim().length < 6) {
        setError('يرجى إدخال رقم هاتف / تواصل صحيح للمعلم.');
        return;
      }
      if (qualifications.trim().length < 2) {
        setError('يرجى إدخال المؤهلات العلمية والإجازات للمعلم.');
        return;
      }
      if (experienceSummary.trim().length < 5) {
        setError('يرجى إدخال ملخص الخبرة التعليمية للمعلم.');
        return;
      }
      if (specialties.length === 0) {
        setError('يرجى اختيار تخصص واحد على الأقل للمعلم.');
        return;
      }
    }

    setCreating(true);
    try {
      const created = await createManagedAccount({
        fullName: fullName.trim(),
        email: email.trim().toLowerCase(),
        password,
        confirmPassword,
        role: accountRole,
        requiresApproval: accountRole === 'teacher' ? requiresApproval : false,
        phone: phone.trim() || undefined,
        qualifications: accountRole === 'teacher' ? qualifications.trim() : undefined,
        specialties: accountRole === 'teacher' ? specialties : undefined,
        experienceSummary: accountRole === 'teacher' ? experienceSummary.trim() : undefined,
        weeklyHours: accountRole === 'teacher' ? weeklyHours.trim() : undefined,
        availabilityWindows: accountRole === 'teacher' ? availabilityWindows : undefined,
      });

      setNotice(
        accountRole === 'admin'
          ? `تم إنشاء حساب المسؤول (${created.email}) وتفعيل صلاحيات Custom Claims وتوثيق العملية في سجل التدقيق.`
          : `تم إنشاء حساب المعلم (${created.email}) بحالة ${
              created.accountStatus === 'pending' ? 'بانتظار الاعتماد' : 'معتمد ومفعّل'
            } وتوثيق العملية في سجل التدقيق.`
      );

      setFullName('');
      setEmail('');
      setPassword('');
      setConfirmPassword('');
      setPhone('');
      setQualifications('');
      setExperienceSummary('');
      await loadAccounts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إنشاء الحساب الرسمي.');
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
      setNotice(`تم تحديث دور ${updated.displayName} وصلاحية Custom Claims إلى (${ROLE_LABELS[updated.role]}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تعديل الدور.');
    } finally {
      setBusyUid(null);
    }
  };

  const startEditingTeacher = (acc: ManagedAccountRecord) => {
    setEditingUid(acc.uid);
    setEditFullName(acc.displayName);
    setEditPhone(acc.phone || '');
    setEditQualifications(acc.teacherProfile?.qualifications || '');
    setEditExperience(acc.teacherProfile?.experienceSummary || '');
    setEditSpecialties(
      acc.teacherProfile?.specialties && acc.teacherProfile.specialties.length > 0
        ? acc.teacherProfile.specialties
        : ['noor-albayan']
    );
    setEditWeeklyHours(acc.teacherProfile?.weeklyHours || '15 ساعة أسبوعياً');
    setEditAvailability(
      acc.teacherProfile?.availabilityWindows && acc.teacherProfile.availabilityWindows.length > 0
        ? acc.teacherProfile.availabilityWindows
        : ['الفترة المسائية (6 م - 10 م)']
    );
    setEditTeacherStatus(acc.teacherProfile?.status || 'pending_interview');
    setError('');
    setNotice('');
  };

  const handleSaveTeacherInfo = async (e: React.FormEvent, uid: string) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusyUid(uid);
    try {
      const updated = await updateManagedAccount(uid, {
        fullName: editFullName.trim(),
        phone: editPhone.trim(),
        qualifications: editQualifications.trim(),
        experienceSummary: editExperience.trim(),
        specialties: editSpecialties,
        weeklyHours: editWeeklyHours.trim(),
        availabilityWindows: editAvailability,
        teacherStatus: editTeacherStatus,
      });
      setAccounts((prev) => prev.map((item) => (item.uid === uid ? updated : item)));
      setEditingUid(null);
      setNotice(`تم تحديث بيانات المعلم (${updated.displayName}) وتوثيق التعديل في سجل التدقيق.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ بيانات المعلم.');
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-f8-dialog-title"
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
              <span>بوابة إدارة الحسابات الرسمية (F8 — للمسؤول المعتمد فقط)</span>
            </div>
            <h2 id="admin-f8-dialog-title" className="font-display text-xl sm:text-2xl font-bold">
              إنشاء وإدارة حسابات المعلمين والإدارة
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
              <span>إنشاء حساب رسمي</span>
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
              <span>إدارة الحسابات والأدوار ({accounts.length})</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 text-xs text-[#4B5851]">
            <ShieldCheck className="w-4 h-4 text-[#0D4A38]" />
            <span>المسؤول المنفّذ: {auth?.email}</span>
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
                  نوع الحساب الرسمي المراد إنشاؤه *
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
                    <p className="text-sm font-bold">حساب معلم (Teacher)</p>
                    <p
                      className={`text-xs mt-1 ${
                        accountRole === 'teacher' ? 'text-[#FAF7F0]/80' : 'text-[#4B5851]'
                      }`}
                    >
                      يُنشأ في Firebase Auth + Custom Claims + ملف هيئة التدريس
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
                    <p className="text-sm font-bold">حساب مسؤول إدارة (Administrator)</p>
                    <p
                      className={`text-xs mt-1 ${
                        accountRole === 'admin' ? 'text-[#FAF7F0]/80' : 'text-[#4B5851]'
                      }`}
                    >
                      صلاحيات إدارة كاملة تُمنح حصراً من المسؤول المصادق عليه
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
                    placeholder={accountRole === 'teacher' ? 'الشيخ / المعلمة ...' : 'اسم المسؤول الكامل'}
                    className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#18201C] mb-1">
                    البريد الإلكتروني الرسمي *
                  </label>
                  <input
                    type="email"
                    required
                    dir="ltr"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="account@academy.com"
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

              <div>
                <label className="block text-xs font-medium text-[#18201C] mb-1">
                  معلومات التواصل / رقم الهاتف {accountRole === 'teacher' ? '*' : '(اختياري)'}
                </label>
                <input
                  type="tel"
                  required={accountRole === 'teacher'}
                  dir="ltr"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+20 100 000 0000"
                  className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm text-left"
                />
              </div>

              {/* Teacher-Only Fields */}
              {accountRole === 'teacher' && (
                <div className="p-4 sm:p-5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#0D4A38]">بيانات المعلم الأكاديمية</h3>
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-[#18201C] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={requiresApproval}
                        onChange={(e) => setRequiresApproval(e.target.checked)}
                        className="accent-[#0D4A38]"
                      />
                      <span>يبدأ بانتظار الاعتماد (Pending Approval)</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#18201C] mb-1">
                        المؤهلات والإجازات القرآنية *
                      </label>
                      <input
                        type="text"
                        required
                        value={qualifications}
                        onChange={(e) => setQualifications(e.target.value)}
                        placeholder="مثال: إجازة برواية حفص عن عاصم + إجازة تحفة الأطفال"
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
                      التخصصات التعليمية (الدورات المسندة) *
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
                      ملخص الخبرة التعليمية *
                    </label>
                    <textarea
                      rows={3}
                      required
                      value={experienceSummary}
                      onChange={(e) => setExperienceSummary(e.target.value)}
                      placeholder="سنوات الخبرة في التعليم أونلاين، تحفيظ الأطفال أو الكبار، تصحيح التلاوة..."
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
                      ? 'جاري الإنشاء وضبط Custom Claims...'
                      : accountRole === 'admin'
                      ? 'إنشاء حساب المسؤول الرسمي'
                      : 'إنشاء حساب المعلم الرسمي'}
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
                    placeholder="بحث بالاسم، البريد، الهاتف أو UID..."
                    className="w-full pr-9 pl-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-xs sm:text-sm"
                  />
                </div>
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value as 'all' | UserRole)}
                  className="sm:col-span-3 px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-xs sm:text-sm"
                >
                  <option value="all">جميع الأدوار</option>
                  <option value="student">الطلاب</option>
                  <option value="teacher">المعلمون</option>
                  <option value="admin">المسؤولون</option>
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'all' | AccountStatus)}
                  className="sm:col-span-2 px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-xs sm:text-sm"
                >
                  <option value="all">كل الحالات</option>
                  <option value="approved">المفعّلة</option>
                  <option value="pending">بانتظار الاعتماد</option>
                  <option value="suspended">الموقوفة</option>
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
                  جاري تحميل الحسابات والتحقق من Custom Claims...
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
                    const isEditingThisTeacher = editingUid === acc.uid;

                    return (
                      <div key={acc.uid} className="p-4 space-y-3 bg-[#FFFDF9]">
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm sm:text-base font-bold text-[#18201C]">
                                {acc.displayName}
                              </span>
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
                              {acc.emailVerified ? (
                                <span className="text-[11px] text-[#0D4A38]">✓ بريد مفعّل</span>
                              ) : (
                                <span className="text-[11px] text-[#8F2D2D]">بريد غير مفعّل</span>
                              )}
                              {acc.claimRole && (
                                <span className="text-[11px] font-mono text-[#4B5851]">
                                  Claim:{acc.claimRole}
                                </span>
                              )}
                            </div>

                            <p className="text-xs text-[#4B5851]" dir="ltr">
                              {acc.email || '—'} {acc.phone ? `· ${acc.phone}` : ''} · UID: {acc.uid}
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
                                className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#0D4A38] text-[#FAF7F0] text-xs font-medium rounded-lg hover:bg-[#083628] disabled:opacity-50 cursor-pointer"
                              >
                                <PlayCircle className="w-3.5 h-3.5" />
                                <span>تفعيل</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy || isSelf}
                                title={isSelf ? 'لا يمكنك إيقاف حسابك الحالي' : undefined}
                                onClick={() => void handleToggleAccountStatus(acc, 'suspended')}
                                className="inline-flex items-center gap-1 px-3 py-1.5 border border-[#E2D9C5] text-[#8F2D2D] text-xs font-medium rounded-lg hover:bg-[#FDF0F0] disabled:opacity-40 cursor-pointer"
                              >
                                <PauseCircle className="w-3.5 h-3.5" />
                                <span>إيقاف</span>
                              </button>
                            )}

                            {/* Role Manager */}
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
                                <option value="admin">مسؤول</option>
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

                            {/* Edit Teacher Details */}
                            {(acc.role === 'teacher' || acc.teacherProfile) && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  isEditingThisTeacher ? setEditingUid(null) : startEditingTeacher(acc)
                                }
                                className="inline-flex items-center gap-1 px-3 py-1.5 border border-[#0D4A38] text-[#0D4A38] text-xs font-medium rounded-lg hover:bg-[#EEF5F1] cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>{isEditingThisTeacher ? 'إغلاق التعديل' : 'تعديل المعلم'}</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {isEditingThisTeacher && (
                          <form
                            onSubmit={(e) => void handleSaveTeacherInfo(e, acc.uid)}
                            className="mt-3 p-4 bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl space-y-3"
                          >
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                              <div>
                                <label className="block text-[11px] font-medium text-[#18201C] mb-1">
                                  الاسم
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
                              <div>
                                <label className="block text-[11px] font-medium text-[#18201C] mb-1">
                                  حالة المعلم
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
                                  <option value="approved">معتمد</option>
                                  <option value="rejected">مرفوض</option>
                                </select>
                              </div>
                            </div>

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
                                {isBusy ? 'جاري الحفظ...' : 'حفظ بيانات المعلم'}
                              </button>
                            </div>
                          </form>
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
