import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  EmailAuthProvider,
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
} from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { COURSES, DEFAULT_COURSE_MATERIALS } from '../data/academyData';
import {
  OperationType,
  auth,
  db,
  formatFirebaseAuthError,
  googleProvider,
  handleFirestoreError,
} from '../lib/firebase';
import { clampString, getCourseQuota, sanitizeId } from '../lib/validation';
import {
  ADMIN_PERMISSION_LIST,
  AcademyNotification,
  AccountStatus,
  AdminPermission,
  AgoraMonthlyUsage,
  AgoraTokenResponse,
  AttendanceStatus,
  AuditLogEntry,
  AuthSession,
  ContactInquiry,
  Course,
  CourseAccessGrant,
  CourseAccessStatus,
  CourseId,
  CourseMaterialKind,
  CourseRestrictedMaterial,
  CreateInvitationPayload,
  CreateInvitationResponse,
  CreateManagedAccountPayload,
  CreateManagedAccountResult,
  InvitationRecord,
  LessonSession,
  LessonType,
  ManagedAccountRecord,
  ManualPayment,
  ManualPaymentMethod,
  MemorizationStatus,
  PageRoute,
  QuranBookmark,
  QuranRevisionEntry,
  QuranRevisionQuality,
  QuranUserState,
  StudentEnrollment,
  SurahProgress,
  TeacherApplication,
  TeacherApplicationStatus,
  UpdateManagedAccountPayload,
  UserPrivateInfoRecord,
  UserProfileRecord,
  UserRole,
  VerifiedInvitationInfo,
} from '../types/academy';

const ALL_ADMIN_PERMISSIONS: AdminPermission[] = ADMIN_PERMISSION_LIST.map((item) => item.key);
const ADMIN_PERMISSION_SET = new Set<AdminPermission>(ALL_ADMIN_PERMISSIONS);

export function sanitizeClientPermissions(raw: unknown): AdminPermission[] {
  if (!Array.isArray(raw)) return [];
  const out: AdminPermission[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && ADMIN_PERMISSION_SET.has(item as AdminPermission)) {
      if (!out.includes(item as AdminPermission)) {
        out.push(item as AdminPermission);
      }
    }
  }
  return out;
}

export function normalizeCanonicalRole(raw: unknown): UserRole {
  if (raw === 'super_admin') return 'super_admin';
  if (raw === 'admin') return 'admin';
  if (raw === 'teacher') return 'teacher';
  return 'student';
}

export function isStaffRole(role?: UserRole | null): boolean {
  return role === 'super_admin' || role === 'admin';
}

interface AcademyContextValue {
  route: PageRoute;
  selectedCourseId: CourseId;
  pendingInviteToken: string | null;
  clearPendingInviteToken: () => void;
  navigate: (route: PageRoute, courseId?: CourseId) => void;
  focusHomepageLogin: () => void;
  authReady: boolean;
  firebaseUser: User | null;
  auth: AuthSession | null;
  userProfile: UserProfileRecord | null;
  userPrivateInfo: UserPrivateInfoRecord | null;
  myTeacherApp: TeacherApplication | null;
  signInWithGoogle: () => Promise<AuthSession>;
  registerWithEmail: (
    name: string,
    email: string,
    password: string,
    privateInfo: { phone: string; ageGroup?: string; learningLevel?: string }
  ) => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<AuthSession>;
  resetPassword: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshAuthUser: () => Promise<void>;
  saveStudentProfile: (payload: {
    name: string;
    phone: string;
    ageGroup: string;
    learningLevel: string;
  }) => Promise<void>;
  completeMandatoryPasswordChange: (currentPassword: string, newPassword: string) => Promise<void>;
  hasPermission: (permission: AdminPermission) => boolean;
  logout: () => Promise<void>;
  adminAccountModalOpen: boolean;
  openAdminAccountModal: () => void;
  closeAdminAccountModal: () => void;
  fetchManagedAccounts: () => Promise<ManagedAccountRecord[]>;
  createManagedAccount: (payload: CreateManagedAccountPayload) => Promise<CreateManagedAccountResult>;
  updateManagedAccount: (
    uid: string,
    payload: UpdateManagedAccountPayload
  ) => Promise<ManagedAccountRecord>;
  resetManagedAccountPassword: (
    uid: string,
    newPassword: string,
    confirmPassword: string
  ) => Promise<void>;
  generateManagedAccountSetupLink: (uid: string) => Promise<string>;
  deleteManagedAccount: (uid: string) => Promise<void>;
  fetchInvitations: () => Promise<InvitationRecord[]>;
  createInvitation: (payload: CreateInvitationPayload) => Promise<CreateInvitationResponse>;
  revokeInvitation: (inviteId: string) => Promise<void>;
  verifyInvitationToken: (token: string) => Promise<VerifiedInvitationInfo>;
  acceptInvitation: (payload: {
    token: string;
    fullName?: string;
    phone?: string;
  }) => Promise<{ role: 'teacher' | 'admin'; permissions: AdminPermission[]; name: string }>;
  coursesCatalog: Course[];
  enrollments: StudentEnrollment[];
  courseAccessGrants: CourseAccessGrant[];
  courseMaterials: Partial<Record<CourseId, CourseRestrictedMaterial[]>>;
  teachers: TeacherApplication[];
  allUsers: UserProfileRecord[];
  sessions: LessonSession[];
  payments: ManualPayment[];
  auditLogs: AuditLogEntry[];
  inquiries: ContactInquiry[];
  notifications: AcademyNotification[];
  markNotificationRead: (notificationId: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  surahProgress: Record<number, SurahProgress>;
  submitEnrollment: (payload: {
    studentName: string;
    studentEmail: string;
    studentPhone: string;
    ageGroup: string;
    courseId: CourseId;
    currentLevel: string;
    preferredSchedule: string;
    notes: string;
  }) => Promise<StudentEnrollment>;
  updateTeacherAvailability: (
    availabilityWindows: string[],
    weeklyHours: string,
    recitationNote: string
  ) => Promise<void>;
  assignTeacherAndSchedule: (
    enrollmentId: string,
    teacherId: string,
    dateLabel: string,
    timeLabel: string,
    lessonType?: LessonType,
    extraStudentIds?: string[],
    combinedStudentLabel?: string,
    subscriptionWindow?: {
      startsAtDate?: string;
      expiresAtDate?: string;
    }
  ) => Promise<void>;
  activateCourseSubscription: (payload: {
    enrollmentId: string;
    totalLessons?: number;
    startsAtDate?: string;
    expiresAtDate?: string | null;
    amountEgp?: number;
    paymentMethod?: ManualPaymentMethod;
    referenceNote?: string;
  }) => Promise<void>;
  suspendCourseSubscription: (
    enrollmentId: string,
    newStatus?: 'suspended' | 'expired',
    reason?: string
  ) => Promise<void>;
  rejectEnrollment: (enrollmentId: string, reason?: string) => Promise<void>;
  scheduleLessonForEnrollment: (payload: {
    enrollmentId: string;
    lessonTitle: string;
    lessonNumber: number;
    dateLabel: string;
    timeLabel: string;
    lessonType?: LessonType;
    extraStudentIds?: string[];
    combinedStudentLabel?: string;
  }) => Promise<void>;
  updateTeacherApplicationStatus: (
    teacherId: string,
    status: TeacherApplicationStatus,
    interviewDate?: string
  ) => Promise<void>;
  updateUserAccountStatus: (uid: string, accountStatus: AccountStatus) => Promise<void>;
  recordManualPayment: (payload: {
    enrollmentId: string;
    amountEgp: number;
    paymentMethod: ManualPaymentMethod;
    referenceNote: string;
    startsAtDate?: string;
    expiresAtDate?: string | null;
    totalLessons?: number;
  }) => Promise<void>;
  syncDefaultCoursesToFirestore: () => Promise<void>;
  toggleCourseActive: (courseId: CourseId, active: boolean) => Promise<void>;
  saveCourseMaterial: (payload: {
    id?: string;
    courseId: CourseId;
    title: string;
    moduleNumber: string;
    kind: CourseMaterialKind;
    content: string;
    resourceUrl?: string;
    sortOrder?: number;
  }) => Promise<void>;
  deleteCourseMaterial: (courseId: CourseId, materialId: string) => Promise<void>;
  seedDefaultCourseMaterials: (courseId?: CourseId) => Promise<number>;
  cleanupLegacyDemoRecords: () => Promise<{ deletedCount: number }>;
  completeSessionWithNote: (
    sessionId: string,
    attendanceStatus: AttendanceStatus,
    tajweedNote: string,
    nextAssignment: string,
    evaluationScore: string
  ) => Promise<void>;
  agoraUsage: AgoraMonthlyUsage | null;
  activeClassroomLesson: LessonSession | null;
  openClassroom: (lesson: LessonSession) => void;
  closeClassroom: () => void;
  getClassroomToken: (lessonId: string, streamKind?: 'main' | 'screen') => Promise<AgoraTokenResponse>;
  reportAgoraUsageMinutes: (
    lessonId: string,
    minutesDelta: number,
    sessionEnded?: boolean
  ) => Promise<void>;
  startLiveLesson: (lessonId: string) => Promise<void>;
  endLiveLesson: (payload: {
    lessonId: string;
    durationMinutes: number;
    attendanceEntries: Array<{
      studentId: string;
      studentName: string;
      enrollmentId?: string;
      status: 'present' | 'absent';
      teacherNote?: string;
    }>;
    tajweedNote: string;
    nextAssignment: string;
    evaluationScore: string;
  }) => Promise<void>;
  updateParticipantPresence: (
    lessonId: string,
    presence: {
      state: 'waiting' | 'in_room' | 'left';
      audioEnabled: boolean;
      videoEnabled: boolean;
      screenSharing: boolean;
    }
  ) => Promise<void>;
  admitWaitingStudent: (lessonId: string, studentUid: string) => Promise<void>;
  markStudentAttendance: (
    lessonId: string,
    payload: {
      studentId: string;
      studentName: string;
      enrollmentId?: string;
      status: 'present' | 'absent';
      durationMinutes: number;
      teacherNote?: string;
    }
  ) => Promise<void>;
  updateAgoraQuotaConfig: (payload: {
    monthlyLimitMinutes: number;
    alertThresholdPercent: number;
    hardStopEnabled: boolean;
  }) => Promise<void>;
  submitInquiry: (payload: {
    name: string;
    contactInfo: string;
    topic: string;
    message: string;
  }) => Promise<void>;
  markInquiryReplied: (inquiryId: string) => Promise<void>;
  updateSurahProgress: (surahNumber: number, update: Partial<SurahProgress>) => Promise<void>;
  quranState: QuranUserState;
  quranBookmarks: QuranBookmark[];
  quranRevisions: QuranRevisionEntry[];
  updateQuranState: (patch: Partial<QuranUserState>) => Promise<void>;
  toggleAyahMemorized: (
    surahNumber: number,
    ayahNumberInSurah: number,
    totalAyahsInSurah: number
  ) => Promise<void>;
  toggleAyahRevision: (surahNumber: number, ayahNumberInSurah: number) => Promise<void>;
  addQuranBookmark: (payload: {
    surahNumber: number;
    ayahNumberInSurah: number;
    page: number;
    juz: number;
    label: string;
  }) => Promise<void>;
  removeQuranBookmark: (bookmarkId: string) => Promise<void>;
  logQuranRevision: (payload: {
    surahNumber: number;
    fromAyah: number;
    toAyah: number;
    quality: QuranRevisionQuality;
    notes?: string;
  }) => Promise<void>;
  incrementDailyMemorizedCount: (versesDelta?: number) => Promise<void>;
  enrollmentDrawerCourseId: CourseId | null;
  openEnrollmentDrawer: (courseId: CourseId) => void;
  closeEnrollmentDrawer: () => void;
}

const LOCAL_QURAN_KEY = 'iqra_wa_rattil_quran_local_v1';
const LOCAL_QURAN_STATE_KEY = 'iqra_wa_rattil_quran_state_v2';
const LOCAL_QURAN_BOOKMARKS_KEY = 'iqra_wa_rattil_quran_bookmarks_v2';
const LOCAL_QURAN_REVISIONS_KEY = 'iqra_wa_rattil_quran_revisions_v2';

export function isCourseAccessCurrentlyValid(grant?: CourseAccessGrant | null): boolean {
  if (!grant) return false;
  if (grant.status !== 'active' || grant.paymentStatus !== 'paid_manual') return false;
  if (grant.remainingLessons <= 0) return false;
  const now = Date.now();
  if (grant.startsAt) {
    const startMs = Date.parse(grant.startsAt);
    if (Number.isFinite(startMs) && startMs > now) return false;
  }
  if (grant.expiresAt) {
    const expMs = Date.parse(grant.expiresAt);
    if (Number.isFinite(expMs) && expMs <= now) return false;
  }
  return true;
}

function getTodayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

function getDefaultQuranState(): QuranUserState {
  const today = getTodayDateString();
  return {
    lastSurah: 1,
    lastAyah: 1,
    lastPage: 1,
    lastJuz: 1,
    reciterId: 'ar.alafasy',
    repeatCount: 3,
    pauseSeconds: 2,
    loopMode: 'single',
    rangeStart: 1,
    rangeEnd: 7,
    targetVersesPerDay: 5,
    completedToday: 0,
    lastGoalDate: today,
    streakDays: 0,
    activeDates: [],
  };
}

const AcademyContext = createContext<AcademyContextValue | null>(null);

const VALID_ROUTES: PageRoute[] = [
  'home',
  'about',
  'courses',
  'course-detail',
  'auth',
  'register',
  'student-dashboard',
  'teacher-dashboard',
  'admin-dashboard',
  'quran',
  'contact',
  'secret-admin-setup',
];

function parseLocationState(): {
  route: PageRoute;
  courseId: CourseId;
  inviteToken: string | null;
  focusLogin: boolean;
} {
  if (typeof window === 'undefined') {
    return { route: 'home', courseId: 'noor-albayan', inviteToken: null, focusLogin: false };
  }
  const searchParams = new URLSearchParams(window.location.search);
  const queryInvite = searchParams.get('invite')?.trim();
  if (queryInvite) {
    return { route: 'register', courseId: 'noor-albayan', inviteToken: queryInvite, focusLogin: false };
  }

  const pathname = window.location.pathname.replace(/\/+$/, '');
  if (pathname === '/secret-admin-setup') {
    return { route: 'secret-admin-setup', courseId: 'noor-albayan', inviteToken: null, focusLogin: false };
  }
  if (pathname === '/secure-admin') {
    return { route: 'home', courseId: 'noor-albayan', inviteToken: null, focusLogin: true };
  }
  if (pathname === '/admin') {
    return { route: 'admin-dashboard', courseId: 'noor-albayan', inviteToken: null, focusLogin: false };
  }

  const raw = window.location.hash.replace(/^#/, '');
  if (!raw) return { route: 'home', courseId: 'noor-albayan', inviteToken: null, focusLogin: false };
  if (raw.startsWith('invite=')) {
    const token = decodeURIComponent(raw.slice('invite='.length)).trim();
    if (token) {
      return { route: 'register', courseId: 'noor-albayan', inviteToken: token, focusLogin: false };
    }
  }
  if (
    raw === 'secure-admin' ||
    raw === 'auth' ||
    raw === 'login' ||
    raw === 'teacher-auth'
  ) {
    return { route: 'home', courseId: 'noor-albayan', inviteToken: null, focusLogin: true };
  }
  if (raw === 'admin') {
    return { route: 'admin-dashboard', courseId: 'noor-albayan', inviteToken: null, focusLogin: false };
  }
  if (raw === 'student-auth') {
    return { route: 'register', courseId: 'noor-albayan', inviteToken: null, focusLogin: false };
  }
  if (raw.startsWith('course/')) {
    const cid = raw.replace('course/', '') as CourseId;
    if (cid === 'noor-albayan' || cid === 'tuhfat-alatfal' || cid === 'tajweed-correction') {
      return { route: 'course-detail', courseId: cid, inviteToken: null, focusLogin: false };
    }
  }
  if (VALID_ROUTES.includes(raw as PageRoute)) {
    return { route: raw as PageRoute, courseId: 'noor-albayan', inviteToken: null, focusLogin: false };
  }
  return { route: 'home', courseId: 'noor-albayan', inviteToken: null, focusLogin: false };
}

function formatTs(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString().slice(0, 10);
  }
  if (typeof val === 'string') return val.slice(0, 10);
  return new Date().toISOString().slice(0, 10);
}

function formatIsoOptional(val: unknown): string | undefined {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' && val.trim()) {
    const parsed = Date.parse(val);
    return Number.isFinite(parsed) ? new Date(parsed).toISOString() : undefined;
  }
  return undefined;
}

function dateInputToTimestamp(dateStr?: string | null, endOfDay = false): Timestamp | null {
  if (!dateStr || !dateStr.trim()) return null;
  const trimmed = dateStr.trim();
  const isoCandidate = trimmed.includes('T')
    ? trimmed
    : `${trimmed}T${endOfDay ? '23:59:59.999Z' : '00:00:00.000Z'}`;
  const parsed = Date.parse(isoCandidate);
  if (!Number.isFinite(parsed)) return null;
  return Timestamp.fromDate(new Date(parsed));
}

export const AcademyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialLocation = parseLocationState();
  const [route, setRoute] = useState<PageRoute>(initialLocation.route);
  const [selectedCourseId, setSelectedCourseId] = useState<CourseId>(initialLocation.courseId);
  const [pendingInviteToken, setPendingInviteToken] = useState<string | null>(initialLocation.inviteToken);
  const [enrollmentDrawerCourseId, setEnrollmentDrawerCourseId] = useState<CourseId | null>(null);
  const openEnrollmentDrawer = (courseId: CourseId) => setEnrollmentDrawerCourseId(courseId);
  const closeEnrollmentDrawer = () => setEnrollmentDrawerCourseId(null);
  const [adminAccountModalOpen, setAdminAccountModalOpen] = useState(false);

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfileRecord | null>(null);
  const [userPrivateInfo, setUserPrivateInfo] = useState<UserPrivateInfoRecord | null>(null);
  const [myTeacherApp, setMyTeacherApp] = useState<TeacherApplication | null>(null);

  const [coursesCatalog, setCoursesCatalog] = useState<Course[]>(COURSES);
  const [enrollments, setEnrollments] = useState<StudentEnrollment[]>([]);
  const [courseAccessGrants, setCourseAccessGrants] = useState<CourseAccessGrant[]>([]);
  const [courseMaterials, setCourseMaterials] = useState<Partial<Record<CourseId, CourseRestrictedMaterial[]>>>({});
  const [teachers, setTeachers] = useState<TeacherApplication[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfileRecord[]>([]);
  const [sessions, setSessions] = useState<LessonSession[]>([]);
  const [payments, setPayments] = useState<ManualPayment[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [inquiries, setInquiries] = useState<ContactInquiry[]>([]);
  const [notifications, setNotifications] = useState<AcademyNotification[]>([]);
  const [agoraUsage, setAgoraUsage] = useState<AgoraMonthlyUsage | null>(null);
  const [activeClassroomLesson, setActiveClassroomLesson] = useState<LessonSession | null>(null);
  const openClassroom = (lesson: LessonSession) => setActiveClassroomLesson(lesson);
  const closeClassroom = () => setActiveClassroomLesson(null);

  const [surahProgress, setSurahProgress] = useState<Record<number, SurahProgress>>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_QURAN_KEY);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return {};
  });

  const [quranState, setQuranState] = useState<QuranUserState>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_QURAN_STATE_KEY);
      if (saved) return { ...getDefaultQuranState(), ...JSON.parse(saved) };
    } catch {
      // ignore
    }
    return getDefaultQuranState();
  });

  const [quranBookmarks, setQuranBookmarks] = useState<QuranBookmark[]>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_QURAN_BOOKMARKS_KEY);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return [];
  });

  const [quranRevisions, setQuranRevisions] = useState<QuranRevisionEntry[]>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_QURAN_REVISIONS_KEY);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return [];
  });

  const focusHomepageLogin = useCallback(() => {
    setRoute('home');
    if (typeof window !== 'undefined') {
      if (window.location.hash !== '#home') {
        window.location.hash = '#home';
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      window.setTimeout(() => {
        const card = document.getElementById('unified-login-card');
        if (card) {
          card.scrollIntoView({ behavior: 'smooth', block: 'center' });
          const input = card.querySelector<HTMLInputElement>('input');
          if (input) input.focus();
          else card.focus();
        }
      }, 120);
    }
  }, []);

  const clearPendingInviteToken = useCallback(() => {
    setPendingInviteToken(null);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('invite')) {
        url.searchParams.delete('invite');
        window.history.replaceState(null, '', url.pathname + url.search + url.hash);
      }
      if (window.location.hash.startsWith('#invite=')) {
        window.location.hash = '#home';
      }
    }
  }, []);

  useEffect(() => {
    const syncLocation = () => {
      const parsed = parseLocationState();
      setRoute(parsed.route);
      if (parsed.route === 'course-detail') {
        setSelectedCourseId(parsed.courseId);
      }
      setPendingInviteToken(parsed.inviteToken);
      if (parsed.focusLogin) {
        focusHomepageLogin();
      }
    };
    if (initialLocation.focusLogin) {
      focusHomepageLogin();
    }
    window.addEventListener('hashchange', syncLocation);
    window.addEventListener('popstate', syncLocation);
    return () => {
      window.removeEventListener('hashchange', syncLocation);
      window.removeEventListener('popstate', syncLocation);
    };
  }, [focusHomepageLogin, initialLocation.focusLogin]);

  // Load public courses catalog overrides once (quota-efficient getDocs)
  useEffect(() => {
    const loadCourses = async () => {
      try {
        const snap = await getDocs(query(collection(db, 'courses'), limit(20)));
        if (!snap.empty) {
          const map = new Map<string, { priceEgp?: number; totalLessons?: number; active?: boolean; title?: string }>();
          snap.forEach((d) => {
            map.set(d.id, d.data());
          });
          setCoursesCatalog(
            COURSES.map((c) => {
              const override = map.get(c.id);
              return override
                ? {
                    ...c,
                    title: override.title || c.title,
                    priceEgp: typeof override.priceEgp === 'number' ? override.priceEgp : c.priceEgp,
                    totalLessons:
                      typeof override.totalLessons === 'number'
                        ? override.totalLessons
                        : c.totalLessons,
                    active: typeof override.active === 'boolean' ? override.active : true,
                  }
                : { ...c, active: true };
            })
          );
        }
      } catch {
        // fallback to static COURSES if unseeded
      }
    };
    void loadCourses();
  }, []);

  const PENDING_REG_PREFIX = 'iqra_pending_reg_';

  const savePendingRegistration = (
    uid: string,
    payload: {
      role: 'student' | 'teacher';
      name: string;
      privateInfo: { phone: string; ageGroup?: string; learningLevel?: string };
    }
  ) => {
    try {
      sessionStorage.setItem(`${PENDING_REG_PREFIX}${uid}`, JSON.stringify(payload));
    } catch {
      // ignore storage errors
    }
  };

  const readPendingRegistration = (
    uid: string
  ): {
    role: 'student' | 'teacher';
    name: string;
    privateInfo: { phone: string; ageGroup?: string; learningLevel?: string };
  } | null => {
    try {
      const raw = sessionStorage.getItem(`${PENDING_REG_PREFIX}${uid}`);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  };

  const clearPendingRegistration = (uid: string) => {
    try {
      sessionStorage.removeItem(`${PENDING_REG_PREFIX}${uid}`);
    } catch {
      // ignore storage errors
    }
  };

  // Resolve Auth + RBAC role strictly from Firebase Custom Claims + canonical /users/{uid} document
  const resolveUserSession = async (
    user: User,
    forceTokenRefresh = false
  ): Promise<AuthSession> => {
    let claimRole: UserRole | null = null;
    let claimMustChangePassword = false;
    let claimPermissions: AdminPermission[] = [];

    try {
      const tokenResult = await user.getIdTokenResult(forceTokenRefresh);
      if (user.emailVerified) {
        const rawRole = tokenResult.claims?.role;
        if (rawRole === 'super_admin' || rawRole === 'admin' || rawRole === 'teacher' || rawRole === 'student') {
          claimRole = rawRole;
        }
        claimMustChangePassword = tokenResult.claims?.mustChangePassword === true;
        claimPermissions = sanitizeClientPermissions(tokenResult.claims?.permissions);
      }
    } catch {
      // ignore token claim lookup error
    }

    const pendingReg = readPendingRegistration(user.uid);
    if (
      user.emailVerified &&
      claimRole !== 'super_admin' &&
      claimRole !== 'admin' &&
      claimRole !== 'teacher' &&
      pendingReg
    ) {
      try {
        await ensureUserProfileDocs(
          user,
          'student',
          pendingReg.name || user.displayName || 'طالب',
          pendingReg.privateInfo
        );
        clearPendingRegistration(user.uid);
      } catch {
        // non-fatal if offline or already exists
      }
    }

    let profile: UserProfileRecord | null = null;
    try {
      const profSnap = await getDoc(doc(db, 'users', user.uid));
      if (profSnap.exists()) {
        const d = profSnap.data();
        const statusRaw = d.accountStatus;
        const accountStatus: AccountStatus =
          statusRaw === 'approved' || statusRaw === 'suspended' ? statusRaw : 'pending';
        const active = typeof d.active === 'boolean' ? d.active : accountStatus !== 'suspended';
        profile = {
          uid: d.uid || user.uid,
          name: typeof d.name === 'string' ? d.name : typeof d.displayName === 'string' ? d.displayName : 'مستخدم',
          username: typeof d.username === 'string' ? d.username : undefined,
          email: typeof d.email === 'string' ? d.email : user.email || '',
          role: normalizeCanonicalRole(d.role),
          active,
          mustChangePassword: Boolean(d.mustChangePassword === true),
          permissions: sanitizeClientPermissions(d.permissions),
          accountStatus: !active ? 'suspended' : accountStatus,
          createdAt: formatTs(d.createdAt),
          updatedAt: formatTs(d.updatedAt),
        };
      }
    } catch {
      // ignore if profile doesn't exist yet
    }

    setUserProfile(profile);

    if (user.emailVerified) {
      try {
        const privSnap = await getDoc(doc(db, 'users', user.uid, 'private', 'info'));
        if (privSnap.exists()) {
          const pd = privSnap.data();
          setUserPrivateInfo({
            uid: pd.uid,
            email: pd.email,
            phone: pd.phone,
            username: typeof pd.username === 'string' ? pd.username : undefined,
            ageGroup: pd.ageGroup,
            learningLevel: pd.learningLevel,
          });
        } else {
          setUserPrivateInfo(null);
        }
      } catch {
        setUserPrivateInfo(null);
      }
    } else {
      setUserPrivateInfo(null);
    }

    const safeProfileRole: UserRole | undefined =
      profile?.role === 'super_admin' || profile?.role === 'admin' ? undefined : profile?.role;

    const resolvedRole: UserRole =
      claimRole === 'super_admin' && profile?.role === 'super_admin'
        ? 'super_admin'
        : claimRole === 'admin' && profile?.role === 'admin'
        ? 'admin'
        : claimRole === 'teacher' || claimRole === 'student'
        ? claimRole
        : safeProfileRole ?? 'student';

    const isSuperAdmin = resolvedRole === 'super_admin';
    const active = profile ? profile.active && profile.accountStatus !== 'suspended' : true;
    const mustChangePassword = Boolean(claimMustChangePassword || profile?.mustChangePassword);
    const permissions: AdminPermission[] = isSuperAdmin
      ? ALL_ADMIN_PERMISSIONS
      : resolvedRole === 'admin'
      ? profile && profile.permissions.length > 0
        ? profile.permissions
        : claimPermissions
      : [];

    const accountStatus: AccountStatus = !active
      ? 'suspended'
      : isSuperAdmin
      ? 'approved'
      : profile?.accountStatus ?? 'pending';

    const session: AuthSession = {
      uid: user.uid,
      role: resolvedRole,
      username: profile?.username,
      name:
        profile?.name ||
        pendingReg?.name ||
        user.displayName ||
        user.email?.split('@')[0] ||
        'مستخدم',
      email: profile?.email || user.email || '',
      emailVerified: user.emailVerified,
      active,
      mustChangePassword,
      permissions,
      accountStatus,
      isSuperAdmin,
    };
    setAuthSession(session);
    return session;
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setAuthSession(null);
        setUserProfile(null);
        setUserPrivateInfo(null);
        setMyTeacherApp(null);
        setEnrollments([]);
        setCourseAccessGrants([]);
        setCourseMaterials({});
        setTeachers([]);
        setAllUsers([]);
        setSessions([]);
        setPayments([]);
        setAuditLogs([]);
        setInquiries([]);
        setNotifications([]);
        setAuthReady(true);
        return;
      }
      await resolveUserSession(user);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const mapEnrollmentDoc = (d: { id: string; data: () => Record<string, any> }): StudentEnrollment => {
    const x = d.data();
    return {
      id: d.id,
      studentId: x.studentId,
      studentName: x.studentName,
      studentEmail: x.studentEmail,
      studentPhone: x.studentPhone,
      ageGroup: x.ageGroup,
      courseId: x.courseId,
      currentLevel: x.currentLevel,
      preferredSchedule: x.preferredSchedule,
      notes: x.notes ?? '',
      status: x.status,
      assignedTeacherId: x.assignedTeacherId || undefined,
      assignedTeacherName: x.assignedTeacherName || undefined,
      totalLessonsAllocated: x.totalLessonsAllocated ?? 10,
      lessonsCompleted: x.lessonsCompleted ?? 0,
      remainingLessons: x.remainingLessons ?? 10,
      paymentStatus: x.paymentStatus ?? 'unpaid',
      accessActive: typeof x.accessActive === 'boolean' ? x.accessActive : x.paymentStatus === 'paid_manual',
      subscriptionStartAt: formatIsoOptional(x.subscriptionStartAt),
      subscriptionExpiresAt: formatIsoOptional(x.subscriptionExpiresAt),
      firstLessonDate: x.firstLessonDate || undefined,
      firstLessonTime: x.firstLessonTime || undefined,
      createdAt: formatTs(x.createdAt),
      updatedAt: formatTs(x.updatedAt),
    };
  };

  const mapCourseAccessDoc = (d: { id: string; data: () => Record<string, any> }): CourseAccessGrant => {
    const x = d.data();
    return {
      id: d.id,
      studentId: x.studentId,
      courseId: x.courseId,
      enrollmentId: x.enrollmentId,
      assignedTeacherId: x.assignedTeacherId || undefined,
      assignedTeacherName: x.assignedTeacherName || undefined,
      status: (x.status as CourseAccessStatus) || 'suspended',
      paymentStatus: x.paymentStatus || 'unpaid',
      totalLessonsAllocated: x.totalLessonsAllocated ?? x.totalLessons ?? 10,
      lessonsCompleted: x.lessonsCompleted ?? 0,
      remainingLessons: x.remainingLessons ?? 0,
      startsAt: formatIsoOptional(x.startsAt),
      expiresAt: formatIsoOptional(x.expiresAt),
      updatedByUid: x.updatedByUid || '',
      updatedAt: formatTs(x.updatedAt),
    };
  };

  // Scoped Firestore listeners gated on authReady + verified + active + password-updated user
  useEffect(() => {
    if (
      !authReady ||
      !firebaseUser ||
      !authSession ||
      !firebaseUser.emailVerified ||
      !authSession.active ||
      authSession.accountStatus === 'suspended' ||
      authSession.mustChangePassword
    ) {
      return;
    }

    const uid = firebaseUser.uid;
    const role = authSession.role;
    const permSet = new Set<AdminPermission>(authSession.permissions || []);
    const canPerm = (perm: AdminPermission) => role === 'super_admin' || permSet.has(perm);
    const unsubs: (() => void)[] = [];

    // Keep caller's own user profile in sync so approval/suspension/permissions updates take effect immediately
    unsubs.push(
      onSnapshot(
        doc(db, 'users', uid),
        (snap) => {
          if (snap.exists()) {
            const d = snap.data();
            const statusRaw = d.accountStatus;
            const nextStatus: AccountStatus =
              statusRaw === 'approved' || statusRaw === 'suspended' ? statusRaw : 'pending';
            const nextActive =
              typeof d.active === 'boolean' ? d.active : nextStatus !== 'suspended';
            const nextPerms =
              role === 'super_admin'
                ? ALL_ADMIN_PERMISSIONS
                : sanitizeClientPermissions(d.permissions);
            const nextProfile: UserProfileRecord = {
              uid: d.uid || uid,
              name:
                typeof d.name === 'string'
                  ? d.name
                  : typeof d.displayName === 'string'
                  ? d.displayName
                  : 'مستخدم',
              username: typeof d.username === 'string' ? d.username : undefined,
              email: typeof d.email === 'string' ? d.email : firebaseUser.email || '',
              role: normalizeCanonicalRole(d.role),
              active: nextActive,
              mustChangePassword: Boolean(d.mustChangePassword === true),
              permissions: nextPerms,
              accountStatus: !nextActive ? 'suspended' : nextStatus,
              createdAt: formatTs(d.createdAt),
              updatedAt: formatTs(d.updatedAt),
            };
            setUserProfile(nextProfile);
            setAuthSession((prev) =>
              prev
                ? {
                    ...prev,
                    role:
                      nextProfile.role === 'super_admin' || nextProfile.role === 'admin'
                        ? prev.role
                        : nextProfile.role,
                    name: nextProfile.name || prev.name,
                    email: nextProfile.email || prev.email,
                    active: nextProfile.active,
                    mustChangePassword: nextProfile.mustChangePassword,
                    permissions:
                      prev.role === 'super_admin' ? ALL_ADMIN_PERMISSIONS : nextProfile.permissions,
                    accountStatus: nextProfile.accountStatus,
                  }
                : prev
            );
          }
        },
        () => {
          // user profile doc may not exist until completed
        }
      )
    );

    if (isStaffRole(role)) {
      if (
        canPerm('manage_enrollments') ||
        canPerm('manage_payments') ||
        canPerm('manage_students') ||
        canPerm('manage_schedule')
      ) {
        unsubs.push(
          onSnapshot(
            query(collection(db, 'enrollments'), limit(100)),
            (snap) => {
              setEnrollments(snap.docs.map(mapEnrollmentDoc));
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'enrollments')
          )
        );
      } else {
        setEnrollments([]);
      }

      if (
        canPerm('manage_enrollments') ||
        canPerm('manage_payments') ||
        canPerm('manage_students') ||
        canPerm('manage_schedule')
      ) {
        unsubs.push(
          onSnapshot(
            query(collection(db, 'courseAccess'), limit(100)),
            (snap) => {
              setCourseAccessGrants(snap.docs.map(mapCourseAccessDoc));
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'courseAccess')
          )
        );
      } else {
        setCourseAccessGrants([]);
      }

      if (
        canPerm('manage_teachers') ||
        canPerm('manage_enrollments') ||
        canPerm('manage_schedule') ||
        canPerm('manage_accounts')
      ) {
        unsubs.push(
          onSnapshot(
            query(collection(db, 'teacherApplications'), limit(50)),
            (snap) => {
              setTeachers(
                snap.docs.map((d) => {
                  const x = d.data();
                  return {
                    id: d.id,
                    uid: x.uid,
                    fullName: x.fullName,
                    email: x.email,
                    phone: x.phone,
                    qualifications: x.qualifications,
                    experienceSummary: x.experienceSummary,
                    specialties: x.specialties ?? [],
                    weeklyHours: x.weeklyHours,
                    recitationNote: x.recitationNote ?? '',
                    availabilityWindows: x.availabilityWindows ?? [],
                    status: x.status,
                    interviewDate: x.interviewDate || undefined,
                    createdAt: formatTs(x.createdAt),
                    updatedAt: formatTs(x.updatedAt),
                  };
                })
              );
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'teacherApplications')
          )
        );
      } else {
        setTeachers([]);
      }

      if (canPerm('manage_schedule') || canPerm('manage_enrollments')) {
        unsubs.push(
          onSnapshot(
            query(collection(db, 'lessons'), limit(50)),
            (snap) => {
              setSessions(
                snap.docs.map((d) => {
                  const x = d.data();
                  return {
                    id: d.id,
                    enrollmentId: x.enrollmentId,
                    studentId: x.studentId,
                    studentIds: Array.isArray(x.studentIds) ? x.studentIds : [x.studentId],
                    studentName: x.studentName,
                    teacherId: x.teacherId,
                    teacherName: x.teacherName,
                    courseId: x.courseId,
                    lessonType: x.lessonType === 'group' ? 'group' : 'one_to_one',
                    agoraChannel: x.agoraChannel || sanitizeId(`iqra_${d.id}`).slice(0, 64),
                    lessonTitle: x.lessonTitle,
                    lessonNumber: x.lessonNumber ?? 1,
                    dateLabel: x.dateLabel,
                    timeLabel: x.timeLabel,
                    meetingUrl: x.meetingUrl || undefined,
                    status: x.status,
                    attendanceStatus: x.attendanceStatus ?? 'pending',
                    startedAt: x.startedAt ? formatTs(x.startedAt) : undefined,
                    endedAt: x.endedAt ? formatTs(x.endedAt) : undefined,
                    durationMinutes:
                      typeof x.durationMinutes === 'number' ? x.durationMinutes : undefined,
                    tajweedNote: x.tajweedNote || undefined,
                    nextAssignment: x.nextAssignment || undefined,
                    evaluationScore: x.evaluationScore || undefined,
                    createdAt: formatTs(x.createdAt),
                  };
                })
              );
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'lessons')
          )
        );
      } else {
        setSessions([]);
      }

      if (role === 'super_admin') {
        unsubs.push(
          onSnapshot(
            query(collection(db, 'users'), limit(100)),
            (snap) => {
              setAllUsers(
                snap.docs.map((d) => {
                  const x = d.data();
                  const st: AccountStatus =
                    x.accountStatus === 'approved' || x.accountStatus === 'suspended'
                      ? x.accountStatus
                      : 'pending';
                  const active = typeof x.active === 'boolean' ? x.active : st !== 'suspended';
                  const r = normalizeCanonicalRole(x.role);
                  return {
                    uid: x.uid || d.id,
                    name:
                      typeof x.name === 'string'
                        ? x.name
                        : typeof x.displayName === 'string'
                        ? x.displayName
                        : 'مستخدم',
                    username: typeof x.username === 'string' ? x.username : undefined,
                    email: typeof x.email === 'string' ? x.email : '',
                    role: r,
                    active,
                    mustChangePassword: Boolean(x.mustChangePassword === true),
                    permissions:
                      r === 'super_admin'
                        ? ALL_ADMIN_PERMISSIONS
                        : sanitizeClientPermissions(x.permissions),
                    accountStatus: !active ? 'suspended' : st,
                    createdAt: formatTs(x.createdAt),
                    updatedAt: formatTs(x.updatedAt),
                  };
                })
              );
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'users')
          )
        );
      } else if (
        canPerm('manage_students') ||
        canPerm('manage_teachers') ||
        canPerm('manage_accounts')
      ) {
        unsubs.push(
          onSnapshot(
            query(collection(db, 'users'), where('role', 'in', ['student', 'teacher']), limit(100)),
            (snap) => {
              setAllUsers(
                snap.docs.map((d) => {
                  const x = d.data();
                  const st: AccountStatus =
                    x.accountStatus === 'approved' || x.accountStatus === 'suspended'
                      ? x.accountStatus
                      : 'pending';
                  const active = typeof x.active === 'boolean' ? x.active : st !== 'suspended';
                  return {
                    uid: x.uid || d.id,
                    name:
                      typeof x.name === 'string'
                        ? x.name
                        : typeof x.displayName === 'string'
                        ? x.displayName
                        : 'مستخدم',
                    username: typeof x.username === 'string' ? x.username : undefined,
                    email: typeof x.email === 'string' ? x.email : '',
                    role: normalizeCanonicalRole(x.role),
                    active,
                    mustChangePassword: Boolean(x.mustChangePassword === true),
                    permissions: sanitizeClientPermissions(x.permissions),
                    accountStatus: !active ? 'suspended' : st,
                    createdAt: formatTs(x.createdAt),
                    updatedAt: formatTs(x.updatedAt),
                  };
                })
              );
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'users')
          )
        );
      } else {
        setAllUsers([]);
      }

      if (canPerm('manage_payments') || canPerm('manage_enrollments')) {
        unsubs.push(
          onSnapshot(
            query(collection(db, 'payments'), limit(50)),
            (snap) => {
              setPayments(
                snap.docs.map((d) => {
                  const x = d.data();
                  return {
                    id: d.id,
                    enrollmentId: x.enrollmentId,
                    studentId: x.studentId,
                    studentName: x.studentName,
                    courseId: x.courseId,
                    amountEgp: x.amountEgp,
                    paymentMethod: x.paymentMethod,
                    referenceNote: x.referenceNote || undefined,
                    recordedByUid: x.recordedByUid,
                    recordedByEmail: x.recordedByEmail,
                    createdAt: formatTs(x.createdAt),
                  };
                })
              );
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'payments')
          )
        );
      } else {
        setPayments([]);
      }

      if (canPerm('view_audit')) {
        unsubs.push(
          onSnapshot(
            query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(50)),
            (snap) => {
              setAuditLogs(
                snap.docs.map((d) => {
                  const x = d.data();
                  return {
                    id: d.id,
                    actorUid: x.actorUid,
                    actorEmail: x.actorEmail,
                    actionType: x.actionType,
                    targetCollection: x.targetCollection,
                    targetId: x.targetId,
                    summary: x.summary,
                    createdAt: formatTs(x.createdAt),
                  };
                })
              );
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'auditLogs')
          )
        );
      } else {
        setAuditLogs([]);
      }

      if (canPerm('manage_inquiries')) {
        unsubs.push(
          onSnapshot(
            query(collection(db, 'inquiries'), limit(50)),
            (snap) => {
              setInquiries(
                snap.docs.map((d) => {
                  const x = d.data();
                  return {
                    id: d.id,
                    senderUid: x.senderUid,
                    name: x.name,
                    contactInfo: x.contactInfo,
                    topic: x.topic,
                    message: x.message,
                    replied: Boolean(x.replied),
                    createdAt: formatTs(x.createdAt),
                  };
                })
              );
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'inquiries')
          )
        );
      } else {
        setInquiries([]);
      }
    } else if (role === 'teacher') {
      unsubs.push(
        onSnapshot(
          doc(db, 'teacherApplications', uid),
          (snap) => {
            if (snap.exists()) {
              const x = snap.data();
              setMyTeacherApp({
                id: snap.id,
                uid: x.uid,
                fullName: x.fullName,
                email: x.email,
                phone: x.phone,
                qualifications: x.qualifications,
                experienceSummary: x.experienceSummary,
                specialties: x.specialties ?? [],
                weeklyHours: x.weeklyHours,
                recitationNote: x.recitationNote ?? '',
                availabilityWindows: x.availabilityWindows ?? [],
                status: x.status,
                interviewDate: x.interviewDate || undefined,
                createdAt: formatTs(x.createdAt),
              });
            } else {
              setMyTeacherApp(null);
            }
          },
          (err) => handleFirestoreError(err, OperationType.GET, `teacherApplications/${uid}`)
        )
      );

      if (authSession.accountStatus === 'approved') {
        unsubs.push(
          onSnapshot(
            query(collection(db, 'enrollments'), where('assignedTeacherId', '==', uid), limit(50)),
            (snap) => {
              setEnrollments(snap.docs.map(mapEnrollmentDoc));
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'enrollments')
          )
        );

        unsubs.push(
          onSnapshot(
            query(collection(db, 'courseAccess'), where('assignedTeacherId', '==', uid), limit(50)),
            (snap) => {
              setCourseAccessGrants(snap.docs.map(mapCourseAccessDoc));
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'courseAccess')
          )
        );

        unsubs.push(
          onSnapshot(
            query(collection(db, 'lessons'), where('teacherId', '==', uid), limit(50)),
            (snap) => {
              setSessions(
                snap.docs.map((d) => {
                  const x = d.data();
                  return {
                    id: d.id,
                    enrollmentId: x.enrollmentId,
                    studentId: x.studentId,
                    studentIds: Array.isArray(x.studentIds) ? x.studentIds : [x.studentId],
                    studentName: x.studentName,
                    teacherId: x.teacherId,
                    teacherName: x.teacherName,
                    courseId: x.courseId,
                    lessonType: x.lessonType === 'group' ? 'group' : 'one_to_one',
                    agoraChannel: x.agoraChannel || sanitizeId(`iqra_${d.id}`).slice(0, 64),
                    lessonTitle: x.lessonTitle,
                    lessonNumber: x.lessonNumber ?? 1,
                    dateLabel: x.dateLabel,
                    timeLabel: x.timeLabel,
                    meetingUrl: x.meetingUrl || undefined,
                    status: x.status,
                    attendanceStatus: x.attendanceStatus ?? 'pending',
                    startedAt: x.startedAt ? formatTs(x.startedAt) : undefined,
                    endedAt: x.endedAt ? formatTs(x.endedAt) : undefined,
                    durationMinutes: typeof x.durationMinutes === 'number' ? x.durationMinutes : undefined,
                    tajweedNote: x.tajweedNote || undefined,
                    nextAssignment: x.nextAssignment || undefined,
                    evaluationScore: x.evaluationScore || undefined,
                    createdAt: formatTs(x.createdAt),
                  };
                })
              );
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'lessons')
          )
        );
      } else {
        setEnrollments([]);
        setCourseAccessGrants([]);
        setSessions([]);
      }
    } else {
      // Student listeners (pending students can track their own enrollment status & courseAccess,
      // while full lessons are only attached when approved by Admin)
      unsubs.push(
        onSnapshot(
          query(collection(db, 'enrollments'), where('studentId', '==', uid), limit(25)),
          (snap) => {
            setEnrollments(snap.docs.map(mapEnrollmentDoc));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'enrollments')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'courseAccess'), where('studentId', '==', uid), limit(25)),
          (snap) => {
            setCourseAccessGrants(snap.docs.map(mapCourseAccessDoc));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'courseAccess')
        )
      );

      if (authSession.accountStatus === 'approved') {
        const studentLessonSources = {
          direct: new Map<string, LessonSession>(),
          group: new Map<string, LessonSession>(),
        };

        const mergeStudentLessons = () => {
          const merged = new Map<string, LessonSession>();
          studentLessonSources.direct.forEach((v, k) => merged.set(k, v));
          studentLessonSources.group.forEach((v, k) => merged.set(k, v));
          setSessions(Array.from(merged.values()));
        };

        const mapLessonDoc = (d: { id: string; data: () => Record<string, any> }): LessonSession => {
          const x = d.data();
          return {
            id: d.id,
            enrollmentId: x.enrollmentId,
            studentId: x.studentId,
            studentIds: Array.isArray(x.studentIds) ? x.studentIds : [x.studentId],
            studentName: x.studentName,
            teacherId: x.teacherId,
            teacherName: x.teacherName,
            courseId: x.courseId,
            lessonType: x.lessonType === 'group' ? 'group' : 'one_to_one',
            agoraChannel: x.agoraChannel || sanitizeId(`iqra_${d.id}`).slice(0, 64),
            lessonTitle: x.lessonTitle,
            lessonNumber: x.lessonNumber ?? 1,
            dateLabel: x.dateLabel,
            timeLabel: x.timeLabel,
            meetingUrl: x.meetingUrl || undefined,
            status: x.status,
            attendanceStatus: x.attendanceStatus ?? 'pending',
            startedAt: x.startedAt ? formatTs(x.startedAt) : undefined,
            endedAt: x.endedAt ? formatTs(x.endedAt) : undefined,
            durationMinutes: typeof x.durationMinutes === 'number' ? x.durationMinutes : undefined,
            tajweedNote: x.tajweedNote || undefined,
            nextAssignment: x.nextAssignment || undefined,
            evaluationScore: x.evaluationScore || undefined,
            createdAt: formatTs(x.createdAt),
          };
        };

        unsubs.push(
          onSnapshot(
            query(collection(db, 'lessons'), where('studentId', '==', uid), limit(50)),
            (snap) => {
              studentLessonSources.direct.clear();
              snap.docs.forEach((d) => studentLessonSources.direct.set(d.id, mapLessonDoc(d)));
              mergeStudentLessons();
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'lessons')
          )
        );

        unsubs.push(
          onSnapshot(
            query(collection(db, 'lessons'), where('studentIds', 'array-contains', uid), limit(50)),
            (snap) => {
              studentLessonSources.group.clear();
              snap.docs.forEach((d) => studentLessonSources.group.set(d.id, mapLessonDoc(d)));
              mergeStudentLessons();
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'lessons')
          )
        );
      } else {
        setSessions([]);
      }

      if (authSession.accountStatus === 'approved') {
        unsubs.push(
          onSnapshot(
            query(collection(db, 'payments'), where('studentId', '==', uid), limit(25)),
            (snap) => {
              setPayments(
                snap.docs.map((d) => {
                  const x = d.data();
                  return {
                    id: d.id,
                    enrollmentId: x.enrollmentId,
                    studentId: x.studentId,
                    studentName: x.studentName,
                    courseId: x.courseId,
                    amountEgp: x.amountEgp,
                    paymentMethod: x.paymentMethod,
                    referenceNote: x.referenceNote || undefined,
                    recordedByUid: x.recordedByUid,
                    recordedByEmail: x.recordedByEmail,
                    createdAt: formatTs(x.createdAt),
                  };
                })
              );
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'payments')
          )
        );
      } else {
        setPayments([]);
      }
    }

    // Scoped notifications (managers & admins read recipientRole == 'admin'; students/teachers read recipientUid == uid)
    const notifQuery =
      isStaffRole(role)
        ? query(collection(db, 'notifications'), where('recipientRole', '==', 'admin'), limit(50))
        : query(collection(db, 'notifications'), where('recipientUid', '==', uid), limit(30));

    unsubs.push(
      onSnapshot(
        notifQuery,
        (snap) => {
          const items: AcademyNotification[] = snap.docs
            .map((d) => {
              const x = d.data();
              const ms = x.createdAt instanceof Timestamp ? x.createdAt.toMillis() : 0;
              return {
                id: d.id,
                recipientRole: x.recipientRole,
                recipientUid: x.recipientUid,
                type: x.type,
                title: x.title,
                message: x.message,
                relatedCollection: x.relatedCollection,
                relatedId: x.relatedId,
                actorUid: x.actorUid,
                read: Boolean(x.read),
                createdAt: formatTs(x.createdAt),
                _sortMs: ms,
              };
            })
            .sort((a, b) => b._sortMs - a._sortMs)
            .map(({ _sortMs: _ignored, ...rest }) => rest);
          setNotifications(items);
        },
        () => {
          setNotifications([]);
        }
      )
    );

    // Per-user Quran memorization progress (all 114 surahs + verse-level arrays)
    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uid, 'quranProgress'), limit(114)),
        (snap) => {
          const next: Record<number, SurahProgress> = {};
          snap.forEach((d) => {
            const x = d.data();
            next[x.surahNumber] = {
              status: x.status,
              repetitions: x.repetitions ?? 0,
              memorizedAyahs: Array.isArray(x.memorizedAyahs) ? x.memorizedAyahs : [],
              revisionAyahs: Array.isArray(x.revisionAyahs) ? x.revisionAyahs : [],
              lastPracticed: formatTs(x.updatedAt),
            };
          });
          setSurahProgress(next);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/quranProgress`)
      )
    );

    // Per-user Quran reading state, repetition preferences, and daily goal
    unsubs.push(
      onSnapshot(
        doc(db, 'users', uid, 'quranState', 'profile'),
        (snap) => {
          if (snap.exists()) {
            const d = snap.data();
            const today = getTodayDateString();
            const sameDay = d.lastGoalDate === today;
            setQuranState({
              lastSurah: d.lastSurah ?? 1,
              lastAyah: d.lastAyah ?? 1,
              lastPage: d.lastPage ?? 1,
              lastJuz: d.lastJuz ?? 1,
              reciterId: d.reciterId ?? 'ar.alafasy',
              repeatCount: d.repeatCount ?? 3,
              pauseSeconds: d.pauseSeconds ?? 2,
              loopMode: d.loopMode ?? 'single',
              rangeStart: d.rangeStart ?? 1,
              rangeEnd: d.rangeEnd ?? 7,
              targetVersesPerDay: d.targetVersesPerDay ?? 5,
              completedToday: sameDay ? d.completedToday ?? 0 : 0,
              lastGoalDate: today,
              streakDays: d.streakDays ?? 0,
              activeDates: Array.isArray(d.activeDates) ? d.activeDates : [],
              updatedAt: formatTs(d.updatedAt),
            });
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}/quranState/profile`)
      )
    );

    // Per-user Quran bookmarks
    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uid, 'quranBookmarks'), orderBy('createdAt', 'desc'), limit(100)),
        (snap) => {
          setQuranBookmarks(
            snap.docs.map((d) => {
              const x = d.data();
              return {
                id: d.id,
                surahNumber: x.surahNumber,
                ayahNumberInSurah: x.ayahNumberInSurah,
                page: x.page,
                juz: x.juz,
                label: x.label,
                createdAt: formatTs(x.createdAt),
              };
            })
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/quranBookmarks`)
      )
    );

    // Per-user Quran revision log
    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uid, 'quranRevisions'), orderBy('reviewedAt', 'desc'), limit(100)),
        (snap) => {
          setQuranRevisions(
            snap.docs.map((d) => {
              const x = d.data();
              return {
                id: d.id,
                surahNumber: x.surahNumber,
                fromAyah: x.fromAyah,
                toAyah: x.toAyah,
                quality: x.quality,
                notes: x.notes || undefined,
                reviewedAt: formatTs(x.reviewedAt),
              };
            })
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/quranRevisions`)
      )
    );

    // Monthly Agora free-tier quota doc
    const currentMonthKey = new Date().toISOString().slice(0, 7);
    unsubs.push(
      onSnapshot(
        doc(db, 'agoraUsage', currentMonthKey),
        (snap) => {
          if (snap.exists()) {
            const d = snap.data();
            setAgoraUsage({
              monthKey: d.monthKey,
              usedMinutes: d.usedMinutes ?? 0,
              monthlyLimitMinutes: d.monthlyLimitMinutes ?? 9500,
              totalSessionsCount: d.totalSessionsCount ?? 0,
              alertThresholdPercent: d.alertThresholdPercent ?? 80,
              hardStopEnabled: d.hardStopEnabled ?? true,
              updatedAt: formatTs(d.updatedAt),
            });
          } else {
            setAgoraUsage({
              monthKey: currentMonthKey,
              usedMinutes: 0,
              monthlyLimitMinutes: 9500,
              totalSessionsCount: 0,
              alertThresholdPercent: 80,
              hardStopEnabled: true,
            });
          }
        },
        () => {
          // fallback if uninitialized
        }
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [
    authReady,
    firebaseUser,
    authSession?.uid,
    authSession?.role,
    authSession?.accountStatus,
    authSession?.active,
    authSession?.mustChangePassword,
    authSession?.emailVerified,
    (authSession?.permissions || []).join(','),
  ]);

  // Independent per-course protected materials subscription:
  // ONLY subscribes to courses/{courseId}/materials when the verified user has active permission for THAT specific courseId.
  useEffect(() => {
    if (
      !authReady ||
      !firebaseUser ||
      !authSession ||
      !firebaseUser.emailVerified ||
      !authSession.active ||
      authSession.accountStatus === 'suspended' ||
      authSession.mustChangePassword
    ) {
      setCourseMaterials({});
      return;
    }

    const courseIds: CourseId[] = ['noor-albayan', 'tuhfat-alatfal', 'tajweed-correction'];
    const entitledCourses = courseIds.filter((courseId) => {
      if (authSession.role === 'super_admin') return true;
      if (authSession.role === 'admin') {
        return (authSession.permissions || []).includes('manage_courses');
      }
      if (authSession.accountStatus !== 'approved') return false;
      if (authSession.role === 'teacher') {
        return (
          myTeacherApp?.status === 'approved' &&
          Array.isArray(myTeacherApp.specialties) &&
          myTeacherApp.specialties.includes(courseId)
        );
      }
      return courseAccessGrants.some(
        (grant) => grant.courseId === courseId && isCourseAccessCurrentlyValid(grant)
      );
    });

    const unsubs: (() => void)[] = [];
    setCourseMaterials((prev) => {
      const next: Partial<Record<CourseId, CourseRestrictedMaterial[]>> = {};
      for (const cid of entitledCourses) {
        if (prev[cid]) next[cid] = prev[cid];
      }
      return next;
    });

    for (const courseId of entitledCourses) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'courses', courseId, 'materials'), orderBy('lessonOrder', 'asc'), limit(40)),
          (snap) => {
            const list: CourseRestrictedMaterial[] = snap.docs.map((d) => {
              const x = d.data();
              const order =
                typeof x.lessonOrder === 'number'
                  ? x.lessonOrder
                  : typeof x.sortOrder === 'number'
                  ? x.sortOrder
                  : 1;
              const rawType = (x.materialType || x.kind || 'lesson_guide') as string;
              const mappedKind: CourseMaterialKind =
                rawType === 'pdf_resource' || rawType === 'audio_drill' || rawType === 'assignment'
                  ? rawType
                  : 'lesson_guide';
              return {
                id: d.id,
                courseId: (x.courseId as CourseId) || courseId,
                title: x.title,
                moduleNumber: x.moduleNumber || String(order).padStart(2, '0'),
                kind: mappedKind,
                content: x.summary ?? x.content ?? '',
                resourceUrl: x.resourceUrl || undefined,
                sortOrder: order,
                updatedByUid: x.updatedByUid || '',
                createdAt: formatTs(x.createdAt ?? x.updatedAt),
                updatedAt: formatTs(x.updatedAt),
              };
            });
            setCourseMaterials((prev) => ({ ...prev, [courseId]: list }));
          },
          () => {
            // Permission revoked / subscription expired mid-session -> lock locally immediately
            setCourseMaterials((prev) => {
              const copy = { ...prev };
              delete copy[courseId];
              return copy;
            });
          }
        )
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [
    authReady,
    firebaseUser,
    authSession,
    myTeacherApp?.status,
    myTeacherApp?.specialties,
    courseAccessGrants,
  ]);

  const navigate = (nextRoute: PageRoute, courseId?: CourseId) => {
    if (nextRoute === 'auth') {
      focusHomepageLogin();
      return;
    }
    if (courseId) setSelectedCourseId(courseId);
    setRoute(nextRoute);
    if (typeof window !== 'undefined') {
      const currentPath = window.location.pathname.replace(/\/+$/, '');
      if (nextRoute !== 'secret-admin-setup' && (currentPath === '/secret-admin-setup' || currentPath === '/secure-admin' || currentPath === '/admin')) {
        window.history.replaceState(null, '', '/');
      }
      const targetHash =
        nextRoute === 'course-detail' ? `#course/${courseId ?? selectedCourseId}` : `#${nextRoute}`;
      if (window.location.hash !== targetHash) {
        window.location.hash = targetHash;
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const ensureUserProfileDocs = async (
    user: User,
    role: 'student' | 'teacher',
    nameValue: string,
    privateInfo?: { phone: string; ageGroup?: string; learningLevel?: string }
  ) => {
    if (!user.emailVerified) return;

    // Never overwrite or downgrade an administrator or super_admin profile
    try {
      const tokenRes = await user.getIdTokenResult();
      if (tokenRes.claims?.role === 'super_admin' || tokenRes.claims?.role === 'admin') {
        return;
      }
    } catch {
      // proceed if not staff
    }

    const userRef = doc(db, 'users', user.uid);
    const existingSnap = await getDoc(userRef);
    const safeName = clampString(nameValue, 2, 100, 'مستخدم');
    const safeEmail = clampString((user.email || 'user@example.com').toLowerCase(), 3, 150, 'user@example.com');

    if (!existingSnap.exists()) {
      try {
        const batch = writeBatch(db);
        batch.set(userRef, {
          uid: user.uid,
          name: safeName,
          email: safeEmail,
          role,
          active: true,
          mustChangePassword: false,
          permissions: [],
          accountStatus: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'users', user.uid, 'private', 'info'), {
          uid: user.uid,
          email: safeEmail,
          phone: clampString(privateInfo?.phone || '0100000000', 6, 30, '0100000000'),
          ageGroup: clampString(privateInfo?.ageGroup || '', 0, 60),
          learningLevel: clampString(privateInfo?.learningLevel || '', 0, 500),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
      }
    }
  };

  const signInWithGoogle = async () => {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const user = cred.user;
      const tokenResult = await user.getIdTokenResult(true);
      const rawClaimRole = tokenResult.claims?.role;
      const hasExistingRoleClaim =
        rawClaimRole === 'super_admin' ||
        rawClaimRole === 'admin' ||
        rawClaimRole === 'teacher';
      if (!hasExistingRoleClaim) {
        await ensureUserProfileDocs(
          user,
          'student',
          user.displayName || user.email?.split('@')[0] || 'طالب'
        );
      }
      return resolveUserSession(user, true);
    } catch (err) {
      const formatted = formatFirebaseAuthError(err);
      throw Object.assign(new Error(formatted.message), { code: formatted.code });
    }
  };

  // Public registration creates student accounts ONLY; teachers & admins are provisioned exclusively by Admins
  const registerWithEmail = async (
    name: string,
    email: string,
    password: string,
    privateInfo: { phone: string; ageGroup?: string; learningLevel?: string }
  ) => {
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(cred.user, { displayName: clampString(name, 2, 100, 'طالب') });
      savePendingRegistration(cred.user.uid, { role: 'student', name, privateInfo });
      await sendEmailVerification(cred.user);
      if (cred.user.emailVerified) {
        await ensureUserProfileDocs(cred.user, 'student', name, privateInfo);
        clearPendingRegistration(cred.user.uid);
      }
      await resolveUserSession(cred.user, true);
    } catch (err) {
      const formatted = formatFirebaseAuthError(err);
      throw Object.assign(new Error(formatted.message), { code: formatted.code });
    }
  };

  const loginWithEmail = async (identifier: string, password: string): Promise<AuthSession> => {
    const cleaned = identifier.trim();
    if (!cleaned || !password) {
      throw new Error('يرجى إدخال اسم المستخدم أو البريد الإلكتروني وكلمة المرور.');
    }
    try {
      const resp = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ identifier: cleaned, password }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        email?: string;
        code?: string;
        message?: string;
      };

      if (resp.ok && data.email) {
        const cred = await signInWithEmailAndPassword(auth, data.email, password);
        return resolveUserSession(cred.user, true);
      }

      throw new Error(data.message || 'اسم المستخدم أو كلمة المرور غير صحيحة.');
    } catch (err) {
      if (err instanceof Error && !('code' in err)) {
        throw err;
      }
      const formatted = formatFirebaseAuthError(err);
      throw Object.assign(new Error(formatted.message), { code: formatted.code });
    }
  };

  const resetPassword = async (email: string): Promise<void> => {
    const cleaned = email.trim();
    if (!cleaned || !cleaned.includes('@')) {
      throw new Error('يرجى إدخال بريد إلكتروني صحيح لاستعادة كلمة المرور.');
    }
    try {
      await sendPasswordResetEmail(auth, cleaned);
    } catch (err) {
      const formatted = formatFirebaseAuthError(err);
      throw Object.assign(new Error(formatted.message), { code: formatted.code });
    }
  };

  const resendVerificationEmail = async () => {
    try {
      if (auth.currentUser && !auth.currentUser.emailVerified) {
        await sendEmailVerification(auth.currentUser);
      }
    } catch (err) {
      const formatted = formatFirebaseAuthError(err);
      throw Object.assign(new Error(formatted.message), { code: formatted.code });
    }
  };

  const refreshAuthUser = async () => {
    if (auth.currentUser) {
      await reload(auth.currentUser);
      await resolveUserSession(auth.currentUser, true);
    }
  };

  const saveStudentProfile = async (payload: {
    name: string;
    phone: string;
    ageGroup: string;
    learningLevel: string;
  }) => {
    if (!firebaseUser) throw new Error('يجب تسجيل الدخول أولاً.');
    await ensureUserProfileDocs(firebaseUser, 'student', payload.name, {
      phone: payload.phone,
      ageGroup: payload.ageGroup,
      learningLevel: payload.learningLevel,
    });
    const path = `users/${firebaseUser.uid}`;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', firebaseUser.uid), {
        name: clampString(payload.name, 2, 100, 'طالب'),
        updatedAt: serverTimestamp(),
      });
      batch.set(
        doc(db, 'users', firebaseUser.uid, 'private', 'info'),
        {
          uid: firebaseUser.uid,
          email: clampString(
            (firebaseUser.email || 'student@example.com').toLowerCase(),
            3,
            150,
            'student@example.com'
          ),
          phone: clampString(payload.phone, 6, 30, '0100000000'),
          ageGroup: clampString(payload.ageGroup, 0, 60),
          learningLevel: clampString(payload.learningLevel, 0, 500),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      await batch.commit();
      await resolveUserSession(firebaseUser);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  };

  const completeMandatoryPasswordChange = async (
    currentPassword: string,
    newPassword: string
  ): Promise<void> => {
    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.email) {
      throw new Error('يجب تسجيل الدخول أولاً.');
    }
    if (!currentPassword) {
      throw new Error('يرجى إدخال كلمة المرور الحالية.');
    }
    if (
      newPassword.length < 10 ||
      !/[A-Za-z]/.test(newPassword) ||
      !/\d/.test(newPassword)
    ) {
      throw new Error('كلمة المرور الجديدة يجب أن لا تقل عن 10 أحرف وتشمل حروفاً وأرقاماً.');
    }
    if (currentPassword === newPassword) {
      throw new Error('كلمة المرور الجديدة يجب أن تختلف عن كلمة المرور المؤقتة الحالية.');
    }

    try {
      const credential = EmailAuthProvider.credential(currentUser.email, currentPassword);
      await reauthenticateWithCredential(currentUser, credential);
      await updatePassword(currentUser, newPassword);
      const idToken = await currentUser.getIdToken(true);

      const res = await fetch('/api/auth/complete-password-change', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({}),
      });
      const data = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) {
        throw new Error(data.message || 'تعذر توثيق تغيير كلمة المرور في الخادم.');
      }

      await currentUser.getIdToken(true);
      await resolveUserSession(currentUser, true);
    } catch (err) {
      if (err instanceof Error && !('code' in err)) {
        throw err;
      }
      const formatted = formatFirebaseAuthError(err);
      throw Object.assign(new Error(formatted.message), { code: formatted.code });
    }
  };

  const hasPermission = useCallback(
    (permission: AdminPermission): boolean => {
      if (!authSession || !authSession.active || authSession.accountStatus !== 'approved') {
        return false;
      }
      if (authSession.role === 'super_admin' || authSession.isSuperAdmin) return true;
      if (authSession.role === 'admin') {
        return (authSession.permissions || []).includes(permission);
      }
      return false;
    },
    [authSession]
  );

  const logout = async () => {
    setAdminAccountModalOpen(false);
    await signOut(auth);
    navigate('home');
  };

  const openAdminAccountModal = () => {
    if (
      firebaseUser &&
      firebaseUser.emailVerified &&
      isStaffRole(authSession?.role) &&
      authSession?.active &&
      authSession?.accountStatus === 'approved' &&
      !authSession?.mustChangePassword
    ) {
      setAdminAccountModalOpen(true);
    }
  };

  const closeAdminAccountModal = () => {
    setAdminAccountModalOpen(false);
    if (typeof window !== 'undefined') {
      const p = window.location.pathname.replace(/\/+$/, '');
      if (p === '/secure-admin') {
        window.history.replaceState(null, '', '/');
      } else if (window.location.hash === '#secure-admin') {
        window.location.hash = '#home';
      }
    }
  };

  const getVerifiedAdminToken = async (): Promise<string> => {
    if (
      !firebaseUser ||
      !firebaseUser.emailVerified ||
      !isStaffRole(authSession?.role) ||
      !authSession?.active ||
      authSession?.accountStatus !== 'approved' ||
      authSession?.mustChangePassword
    ) {
      throw new Error('صلاحية الإدارة الموثقة مطلوبة لتنفيذ هذا الإجراء.');
    }
    return firebaseUser.getIdToken(true);
  };

  const fetchManagedAccounts = async (): Promise<ManagedAccountRecord[]> => {
    const idToken = await getVerifiedAdminToken();
    const res = await fetch('/api/admin/accounts', {
      credentials: 'include',
      headers: { Authorization: `Bearer ${idToken}` },
    });
    const data = (await res.json().catch(() => ({}))) as {
      accounts?: ManagedAccountRecord[];
      message?: string;
    };
    if (!res.ok) {
      throw new Error(data.message || 'تعذر تحميل قائمة الحسابات من الخادم.');
    }
    return data.accounts ?? [];
  };

  const createManagedAccount = async (
    payload: CreateManagedAccountPayload
  ): Promise<CreateManagedAccountResult> => {
    const idToken = await getVerifiedAdminToken();
    const res = await fetch('/api/admin/accounts', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      account?: ManagedAccountRecord;
      passwordSetupLink?: string;
      message?: string;
    };
    if (!res.ok || !data.account) {
      throw new Error(data.message || 'تعذر إنشاء الحساب الرسمي.');
    }
    return {
      account: data.account,
      passwordSetupLink: data.passwordSetupLink,
    };
  };

  const updateManagedAccount = async (
    uid: string,
    payload: UpdateManagedAccountPayload
  ): Promise<ManagedAccountRecord> => {
    const idToken = await getVerifiedAdminToken();
    const res = await fetch(`/api/admin/accounts/${encodeURIComponent(uid)}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      account?: ManagedAccountRecord;
      message?: string;
    };
    if (!res.ok || !data.account) {
      throw new Error(data.message || 'تعذر تحديث الحساب.');
    }
    return data.account;
  };

  const resetManagedAccountPassword = async (
    uid: string,
    newPassword: string,
    confirmPassword: string
  ): Promise<void> => {
    const idToken = await getVerifiedAdminToken();
    const res = await fetch(`/api/admin/accounts/${encodeURIComponent(uid)}/reset-password`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ newPassword, confirmPassword }),
    });
    const data = (await res.json().catch(() => ({}))) as { message?: string };
    if (!res.ok) {
      throw new Error(data.message || 'تعذر إعادة تعيين كلمة المرور.');
    }
  };

  const generateManagedAccountSetupLink = async (uid: string): Promise<string> => {
    const idToken = await getVerifiedAdminToken();
    const res = await fetch(`/api/admin/accounts/${encodeURIComponent(uid)}/setup-link`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });
    const data = (await res.json().catch(() => ({}))) as {
      passwordSetupLink?: string;
      message?: string;
    };
    if (!res.ok || !data.passwordSetupLink) {
      throw new Error(data.message || 'تعذر إنشاء رابط إعداد كلمة المرور.');
    }
    return data.passwordSetupLink;
  };

  const deleteManagedAccount = async (uid: string): Promise<void> => {
    const idToken = await getVerifiedAdminToken();
    const res = await fetch(`/api/admin/accounts/${encodeURIComponent(uid)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });
    const data = (await res.json().catch(() => ({}))) as { message?: string };
    if (!res.ok) {
      throw new Error(data.message || 'تعذر حذف الحساب.');
    }
  };

  const fetchInvitations = async (): Promise<InvitationRecord[]> => {
    const idToken = await getVerifiedAdminToken();
    const res = await fetch('/api/admin/invitations', {
      credentials: 'include',
      headers: { Authorization: `Bearer ${idToken}` },
    });
    const data = (await res.json().catch(() => ({}))) as {
      invitations?: InvitationRecord[];
      message?: string;
    };
    if (!res.ok) {
      throw new Error(data.message || 'تعذر تحميل الدعوات.');
    }
    return data.invitations ?? [];
  };

  const createInvitation = async (
    payload: CreateInvitationPayload
  ): Promise<CreateInvitationResponse> => {
    const idToken = await getVerifiedAdminToken();
    const res = await fetch('/api/admin/invitations', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      invitation?: InvitationRecord;
      activationUrl?: string;
      message?: string;
    };
    if (!res.ok || !data.invitation || !data.activationUrl) {
      throw new Error(data.message || 'تعذر إنشاء الدعوة.');
    }
    return {
      invitation: data.invitation,
      activationUrl: data.activationUrl,
    };
  };

  const revokeInvitation = async (inviteId: string): Promise<void> => {
    const idToken = await getVerifiedAdminToken();
    const res = await fetch(`/api/admin/invitations/${encodeURIComponent(inviteId)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: { Authorization: `Bearer ${idToken}` },
    });
    const data = (await res.json().catch(() => ({}))) as { message?: string };
    if (!res.ok) {
      throw new Error(data.message || 'تعذر إلغاء الدعوة.');
    }
  };

  const verifyInvitationToken = async (token: string): Promise<VerifiedInvitationInfo> => {
    const res = await fetch(`/api/invitations/verify?token=${encodeURIComponent(token.trim())}`);
    const data = (await res.json().catch(() => ({}))) as {
      valid?: boolean;
      email?: string;
      fullName?: string;
      role?: 'teacher' | 'admin';
      permissions?: AdminPermission[];
      expiresAt?: string;
      message?: string;
    };
    if (!res.ok || !data.valid || !data.email || !data.role) {
      throw new Error(data.message || 'رابط الدعوة غير صالح أو منتهي الصلاحية.');
    }
    return {
      valid: true,
      email: data.email,
      fullName: data.fullName || '',
      role: data.role === 'teacher' ? 'teacher' : 'admin',
      permissions: sanitizeClientPermissions(data.permissions),
      expiresAt: data.expiresAt || '',
    };
  };

  const acceptInvitation = async (payload: {
    token: string;
    fullName?: string;
    phone?: string;
  }): Promise<{ role: 'teacher' | 'admin'; permissions: AdminPermission[]; name: string }> => {
    if (!auth.currentUser) {
      throw new Error('يجب تسجيل الدخول أو إنشاء حساب بالبريد المدعو أولاً.');
    }
    const idToken = await auth.currentUser.getIdToken(true);
    const res = await fetch('/api/invitations/accept', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      role?: 'teacher' | 'admin';
      permissions?: AdminPermission[];
      name?: string;
      message?: string;
    };
    if (!res.ok || !data.ok || !data.role) {
      throw new Error(data.message || 'تعذر تفعيل الدعوة.');
    }
    await auth.currentUser.getIdToken(true);
    await resolveUserSession(auth.currentUser, true);
    clearPendingInviteToken();
    return {
      role: data.role === 'teacher' ? 'teacher' : 'admin',
      permissions: sanitizeClientPermissions(data.permissions),
      name: data.name || auth.currentUser.displayName || 'مستخدم',
    };
  };

  const markNotificationRead = async (notificationId: string) => {
    if (!firebaseUser) return;
    try {
      await updateDoc(doc(db, 'notifications', notificationId), { read: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `notifications/${notificationId}`);
    }
  };

  const markAllNotificationsRead = async () => {
    if (!firebaseUser) return;
    const unread = notifications.filter((n) => !n.read);
    if (unread.length === 0) return;
    try {
      const batch = writeBatch(db);
      for (const item of unread.slice(0, 50)) {
        batch.update(doc(db, 'notifications', item.id), { read: true });
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'notifications');
    }
  };

  const submitEnrollment = async (payload: {
    studentName: string;
    studentEmail: string;
    studentPhone: string;
    ageGroup: string;
    courseId: CourseId;
    currentLevel: string;
    preferredSchedule: string;
    notes: string;
  }): Promise<StudentEnrollment> => {
    if (!firebaseUser || !firebaseUser.emailVerified) {
      throw new Error('يرجى تسجيل الدخول بحساب مفعّل لإرسال طلب الالتحاق.');
    }
    if (authSession?.role === 'teacher') {
      throw new Error('هذا الحساب مسجل كمعلم؛ يرجى استخدام حساب طالب للتسجيل في الدورات.');
    }
    if (!isStaffRole(authSession?.role)) {
      await ensureUserProfileDocs(firebaseUser, 'student', payload.studentName, {
        phone: payload.studentPhone,
        ageGroup: payload.ageGroup,
        learningLevel: payload.currentLevel,
      });
    }

    const quota = getCourseQuota(payload.courseId);
    const enrollmentId = `enr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const path = `enrollments/${enrollmentId}`;
    const safeName = clampString(payload.studentName, 2, 100, 'طالب');

    const docPayload = {
      studentId: firebaseUser.uid,
      studentName: safeName,
      studentEmail: clampString(payload.studentEmail || firebaseUser.email || '', 3, 150, 'student@example.com'),
      studentPhone: clampString(payload.studentPhone, 6, 30, '0100000000'),
      ageGroup: clampString(payload.ageGroup, 2, 60, 'ناشئ'),
      courseId: payload.courseId,
      currentLevel: clampString(payload.currentLevel, 2, 500, 'يُحدَّد في الحصة الأولى'),
      preferredSchedule: clampString(payload.preferredSchedule, 2, 120, 'المساء'),
      notes: clampString(payload.notes, 0, 500),
      status: 'pending_review' as const,
      assignedTeacherId: '',
      assignedTeacherName: '',
      totalLessonsAllocated: quota.totalLessons,
      lessonsCompleted: 0,
      remainingLessons: quota.totalLessons,
      paymentStatus: 'unpaid' as const,
      accessActive: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'enrollments', enrollmentId), docPayload);
      batch.set(doc(db, 'notifications', `notif_${enrollmentId}`), {
        recipientRole: 'admin',
        recipientUid: 'admins',
        type: 'enrollment_request',
        title: `طلب التحاق جديد — ${safeName}`,
        message: `قدّم الطالب ${safeName} طلباً للالتحاق بدورة ${payload.courseId} وينتظر المراجعة وتأكيد السداد اليدوي.`,
        relatedCollection: 'enrollments',
        relatedId: enrollmentId,
        actorUid: firebaseUser.uid,
        read: false,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      const today = new Date().toISOString().slice(0, 10);
      return {
        ...docPayload,
        id: enrollmentId,
        createdAt: today,
        updatedAt: today,
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };


  const updateTeacherAvailability = async (
    availabilityWindows: string[],
    weeklyHours: string,
    recitationNote: string
  ) => {
    if (!firebaseUser) throw new Error('يجب تسجيل الدخول.');
    const path = `teacherApplications/${firebaseUser.uid}`;
    try {
      await updateDoc(doc(db, 'teacherApplications', firebaseUser.uid), {
        availabilityWindows: availabilityWindows.slice(0, 6),
        weeklyHours: clampString(weeklyHours, 2, 60, '10 ساعات'),
        recitationNote: clampString(recitationNote, 0, 500),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const writeAuditEntryToBatch = (
    batch: ReturnType<typeof writeBatch>,
    actionType: string,
    targetCollection: string,
    targetId: string,
    summary: string
  ) => {
    if (!firebaseUser) return;
    const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    batch.set(doc(db, 'auditLogs', logId), {
      actorUid: firebaseUser.uid,
      actorEmail: clampString(firebaseUser.email || 'admin@iqrawarattil.academy', 3, 150),
      actionType: clampString(actionType, 2, 80),
      targetCollection: clampString(targetCollection, 2, 60),
      targetId: clampString(targetId, 1, 128),
      summary: clampString(summary, 2, 400),
      createdAt: serverTimestamp(),
    });
  };

  const assignTeacherAndSchedule = async (
    enrollmentId: string,
    teacherId: string,
    dateLabel: string,
    timeLabel: string,
    lessonType: LessonType = 'one_to_one',
    extraStudentIds: string[] = [],
    combinedStudentLabel?: string,
    subscriptionWindow?: {
      startsAtDate?: string;
      expiresAtDate?: string;
    }
  ) => {
    if (!firebaseUser || !isStaffRole(authSession?.role)) {
      throw new Error('عملية مخصصة للإدارة فقط.');
    }
    const enr = enrollments.find((e) => e.id === enrollmentId);
    const teacher = teachers.find((t) => t.id === teacherId);
    if (!enr || !teacher) throw new Error('تعذر العثور على الطالب أو المعلم.');

    const lessonId = `les_${Date.now()}`;
    const agoraChannel = sanitizeId(`iqra_${lessonId}`).slice(0, 64);
    const uniqueStudentIds = Array.from(new Set([enr.studentId, ...extraStudentIds])).slice(0, 12);
    const resolvedType: LessonType = uniqueStudentIds.length > 1 ? 'group' : lessonType;
    const accessId = `${enr.studentId}__${enr.courseId}`;
    const startsTs = dateInputToTimestamp(subscriptionWindow?.startsAtDate, false) || Timestamp.now();
    const expiresTs = dateInputToTimestamp(subscriptionWindow?.expiresAtDate, true);
    const isPaid = enr.paymentStatus === 'paid_manual';

    try {
      const batch = writeBatch(db);
      const enrollUpdate: Record<string, unknown> = {
        status: 'approved_assigned',
        assignedTeacherId: teacher.uid,
        assignedTeacherName: clampString(teacher.fullName, 2, 100),
        firstLessonDate: clampString(dateLabel, 2, 80),
        firstLessonTime: clampString(timeLabel, 2, 80),
        accessActive: isPaid && enr.remainingLessons > 0,
        subscriptionStartAt: startsTs,
        updatedAt: serverTimestamp(),
      };
      if (expiresTs) enrollUpdate.subscriptionExpiresAt = expiresTs;
      batch.update(doc(db, 'enrollments', enrollmentId), enrollUpdate);

      // Approve the student's core account when their enrollment is approved
      const studentUserRef = doc(db, 'users', enr.studentId);
      const studentSnap = await getDoc(studentUserRef);
      if (studentSnap.exists() && studentSnap.data().accountStatus !== 'approved') {
        batch.update(studentUserRef, {
          active: true,
          accountStatus: 'approved',
          updatedAt: serverTimestamp(),
        });
      }

      // Sync authoritative per-course access grant document (exact blueprint schema)
      const accessPayload: Record<string, unknown> = {
        studentId: enr.studentId,
        courseId: enr.courseId,
        enrollmentId: enr.id,
        assignedTeacherId: teacher.uid,
        assignedTeacherName: clampString(teacher.fullName, 2, 100),
        status: isPaid && enr.remainingLessons > 0 ? 'active' : 'suspended',
        paymentStatus: enr.paymentStatus,
        totalLessonsAllocated: enr.totalLessonsAllocated,
        lessonsCompleted: enr.lessonsCompleted,
        remainingLessons: enr.remainingLessons,
        startsAt: startsTs,
        expiresAt: expiresTs,
        updatedByUid: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      };
      batch.set(doc(db, 'courseAccess', accessId), accessPayload);

      batch.set(doc(db, 'notifications', `notif_assign_${enr.id}_${Date.now()}`), {
        recipientRole: 'student',
        recipientUid: enr.studentId,
        type: 'enrollment_approved',
        title: 'تم اعتماد التحاقك وإسناد المعلم',
        message: `تم إسناد طلبك في ${enr.courseId} إلى المعلم ${teacher.fullName}، موعد الحصة الأولى: ${dateLabel} (${timeLabel}).`,
        relatedCollection: 'enrollments',
        relatedId: enr.id,
        actorUid: firebaseUser.uid,
        read: false,
        createdAt: serverTimestamp(),
      });

      batch.set(doc(db, 'lessons', lessonId), {
        enrollmentId,
        studentId: enr.studentId,
        studentIds: uniqueStudentIds,
        studentName: clampString(combinedStudentLabel || enr.studentName, 2, 100),
        teacherId: teacher.uid,
        teacherName: clampString(teacher.fullName, 2, 100),
        courseId: enr.courseId,
        lessonType: resolvedType,
        agoraChannel,
        lessonTitle:
          resolvedType === 'group'
            ? 'حلقة جماعية: التقييم وبداية المسار'
            : 'الحصة الأولى: التقييم التشخيصي وبداية المسار',
        lessonNumber: enr.lessonsCompleted + 1,
        dateLabel: clampString(dateLabel, 2, 80),
        timeLabel: clampString(timeLabel, 2, 80),
        status: 'scheduled',
        attendanceStatus: 'pending',
        durationMinutes: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      writeAuditEntryToBatch(
        batch,
        'ASSIGN_TEACHER_AND_SCHEDULE',
        'enrollments',
        enrollmentId,
        `اعتماد طلب ${enr.studentName} وإسناده إلى ${teacher.fullName} بتاريخ ${dateLabel} (قناة ${agoraChannel})`
      );
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `enrollments/${enrollmentId}`);
    }
  };

  const activateCourseSubscription = async (payload: {
    enrollmentId: string;
    totalLessons?: number;
    startsAtDate?: string;
    expiresAtDate?: string | null;
    amountEgp?: number;
    paymentMethod?: ManualPaymentMethod;
    referenceNote?: string;
  }) => {
    if (!firebaseUser || !isStaffRole(authSession?.role)) {
      throw new Error('عملية مخصصة للإدارة فقط.');
    }
    const enr = enrollments.find((e) => e.id === payload.enrollmentId);
    if (!enr) throw new Error('الالتحاق غير موجود.');

    const accessId = `${enr.studentId}__${enr.courseId}`;
    const totalLessons =
      typeof payload.totalLessons === 'number' && payload.totalLessons > 0
        ? Math.min(200, Math.round(payload.totalLessons))
        : enr.totalLessonsAllocated;
    const remainingLessons = Math.max(1, totalLessons - enr.lessonsCompleted);
    const startsTs = dateInputToTimestamp(payload.startsAtDate, false) || Timestamp.now();
    const expiresTs =
      payload.expiresAtDate === null
        ? null
        : dateInputToTimestamp(payload.expiresAtDate, true);

    try {
      const batch = writeBatch(db);
      const enrollUpdate: Record<string, unknown> = {
        status: enr.assignedTeacherId ? 'approved_assigned' : 'approved_assigned',
        paymentStatus: 'paid_manual',
        accessActive: true,
        totalLessonsAllocated: totalLessons,
        remainingLessons,
        subscriptionStartAt: startsTs,
        subscriptionExpiresAt: expiresTs,
        updatedAt: serverTimestamp(),
      };
      batch.update(doc(db, 'enrollments', enr.id), enrollUpdate);

      // Ensure student account is approved upon subscription activation
      const studentSnap = await getDoc(doc(db, 'users', enr.studentId));
      if (studentSnap.exists() && studentSnap.data().accountStatus !== 'approved') {
        batch.update(doc(db, 'users', enr.studentId), {
          active: true,
          accountStatus: 'approved',
          updatedAt: serverTimestamp(),
        });
      }

      const accessRef = doc(db, 'courseAccess', accessId);
      const accessDoc: Record<string, unknown> = {
        studentId: enr.studentId,
        courseId: enr.courseId,
        enrollmentId: enr.id,
        ...(enr.assignedTeacherId ? { assignedTeacherId: enr.assignedTeacherId } : {}),
        ...(enr.assignedTeacherName ? { assignedTeacherName: clampString(enr.assignedTeacherName, 2, 100) } : {}),
        status: 'active',
        paymentStatus: 'paid_manual',
        totalLessonsAllocated: totalLessons,
        lessonsCompleted: enr.lessonsCompleted,
        remainingLessons,
        startsAt: startsTs,
        expiresAt: expiresTs,
        updatedByUid: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      };
      batch.set(accessRef, accessDoc);

      batch.set(doc(db, 'notifications', `notif_pay_${enr.id}_${Date.now()}`), {
        recipientRole: 'student',
        recipientUid: enr.studentId,
        type: 'payment_verified',
        title: 'تم تأكيد السداد وتفعيل اشتراك الدورة',
        message: `تم تفعيل وصولك الكامل إلى منهج دورة ${enr.courseId} (${remainingLessons} حصص متبقية).`,
        relatedCollection: 'courseAccess',
        relatedId: accessId,
        actorUid: firebaseUser.uid,
        read: false,
        createdAt: serverTimestamp(),
      });

      if (typeof payload.amountEgp === 'number' && payload.amountEgp > 0) {
        const paymentId = `pay_${Date.now()}`;
        batch.set(doc(db, 'payments', paymentId), {
          enrollmentId: enr.id,
          studentId: enr.studentId,
          studentName: clampString(enr.studentName, 2, 100),
          courseId: enr.courseId,
          amountEgp: payload.amountEgp,
          paymentMethod: payload.paymentMethod || 'bank_transfer',
          referenceNote: clampString(payload.referenceNote || '', 0, 200),
          recordedByUid: firebaseUser.uid,
          recordedByEmail: clampString(firebaseUser.email || '', 3, 150),
          createdAt: serverTimestamp(),
        });
      }

      writeAuditEntryToBatch(
        batch,
        'ACTIVATE_COURSE_SUBSCRIPTION',
        'courseAccess',
        accessId,
        `تفعيل اشتراك ${enr.studentName} في دورة ${enr.courseId} (${remainingLessons} حصص متبقية${payload.expiresAtDate ? ` حتى ${payload.expiresAtDate}` : ''})`
      );
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `courseAccess/${accessId}`);
    }
  };

  const suspendCourseSubscription = async (
    enrollmentId: string,
    newStatus: 'suspended' | 'expired' = 'suspended',
    reason = 'تم إيقاف الاشتراك من الإدارة'
  ) => {
    if (!firebaseUser || !isStaffRole(authSession?.role)) {
      throw new Error('عملية مخصصة للإدارة فقط.');
    }
    const enr = enrollments.find((e) => e.id === enrollmentId);
    if (!enr) throw new Error('الالتحاق غير موجود.');
    const accessId = `${enr.studentId}__${enr.courseId}`;

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'enrollments', enr.id), {
        accessActive: false,
        status: newStatus === 'suspended' ? 'suspended' : enr.status,
        notes: clampString(reason, 0, 500),
        updatedAt: serverTimestamp(),
      });
      const accessRef = doc(db, 'courseAccess', accessId);
      const accessSnap = await getDoc(accessRef);
      if (accessSnap.exists()) {
        batch.update(accessRef, {
          status: newStatus,
          updatedByUid: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
      }
      writeAuditEntryToBatch(
        batch,
        newStatus === 'expired' ? 'EXPIRE_COURSE_SUBSCRIPTION' : 'SUSPEND_COURSE_SUBSCRIPTION',
        'courseAccess',
        accessId,
        `إيقاف وصول ${enr.studentName} إلى دورة ${enr.courseId} (${newStatus})`
      );
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `courseAccess/${accessId}`);
    }
  };

  const rejectEnrollment = async (enrollmentId: string, reason = 'تم رفض الطلب لعدم ملاءمة الموعد') => {
    if (!firebaseUser || !isStaffRole(authSession?.role)) throw new Error('عملية مخصصة للإدارة فقط.');
    const enr = enrollments.find((e) => e.id === enrollmentId);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'enrollments', enrollmentId), {
        status: 'rejected',
        accessActive: false,
        notes: clampString(reason, 0, 500),
        updatedAt: serverTimestamp(),
      });
      if (enr) {
        const accessRef = doc(db, 'courseAccess', `${enr.studentId}__${enr.courseId}`);
        const accessSnap = await getDoc(accessRef);
        if (accessSnap.exists()) {
          batch.update(accessRef, {
            status: 'suspended',
            updatedByUid: firebaseUser.uid,
            updatedAt: serverTimestamp(),
          });
        }
      }
      writeAuditEntryToBatch(
        batch,
        'REJECT_ENROLLMENT',
        'enrollments',
        enrollmentId,
        `رفض طلب الالتحاق رقم ${enrollmentId}`
      );
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `enrollments/${enrollmentId}`);
    }
  };

  const scheduleLessonForEnrollment = async (payload: {
    enrollmentId: string;
    lessonTitle: string;
    lessonNumber: number;
    dateLabel: string;
    timeLabel: string;
    lessonType?: LessonType;
    extraStudentIds?: string[];
    combinedStudentLabel?: string;
  }) => {
    if (!firebaseUser) throw new Error('يجب تسجيل الدخول.');
    const enr = enrollments.find((e) => e.id === payload.enrollmentId);
    if (!enr || !enr.assignedTeacherId || !enr.assignedTeacherName) {
      throw new Error('يجب أن يكون للطالب معلم مسند قبل جدولة الحصص.');
    }
    const lessonId = `les_${Date.now()}`;
    const agoraChannel = sanitizeId(`iqra_${lessonId}`).slice(0, 64);
    const uniqueStudentIds = Array.from(
      new Set([enr.studentId, ...(payload.extraStudentIds || [])])
    ).slice(0, 12);
    const resolvedType: LessonType =
      uniqueStudentIds.length > 1 ? 'group' : payload.lessonType || 'one_to_one';

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'lessons', lessonId), {
        enrollmentId: enr.id,
        studentId: enr.studentId,
        studentIds: uniqueStudentIds,
        studentName: clampString(payload.combinedStudentLabel || enr.studentName, 2, 100),
        teacherId: enr.assignedTeacherId,
        teacherName: clampString(enr.assignedTeacherName, 2, 100),
        courseId: enr.courseId,
        lessonType: resolvedType,
        agoraChannel,
        lessonTitle: clampString(payload.lessonTitle, 2, 160),
        lessonNumber: payload.lessonNumber,
        dateLabel: clampString(payload.dateLabel, 2, 80),
        timeLabel: clampString(payload.timeLabel, 2, 80),
        status: 'scheduled',
        attendanceStatus: 'pending',
        durationMinutes: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (isStaffRole(authSession?.role)) {
        writeAuditEntryToBatch(
          batch,
          'SCHEDULE_LESSON',
          'lessons',
          lessonId,
          `جدولة ${payload.lessonTitle} (${resolvedType === 'group' ? 'جماعية' : 'فردية'})`
        );
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `lessons/${lessonId}`);
    }
  };

  const updateTeacherApplicationStatus = async (
    teacherId: string,
    status: TeacherApplicationStatus,
    interviewDate?: string
  ) => {
    if (!firebaseUser || !isStaffRole(authSession?.role)) throw new Error('عملية مخصصة للإدارة فقط.');
    const t = teachers.find((item) => item.id === teacherId);
    try {
      const batch = writeBatch(db);
      const updateObj: Record<string, unknown> = {
        status,
        updatedAt: serverTimestamp(),
      };
      if (interviewDate) updateObj.interviewDate = clampString(interviewDate, 2, 80);
      batch.update(doc(db, 'teacherApplications', teacherId), updateObj);
      if (status === 'approved') {
        batch.update(doc(db, 'users', teacherId), {
          role: 'teacher',
          active: true,
          accountStatus: 'approved',
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'notifications', `notif_tapp_${teacherId}_${Date.now()}`), {
          recipientRole: 'teacher',
          recipientUid: teacherId,
          type: 'teacher_approved',
          title: 'تم اعتماد حسابك كمعلم رسمي',
          message: 'مبارك لك! تم اعتماد طلبك وتفعيل صلاحيات بوابة المعلمين لاستقبال الطلاب المسندين.',
          relatedCollection: 'teacherApplications',
          relatedId: teacherId,
          actorUid: firebaseUser.uid,
          read: false,
          createdAt: serverTimestamp(),
        });
      } else if (status === 'rejected') {
        batch.update(doc(db, 'users', teacherId), {
          active: false,
          accountStatus: 'suspended',
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'notifications', `notif_trej_${teacherId}_${Date.now()}`), {
          recipientRole: 'teacher',
          recipientUid: teacherId,
          type: 'teacher_rejected',
          title: 'تحديث بخصوص طلب الانضمام',
          message: 'نعتذر، لم يتم اعتماد طلب الانضمام حالياً. يمكنك التواصل مع الإدارة لمزيد من التفاصيل.',
          relatedCollection: 'teacherApplications',
          relatedId: teacherId,
          actorUid: firebaseUser.uid,
          read: false,
          createdAt: serverTimestamp(),
        });
      }
      writeAuditEntryToBatch(
        batch,
        'UPDATE_TEACHER_STATUS',
        'teacherApplications',
        teacherId,
        `تحديث حالة المعلم ${t?.fullName ?? teacherId} إلى ${status}`
      );
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `teacherApplications/${teacherId}`);
    }
  };

  const updateUserAccountStatus = async (uid: string, accountStatus: AccountStatus) => {
    if (!firebaseUser || !isStaffRole(authSession?.role)) throw new Error('عملية مخصصة للإدارة فقط.');
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', uid), {
        active: accountStatus !== 'suspended',
        accountStatus,
        updatedAt: serverTimestamp(),
      });
      writeAuditEntryToBatch(
        batch,
        'UPDATE_ACCOUNT_STATUS',
        'users',
        uid,
        `تغيير حالة الحساب ${uid} إلى ${accountStatus}`
      );
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    }
  };

  const recordManualPayment = async (payload: {
    enrollmentId: string;
    amountEgp: number;
    paymentMethod: ManualPaymentMethod;
    referenceNote: string;
    startsAtDate?: string;
    expiresAtDate?: string | null;
    totalLessons?: number;
  }) => {
    if (!firebaseUser || !isStaffRole(authSession?.role)) throw new Error('عملية مخصصة للإدارة فقط.');
    const enr = enrollments.find((e) => e.id === payload.enrollmentId);
    if (!enr) throw new Error('الالتحاق غير موجود.');
    const paymentId = `pay_${Date.now()}`;
    const accessId = `${enr.studentId}__${enr.courseId}`;
    const totalLessons =
      typeof payload.totalLessons === 'number' && payload.totalLessons > 0
        ? Math.min(200, Math.round(payload.totalLessons))
        : enr.totalLessonsAllocated;
    const remainingLessons = Math.max(1, totalLessons - enr.lessonsCompleted);
    const startsTs = dateInputToTimestamp(payload.startsAtDate, false) || Timestamp.now();
    const expiresTs =
      payload.expiresAtDate === null ? null : dateInputToTimestamp(payload.expiresAtDate, true);

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'payments', paymentId), {
        enrollmentId: enr.id,
        studentId: enr.studentId,
        studentName: clampString(enr.studentName, 2, 100),
        courseId: enr.courseId,
        amountEgp: payload.amountEgp,
        paymentMethod: payload.paymentMethod,
        referenceNote: clampString(payload.referenceNote, 0, 200),
        recordedByUid: firebaseUser.uid,
        recordedByEmail: clampString(firebaseUser.email || '', 3, 150),
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'enrollments', enr.id), {
        paymentStatus: 'paid_manual',
        accessActive: true,
        totalLessonsAllocated: totalLessons,
        remainingLessons,
        subscriptionStartAt: startsTs,
        subscriptionExpiresAt: expiresTs,
        updatedAt: serverTimestamp(),
      });

      const studentSnap = await getDoc(doc(db, 'users', enr.studentId));
      if (studentSnap.exists() && studentSnap.data().accountStatus !== 'approved') {
        batch.update(doc(db, 'users', enr.studentId), {
          active: true,
          accountStatus: 'approved',
          updatedAt: serverTimestamp(),
        });
      }

      const accessRef = doc(db, 'courseAccess', accessId);
      const accessPayload: Record<string, unknown> = {
        studentId: enr.studentId,
        courseId: enr.courseId,
        enrollmentId: enr.id,
        ...(enr.assignedTeacherId ? { assignedTeacherId: enr.assignedTeacherId } : {}),
        ...(enr.assignedTeacherName ? { assignedTeacherName: clampString(enr.assignedTeacherName, 2, 100) } : {}),
        status: 'active',
        paymentStatus: 'paid_manual',
        totalLessonsAllocated: totalLessons,
        lessonsCompleted: enr.lessonsCompleted,
        remainingLessons,
        startsAt: startsTs,
        expiresAt: expiresTs,
        updatedByUid: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      };
      batch.set(accessRef, accessPayload);

      batch.set(doc(db, 'notifications', `notif_pay_${enr.id}_${Date.now()}`), {
        recipientRole: 'student',
        recipientUid: enr.studentId,
        type: 'payment_verified',
        title: 'تم تأكيد السداد اليدوي وتفعيل اشتراكك',
        message: `تم تسجيل دفعة بقيمة ${payload.amountEgp} ج.م وتفعيل وصولك لدورة ${enr.courseId} (${remainingLessons} حصص متبقية).`,
        relatedCollection: 'payments',
        relatedId: paymentId,
        actorUid: firebaseUser.uid,
        read: false,
        createdAt: serverTimestamp(),
      });

      writeAuditEntryToBatch(
        batch,
        'RECORD_MANUAL_PAYMENT',
        'payments',
        paymentId,
        `تسجيل سداد يدوي وتفعيل اشتراك بقيمة ${payload.amountEgp} ج.م للطالب ${enr.studentName} (${payload.paymentMethod})`
      );
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `payments/${paymentId}`);
    }
  };

  const syncDefaultCoursesToFirestore = async () => {
    if (!firebaseUser || !isStaffRole(authSession?.role)) throw new Error('عملية مخصصة للإدارة فقط.');
    try {
      const batch = writeBatch(db);
      COURSES.forEach((c) => {
        batch.set(doc(db, 'courses', c.id), {
          id: c.id,
          title: clampString(c.title, 2, 120),
          priceEgp: c.priceEgp,
          billingType: c.billingType,
          totalLessons: c.totalLessons,
          lessonDurationMinutes: c.lessonDurationMinutes,
          active: true,
          updatedAt: serverTimestamp(),
        });
      });
      writeAuditEntryToBatch(
        batch,
        'SYNC_COURSES_CATALOG',
        'courses',
        'all',
        'مزامنة الدورات الثلاث المعتمدة مع قاعدة بيانات Firestore'
      );
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'courses');
    }
  };

  const toggleCourseActive = async (courseId: CourseId, active: boolean) => {
    if (!firebaseUser || !isStaffRole(authSession?.role)) throw new Error('عملية مخصصة للإدارة فقط.');
    const course = coursesCatalog.find((c) => c.id === courseId);
    if (!course) return;
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'courses', courseId), {
        id: course.id,
        title: clampString(course.title, 2, 120),
        priceEgp: course.priceEgp,
        billingType: course.billingType,
        totalLessons: course.totalLessons,
        lessonDurationMinutes: course.lessonDurationMinutes,
        active,
        updatedAt: serverTimestamp(),
      });
      writeAuditEntryToBatch(
        batch,
        'TOGGLE_COURSE_STATUS',
        'courses',
        courseId,
        `${active ? 'تفعيل' : 'إيقاف'} الدورة ${course.title}`
      );
      await batch.commit();
      setCoursesCatalog((prev) =>
        prev.map((c) => (c.id === courseId ? { ...c, active } : c))
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `courses/${courseId}`);
    }
  };

  const completeSessionWithNote = async (
    sessionId: string,
    attendanceStatus: AttendanceStatus,
    tajweedNote: string,
    nextAssignment: string,
    evaluationScore: string
  ) => {
    if (!firebaseUser) throw new Error('يجب تسجيل الدخول.');
    const ses = sessions.find((s) => s.id === sessionId);
    if (!ses) throw new Error('الحصة غير موجودة.');
    const enr = enrollments.find((e) => e.id === ses.enrollmentId);

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'lessons', sessionId), {
        status: 'completed',
        attendanceStatus,
        endedAt: serverTimestamp(),
        tajweedNote: clampString(tajweedNote, 2, 800, 'أداء جيد'),
        nextAssignment: clampString(nextAssignment, 2, 400, 'مراجعة السورة المقررة'),
        evaluationScore: clampString(evaluationScore, 1, 60, 'ممتاز'),
        updatedAt: serverTimestamp(),
      });

      if (attendanceStatus === 'present' && enr && enr.remainingLessons >= 1) {
        batch.update(doc(db, 'enrollments', enr.id), {
          lessonsCompleted: enr.lessonsCompleted + 1,
          remainingLessons: enr.remainingLessons - 1,
          ...(enr.remainingLessons - 1 <= 0 ? { accessActive: false, status: 'completed' } : {}),
          updatedAt: serverTimestamp(),
        });
        const accessRef = doc(db, 'courseAccess', `${enr.studentId}__${enr.courseId}`);
        const accessSnap = await getDoc(accessRef);
        if (accessSnap.exists()) {
          const ad = accessSnap.data();
          const curCompleted = typeof ad.lessonsCompleted === 'number' ? ad.lessonsCompleted : enr.lessonsCompleted;
          const curRemaining = typeof ad.remainingLessons === 'number' ? ad.remainingLessons : enr.remainingLessons;
          if (curRemaining >= 1) {
            batch.update(accessRef, {
              lessonsCompleted: curCompleted + 1,
              remainingLessons: curRemaining - 1,
              ...(curRemaining - 1 <= 0 ? { status: 'expired' } : {}),
              updatedAt: serverTimestamp(),
            });
          }
        }
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `lessons/${sessionId}`);
    }
  };

  const getClassroomToken = async (
    lessonId: string,
    streamKind: 'main' | 'screen' = 'main'
  ): Promise<AgoraTokenResponse> => {
    if (!firebaseUser) throw new Error('يجب تسجيل الدخول أولاً.');
    const idToken = await firebaseUser.getIdToken();
    const resp = await fetch('/api/agora/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ lessonId, streamKind }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      const err = new Error(data.message || 'تعذر الحصول على تصريح دخول غرفة الفيديو.') as Error & {
        code?: string;
        statusCode?: number;
      };
      err.code = data.code;
      err.statusCode = resp.status;
      throw err;
    }
    return data as AgoraTokenResponse;
  };

  const reportAgoraUsageMinutes = async (
    lessonId: string,
    minutesDelta: number,
    sessionEnded = false
  ) => {
    if (!firebaseUser) return;
    try {
      const idToken = await firebaseUser.getIdToken();
      await fetch('/api/agora/usage', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ lessonId, minutesDelta, sessionEnded }),
      });
    } catch {
      // non-fatal telemetry report
    }
  };

  const startLiveLesson = async (lessonId: string) => {
    if (!firebaseUser) throw new Error('يجب تسجيل الدخول.');
    const path = `lessons/${lessonId}`;
    try {
      await updateDoc(doc(db, 'lessons', lessonId), {
        status: 'in_progress',
        startedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const updateParticipantPresence = async (
    lessonId: string,
    presence: {
      state: 'waiting' | 'in_room' | 'left';
      audioEnabled: boolean;
      videoEnabled: boolean;
      screenSharing: boolean;
    }
  ) => {
    if (!firebaseUser || !authSession) return;
    const participantRef = doc(db, 'lessons', lessonId, 'participants', firebaseUser.uid);
    const role: 'student' | 'teacher' | 'admin' | 'super_admin' =
      authSession.role === 'teacher'
        ? 'teacher'
        : authSession.role === 'super_admin'
        ? 'super_admin'
        : authSession.role === 'admin'
        ? 'admin'
        : 'student';

    try {
      const snap = await getDoc(participantRef);
      const batch = writeBatch(db);
      if (!snap.exists()) {
        batch.set(participantRef, {
          uid: firebaseUser.uid,
          displayName: clampString(authSession.name, 2, 100, 'مشارك'),
          role,
          state: presence.state,
          audioEnabled: presence.audioEnabled,
          videoEnabled: presence.videoEnabled,
          screenSharing: presence.screenSharing,
          joinedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.update(participantRef, {
          displayName: clampString(authSession.name, 2, 100, 'مشارك'),
          state: presence.state,
          audioEnabled: presence.audioEnabled,
          videoEnabled: presence.videoEnabled,
          screenSharing: presence.screenSharing,
          updatedAt: serverTimestamp(),
        });
      }

      if (role === 'student') {
        const attRef = doc(db, 'lessons', lessonId, 'attendance', firebaseUser.uid);
        const attSnap = await getDoc(attRef);
        const mappedStatus = presence.state === 'waiting' ? 'waiting' : 'joined';
        if (!attSnap.exists()) {
          batch.set(attRef, {
            lessonId,
            studentId: firebaseUser.uid,
            studentName: clampString(authSession.name, 2, 100, 'طالب'),
            status: mappedStatus,
            durationMinutes: 0,
            recordedByUid: firebaseUser.uid,
            joinedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          const prevStatus = attSnap.data().status;
          if (prevStatus === 'waiting' || prevStatus === 'joined') {
            batch.update(attRef, {
              status: mappedStatus,
              recordedByUid: firebaseUser.uid,
              ...(presence.state === 'left' ? { leftAt: serverTimestamp() } : {}),
              updatedAt: serverTimestamp(),
            });
          }
        }
      }
      await batch.commit();
    } catch {
      // avoid crashing media loop if presence sync hits transient permission/unmount race
    }
  };

  const admitWaitingStudent = async (lessonId: string, studentUid: string) => {
    if (!firebaseUser) throw new Error('يجب تسجيل الدخول.');
    try {
      await updateDoc(doc(db, 'lessons', lessonId, 'participants', studentUid), {
        state: 'in_room',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `lessons/${lessonId}/participants/${studentUid}`);
    }
  };

  const markStudentAttendance = async (
    lessonId: string,
    payload: {
      studentId: string;
      studentName: string;
      enrollmentId?: string;
      status: 'present' | 'absent';
      durationMinutes: number;
      teacherNote?: string;
    }
  ) => {
    if (!firebaseUser) throw new Error('يجب تسجيل الدخول.');
    const attRef = doc(db, 'lessons', lessonId, 'attendance', payload.studentId);
    try {
      const snap = await getDoc(attRef);
      const safeMin = Math.max(0, Math.min(300, Math.round(payload.durationMinutes)));
      if (!snap.exists()) {
        await setDoc(attRef, {
          lessonId,
          studentId: payload.studentId,
          studentName: clampString(payload.studentName, 2, 100, 'طالب'),
          ...(payload.enrollmentId ? { enrollmentId: payload.enrollmentId } : {}),
          status: payload.status,
          durationMinutes: safeMin,
          teacherNote: clampString(payload.teacherNote || '', 0, 500),
          recordedByUid: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(attRef, {
          status: payload.status,
          durationMinutes: safeMin,
          teacherNote: clampString(payload.teacherNote || '', 0, 500),
          recordedByUid: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `lessons/${lessonId}/attendance/${payload.studentId}`);
    }
  };

  const endLiveLesson = async (payload: {
    lessonId: string;
    durationMinutes: number;
    attendanceEntries: Array<{
      studentId: string;
      studentName: string;
      enrollmentId?: string;
      status: 'present' | 'absent';
      teacherNote?: string;
    }>;
    tajweedNote: string;
    nextAssignment: string;
    evaluationScore: string;
  }) => {
    if (!firebaseUser) throw new Error('يجب تسجيل الدخول.');
    const ses = sessions.find((s) => s.id === payload.lessonId);
    if (!ses) throw new Error('الحصة غير موجودة.');
    const enr = enrollments.find((e) => e.id === ses.enrollmentId);
    const safeDuration = Math.max(1, Math.min(300, Math.round(payload.durationMinutes)));
    const anyPresent = payload.attendanceEntries.some((entry) => entry.status === 'present');
    const overallAttendance: AttendanceStatus = anyPresent ? 'present' : 'absent';

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'lessons', payload.lessonId), {
        status: 'completed',
        attendanceStatus: overallAttendance,
        endedAt: serverTimestamp(),
        durationMinutes: safeDuration,
        tajweedNote: clampString(payload.tajweedNote, 2, 800, 'أداء جيد'),
        nextAssignment: clampString(payload.nextAssignment, 2, 400, 'مراجعة السورة المقررة'),
        evaluationScore: clampString(payload.evaluationScore, 1, 60, 'ممتاز'),
        updatedAt: serverTimestamp(),
      });

      for (const entry of payload.attendanceEntries) {
        const attRef = doc(db, 'lessons', payload.lessonId, 'attendance', entry.studentId);
        const existingSnap = await getDoc(attRef);
        if (!existingSnap.exists()) {
          batch.set(attRef, {
            lessonId: payload.lessonId,
            studentId: entry.studentId,
            studentName: clampString(entry.studentName, 2, 100, 'طالب'),
            ...(entry.enrollmentId ? { enrollmentId: entry.enrollmentId } : {}),
            status: entry.status,
            durationMinutes: safeDuration,
            teacherNote: clampString(entry.teacherNote || '', 0, 500),
            recordedByUid: firebaseUser.uid,
            leftAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.update(attRef, {
            status: entry.status,
            durationMinutes: safeDuration,
            teacherNote: clampString(entry.teacherNote || '', 0, 500),
            recordedByUid: firebaseUser.uid,
            leftAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      if (overallAttendance === 'present' && enr && enr.remainingLessons >= 1) {
        batch.update(doc(db, 'enrollments', enr.id), {
          lessonsCompleted: enr.lessonsCompleted + 1,
          remainingLessons: enr.remainingLessons - 1,
          ...(enr.remainingLessons - 1 <= 0 ? { accessActive: false, status: 'completed' } : {}),
          updatedAt: serverTimestamp(),
        });
        const accessRef = doc(db, 'courseAccess', `${enr.studentId}__${enr.courseId}`);
        const accessSnap = await getDoc(accessRef);
        if (accessSnap.exists()) {
          const ad = accessSnap.data();
          const curCompleted = typeof ad.lessonsCompleted === 'number' ? ad.lessonsCompleted : enr.lessonsCompleted;
          const curRemaining = typeof ad.remainingLessons === 'number' ? ad.remainingLessons : enr.remainingLessons;
          if (curRemaining >= 1) {
            batch.update(accessRef, {
              lessonsCompleted: curCompleted + 1,
              remainingLessons: curRemaining - 1,
              ...(curRemaining - 1 <= 0 ? { status: 'expired' } : {}),
              updatedAt: serverTimestamp(),
            });
          }
        }
      }

      // Record monthly Agora participant-minutes (teacher + attending students)
      const participantFactor = Math.max(
        1,
        1 + payload.attendanceEntries.filter((e) => e.status === 'present').length
      );
      const addedMinutes = Math.min(300, Math.max(1, safeDuration * participantFactor));
      const monthKey = new Date().toISOString().slice(0, 7);
      const usageRef = doc(db, 'agoraUsage', monthKey);
      const usageSnap = await getDoc(usageRef);
      if (!usageSnap.exists()) {
        batch.set(usageRef, {
          monthKey,
          usedMinutes: Math.min(240, addedMinutes),
          monthlyLimitMinutes: 9500,
          totalSessionsCount: 1,
          alertThresholdPercent: 80,
          hardStopEnabled: true,
          updatedAt: serverTimestamp(),
        });
      } else {
        const u = usageSnap.data();
        batch.update(usageRef, {
          usedMinutes: (u.usedMinutes ?? 0) + addedMinutes,
          totalSessionsCount: (u.totalSessionsCount ?? 0) + 1,
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      await reportAgoraUsageMinutes(payload.lessonId, addedMinutes, true);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `lessons/${payload.lessonId}`);
    }
  };

  const updateAgoraQuotaConfig = async (payload: {
    monthlyLimitMinutes: number;
    alertThresholdPercent: number;
    hardStopEnabled: boolean;
  }) => {
    if (!firebaseUser || !isStaffRole(authSession?.role)) {
      throw new Error('عملية مخصصة للإدارة فقط.');
    }
    const monthKey = new Date().toISOString().slice(0, 7);
    const safeLimit = Math.max(100, Math.min(10000, Math.round(payload.monthlyLimitMinutes)));
    const safeThreshold = Math.max(50, Math.min(99, Math.round(payload.alertThresholdPercent)));
    try {
      const usageRef = doc(db, 'agoraUsage', monthKey);
      const snap = await getDoc(usageRef);
      const batch = writeBatch(db);
      if (!snap.exists()) {
        batch.set(usageRef, {
          monthKey,
          usedMinutes: 0,
          monthlyLimitMinutes: safeLimit,
          totalSessionsCount: 0,
          alertThresholdPercent: safeThreshold,
          hardStopEnabled: payload.hardStopEnabled,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.update(usageRef, {
          monthlyLimitMinutes: safeLimit,
          alertThresholdPercent: safeThreshold,
          hardStopEnabled: payload.hardStopEnabled,
          updatedAt: serverTimestamp(),
        });
      }
      writeAuditEntryToBatch(
        batch,
        'UPDATE_AGORA_QUOTA',
        'agoraUsage',
        monthKey,
        `تعديل حد دقائق البث المجانية إلى ${safeLimit} دقيقة/شهر (إيقاف تلقائي: ${payload.hardStopEnabled ? 'مفعّل' : 'معطّل'})`
      );
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `agoraUsage/${monthKey}`);
    }
  };

  const submitInquiry = async (payload: {
    name: string;
    contactInfo: string;
    topic: string;
    message: string;
  }) => {
    if (!firebaseUser || !firebaseUser.emailVerified) {
      throw new Error('يرجى تسجيل الدخول بحساب مفعّل لإرسال رسالة لإدارة الأكاديمية.');
    }
    const inquiryId = `inq_${Date.now()}`;
    try {
      await setDoc(doc(db, 'inquiries', inquiryId), {
        senderUid: firebaseUser.uid,
        name: clampString(payload.name, 2, 100, 'زائر'),
        contactInfo: clampString(payload.contactInfo, 3, 150),
        topic: clampString(payload.topic, 2, 100),
        message: clampString(payload.message, 5, 1000),
        replied: false,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `inquiries/${inquiryId}`);
    }
  };

  const markInquiryReplied = async (inquiryId: string) => {
    if (!firebaseUser || !isStaffRole(authSession?.role)) throw new Error('عملية مخصصة للإدارة فقط.');
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'inquiries', inquiryId), { replied: true });
      writeAuditEntryToBatch(
        batch,
        'MARK_INQUIRY_REPLIED',
        'inquiries',
        inquiryId,
        `تم الرد على الرسالة ${inquiryId}`
      );
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `inquiries/${inquiryId}`);
    }
  };

  const updateSurahProgress = async (surahNumber: number, update: Partial<SurahProgress>) => {
    const current: SurahProgress = surahProgress[surahNumber] ?? {
      status: 'not_started' as MemorizationStatus,
      repetitions: 0,
      memorizedAyahs: [],
      revisionAyahs: [],
    };
    const merged: SurahProgress = {
      ...current,
      ...update,
      lastPracticed: new Date().toISOString().slice(0, 10),
    };
    setSurahProgress((prev) => ({ ...prev, [surahNumber]: merged }));

    if (firebaseUser && firebaseUser.emailVerified) {
      try {
        if (!isStaffRole(authSession?.role)) {
          await ensureUserProfileDocs(
            firebaseUser,
            authSession?.role === 'teacher' ? 'teacher' : 'student',
            authSession?.name || firebaseUser.displayName || 'مستخدم'
          );
        }
        await setDoc(doc(db, 'users', firebaseUser.uid, 'quranProgress', String(surahNumber)), {
          uid: firebaseUser.uid,
          surahNumber,
          status: merged.status,
          repetitions: Math.min(10000, Math.max(0, merged.repetitions)),
          memorizedAyahs: (merged.memorizedAyahs ?? []).slice(0, 286),
          revisionAyahs: (merged.revisionAyahs ?? []).slice(0, 286),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.WRITE,
          `users/${firebaseUser.uid}/quranProgress/${surahNumber}`
        );
      }
    } else {
      try {
        localStorage.setItem(
          LOCAL_QURAN_KEY,
          JSON.stringify({ ...surahProgress, [surahNumber]: merged })
        );
      } catch {
        // ignore
      }
    }
  };

  const persistQuranState = async (next: QuranUserState) => {
    setQuranState(next);
    if (firebaseUser && firebaseUser.emailVerified) {
      try {
        if (!isStaffRole(authSession?.role)) {
          await ensureUserProfileDocs(
            firebaseUser,
            authSession?.role === 'teacher' ? 'teacher' : 'student',
            authSession?.name || firebaseUser.displayName || 'مستخدم'
          );
        }
        await setDoc(doc(db, 'users', firebaseUser.uid, 'quranState', 'profile'), {
          uid: firebaseUser.uid,
          lastSurah: Math.max(1, Math.min(114, Math.round(next.lastSurah))),
          lastAyah: Math.max(1, Math.min(286, Math.round(next.lastAyah))),
          lastPage: Math.max(1, Math.min(604, Math.round(next.lastPage))),
          lastJuz: Math.max(1, Math.min(30, Math.round(next.lastJuz))),
          reciterId: clampString(next.reciterId, 2, 64, 'ar.alafasy'),
          repeatCount: Math.max(1, Math.min(100, Math.round(next.repeatCount))),
          pauseSeconds: Math.max(0, Math.min(30, Math.round(next.pauseSeconds))),
          loopMode: next.loopMode,
          rangeStart: Math.max(1, Math.min(286, Math.round(next.rangeStart))),
          rangeEnd: Math.max(1, Math.min(286, Math.round(next.rangeEnd))),
          targetVersesPerDay: Math.max(1, Math.min(500, Math.round(next.targetVersesPerDay))),
          completedToday: Math.max(0, Math.min(1000, Math.round(next.completedToday))),
          lastGoalDate: next.lastGoalDate,
          streakDays: Math.max(0, Math.min(10000, Math.round(next.streakDays))),
          activeDates: next.activeDates.slice(-60),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.WRITE,
          `users/${firebaseUser.uid}/quranState/profile`
        );
      }
    } else {
      try {
        localStorage.setItem(LOCAL_QURAN_STATE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
    }
  };

  const updateQuranState = async (patch: Partial<QuranUserState>) => {
    const today = getTodayDateString();
    const baseCompleted = quranState.lastGoalDate === today ? quranState.completedToday : 0;
    const nextActiveDates = quranState.activeDates.includes(today)
      ? quranState.activeDates
      : [...quranState.activeDates.slice(-59), today];
    const next: QuranUserState = {
      ...quranState,
      ...patch,
      lastGoalDate: patch.lastGoalDate ?? today,
      completedToday: patch.completedToday ?? baseCompleted,
      activeDates: patch.activeDates ?? nextActiveDates,
      updatedAt: today,
    };
    await persistQuranState(next);
  };

  const incrementDailyMemorizedCount = async (versesDelta = 1) => {
    const today = getTodayDateString();
    const sameDay = quranState.lastGoalDate === today;
    const prevCount = sameDay ? quranState.completedToday : 0;
    const nextCount = Math.max(0, prevCount + versesDelta);
    const activeDates = quranState.activeDates.includes(today)
      ? quranState.activeDates
      : [...quranState.activeDates.slice(-59), today];

    // Calculate streak accurately if continuing consecutive days
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    let nextStreak = quranState.streakDays;
    if (!sameDay) {
      nextStreak = quranState.activeDates.includes(yesterday) ? quranState.streakDays + 1 : 1;
    } else if (nextStreak === 0 && nextCount > 0) {
      nextStreak = 1;
    }

    await persistQuranState({
      ...quranState,
      completedToday: nextCount,
      lastGoalDate: today,
      streakDays: nextStreak,
      activeDates,
      updatedAt: today,
    });
  };

  const toggleAyahMemorized = async (
    surahNumber: number,
    ayahNumberInSurah: number,
    totalAyahsInSurah: number
  ) => {
    const current = surahProgress[surahNumber] ?? {
      status: 'not_started' as MemorizationStatus,
      repetitions: 0,
      memorizedAyahs: [],
      revisionAyahs: [],
    };
    const prevList = current.memorizedAyahs ?? [];
    const exists = prevList.includes(ayahNumberInSurah);
    const nextList = exists
      ? prevList.filter((a) => a !== ayahNumberInSurah)
      : [...prevList, ayahNumberInSurah].sort((a, b) => a - b);

    const nextStatus: MemorizationStatus =
      nextList.length >= totalAyahsInSurah
        ? 'memorized'
        : nextList.length > 0
        ? 'in_progress'
        : current.repetitions > 0
        ? 'in_progress'
        : 'not_started';

    await updateSurahProgress(surahNumber, {
      memorizedAyahs: nextList,
      status: nextStatus,
    });
    if (!exists) {
      await incrementDailyMemorizedCount(1);
    }
  };

  const toggleAyahRevision = async (surahNumber: number, ayahNumberInSurah: number) => {
    const current = surahProgress[surahNumber] ?? {
      status: 'not_started' as MemorizationStatus,
      repetitions: 0,
      memorizedAyahs: [],
      revisionAyahs: [],
    };
    const prevList = current.revisionAyahs ?? [];
    const exists = prevList.includes(ayahNumberInSurah);
    const nextList = exists
      ? prevList.filter((a) => a !== ayahNumberInSurah)
      : [...prevList, ayahNumberInSurah].sort((a, b) => a - b);

    await updateSurahProgress(surahNumber, {
      revisionAyahs: nextList,
    });
  };

  const addQuranBookmark = async (payload: {
    surahNumber: number;
    ayahNumberInSurah: number;
    page: number;
    juz: number;
    label: string;
  }) => {
    const bookmarkId = `bm_${payload.surahNumber}_${payload.ayahNumberInSurah}_${Date.now()}`;
    const today = getTodayDateString();
    const safeLabel = clampString(payload.label, 1, 120, `سورة ${payload.surahNumber} · آية ${payload.ayahNumberInSurah}`);

    if (firebaseUser && firebaseUser.emailVerified) {
      try {
        if (!isStaffRole(authSession?.role)) {
          await ensureUserProfileDocs(
            firebaseUser,
            authSession?.role === 'teacher' ? 'teacher' : 'student',
            authSession?.name || firebaseUser.displayName || 'مستخدم'
          );
        }
        await setDoc(doc(db, 'users', firebaseUser.uid, 'quranBookmarks', bookmarkId), {
          uid: firebaseUser.uid,
          surahNumber: payload.surahNumber,
          ayahNumberInSurah: payload.ayahNumberInSurah,
          page: payload.page,
          juz: payload.juz,
          label: safeLabel,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `users/${firebaseUser.uid}/quranBookmarks/${bookmarkId}`
        );
      }
    } else {
      const next: QuranBookmark[] = [
        {
          id: bookmarkId,
          surahNumber: payload.surahNumber,
          ayahNumberInSurah: payload.ayahNumberInSurah,
          page: payload.page,
          juz: payload.juz,
          label: safeLabel,
          createdAt: today,
        },
        ...quranBookmarks,
      ];
      setQuranBookmarks(next);
      try {
        localStorage.setItem(LOCAL_QURAN_BOOKMARKS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
    }
  };

  const removeQuranBookmark = async (bookmarkId: string) => {
    if (firebaseUser && firebaseUser.emailVerified) {
      try {
        await deleteDoc(doc(db, 'users', firebaseUser.uid, 'quranBookmarks', bookmarkId));
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.DELETE,
          `users/${firebaseUser.uid}/quranBookmarks/${bookmarkId}`
        );
      }
    } else {
      const next = quranBookmarks.filter((b) => b.id !== bookmarkId);
      setQuranBookmarks(next);
      try {
        localStorage.setItem(LOCAL_QURAN_BOOKMARKS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
    }
  };

  const logQuranRevision = async (payload: {
    surahNumber: number;
    fromAyah: number;
    toAyah: number;
    quality: QuranRevisionQuality;
    notes?: string;
  }) => {
    const revisionId = `rev_${Date.now()}`;
    const today = getTodayDateString();
    const fromAyah = Math.max(1, Math.min(286, payload.fromAyah));
    const toAyah = Math.max(fromAyah, Math.min(286, payload.toAyah));

    if (firebaseUser && firebaseUser.emailVerified) {
      try {
        if (!isStaffRole(authSession?.role)) {
          await ensureUserProfileDocs(
            firebaseUser,
            authSession?.role === 'teacher' ? 'teacher' : 'student',
            authSession?.name || firebaseUser.displayName || 'مستخدم'
          );
        }
        await setDoc(doc(db, 'users', firebaseUser.uid, 'quranRevisions', revisionId), {
          uid: firebaseUser.uid,
          surahNumber: payload.surahNumber,
          fromAyah,
          toAyah,
          quality: payload.quality,
          notes: clampString(payload.notes || '', 0, 300),
          reviewedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `users/${firebaseUser.uid}/quranRevisions/${revisionId}`
        );
      }
    } else {
      const entry: QuranRevisionEntry = {
        id: revisionId,
        surahNumber: payload.surahNumber,
        fromAyah,
        toAyah,
        quality: payload.quality,
        notes: payload.notes,
        reviewedAt: today,
      };
      const next = [entry, ...quranRevisions];
      setQuranRevisions(next);
      try {
        localStorage.setItem(LOCAL_QURAN_REVISIONS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
    }
    await incrementDailyMemorizedCount(Math.max(1, toAyah - fromAyah + 1));
  };

  const saveCourseMaterial = async (payload: {
    id?: string;
    courseId: CourseId;
    title: string;
    moduleNumber: string;
    kind: CourseMaterialKind;
    content: string;
    resourceUrl?: string;
    sortOrder?: number;
  }) => {
    if (!firebaseUser || (!isStaffRole(authSession?.role) && authSession?.role !== 'teacher')) {
      throw new Error('إدارة المواد التعليمية متاحة للإدارة أو المعلم المعتمد فقط.');
    }
    const materialId = payload.id ? sanitizeId(payload.id) : `mat_${Date.now()}`;
    const matRef = doc(db, 'courses', payload.courseId, 'materials', materialId);
    const parsedModule = Number.parseInt(payload.moduleNumber, 10);
    const lessonOrder =
      typeof payload.sortOrder === 'number' && payload.sortOrder >= 1
        ? Math.min(200, Math.round(payload.sortOrder))
        : Number.isFinite(parsedModule) && parsedModule >= 1
        ? Math.min(200, parsedModule)
        : 1;
    try {
      const docData: Record<string, unknown> = {
        courseId: payload.courseId,
        lessonOrder,
        title: clampString(payload.title, 2, 160),
        materialType: payload.kind,
        summary: clampString(payload.content, 2, 4000),
        ...(payload.resourceUrl && payload.resourceUrl.trim()
          ? { resourceUrl: clampString(payload.resourceUrl.trim(), 1, 400) }
          : {}),
        published: true,
        updatedByUid: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      };
      await setDoc(matRef, docData);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `courses/${payload.courseId}/materials/${materialId}`);
    }
  };

  const deleteCourseMaterial = async (courseId: CourseId, materialId: string) => {
    if (!firebaseUser || !isStaffRole(authSession?.role)) {
      throw new Error('حذف المواد التعليمية مخصص للإدارة فقط.');
    }
    try {
      await deleteDoc(doc(db, 'courses', courseId, 'materials', materialId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `courses/${courseId}/materials/${materialId}`);
    }
  };

  const seedDefaultCourseMaterials = async (targetCourseId?: CourseId): Promise<number> => {
    if (!firebaseUser || !isStaffRole(authSession?.role)) {
      throw new Error('نشر المواد المبدئية للدورات مخصص للإدارة فقط.');
    }
    const courseList: CourseId[] = targetCourseId
      ? [targetCourseId]
      : ['noor-albayan', 'tuhfat-alatfal', 'tajweed-correction'];
    let count = 0;
    try {
      const batch = writeBatch(db);
      for (const cid of courseList) {
        const items = DEFAULT_COURSE_MATERIALS[cid] || [];
        for (const item of items) {
          batch.set(doc(db, 'courses', cid, 'materials', item.id), {
            courseId: cid,
            lessonOrder: Math.max(1, Math.min(200, Math.round(item.sortOrder || 1))),
            title: clampString(item.title, 2, 160),
            materialType: item.kind,
            summary: clampString(item.content, 2, 4000),
            published: true,
            updatedByUid: firebaseUser.uid,
            updatedAt: serverTimestamp(),
          });
          count += 1;
        }
      }
      writeAuditEntryToBatch(
        batch,
        'PUBLISH_COURSE_MATERIALS',
        'courses',
        targetCourseId || 'all',
        `نشر ${count} من المواد المحمية في منهج الدورات`
      );
      await batch.commit();
      return count;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `courses/${targetCourseId || 'all'}/materials`);
    }
  };

  const cleanupLegacyDemoRecords = async (): Promise<{ deletedCount: number }> => {
    if (!firebaseUser || !isStaffRole(authSession?.role)) {
      throw new Error('تنظيف السجلات التجريبية القديمة مخصص للإدارة فقط.');
    }
    const collectionsToScan = ['lessons', 'enrollments', 'teacherApplications', 'users'] as const;
    let deletedCount = 0;
    const batch = writeBatch(db);

    for (const colName of collectionsToScan) {
      const snap = await getDocs(
        query(collection(db, colName), where('isDemo', '==', true), limit(100))
      );
      snap.forEach((docSnap) => {
        batch.delete(doc(db, colName, docSnap.id));
        deletedCount += 1;
      });
    }

    if (deletedCount > 0) {
      writeAuditEntryToBatch(
        batch,
        'CLEANUP_LEGACY_DEMO_DATA',
        'system',
        'isDemo',
        `حذف ${deletedCount} سجل تجريبي قديم (isDemo == true) دون المساس بالبيانات الفعلية`
      );
      await batch.commit();
    }
    return { deletedCount };
  };

  return (
    <AcademyContext.Provider
      value={{
        route,
        selectedCourseId,
        pendingInviteToken,
        clearPendingInviteToken,
        navigate,
        focusHomepageLogin,
        authReady,
        firebaseUser,
        auth: authSession,
        userProfile,
        userPrivateInfo,
        myTeacherApp,
        signInWithGoogle,
        registerWithEmail,
        loginWithEmail,
        resetPassword,
        resendVerificationEmail,
        refreshAuthUser,
        saveStudentProfile,
        completeMandatoryPasswordChange,
        hasPermission,
        logout,
        adminAccountModalOpen,
        openAdminAccountModal,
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
        verifyInvitationToken,
        acceptInvitation,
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
        surahProgress,
        submitEnrollment,
        updateTeacherAvailability,
        assignTeacherAndSchedule,
        activateCourseSubscription,
        suspendCourseSubscription,
        rejectEnrollment,
        scheduleLessonForEnrollment,
        updateTeacherApplicationStatus,
        updateUserAccountStatus,
        recordManualPayment,
        syncDefaultCoursesToFirestore,
        toggleCourseActive,
        saveCourseMaterial,
        deleteCourseMaterial,
        seedDefaultCourseMaterials,
        cleanupLegacyDemoRecords,
        completeSessionWithNote,
        agoraUsage,
        activeClassroomLesson,
        openClassroom,
        closeClassroom,
        getClassroomToken,
        reportAgoraUsageMinutes,
        startLiveLesson,
        endLiveLesson,
        updateParticipantPresence,
        admitWaitingStudent,
        markStudentAttendance,
        updateAgoraQuotaConfig,
        submitInquiry,
        markInquiryReplied,
        updateSurahProgress,
        quranState,
        quranBookmarks,
        quranRevisions,
        updateQuranState,
        toggleAyahMemorized,
        toggleAyahRevision,
        addQuranBookmark,
        removeQuranBookmark,
        logQuranRevision,
        incrementDailyMemorizedCount,
        enrollmentDrawerCourseId,
        openEnrollmentDrawer,
        closeEnrollmentDrawer,
      }}
    >
      {children}
    </AcademyContext.Provider>
  );
};

export function useAcademy() {
  const ctx = useContext(AcademyContext);
  if (!ctx) {
    throw new Error('useAcademy must be used within AcademyProvider');
  }
  return ctx;
}
