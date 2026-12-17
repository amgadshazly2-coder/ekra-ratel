import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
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
import { COURSES } from '../data/academyData';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
} from '../lib/firebase';
import { clampString, getCourseQuota, sanitizeId } from '../lib/validation';
import {
  AccountStatus,
  AgoraMonthlyUsage,
  AgoraTokenResponse,
  AttendanceStatus,
  AuditLogEntry,
  AuthSession,
  ContactInquiry,
  Course,
  CourseId,
  LessonSession,
  LessonType,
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
  UserPrivateInfoRecord,
  UserProfileRecord,
} from '../types/academy';

interface AcademyContextValue {
  route: PageRoute;
  selectedCourseId: CourseId;
  navigate: (route: PageRoute, courseId?: CourseId) => void;
  authReady: boolean;
  firebaseUser: User | null;
  auth: AuthSession | null;
  userProfile: UserProfileRecord | null;
  userPrivateInfo: UserPrivateInfoRecord | null;
  myTeacherApp: TeacherApplication | null;
  signInWithGoogle: (intendedRole?: 'student' | 'teacher') => Promise<AuthSession>;
  registerWithEmail: (
    name: string,
    email: string,
    password: string,
    role: 'student' | 'teacher',
    privateInfo: { phone: string; ageGroup?: string; learningLevel?: string }
  ) => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<AuthSession>;
  resendVerificationEmail: () => Promise<void>;
  refreshAuthUser: () => Promise<void>;
  saveStudentProfile: (payload: {
    displayName: string;
    phone: string;
    ageGroup: string;
    learningLevel: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  coursesCatalog: Course[];
  enrollments: StudentEnrollment[];
  teachers: TeacherApplication[];
  allUsers: UserProfileRecord[];
  sessions: LessonSession[];
  payments: ManualPayment[];
  auditLogs: AuditLogEntry[];
  inquiries: ContactInquiry[];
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
  submitTeacherApplication: (payload: {
    fullName: string;
    email: string;
    phone: string;
    qualifications: string;
    experienceSummary: string;
    specialties: CourseId[];
    weeklyHours: string;
    recitationNote: string;
    availabilityWindows: string[];
  }) => Promise<TeacherApplication>;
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
    combinedStudentLabel?: string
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
  }) => Promise<void>;
  syncDefaultCoursesToFirestore: () => Promise<void>;
  toggleCourseActive: (courseId: CourseId, active: boolean) => Promise<void>;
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
  seedDemoRecordsAsAdmin: (demoStudentUid: string, demoTeacherUid: string) => Promise<void>;
  enrollmentDrawerCourseId: CourseId | null;
  openEnrollmentDrawer: (courseId: CourseId) => void;
  closeEnrollmentDrawer: () => void;
}

const LOCAL_QURAN_KEY = 'iqra_wa_rattil_quran_local_v1';
const LOCAL_QURAN_STATE_KEY = 'iqra_wa_rattil_quran_state_v2';
const LOCAL_QURAN_BOOKMARKS_KEY = 'iqra_wa_rattil_quran_bookmarks_v2';
const LOCAL_QURAN_REVISIONS_KEY = 'iqra_wa_rattil_quran_revisions_v2';

export const DEMO_STUDENT_EMAIL = 'student@iqraarattil.com';
export const DEMO_TEACHER_EMAIL = 'teacher@iqraarattil.com';

export function isDemoEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return normalized === DEMO_STUDENT_EMAIL || normalized === DEMO_TEACHER_EMAIL;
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
  'student-auth',
  'teacher-auth',
  'student-dashboard',
  'teacher-dashboard',
  'admin-dashboard',
  'quran',
  'contact',
];

function parseHash(): { route: PageRoute; courseId: CourseId } {
  if (typeof window === 'undefined') {
    return { route: 'home', courseId: 'noor-albayan' };
  }
  const raw = window.location.hash.replace(/^#/, '');
  if (!raw) return { route: 'home', courseId: 'noor-albayan' };
  if (raw.startsWith('course/')) {
    const cid = raw.replace('course/', '') as CourseId;
    if (cid === 'noor-albayan' || cid === 'tuhfat-alatfal' || cid === 'tajweed-correction') {
      return { route: 'course-detail', courseId: cid };
    }
  }
  if (VALID_ROUTES.includes(raw as PageRoute)) {
    return { route: raw as PageRoute, courseId: 'noor-albayan' };
  }
  return { route: 'home', courseId: 'noor-albayan' };
}

function formatTs(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString().slice(0, 10);
  }
  if (typeof val === 'string') return val.slice(0, 10);
  return new Date().toISOString().slice(0, 10);
}

export const AcademyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialHash = parseHash();
  const [route, setRoute] = useState<PageRoute>(initialHash.route);
  const [selectedCourseId, setSelectedCourseId] = useState<CourseId>(initialHash.courseId);
  const [enrollmentDrawerCourseId, setEnrollmentDrawerCourseId] = useState<CourseId | null>(null);
  const openEnrollmentDrawer = (courseId: CourseId) => setEnrollmentDrawerCourseId(courseId);
  const closeEnrollmentDrawer = () => setEnrollmentDrawerCourseId(null);

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfileRecord | null>(null);
  const [userPrivateInfo, setUserPrivateInfo] = useState<UserPrivateInfoRecord | null>(null);
  const [myTeacherApp, setMyTeacherApp] = useState<TeacherApplication | null>(null);

  const [coursesCatalog, setCoursesCatalog] = useState<Course[]>(COURSES);
  const [enrollments, setEnrollments] = useState<StudentEnrollment[]>([]);
  const [teachers, setTeachers] = useState<TeacherApplication[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfileRecord[]>([]);
  const [sessions, setSessions] = useState<LessonSession[]>([]);
  const [payments, setPayments] = useState<ManualPayment[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [inquiries, setInquiries] = useState<ContactInquiry[]>([]);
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

  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseHash();
      setRoute(parsed.route);
      if (parsed.route === 'course-detail') {
        setSelectedCourseId(parsed.courseId);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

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

  // Resolve Auth + RBAC role cleanly
  const resolveUserSession = async (user: User): Promise<AuthSession> => {
    const demoAccount = isDemoEmail(user.email);
    let isAdminUser = false;
    if (!demoAccount) {
      if (user.emailVerified && user.email === BOOTSTRAPPED_ADMIN_EMAIL) {
        isAdminUser = true;
      } else if (user.emailVerified) {
        try {
          const adminSnap = await getDoc(doc(db, 'admins', user.uid));
          if (adminSnap.exists()) isAdminUser = true;
        } catch {
          // not an admin
        }
      }
    }

    let profile: UserProfileRecord | null = null;
    try {
      const profSnap = await getDoc(doc(db, 'users', user.uid));
      if (profSnap.exists()) {
        const d = profSnap.data();
        profile = {
          uid: d.uid,
          displayName: d.displayName,
          role: d.role,
          accountStatus: d.accountStatus,
          isDemo: Boolean(d.isDemo),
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
            ageGroup: pd.ageGroup,
            learningLevel: pd.learningLevel,
          });
        } else {
          setUserPrivateInfo(null);
        }
      } catch {
        setUserPrivateInfo(null);
      }
    }

    const fallbackRole =
      user.email?.trim().toLowerCase() === DEMO_TEACHER_EMAIL ? 'teacher' : 'student';

    const session: AuthSession = {
      uid: user.uid,
      role: isAdminUser ? 'admin' : profile?.role ?? fallbackRole,
      name: profile?.displayName || user.displayName || user.email?.split('@')[0] || 'مستخدم',
      email: user.email || '',
      emailVerified: user.emailVerified,
      accountStatus: isAdminUser ? 'approved' : profile?.accountStatus ?? 'approved',
      isDemo: demoAccount || Boolean(profile?.isDemo),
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
        setTeachers([]);
        setAllUsers([]);
        setSessions([]);
        setPayments([]);
        setAuditLogs([]);
        setInquiries([]);
        setAuthReady(true);
        return;
      }
      await resolveUserSession(user);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Scoped Firestore listeners gated on authReady + verified user + role
  useEffect(() => {
    if (!authReady || !firebaseUser || !authSession || !firebaseUser.emailVerified) {
      return;
    }

    const uid = firebaseUser.uid;
    const role = authSession.role;
    const unsubs: (() => void)[] = [];

    if (role === 'admin') {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'enrollments'), limit(50)),
          (snap) => {
            setEnrollments(
              snap.docs.map((d) => {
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
                  firstLessonDate: x.firstLessonDate || undefined,
                  firstLessonTime: x.firstLessonTime || undefined,
                  createdAt: formatTs(x.createdAt),
                  updatedAt: formatTs(x.updatedAt),
                };
              })
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'enrollments')
        )
      );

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

      unsubs.push(
        onSnapshot(
          query(collection(db, 'users'), limit(50)),
          (snap) => {
            setAllUsers(
              snap.docs.map((d) => {
                const x = d.data();
                return {
                  uid: x.uid,
                  displayName: x.displayName,
                  role: x.role,
                  accountStatus: x.accountStatus,
                  createdAt: formatTs(x.createdAt),
                };
              })
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'users')
        )
      );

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
    } else if (role === 'teacher') {
      const isDemoUser = Boolean(authSession.isDemo);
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
                isDemo: Boolean(x.isDemo),
                createdAt: formatTs(x.createdAt),
              });
            } else {
              setMyTeacherApp(null);
            }
          },
          (err) => handleFirestoreError(err, OperationType.GET, `teacherApplications/${uid}`)
        )
      );

      unsubs.push(
        onSnapshot(
          isDemoUser
            ? query(
                collection(db, 'enrollments'),
                where('assignedTeacherId', '==', uid),
                where('isDemo', '==', true),
                limit(50)
              )
            : query(collection(db, 'enrollments'), where('assignedTeacherId', '==', uid), limit(50)),
          (snap) => {
            setEnrollments(
              snap.docs.map((d) => {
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
                  assignedTeacherId: x.assignedTeacherId,
                  assignedTeacherName: x.assignedTeacherName,
                  totalLessonsAllocated: x.totalLessonsAllocated ?? 10,
                  lessonsCompleted: x.lessonsCompleted ?? 0,
                  remainingLessons: x.remainingLessons ?? 10,
                  paymentStatus: x.paymentStatus ?? 'unpaid',
                  firstLessonDate: x.firstLessonDate,
                  firstLessonTime: x.firstLessonTime,
                  isDemo: Boolean(x.isDemo),
                  createdAt: formatTs(x.createdAt),
                };
              })
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'enrollments')
        )
      );

      unsubs.push(
        onSnapshot(
          isDemoUser
            ? query(
                collection(db, 'lessons'),
                where('teacherId', '==', uid),
                where('isDemo', '==', true),
                limit(50)
              )
            : query(collection(db, 'lessons'), where('teacherId', '==', uid), limit(50)),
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
                  isDemo: Boolean(x.isDemo),
                  createdAt: formatTs(x.createdAt),
                };
              })
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'lessons')
        )
      );
    } else {
      // Student listeners
      const isDemoUser = Boolean(authSession.isDemo);
      unsubs.push(
        onSnapshot(
          isDemoUser
            ? query(
                collection(db, 'enrollments'),
                where('studentId', '==', uid),
                where('isDemo', '==', true),
                limit(25)
              )
            : query(collection(db, 'enrollments'), where('studentId', '==', uid), limit(25)),
          (snap) => {
            setEnrollments(
              snap.docs.map((d) => {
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
                  firstLessonDate: x.firstLessonDate || undefined,
                  firstLessonTime: x.firstLessonTime || undefined,
                  isDemo: Boolean(x.isDemo),
                  createdAt: formatTs(x.createdAt),
                };
              })
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'enrollments')
        )
      );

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
          isDemo: Boolean(x.isDemo),
          createdAt: formatTs(x.createdAt),
        };
      };

      unsubs.push(
        onSnapshot(
          isDemoUser
            ? query(
                collection(db, 'lessons'),
                where('studentId', '==', uid),
                where('isDemo', '==', true),
                limit(50)
              )
            : query(collection(db, 'lessons'), where('studentId', '==', uid), limit(50)),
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
          isDemoUser
            ? query(
                collection(db, 'lessons'),
                where('studentIds', 'array-contains', uid),
                where('isDemo', '==', true),
                limit(50)
              )
            : query(collection(db, 'lessons'), where('studentIds', 'array-contains', uid), limit(50)),
          (snap) => {
            studentLessonSources.group.clear();
            snap.docs.forEach((d) => studentLessonSources.group.set(d.id, mapLessonDoc(d)));
            mergeStudentLessons();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'lessons')
        )
      );

      if (!isDemoUser) {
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
  }, [authReady, firebaseUser, authSession]);

  const navigate = (nextRoute: PageRoute, courseId?: CourseId) => {
    if (courseId) setSelectedCourseId(courseId);
    setRoute(nextRoute);
    const targetHash =
      nextRoute === 'course-detail' ? `#course/${courseId ?? selectedCourseId}` : `#${nextRoute}`;
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const ensureUserProfileDocs = async (
    user: User,
    role: 'student' | 'teacher',
    displayName: string,
    privateInfo?: { phone: string; ageGroup?: string; learningLevel?: string }
  ) => {
    const userRef = doc(db, 'users', user.uid);
    const existingSnap = await getDoc(userRef);
    const safeName = clampString(displayName, 2, 100, 'مستخدم');
    const demoAccount = isDemoEmail(user.email);

    if (!existingSnap.exists()) {
      try {
        const batch = writeBatch(db);
        batch.set(userRef, {
          uid: user.uid,
          displayName: safeName,
          role,
          accountStatus: role === 'student' ? 'approved' : 'pending',
          ...(demoAccount ? { isDemo: true } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'users', user.uid, 'private', 'info'), {
          uid: user.uid,
          email: clampString(user.email || '', 3, 150, 'user@example.com'),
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

  const signInWithGoogle = async (intendedRole: 'student' | 'teacher' = 'student') => {
    const cred = await signInWithPopup(auth, googleProvider);
    const user = cred.user;
    const isBootstrappedAdmin = user.email === BOOTSTRAPPED_ADMIN_EMAIL;
    if (!isBootstrappedAdmin) {
      await ensureUserProfileDocs(
        user,
        intendedRole,
        user.displayName || user.email?.split('@')[0] || 'مستخدم'
      );
    }
    return resolveUserSession(user);
  };

  const registerWithEmail = async (
    name: string,
    email: string,
    password: string,
    role: 'student' | 'teacher',
    privateInfo: { phone: string; ageGroup?: string; learningLevel?: string }
  ) => {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    await updateProfile(cred.user, { displayName: clampString(name, 2, 100, 'مستخدم') });
    await sendEmailVerification(cred.user);
    await resolveUserSession(cred.user);
    // Note: profile creation in Firestore requires email_verified == true in rules;
    // once verified (or if using Google Sign-In), ensureUserProfileDocs runs cleanly.
    if (cred.user.emailVerified) {
      await ensureUserProfileDocs(cred.user, role, name, privateInfo);
      await resolveUserSession(cred.user);
    }
  };

  const loginWithEmail = async (email: string, password: string): Promise<AuthSession> => {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    return resolveUserSession(cred.user);
  };

  const resendVerificationEmail = async () => {
    if (auth.currentUser && !auth.currentUser.emailVerified) {
      await sendEmailVerification(auth.currentUser);
    }
  };

  const refreshAuthUser = async () => {
    if (auth.currentUser) {
      await reload(auth.currentUser);
      await resolveUserSession(auth.currentUser);
    }
  };

  const saveStudentProfile = async (payload: {
    displayName: string;
    phone: string;
    ageGroup: string;
    learningLevel: string;
  }) => {
    if (!firebaseUser) throw new Error('يجب تسجيل الدخول أولاً.');
    await ensureUserProfileDocs(firebaseUser, 'student', payload.displayName, {
      phone: payload.phone,
      ageGroup: payload.ageGroup,
      learningLevel: payload.learningLevel,
    });
    const path = `users/${firebaseUser.uid}`;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', firebaseUser.uid), {
        displayName: clampString(payload.displayName, 2, 100, 'طالب'),
        updatedAt: serverTimestamp(),
      });
      batch.set(
        doc(db, 'users', firebaseUser.uid, 'private', 'info'),
        {
          uid: firebaseUser.uid,
          email: clampString(firebaseUser.email || '', 3, 150, 'student@example.com'),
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

  const logout = async () => {
    await signOut(auth);
    navigate('home');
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
    await ensureUserProfileDocs(firebaseUser, 'student', payload.studentName, {
      phone: payload.studentPhone,
      ageGroup: payload.ageGroup,
      learningLevel: payload.currentLevel,
    });

    const quota = getCourseQuota(payload.courseId);
    const enrollmentId = `enr_${Date.now()}`;
    const path = `enrollments/${enrollmentId}`;

    const docPayload = {
      studentId: firebaseUser.uid,
      studentName: clampString(payload.studentName, 2, 100, 'طالب'),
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
      ...(isDemoEmail(firebaseUser.email) ? { isDemo: true } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'enrollments', enrollmentId), docPayload);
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

  const submitTeacherApplication = async (payload: {
    fullName: string;
    email: string;
    phone: string;
    qualifications: string;
    experienceSummary: string;
    specialties: CourseId[];
    weeklyHours: string;
    recitationNote: string;
    availabilityWindows: string[];
  }): Promise<TeacherApplication> => {
    if (!firebaseUser || !firebaseUser.emailVerified) {
      throw new Error('يرجى تسجيل الدخول بحساب مفعّل لتقديم طلب المعلم.');
    }
    await ensureUserProfileDocs(firebaseUser, 'teacher', payload.fullName, {
      phone: payload.phone,
    });

    const teacherId = firebaseUser.uid;
    const path = `teacherApplications/${teacherId}`;
    const specialties = payload.specialties.slice(0, 3);
    const availabilityWindows = payload.availabilityWindows.slice(0, 6);

    const docPayload = {
      uid: firebaseUser.uid,
      fullName: clampString(payload.fullName, 2, 100, 'معلم'),
      email: clampString(payload.email || firebaseUser.email || '', 3, 150, 'teacher@example.com'),
      phone: clampString(payload.phone, 6, 30, '0100000000'),
      qualifications: clampString(payload.qualifications, 2, 300, 'إجازة / تأهيل قرآني'),
      experienceSummary: clampString(payload.experienceSummary, 5, 800, 'خبرة في تعليم القرآن الكريم'),
      specialties: specialties.length > 0 ? specialties : (['noor-albayan'] as CourseId[]),
      weeklyHours: clampString(payload.weeklyHours, 2, 60, '10 ساعات'),
      availabilityWindows:
        availabilityWindows.length > 0 ? availabilityWindows : ['المساء (6:00 - 10:00)'],
      recitationNote: clampString(payload.recitationNote, 0, 500),
      status: 'pending_interview' as const,
      ...(isDemoEmail(firebaseUser.email) ? { isDemo: true } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'teacherApplications', teacherId), docPayload);
      const today = new Date().toISOString().slice(0, 10);
      return {
        ...docPayload,
        id: teacherId,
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
    combinedStudentLabel?: string
  ) => {
    if (!firebaseUser || authSession?.role !== 'admin') {
      throw new Error('عملية مخصصة للإدارة فقط.');
    }
    const enr = enrollments.find((e) => e.id === enrollmentId);
    const teacher = teachers.find((t) => t.id === teacherId);
    if (!enr || !teacher) throw new Error('تعذر العثور على الطالب أو المعلم.');

    const lessonId = `les_${Date.now()}`;
    const agoraChannel = sanitizeId(`iqra_${lessonId}`).slice(0, 64);
    const uniqueStudentIds = Array.from(new Set([enr.studentId, ...extraStudentIds])).slice(0, 12);
    const resolvedType: LessonType = uniqueStudentIds.length > 1 ? 'group' : lessonType;

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'enrollments', enrollmentId), {
        status: 'approved_assigned',
        assignedTeacherId: teacher.uid,
        assignedTeacherName: clampString(teacher.fullName, 2, 100),
        firstLessonDate: clampString(dateLabel, 2, 80),
        firstLessonTime: clampString(timeLabel, 2, 80),
        updatedAt: serverTimestamp(),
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
        ...(enr.isDemo ? { isDemo: true } : {}),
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

  const rejectEnrollment = async (enrollmentId: string, reason = 'تم رفض الطلب لعدم ملاءمة الموعد') => {
    if (!firebaseUser || authSession?.role !== 'admin') throw new Error('عملية مخصصة للإدارة فقط.');
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'enrollments', enrollmentId), {
        status: 'rejected',
        notes: clampString(reason, 0, 500),
        updatedAt: serverTimestamp(),
      });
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
        ...(enr.isDemo || isDemoEmail(firebaseUser.email) ? { isDemo: true } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (authSession?.role === 'admin') {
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
    if (!firebaseUser || authSession?.role !== 'admin') throw new Error('عملية مخصصة للإدارة فقط.');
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
          accountStatus: 'approved',
          updatedAt: serverTimestamp(),
        });
      } else if (status === 'rejected') {
        batch.update(doc(db, 'users', teacherId), {
          accountStatus: 'suspended',
          updatedAt: serverTimestamp(),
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
    if (!firebaseUser || authSession?.role !== 'admin') throw new Error('عملية مخصصة للإدارة فقط.');
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', uid), {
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
  }) => {
    if (!firebaseUser || authSession?.role !== 'admin') throw new Error('عملية مخصصة للإدارة فقط.');
    const enr = enrollments.find((e) => e.id === payload.enrollmentId);
    if (!enr) throw new Error('الالتحاق غير موجود.');
    const paymentId = `pay_${Date.now()}`;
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
        updatedAt: serverTimestamp(),
      });
      writeAuditEntryToBatch(
        batch,
        'RECORD_MANUAL_PAYMENT',
        'payments',
        paymentId,
        `تسجيل سداد يدوي بقيمة ${payload.amountEgp} ج.م للطالب ${enr.studentName} (${payload.paymentMethod})`
      );
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `payments/${paymentId}`);
    }
  };

  const syncDefaultCoursesToFirestore = async () => {
    if (!firebaseUser || authSession?.role !== 'admin') throw new Error('عملية مخصصة للإدارة فقط.');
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
    if (!firebaseUser || authSession?.role !== 'admin') throw new Error('عملية مخصصة للإدارة فقط.');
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
          updatedAt: serverTimestamp(),
        });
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
    const role: 'student' | 'teacher' | 'admin' =
      authSession.role === 'teacher'
        ? 'teacher'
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
          updatedAt: serverTimestamp(),
        });
      }

      // Record monthly Agora participant-minutes (teacher + attending students) for production sessions
      const participantFactor = Math.max(
        1,
        1 + payload.attendanceEntries.filter((e) => e.status === 'present').length
      );
      const addedMinutes = Math.min(300, Math.max(1, safeDuration * participantFactor));
      if (!isDemoEmail(firebaseUser.email) && !ses.isDemo) {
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
      }

      await batch.commit();
      if (!isDemoEmail(firebaseUser.email) && !ses.isDemo) {
        await reportAgoraUsageMinutes(payload.lessonId, addedMinutes, true);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `lessons/${payload.lessonId}`);
    }
  };

  const updateAgoraQuotaConfig = async (payload: {
    monthlyLimitMinutes: number;
    alertThresholdPercent: number;
    hardStopEnabled: boolean;
  }) => {
    if (!firebaseUser || authSession?.role !== 'admin') {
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
    if (!firebaseUser || authSession?.role !== 'admin') throw new Error('عملية مخصصة للإدارة فقط.');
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
        await ensureUserProfileDocs(
          firebaseUser,
          authSession?.role === 'teacher' ? 'teacher' : 'student',
          authSession?.name || firebaseUser.displayName || 'مستخدم'
        );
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
        await ensureUserProfileDocs(
          firebaseUser,
          authSession?.role === 'teacher' ? 'teacher' : 'student',
          authSession?.name || firebaseUser.displayName || 'مستخدم'
        );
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
        await ensureUserProfileDocs(
          firebaseUser,
          authSession?.role === 'teacher' ? 'teacher' : 'student',
          authSession?.name || firebaseUser.displayName || 'مستخدم'
        );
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
        await ensureUserProfileDocs(
          firebaseUser,
          authSession?.role === 'teacher' ? 'teacher' : 'student',
          authSession?.name || firebaseUser.displayName || 'مستخدم'
        );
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

  const seedDemoRecordsAsAdmin = async (demoStudentUid: string, demoTeacherUid: string) => {
    if (!firebaseUser || authSession?.role !== 'admin') {
      throw new Error('عملية مخصصة للمسؤول فقط.');
    }
    const sUid = sanitizeId(demoStudentUid);
    const tUid = sanitizeId(demoTeacherUid);
    if (!sUid || !tUid) {
      throw new Error('يرجى إدخال معرف الطالب التجريبي ومعرف المعلم التجريبي الصحيحين.');
    }

    const today = getTodayDateString();
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const batch = writeBatch(db);

    // 1. Demo profiles + private info
    batch.set(doc(db, 'users', sUid), {
      uid: sUid,
      displayName: 'أحمد محمود (طالب تجريبي)',
      role: 'student',
      accountStatus: 'approved',
      isDemo: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', sUid, 'private', 'info'), {
      uid: sUid,
      email: DEMO_STUDENT_EMAIL,
      phone: '01099887766',
      ageGroup: 'ناشئ (11 - 17 سنة)',
      learningLevel: 'يحفظ جزء عمّ كاملاً ويراجع سورة الملك مع تحسين أحكام النون الساكنة.',
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'users', tUid), {
      uid: tUid,
      displayName: 'الشيخ عبد الرحمن الحسيني (معلم تجريبي)',
      role: 'teacher',
      accountStatus: 'approved',
      isDemo: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', tUid, 'private', 'info'), {
      uid: tUid,
      email: DEMO_TEACHER_EMAIL,
      phone: '01277665544',
      updatedAt: serverTimestamp(),
    });

    // 2. Approved teacher application
    batch.set(doc(db, 'teacherApplications', tUid), {
      uid: tUid,
      fullName: 'الشيخ عبد الرحمن الحسيني (معلم تجريبي)',
      email: DEMO_TEACHER_EMAIL,
      phone: '01277665544',
      qualifications: 'إجازة في رواية حفص عن عاصم وشهادة تدريس نور البيان وتحفة الأطفال',
      experienceSummary: 'خبرة تعليمية في تصحيح التلاوة وتحفيظ الناشئة وتطبيق أحكام التجويد عملياً.',
      specialties: ['noor-albayan', 'tuhfat-alatfal', 'tajweed-correction'],
      weeklyHours: '15 - 25 ساعة أسبوعياً',
      availabilityWindows: ['العصر (3:00 - 6:00)', 'المساء (6:00 - 10:00)'],
      recitationNote: 'حساب معلم تجريبي لعرض لوحة المعلم والفصول الافتراضية.',
      status: 'approved',
      isDemo: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 3. Demo enrollment
    const demoEnrId = 'demo_enr_tajweed_1';
    batch.set(doc(db, 'enrollments', demoEnrId), {
      studentId: sUid,
      studentName: 'أحمد محمود (طالب تجريبي)',
      studentEmail: DEMO_STUDENT_EMAIL,
      studentPhone: '01099887766',
      ageGroup: 'ناشئ (11 - 17 سنة)',
      courseId: 'tajweed-correction',
      currentLevel: 'جزء عمّ مع تطبيق أحكام الإظهار والإدغام',
      preferredSchedule: 'الفترة المسائية (6:00 - 10:00)',
      notes: 'بيانات تجربة معزولة — دورة تصحيح التلاوة',
      status: 'approved_assigned',
      assignedTeacherId: tUid,
      assignedTeacherName: 'الشيخ عبد الرحمن الحسيني (معلم تجريبي)',
      totalLessonsAllocated: 8,
      lessonsCompleted: 2,
      remainingLessons: 6,
      paymentStatus: 'paid_manual',
      firstLessonDate: 'الأربعاء القادم',
      firstLessonTime: '7:00 مساءً بتوقيت القاهرة',
      isDemo: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 4. Upcoming + completed demo lessons
    batch.set(doc(db, 'lessons', 'demo_lesson_upcoming_1'), {
      enrollmentId: demoEnrId,
      studentId: sUid,
      studentIds: [sUid],
      studentName: 'أحمد محمود (طالب تجريبي)',
      teacherId: tUid,
      teacherName: 'الشيخ عبد الرحمن الحسيني (معلم تجريبي)',
      courseId: 'tajweed-correction',
      lessonType: 'one_to_one',
      agoraChannel: 'iqra_demo_lesson_upcoming_1',
      lessonTitle: 'تسميع سورة الملك (1-15) وتطبيق الغنة',
      lessonNumber: 3,
      dateLabel: 'الأربعاء القادم',
      timeLabel: '7:00 مساءً بتوقيت القاهرة',
      status: 'scheduled',
      attendanceStatus: 'pending',
      durationMinutes: 0,
      isDemo: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'lessons', 'demo_lesson_completed_1'), {
      enrollmentId: demoEnrId,
      studentId: sUid,
      studentIds: [sUid],
      studentName: 'أحمد محمود (طالب تجريبي)',
      teacherId: tUid,
      teacherName: 'الشيخ عبد الرحمن الحسيني (معلم تجريبي)',
      courseId: 'tajweed-correction',
      lessonType: 'one_to_one',
      agoraChannel: 'iqra_demo_lesson_completed_1',
      lessonTitle: 'مراجعة سورة النبأ وأحكام النون الساكنة',
      lessonNumber: 1,
      dateLabel: yesterday,
      timeLabel: '7:00 مساءً بتوقيت القاهرة',
      status: 'completed',
      attendanceStatus: 'present',
      durationMinutes: 45,
      tajweedNote: 'التلاوة منضبطة في مخارج الحروف مع العناية بزمن الغنة في الإدغام بغنة.',
      nextAssignment: 'مراجعة سورة الملك الآيات 1 إلى 15 خمس مرات قبل الحصة القادمة.',
      evaluationScore: 'ممتاز',
      isDemo: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 5. Demo Quran progress, state, bookmark, revision
    batch.set(doc(db, 'users', sUid, 'quranProgress', '1'), {
      uid: sUid,
      surahNumber: 1,
      status: 'memorized',
      repetitions: 12,
      memorizedAyahs: [1, 2, 3, 4, 5, 6, 7],
      revisionAyahs: [],
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', sUid, 'quranProgress', '112'), {
      uid: sUid,
      surahNumber: 112,
      status: 'memorized',
      repetitions: 8,
      memorizedAyahs: [1, 2, 3, 4],
      revisionAyahs: [],
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', sUid, 'quranProgress', '67'), {
      uid: sUid,
      surahNumber: 67,
      status: 'in_progress',
      repetitions: 4,
      memorizedAyahs: [1, 2, 3, 4, 5],
      revisionAyahs: [4, 5],
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', sUid, 'quranState', 'profile'), {
      uid: sUid,
      lastSurah: 67,
      lastAyah: 5,
      lastPage: 562,
      lastJuz: 29,
      reciterId: 'ar.alafasy',
      repeatCount: 3,
      pauseSeconds: 2,
      loopMode: 'single',
      rangeStart: 1,
      rangeEnd: 10,
      targetVersesPerDay: 5,
      completedToday: 3,
      lastGoalDate: today,
      streakDays: 4,
      activeDates: [yesterday, today],
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', sUid, 'quranBookmarks', 'demo_bm_67_5'), {
      uid: sUid,
      surahNumber: 67,
      ayahNumberInSurah: 5,
      page: 562,
      juz: 29,
      label: 'ورد الحفظ الحالي — سورة الملك',
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', sUid, 'quranRevisions', 'demo_rev_1'), {
      uid: sUid,
      surahNumber: 112,
      fromAyah: 1,
      toAyah: 4,
      quality: 'excellent',
      notes: 'تسميع متقن بدون أخطاء',
      reviewedAt: serverTimestamp(),
    });

    writeAuditEntryToBatch(
      batch,
      'SEED_DEMO_RECORDS',
      'users',
      sUid,
      `تهيئة البيانات التجريبية المعزولة للطالب (${sUid}) والمعلم (${tUid})`
    );
    await batch.commit();
  };

  return (
    <AcademyContext.Provider
      value={{
        route,
        selectedCourseId,
        navigate,
        authReady,
        firebaseUser,
        auth: authSession,
        userProfile,
        userPrivateInfo,
        myTeacherApp,
        signInWithGoogle,
        registerWithEmail,
        loginWithEmail,
        resendVerificationEmail,
        refreshAuthUser,
        saveStudentProfile,
        logout,
        coursesCatalog,
        enrollments,
        teachers,
        allUsers,
        sessions,
        payments,
        auditLogs,
        inquiries,
        surahProgress,
        submitEnrollment,
        submitTeacherApplication,
        updateTeacherAvailability,
        assignTeacherAndSchedule,
        rejectEnrollment,
        scheduleLessonForEnrollment,
        updateTeacherApplicationStatus,
        updateUserAccountStatus,
        recordManualPayment,
        syncDefaultCoursesToFirestore,
        toggleCourseActive,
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
        seedDemoRecordsAsAdmin,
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
