import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  AcademyNotification,
  AgoraMonthlyUsage,
  AgoraTokenResponse,
  AuditLogEntry,
  ContactInquiry,
  Course,
  CourseAccessGrant,
  CourseId,
  CourseMaterialKind,
  CourseRestrictedMaterial,
  LessonSession,
  ManualPayment,
  PageRoute,
  ProfileRecord,
  QuranBookmark,
  QuranRevisionEntry,
  QuranUserState,
  StudentApprovalLog,
  StudentEnrollment,
  SurahProgress,
  TeacherInvitationRecord,
  TeacherStudentRelationship,
} from '../types/academy';
import { COURSES } from '../data/academyData';
import {
  formatSupabaseErrorArabic,
  getDashboardRouteForRole,
  getSupabaseClient,
  normalizeProfileRecord,
  type ProfileLoadResult,
} from '../lib/supabase';

const QURAN_PROGRESS_KEY = 'iqra_quran_progress_v2';
const QURAN_STATE_KEY = 'iqra_quran_state_v2';
const QURAN_BOOKMARKS_KEY = 'iqra_quran_bookmarks_v2';
const QURAN_REVISIONS_KEY = 'iqra_quran_revisions_v2';

function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getDefaultQuranState(): QuranUserState {
  return {
    lastSurah: 1,
    lastAyah: 1,
    lastPage: 1,
    lastJuz: 1,
    reciterId: 'ar.alafasy',
    repeatCount: 1,
    pauseSeconds: 1,
    loopMode: 'single',
    rangeStart: 1,
    rangeEnd: 1,
    targetVersesPerDay: 5,
    completedToday: 0,
    lastGoalDate: getTodayIsoDate(),
    streakDays: 0,
    activeDates: [],
  };
}

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocalJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

const ROUTE_TO_PATH: Record<PageRoute, string> = {
  home: '/',
  about: '/about',
  courses: '/courses',
  'course-detail': '/courses',
  quran: '/quran',
  contact: '/contact',
  register: '/register',
  'teacher-register': '/teacher-register',
  'student-dashboard': '/student-dashboard',
  'teacher-dashboard': '/teacher-dashboard',
};

function parseRouteFromLocation(): { route: PageRoute; courseId: CourseId } {
  if (typeof window === 'undefined') {
    return { route: 'home', courseId: 'noor-albayan' };
  }
  const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
  const hash = window.location.hash.replace(/^#/, '');
  const candidate = pathname !== '/' ? pathname : hash ? `/${hash.replace(/^\/+/, '')}` : '/';

  if (candidate.startsWith('/courses/')) {
    const cid = candidate.split('/')[2] as CourseId;
    if (cid === 'noor-albayan' || cid === 'tuhfat-alatfal' || cid === 'tajweed-correction') {
      return { route: 'course-detail', courseId: cid };
    }
  }
  switch (candidate) {
    case '/about':
      return { route: 'about', courseId: 'noor-albayan' };
    case '/courses':
      return { route: 'courses', courseId: 'noor-albayan' };
    case '/quran':
      return { route: 'quran', courseId: 'noor-albayan' };
    case '/contact':
      return { route: 'contact', courseId: 'noor-albayan' };
    case '/register':
      return { route: 'register', courseId: 'noor-albayan' };
    case '/teacher-register':
      return { route: 'teacher-register', courseId: 'noor-albayan' };
    case '/student-dashboard':
      return { route: 'student-dashboard', courseId: 'noor-albayan' };
    case '/teacher-dashboard':
      return { route: 'teacher-dashboard', courseId: 'noor-albayan' };
    default:
      return { route: 'home', courseId: 'noor-albayan' };
  }
}

function mapLessonRow(
  row: Record<string, unknown>,
  profilesById: Map<string, ProfileRecord>
): LessonSession {
  const teacher = profilesById.get(String(row.teacher_id || ''));
  const student = profilesById.get(String(row.student_id || ''));
  return {
    id: String(row.id),
    enrollmentId: String(row.enrollment_id || ''),
    studentId: String(row.student_id || ''),
    studentIds: Array.isArray(row.student_ids) ? (row.student_ids as string[]) : [],
    studentName: student?.full_name || 'طالب',
    teacherId: String(row.teacher_id || ''),
    teacherName: teacher?.full_name || 'معلم الأكاديمية',
    courseId: (row.course_id as CourseId) || 'noor-albayan',
    lessonType: row.lesson_type === 'group' ? 'group' : 'one_to_one',
    agoraChannel: String(row.agora_channel || ''),
    lessonTitle: String(row.lesson_title || ''),
    lessonNumber: Number(row.lesson_number) || 1,
    dateLabel: String(row.date_label || ''),
    timeLabel: String(row.time_label || ''),
    status: (row.status as LessonSession['status']) || 'scheduled',
    attendanceStatus: (row.attendance_status as LessonSession['attendanceStatus']) || 'pending',
    startedAt: row.started_at ? String(row.started_at) : undefined,
    endedAt: row.ended_at ? String(row.ended_at) : undefined,
    durationMinutes: row.duration_minutes ? Number(row.duration_minutes) : 45,
    tajweedNote: row.tajweed_note ? String(row.tajweed_note) : undefined,
    nextAssignment: row.next_assignment ? String(row.next_assignment) : undefined,
    evaluationScore: row.evaluation_score ? String(row.evaluation_score) : undefined,
    createdAt: String(row.created_at || ''),
  };
}

interface AcademyContextValue {
  // Routing
  route: PageRoute;
  selectedCourseId: CourseId;
  navigate: (nextRoute: PageRoute, courseId?: CourseId) => void;
  focusLoginCard: () => void;

  // Courses
  courses: Course[];
  coursesCatalog: Course[];

  // Auth & Session
  authLoading: boolean;
  supabaseConfigured: boolean;
  accessToken: string | null;
  profile: ProfileRecord | null;
  profileError: string | null;
  isAuthenticated: boolean;
  isApprovedTeacher: boolean;
  isApprovedStudent: boolean;
  isPendingStudent: boolean;
  signIn: (email: string, password: string) => Promise<{ ok: boolean; error?: string; profile?: ProfileRecord }>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<{ ok: boolean; error?: string }>;
  updateOwnPassword: (newPassword: string) => Promise<{ ok: boolean; error?: string }>;
  updateOwnProfile: (payload: { fullName: string; phone: string; ageGroup?: string; learningLevel?: string; specialization?: string; bio?: string }) => Promise<{ ok: boolean; error?: string }>;
  refreshSessionData: () => Promise<void>;

  // Registration & Invites
  registerStudent: (payload: {
    fullName: string;
    email: string;
    password: string;
    confirmPassword: string;
    phone: string;
    ageGroup?: string;
    learningLevel?: string;
  }) => Promise<{ ok: boolean; message?: string; error?: string }>;
  verifyTeacherInvite: (token: string) => Promise<{
    valid: boolean;
    invitation?: { email: string; invitedName: string; expiresAt: string };
    error?: string;
  }>;
  registerTeacherWithInvite: (payload: {
    inviteToken: string;
    fullName: string;
    email: string;
    phone: string;
    specialization: string;
    bio: string;
    password: string;
    confirmPassword: string;
  }) => Promise<{ ok: boolean; message?: string; error?: string }>;

  // Workspace Data
  dataLoading: boolean;
  students: ProfileRecord[];
  teachers: ProfileRecord[];
  relationships: TeacherStudentRelationship[];
  invitations: TeacherInvitationRecord[];
  approvalLogs: StudentApprovalLog[];
  enrollments: StudentEnrollment[];
  courseAccess: CourseAccessGrant[];
  courseMaterials: CourseRestrictedMaterial[];
  lessons: LessonSession[];
  payments: ManualPayment[];
  inquiries: ContactInquiry[];
  notifications: AcademyNotification[];
  auditLogs: AuditLogEntry[];
  agoraUsage: AgoraMonthlyUsage | null;

  // Teacher Actions
  decideStudentAccount: (
    studentId: string,
    action: 'approve' | 'reject' | 'suspend' | 'reactivate',
    note: string
  ) => Promise<{ ok: boolean; error?: string }>;
  createTeacherInvitation: (
    email: string,
    invitedName: string,
    expiresInDays?: number
  ) => Promise<{ ok: boolean; inviteUrl?: string; error?: string; message?: string }>;
  revokeTeacherInvitation: (id: string) => Promise<{ ok: boolean; error?: string }>;
  approveEnrollment: (
    enrollmentId: string,
    payload: {
      teacherId?: string;
      amountPaidEgp?: number;
      paymentMethod?: string;
      referenceNote?: string;
      firstLessonDate?: string;
      firstLessonTime?: string;
      adminNote?: string;
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  updateEnrollmentStatus: (
    enrollmentId: string,
    status: 'rejected' | 'suspended' | 'completed',
    note?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  createLesson: (payload: {
    enrollmentId?: string;
    courseId: CourseId;
    studentId?: string;
    studentIds: string[];
    lessonType: 'one_to_one' | 'group';
    lessonTitle: string;
    lessonNumber?: number;
    dateLabel: string;
    timeLabel: string;
    durationMinutes?: number;
  }) => Promise<{ ok: boolean; error?: string }>;
  completeLesson: (
    lessonId: string,
    payload: {
      attendanceStatus: 'present' | 'absent';
      tajweedNote?: string;
      nextAssignment?: string;
      evaluationScore?: string;
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  createCourseMaterial: (
    payload: {
      courseId: CourseId;
      title: string;
      lessonOrder: number;
      materialType: CourseMaterialKind;
      summary: string;
      contentUrl?: string;
      published: boolean;
    },
    file?: File | null
  ) => Promise<{ ok: boolean; error?: string }>;
  deleteCourseMaterial: (material: CourseRestrictedMaterial) => Promise<{ ok: boolean; error?: string }>;
  getMaterialSignedUrl: (storagePath: string) => Promise<string | null>;
  loadCourseMaterialsForCourse: (courseId: CourseId) => Promise<CourseRestrictedMaterial[]>;
  updateInquiryStatus: (
    id: string,
    status: ContactInquiry['status'],
    replyNote?: string
  ) => Promise<{ ok: boolean; error?: string }>;

  // Student & Public Actions
  submitEnrollmentRequest: (payload: {
    courseId: CourseId;
    preferredTime: string;
    preferredDays: string[];
    levelNote: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  submitInquiry: (payload: {
    senderName: string;
    senderEmail: string;
    senderPhone: string;
    subject: string;
    message: string;
  }) => Promise<{ ok: boolean; message?: string; error?: string }>;
  markNotificationRead: (id: string) => Promise<void>;

  // UI Overlays
  enrollmentDrawerOpen: boolean;
  enrollmentDrawerCourseId: CourseId;
  openEnrollmentDrawer: (courseId?: CourseId) => void;
  closeEnrollmentDrawer: () => void;

  // Agora Classroom
  activeClassroomLesson: LessonSession | null;
  openClassroomModal: (lesson: LessonSession) => void;
  closeClassroomModal: () => void;
  closeClassroom: () => void;
  agoraStatusLoaded: boolean;
  agoraConfigured: boolean;
  fetchAgoraStatus: () => Promise<void>;
  refreshAgoraToken: (
    lessonId: string,
    streamKind?: 'main' | 'screen'
  ) => Promise<Response>;
  getClassroomToken: (
    lessonId: string,
    streamKind?: 'main' | 'screen',
    options?: {
      channelName?: string;
      participantId?: string;
      roleInLesson?: string;
      lessonType?: string;
    }
  ) => Promise<AgoraTokenResponse>;
  reportAgoraUsage: (lessonId: string, minutesDelta: number, sessionEnded: boolean) => Promise<void>;
  reportAgoraUsageMinutes: (lessonId: string, minutesDelta: number, sessionEnded: boolean) => Promise<void>;

  // Quran Progress & State
  quranProgress: Record<number, SurahProgress>;
  surahProgress: Record<number, SurahProgress>;
  quranState: QuranUserState;
  quranBookmarks: QuranBookmark[];
  quranRevisions: QuranRevisionEntry[];
  quranSyncMode: 'cloud' | 'local';
  saveSurahProgress: (surahNumber: number, update: Partial<SurahProgress>) => void;
  updateSurahProgress: (surahNumber: number, update: Partial<SurahProgress>) => void;
  updateQuranState: (patch: Partial<QuranUserState>) => void;
  recordVersePractice: (surahNumber: number, ayahNumber: number) => void;
  toggleMemorizedAyah: (surahNumber: number, ayahNumber: number, totalAyahs?: number) => void;
  toggleAyahMemorized: (surahNumber: number, ayahNumber: number, totalAyahs?: number) => void;
  toggleRevisionAyah: (surahNumber: number, ayahNumber: number) => void;
  toggleAyahRevision: (surahNumber: number, ayahNumber: number) => void;
  addQuranBookmark: (entry: Omit<QuranBookmark, 'id' | 'createdAt'>) => void;
  removeQuranBookmark: (id: string) => void;
  addQuranRevision: (entry: Omit<QuranRevisionEntry, 'id' | 'reviewedAt'>) => void;
  logQuranRevision: (entry: Omit<QuranRevisionEntry, 'id' | 'reviewedAt'>) => void;
  removeQuranRevision: (id: string) => void;
}

const AcademyContext = createContext<AcademyContextValue | undefined>(undefined);

export const AcademyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialLoc = parseRouteFromLocation();
  const [route, setRoute] = useState<PageRoute>(initialLoc.route);
  const [selectedCourseId, setSelectedCourseId] = useState<CourseId>(initialLoc.courseId);

  const [authLoading, setAuthLoading] = useState(true);
  const [supabaseConfigured, setSupabaseConfigured] = useState(false);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<ProfileRecord | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const sessionUserIdRef = useRef<string | null>(null);

  const [dataLoading, setDataLoading] = useState(false);
  const [students, setStudents] = useState<ProfileRecord[]>([]);
  const [teachers, setTeachers] = useState<ProfileRecord[]>([]);
  const [relationships, setRelationships] = useState<TeacherStudentRelationship[]>([]);
  const [invitations, setInvitations] = useState<TeacherInvitationRecord[]>([]);
  const [approvalLogs, setApprovalLogs] = useState<StudentApprovalLog[]>([]);
  const [enrollments, setEnrollments] = useState<StudentEnrollment[]>([]);
  const [courseAccess, setCourseAccess] = useState<CourseAccessGrant[]>([]);
  const [courseMaterials, setCourseMaterials] = useState<CourseRestrictedMaterial[]>([]);
  const [lessons, setLessons] = useState<LessonSession[]>([]);
  const [payments, setPayments] = useState<ManualPayment[]>([]);
  const [inquiries, setInquiries] = useState<ContactInquiry[]>([]);
  const [notifications, setNotifications] = useState<AcademyNotification[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [agoraUsage, setAgoraUsage] = useState<AgoraMonthlyUsage | null>(null);

  const [enrollmentDrawerOpen, setEnrollmentDrawerOpen] = useState(false);
  const [enrollmentDrawerCourseId, setEnrollmentDrawerCourseId] = useState<CourseId>('noor-albayan');
  const [activeClassroomLesson, setActiveClassroomLesson] = useState<LessonSession | null>(null);

  const [agoraStatusLoaded, setAgoraStatusLoaded] = useState(false);
  const [agoraConfigured, setAgoraConfigured] = useState(false);

  const [quranProgress, setQuranProgress] = useState<Record<number, SurahProgress>>(() =>
    readLocalJson<Record<number, SurahProgress>>(QURAN_PROGRESS_KEY, {})
  );
  const [quranState, setQuranState] = useState<QuranUserState>(() => {
    const saved = readLocalJson<Partial<QuranUserState>>(QURAN_STATE_KEY, {});
    const today = getTodayIsoDate();
    const base = { ...getDefaultQuranState(), ...saved };
    if (base.lastGoalDate !== today) {
      base.completedToday = 0;
      base.lastGoalDate = today;
    }
    return base;
  });
  const [quranBookmarks, setQuranBookmarks] = useState<QuranBookmark[]>(() =>
    readLocalJson<QuranBookmark[]>(QURAN_BOOKMARKS_KEY, [])
  );
  const [quranRevisions, setQuranRevisions] = useState<QuranRevisionEntry[]>(() =>
    readLocalJson<QuranRevisionEntry[]>(QURAN_REVISIONS_KEY, [])
  );

  const tokenRef = useRef<string | null>(null);
  tokenRef.current = accessToken;

  const isAuthenticated = Boolean(profile);
  const isApprovedTeacher = profile?.role === 'teacher' && profile.account_status === 'approved';
  const isApprovedStudent = profile?.role === 'student' && profile.account_status === 'approved';
  const isPendingStudent = profile?.role === 'student' && profile.account_status === 'pending';
  const quranSyncMode: 'cloud' | 'local' = isApprovedTeacher || isApprovedStudent ? 'cloud' : 'local';

  // Helper for authenticated API calls
  const apiFetch = useCallback(async (url: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    if (!headers.has('Content-Type') && init.body) {
      headers.set('Content-Type', 'application/json');
    }
    if (tokenRef.current) {
      headers.set('Authorization', `Bearer ${tokenRef.current}`);
    }
    return fetch(url, { ...init, headers });
  }, []);

  const navigate = useCallback((nextRoute: PageRoute, courseId?: CourseId) => {
    setRoute(nextRoute);
    const targetCourse = courseId || 'noor-albayan';
    if (courseId) {
      setSelectedCourseId(courseId);
    }
    const path =
      nextRoute === 'course-detail' ? `/courses/${targetCourse}` : ROUTE_TO_PATH[nextRoute];
    if (typeof window !== 'undefined') {
      if (window.location.pathname !== path) {
        window.history.pushState({}, '', path);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const focusLoginCard = useCallback(() => {
    const doFocus = () => {
      const el = document.getElementById('unified-login-card');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.focus({ preventScroll: true });
      }
    };
    if (route !== 'home') {
      navigate('home');
      setTimeout(doFocus, 180);
    } else {
      doFocus();
    }
  }, [navigate, route]);

  useEffect(() => {
    const onPopState = () => {
      const parsed = parseRouteFromLocation();
      setRoute(parsed.route);
      setSelectedCourseId(parsed.courseId);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const fetchAgoraStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/agora/status');
      if (res.ok) {
        const data = (await res.json()) as {
          configured?: boolean;
          usage?: {
            monthKey: string;
            usedMinutes: number;
            monthlyLimitMinutes: number;
            sessionsCount: number;
            alertThresholdPercent: number;
            hardStopEnabled: boolean;
          };
        };
        setAgoraConfigured(Boolean(data.configured));
        if (data.usage) {
          setAgoraUsage({
            monthKey: data.usage.monthKey,
            usedMinutes: data.usage.usedMinutes,
            monthlyLimitMinutes: data.usage.monthlyLimitMinutes,
            totalSessionsCount: data.usage.sessionsCount,
            alertThresholdPercent: data.usage.alertThresholdPercent,
            hardStopEnabled: data.usage.hardStopEnabled,
          });
        }
      }
    } catch {
      setAgoraConfigured(false);
    } finally {
      setAgoraStatusLoaded(true);
    }
  }, []);

  useEffect(() => {
    void fetchAgoraStatus();
  }, [fetchAgoraStatus]);

  const loadWorkspaceData = useCallback(async (activeProfile: ProfileRecord) => {
    const supabase = await getSupabaseClient();
    if (!supabase) return;

    setDataLoading(true);
    try {
      // Load notifications for any signed-in user
      const { data: notifData } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', activeProfile.id)
        .order('created_at', { ascending: false })
        .limit(40);
      setNotifications((notifData as AcademyNotification[]) || []);

      // Unapproved students do not load dashboard/course data
      if (activeProfile.account_status !== 'approved') {
        setStudents([]);
        setTeachers([]);
        setRelationships([]);
        setInvitations([]);
        setApprovalLogs([]);
        setEnrollments([]);
        setCourseAccess([]);
        setCourseMaterials([]);
        setLessons([]);
        setPayments([]);
        setInquiries([]);
        setAuditLogs([]);
        return;
      }

      if (activeProfile.role === 'teacher') {
        const [
          profilesRes,
          relRes,
          invRes,
          logsRes,
          enrollRes,
          accessRes,
          matRes,
          lessonsRes,
          payRes,
          inqRes,
          auditRes,
        ] = await Promise.all([
          supabase.from('profiles').select('*').order('created_at', { ascending: false }),
          supabase.from('teacher_student_relationships').select('*').order('created_at', { ascending: false }),
          supabase
            .from('teacher_invitations')
            .select('id, email, invited_name, invited_by, status, expires_at, used_at, used_by, created_at')
            .order('created_at', { ascending: false }),
          supabase.from('student_approval_logs').select('*').order('created_at', { ascending: false }).limit(80),
          supabase.from('enrollments').select('*').order('created_at', { ascending: false }),
          supabase.from('course_access').select('*').order('granted_at', { ascending: false }),
          supabase.from('course_materials').select('*').order('lesson_order', { ascending: true }),
          supabase.from('lessons').select('*').order('created_at', { ascending: false }),
          supabase.from('manual_payments').select('*').order('paid_at', { ascending: false }),
          supabase.from('contact_inquiries').select('*').order('created_at', { ascending: false }),
          supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(60),
        ]);

        const allProfiles = ((profilesRes.data as unknown[]) || [])
          .map((row) => normalizeProfileRecord(row))
          .filter((p): p is ProfileRecord => Boolean(p));
        const profilesById = new Map(allProfiles.map((p) => [p.id, p]));

        setStudents(allProfiles.filter((p) => p.role === 'student'));
        setTeachers(allProfiles.filter((p) => p.role === 'teacher'));
        setRelationships((relRes.data as TeacherStudentRelationship[]) || []);
        setInvitations((invRes.data as TeacherInvitationRecord[]) || []);
        setApprovalLogs((logsRes.data as StudentApprovalLog[]) || []);
        setEnrollments((enrollRes.data as StudentEnrollment[]) || []);
        setCourseAccess((accessRes.data as CourseAccessGrant[]) || []);
        setCourseMaterials((matRes.data as CourseRestrictedMaterial[]) || []);
        setLessons(
          ((lessonsRes.data as Record<string, unknown>[]) || []).map((r) =>
            mapLessonRow(r, profilesById)
          )
        );
        setPayments((payRes.data as ManualPayment[]) || []);
        setInquiries((inqRes.data as ContactInquiry[]) || []);
        setAuditLogs((auditRes.data as AuditLogEntry[]) || []);
      } else {
        // Approved Student
        const [relRes, teacherProfilesRes, enrollRes, accessRes, matRes, lessonsRes, payRes] =
          await Promise.all([
            supabase.from('teacher_student_relationships').select('*').eq('student_id', activeProfile.id),
            supabase
              .from('profiles')
              .select('*')
              .ilike('role', 'teacher')
              .ilike('account_status', 'approved'),
            supabase
              .from('enrollments')
              .select('*')
              .eq('student_id', activeProfile.id)
              .order('created_at', { ascending: false }),
            supabase.from('course_access').select('*').eq('student_id', activeProfile.id),
            supabase.from('course_materials').select('*').order('lesson_order', { ascending: true }),
            supabase.from('lessons').select('*').order('created_at', { ascending: false }),
            supabase.from('manual_payments').select('*').eq('student_id', activeProfile.id).order('paid_at', { ascending: false }),
          ]);

        const teacherList = ((teacherProfilesRes.data as unknown[]) || [])
          .map((row) => normalizeProfileRecord(row))
          .filter((p): p is ProfileRecord => Boolean(p));
        const profilesById = new Map<string, ProfileRecord>([
          [activeProfile.id, activeProfile],
          ...teacherList.map((t): [string, ProfileRecord] => [t.id, t]),
        ]);

        setTeachers(teacherList);
        setStudents([activeProfile]);
        setRelationships((relRes.data as TeacherStudentRelationship[]) || []);
        setEnrollments((enrollRes.data as StudentEnrollment[]) || []);
        setCourseAccess((accessRes.data as CourseAccessGrant[]) || []);
        setCourseMaterials((matRes.data as CourseRestrictedMaterial[]) || []);
        setLessons(
          ((lessonsRes.data as Record<string, unknown>[]) || []).map((r) =>
            mapLessonRow(r, profilesById)
          )
        );
        setPayments((payRes.data as ManualPayment[]) || []);
        setInvitations([]);
        setApprovalLogs([]);
        setInquiries([]);
        setAuditLogs([]);
      }

      // Sync Quran records from Supabase for approved users
      const [qpRes, qsRes, qbRes, qrRes] = await Promise.all([
        supabase.from('quran_progress').select('*').eq('user_id', activeProfile.id),
        supabase.from('quran_state').select('*').eq('user_id', activeProfile.id).maybeSingle(),
        supabase.from('quran_bookmarks').select('*').eq('user_id', activeProfile.id).order('created_at', { ascending: false }),
        supabase.from('quran_revisions').select('*').eq('user_id', activeProfile.id).order('reviewed_at', { ascending: false }),
      ]);

      if (qpRes.data && qpRes.data.length > 0) {
        const mapped: Record<number, SurahProgress> = {};
        for (const row of qpRes.data) {
          mapped[row.surah_number] = {
            status: row.status,
            repetitions: row.repetitions,
            memorizedAyahs: row.memorized_ayahs || [],
            revisionAyahs: row.revision_ayahs || [],
            lastPracticed: row.last_practiced || undefined,
          };
        }
        setQuranProgress(mapped);
        writeLocalJson(QURAN_PROGRESS_KEY, mapped);
      }

      if (qsRes.data) {
        const r = qsRes.data;
        const today = getTodayIsoDate();
        const nextState: QuranUserState = {
          lastSurah: r.last_surah,
          lastAyah: r.last_ayah,
          lastPage: r.last_page,
          lastJuz: r.last_juz,
          reciterId: r.reciter_id,
          repeatCount: r.repeat_count,
          pauseSeconds: r.pause_seconds,
          loopMode: r.loop_mode,
          rangeStart: r.range_start,
          rangeEnd: r.range_end,
          targetVersesPerDay: r.target_verses_per_day,
          completedToday: r.last_goal_date === today ? r.completed_today : 0,
          lastGoalDate: today,
          streakDays: r.streak_days,
          activeDates: r.active_dates || [],
          updatedAt: r.updated_at,
        };
        setQuranState(nextState);
        writeLocalJson(QURAN_STATE_KEY, nextState);
      }

      if (qbRes.data && qbRes.data.length > 0) {
        const mapped = qbRes.data.map((b) => ({
          id: b.id,
          surahNumber: b.surah_number,
          ayahNumberInSurah: b.ayah_number_in_surah,
          page: b.page,
          juz: b.juz,
          label: b.label,
          createdAt: b.created_at,
        }));
        setQuranBookmarks(mapped);
        writeLocalJson(QURAN_BOOKMARKS_KEY, mapped);
      }

      if (qrRes.data && qrRes.data.length > 0) {
        const mapped = qrRes.data.map((rev) => ({
          id: rev.id,
          surahNumber: rev.surah_number,
          fromAyah: rev.from_ayah,
          toAyah: rev.to_ayah,
          quality: rev.quality,
          notes: rev.notes || undefined,
          reviewedAt: rev.reviewed_at,
        }));
        setQuranRevisions(mapped);
        writeLocalJson(QURAN_REVISIONS_KEY, mapped);
      }
    } catch {
      // keep safe UI state on transient query errors
    } finally {
      setDataLoading(false);
    }
  }, []);

  const clearWorkspaceState = useCallback(() => {
    setStudents([]);
    setTeachers([]);
    setRelationships([]);
    setInvitations([]);
    setApprovalLogs([]);
    setEnrollments([]);
    setCourseAccess([]);
    setCourseMaterials([]);
    setLessons([]);
    setPayments([]);
    setInquiries([]);
    setNotifications([]);
    setAuditLogs([]);
  }, []);

  const loadProfileForUser = useCallback(async (userId: string): Promise<ProfileLoadResult> => {
    const supabase = await getSupabaseClient();
    if (!supabase) {
      return {
        ok: false,
        code: 'NOT_CONFIGURED',
        message: 'إعدادات Supabase غير مكتملة بعد. يرجى إضافة متغيرات البيئة أولاً.',
      };
    }

    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (error) {
        return {
          ok: false,
          code: 'QUERY_ERROR',
          message: formatSupabaseErrorArabic(error) || 'تعذر تحميل بيانات الحساب من قاعدة البيانات.',
        };
      }

      if (!data) {
        return {
          ok: false,
          code: 'NOT_FOUND',
          message: 'لم يتم العثور على ملف المستخدم المرتبط بهذا الحساب.',
        };
      }

      const normalized = normalizeProfileRecord(data);
      if (!normalized) {
        return {
          ok: false,
          code: 'INVALID_ROLE',
          message: 'نوع الحساب المسجل في قاعدة البيانات غير معروف. يرجى التواصل مع إدارة الأكاديمية.',
        };
      }

      return { ok: true, profile: normalized };
    } catch (err) {
      return {
        ok: false,
        code: 'QUERY_ERROR',
        message: formatSupabaseErrorArabic(err) || 'تعذر الاتصال بقاعدة البيانات لتحميل الملف الشخصي.',
      };
    }
  }, []);

  // Initialize Supabase Auth listener
  useEffect(() => {
    let mounted = true;
    let initComplete = false;
    let unsubscribe: (() => void) | null = null;

    const applyProfileResult = (result: ProfileLoadResult) => {
      if (!mounted) return;
      if (result.ok && result.profile) {
        setProfile(result.profile);
        setProfileError(null);
        void loadWorkspaceData(result.profile);
      } else {
        setProfile(null);
        setProfileError(result.message || 'تعذر تحميل بيانات الحساب.');
        clearWorkspaceState();
      }
    };

    const initAuth = async () => {
      const supabase = await getSupabaseClient();
      if (!mounted) return;
      if (!supabase) {
        setSupabaseConfigured(false);
        setAuthLoading(false);
        return;
      }

      setSupabaseConfigured(true);

      const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
        if (!mounted) return;
        const nextToken = nextSession?.access_token || null;
        const nextUserId = nextSession?.user?.id || null;

        setAccessToken(nextToken);

        if (!nextUserId) {
          sessionUserIdRef.current = null;
          setProfile(null);
          setProfileError(null);
          clearWorkspaceState();
          return;
        }

        // Initial session is resolved below before authLoading becomes false
        if (!initComplete && event === 'INITIAL_SESSION') {
          return;
        }

        // Avoid redundant flashes on token refresh when the same user is already loaded
        if (event === 'TOKEN_REFRESHED' && sessionUserIdRef.current === nextUserId) {
          return;
        }

        sessionUserIdRef.current = nextUserId;
        void loadProfileForUser(nextUserId).then(applyProfileResult);
      });
      unsubscribe = () => listener.subscription.unsubscribe();

      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const currentSession = sessionData.session;

        if (mounted && currentSession?.user) {
          sessionUserIdRef.current = currentSession.user.id;
          setAccessToken(currentSession.access_token);
          const result = await loadProfileForUser(currentSession.user.id);
          applyProfileResult(result);
        } else if (mounted) {
          sessionUserIdRef.current = null;
          setAccessToken(null);
          setProfile(null);
          setProfileError(null);
        }
      } catch (err) {
        if (mounted) {
          setProfileError(formatSupabaseErrorArabic(err));
        }
      } finally {
        initComplete = true;
        if (mounted) setAuthLoading(false);
      }
    };

    void initAuth();
    return () => {
      mounted = false;
      if (unsubscribe) unsubscribe();
    };
  }, [clearWorkspaceState, loadProfileForUser, loadWorkspaceData]);

  const refreshSessionData = useCallback(async () => {
    const supabase = await getSupabaseClient();
    if (!supabase) return;

    let targetUserId = sessionUserIdRef.current || profile?.id || null;
    if (!targetUserId) {
      const { data } = await supabase.auth.getSession();
      targetUserId = data.session?.user?.id || null;
      if (data.session?.access_token) {
        setAccessToken(data.session.access_token);
      }
    }
    if (!targetUserId) return;

    sessionUserIdRef.current = targetUserId;
    const result = await loadProfileForUser(targetUserId);
    if (result.ok && result.profile) {
      setProfile(result.profile);
      setProfileError(null);
      await loadWorkspaceData(result.profile);
    } else {
      setProfile(null);
      setProfileError(result.message || 'تعذر تحميل بيانات الحساب.');
      clearWorkspaceState();
    }
  }, [clearWorkspaceState, loadProfileForUser, loadWorkspaceData, profile]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const supabase = await getSupabaseClient();
      if (!supabase) {
        return {
          ok: false,
          error: 'إعدادات Supabase غير مكتملة بعد. يرجى إضافة متغيرات البيئة أولاً.',
        };
      }
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (error || !data.user || !data.session) {
        return { ok: false, error: formatSupabaseErrorArabic(error) };
      }

      sessionUserIdRef.current = data.user.id;
      setAccessToken(data.session.access_token);
      const result = await loadProfileForUser(data.user.id);
      if (!result.ok || !result.profile) {
        if (result.code === 'NOT_FOUND' || result.code === 'INVALID_ROLE') {
          await supabase.auth.signOut();
          sessionUserIdRef.current = null;
          setAccessToken(null);
          setProfile(null);
          setProfileError(null);
        } else {
          setProfile(null);
          setProfileError(result.message || 'تعذر تحميل بيانات الحساب.');
        }
        return {
          ok: false,
          error: result.message || 'تعذر تحميل بيانات الحساب.',
        };
      }

      const prof = result.profile;
      setProfile(prof);
      setProfileError(null);
      await loadWorkspaceData(prof);

      navigate(getDashboardRouteForRole(prof.role));

      return { ok: true, profile: prof };
    },
    [loadProfileForUser, loadWorkspaceData, navigate]
  );

  const signOut = useCallback(async () => {
    const supabase = await getSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    sessionUserIdRef.current = null;
    setProfile(null);
    setProfileError(null);
    setAccessToken(null);
    clearWorkspaceState();
    setActiveClassroomLesson(null);
    navigate('home');
  }, [clearWorkspaceState, navigate]);

  const resetPassword = useCallback(async (email: string) => {
    const supabase = await getSupabaseClient();
    if (!supabase) {
      return { ok: false, error: 'إعدادات Supabase غير مكتملة بعد.' };
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: `${window.location.origin}/`,
    });
    if (error) {
      return { ok: false, error: formatSupabaseErrorArabic(error) };
    }
    return { ok: true };
  }, []);

  const updateOwnPassword = useCallback(async (newPassword: string) => {
    const supabase = await getSupabaseClient();
    if (!supabase) return { ok: false, error: 'إعدادات Supabase غير مكتملة.' };
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) return { ok: false, error: formatSupabaseErrorArabic(error) };
    return { ok: true };
  }, []);

  const updateOwnProfile = useCallback(
    async (payload: {
      fullName: string;
      phone: string;
      ageGroup?: string;
      learningLevel?: string;
      specialization?: string;
      bio?: string;
    }) => {
      if (!profile) return { ok: false, error: 'يرجى تسجيل الدخول أولاً.' };
      const supabase = await getSupabaseClient();
      if (!supabase) return { ok: false, error: 'إعدادات Supabase غير مكتملة.' };

      const { error } = await supabase
        .from('profiles')
        .update({
          full_name: payload.fullName.trim(),
          phone: payload.phone.trim(),
          age_group: payload.ageGroup?.trim() ?? profile.age_group,
          learning_level: payload.learningLevel?.trim() ?? profile.learning_level,
          specialization: payload.specialization?.trim() ?? profile.specialization,
          bio: payload.bio?.trim() ?? profile.bio,
        })
        .eq('id', profile.id);

      if (error) return { ok: false, error: formatSupabaseErrorArabic(error) };
      await refreshSessionData();
      return { ok: true };
    },
    [profile, refreshSessionData]
  );

  // Registration & Invites
  const registerStudent = useCallback(
    async (payload: {
      fullName: string;
      email: string;
      password: string;
      confirmPassword: string;
      phone: string;
      ageGroup?: string;
      learningLevel?: string;
    }) => {
      try {
        const res = await fetch('/api/auth/register-student', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as { success?: boolean; message?: string };
        if (!res.ok) {
          return { ok: false, error: data.message || 'تعذر إنشاء حساب الطالب.' };
        }
        return {
          ok: true,
          message:
            data.message ||
            'تم إنشاء حسابك بنجاح. حسابك الآن قيد المراجعة، وسيتم تفعيل حسابك بعد موافقة المدرس.',
        };
      } catch {
        return { ok: false, error: 'تعذر الاتصال بالخادم. يرجى المحاولة لاحقاً.' };
      }
    },
    []
  );

  const verifyTeacherInvite = useCallback(async (token: string) => {
    try {
      const res = await fetch(`/api/invitations/verify?token=${encodeURIComponent(token)}`);
      const data = (await res.json()) as {
        valid?: boolean;
        invitation?: { email: string; invitedName: string; expiresAt: string };
        message?: string;
      };
      if (!res.ok || !data.valid || !data.invitation) {
        return { valid: false, error: data.message || 'رابط الدعوة غير صالح.' };
      }
      return { valid: true, invitation: data.invitation };
    } catch {
      return { valid: false, error: 'تعذر التحقق من رابط الدعوة حالياً.' };
    }
  }, []);

  const registerTeacherWithInvite = useCallback(
    async (payload: {
      inviteToken: string;
      fullName: string;
      email: string;
      phone: string;
      specialization: string;
      bio: string;
      password: string;
      confirmPassword: string;
    }) => {
      try {
        const res = await fetch('/api/auth/register-teacher', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as { success?: boolean; message?: string };
        if (!res.ok) {
          return { ok: false, error: data.message || 'تعذر إنشاء حساب المدرس.' };
        }
        return { ok: true, message: data.message || 'تم تفعيل حساب المدرس بنجاح.' };
      } catch {
        return { ok: false, error: 'تعذر الاتصال بالخادم. يرجى المحاولة لاحقاً.' };
      }
    },
    []
  );

  // Teacher Actions
  const decideStudentAccount = useCallback(
    async (
      studentId: string,
      action: 'approve' | 'reject' | 'suspend' | 'reactivate',
      note: string
    ) => {
      const res = await apiFetch(`/api/teacher/students/${encodeURIComponent(studentId)}/decision`, {
        method: 'POST',
        body: JSON.stringify({ action, note }),
      });
      const data = (await res.json()) as { message?: string };
      if (!res.ok) return { ok: false, error: data.message || 'تعذر تنفيذ القرار.' };
      await refreshSessionData();
      return { ok: true };
    },
    [apiFetch, refreshSessionData]
  );

  const createTeacherInvitation = useCallback(
    async (email: string, invitedName: string, expiresInDays = 7) => {
      const res = await apiFetch('/api/teacher/invitations', {
        method: 'POST',
        body: JSON.stringify({ email, invitedName, expiresInDays }),
      });
      const data = (await res.json()) as {
        inviteUrl?: string;
        message?: string;
      };
      if (!res.ok) return { ok: false, error: data.message || 'تعذر إنشاء الدعوة.' };
      await refreshSessionData();
      return { ok: true, inviteUrl: data.inviteUrl, message: data.message };
    },
    [apiFetch, refreshSessionData]
  );

  const revokeTeacherInvitation = useCallback(
    async (id: string) => {
      const res = await apiFetch(`/api/teacher/invitations/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const data = (await res.json()) as { message?: string };
      if (!res.ok) return { ok: false, error: data.message || 'تعذر إلغاء الدعوة.' };
      await refreshSessionData();
      return { ok: true };
    },
    [apiFetch, refreshSessionData]
  );

  const approveEnrollment = useCallback(
    async (
      enrollmentId: string,
      payload: {
        teacherId?: string;
        amountPaidEgp?: number;
        paymentMethod?: string;
        referenceNote?: string;
        firstLessonDate?: string;
        firstLessonTime?: string;
        adminNote?: string;
      }
    ) => {
      const res = await apiFetch(`/api/teacher/enrollments/${encodeURIComponent(enrollmentId)}/approve`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { message?: string };
      if (!res.ok) return { ok: false, error: data.message || 'تعذر اعتماد طلب الالتحاق.' };
      await refreshSessionData();
      return { ok: true };
    },
    [apiFetch, refreshSessionData]
  );

  const updateEnrollmentStatus = useCallback(
    async (enrollmentId: string, status: 'rejected' | 'suspended' | 'completed', note = '') => {
      const res = await apiFetch(`/api/teacher/enrollments/${encodeURIComponent(enrollmentId)}/status`, {
        method: 'POST',
        body: JSON.stringify({ status, note }),
      });
      const data = (await res.json()) as { message?: string };
      if (!res.ok) return { ok: false, error: data.message || 'تعذر تحديث حالة الاشتراك.' };
      await refreshSessionData();
      return { ok: true };
    },
    [apiFetch, refreshSessionData]
  );

  const createLesson = useCallback(
    async (payload: {
      enrollmentId?: string;
      courseId: CourseId;
      studentId?: string;
      studentIds: string[];
      lessonType: 'one_to_one' | 'group';
      lessonTitle: string;
      lessonNumber?: number;
      dateLabel: string;
      timeLabel: string;
      durationMinutes?: number;
    }) => {
      const res = await apiFetch('/api/teacher/lessons', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { message?: string };
      if (!res.ok) return { ok: false, error: data.message || 'تعذر جدولة الحصة.' };
      await refreshSessionData();
      return { ok: true };
    },
    [apiFetch, refreshSessionData]
  );

  const completeLesson = useCallback(
    async (
      lessonId: string,
      payload: {
        attendanceStatus: 'present' | 'absent';
        tajweedNote?: string;
        nextAssignment?: string;
        evaluationScore?: string;
      }
    ) => {
      const res = await apiFetch(`/api/teacher/lessons/${encodeURIComponent(lessonId)}/complete`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { message?: string };
      if (!res.ok) return { ok: false, error: data.message || 'تعذر إتمام الحصة.' };
      await refreshSessionData();
      return { ok: true };
    },
    [apiFetch, refreshSessionData]
  );

  const createCourseMaterial = useCallback(
    async (
      payload: {
        courseId: CourseId;
        title: string;
        lessonOrder: number;
        materialType: CourseMaterialKind;
        summary: string;
        contentUrl?: string;
        published: boolean;
      },
      file?: File | null
    ) => {
      const supabase = await getSupabaseClient();
      if (!supabase || !profile) return { ok: false, error: 'يجب تسجيل الدخول كمدرس معتمد.' };

      let storagePath = '';
      if (file) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        storagePath = `${payload.courseId}/${Date.now()}_${safeName}`;
        const { error: uploadErr } = await supabase.storage
          .from('course-materials')
          .upload(storagePath, file, { upsert: false });
        if (uploadErr) {
          return { ok: false, error: formatSupabaseErrorArabic(uploadErr) };
        }
      }

      const { error } = await supabase.from('course_materials').insert({
        course_id: payload.courseId,
        title: payload.title.trim(),
        lesson_order: payload.lessonOrder,
        material_type: payload.materialType,
        summary: payload.summary.trim(),
        content_url: payload.contentUrl?.trim() || '',
        storage_path: storagePath,
        published: payload.published,
        created_by: profile.id,
      });

      if (error) return { ok: false, error: formatSupabaseErrorArabic(error) };
      await refreshSessionData();
      return { ok: true };
    },
    [profile, refreshSessionData]
  );

  const deleteCourseMaterial = useCallback(
    async (material: CourseRestrictedMaterial) => {
      const supabase = await getSupabaseClient();
      if (!supabase) return { ok: false, error: 'إعدادات Supabase غير مكتملة.' };
      if (material.storage_path) {
        await supabase.storage.from('course-materials').remove([material.storage_path]);
      }
      const { error } = await supabase.from('course_materials').delete().eq('id', material.id);
      if (error) return { ok: false, error: formatSupabaseErrorArabic(error) };
      await refreshSessionData();
      return { ok: true };
    },
    [refreshSessionData]
  );

  const getMaterialSignedUrl = useCallback(async (storagePath: string) => {
    const supabase = await getSupabaseClient();
    if (!supabase || !storagePath) return null;
    const { data, error } = await supabase.storage
      .from('course-materials')
      .createSignedUrl(storagePath, 300);
    if (error || !data?.signedUrl) return null;
    return data.signedUrl;
  }, []);

  const loadCourseMaterialsForCourse = useCallback(async (courseId: CourseId) => {
    const supabase = await getSupabaseClient();
    if (!supabase) return [];
    const { data, error } = await supabase
      .from('course_materials')
      .select('*')
      .eq('course_id', courseId)
      .order('lesson_order', { ascending: true });
    if (error || !data) return [];
    return data as CourseRestrictedMaterial[];
  }, []);

  const updateInquiryStatus = useCallback(
    async (id: string, status: ContactInquiry['status'], replyNote = '') => {
      const supabase = await getSupabaseClient();
      if (!supabase || !profile) return { ok: false, error: 'غير مصرح.' };
      const { error } = await supabase
        .from('contact_inquiries')
        .update({ status, reply_note: replyNote, handled_by: profile.id })
        .eq('id', id);
      if (error) return { ok: false, error: formatSupabaseErrorArabic(error) };
      await refreshSessionData();
      return { ok: true };
    },
    [profile, refreshSessionData]
  );

  const submitEnrollmentRequest = useCallback(
    async (payload: {
      courseId: CourseId;
      preferredTime: string;
      preferredDays: string[];
      levelNote: string;
    }) => {
      const res = await apiFetch('/api/enrollments', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { message?: string };
      if (!res.ok) return { ok: false, error: data.message || 'تعذر إرسال طلب الالتحاق.' };
      await refreshSessionData();
      return { ok: true };
    },
    [apiFetch, refreshSessionData]
  );

  const submitInquiry = useCallback(
    async (payload: {
      senderName: string;
      senderEmail: string;
      senderPhone: string;
      subject: string;
      message: string;
    }) => {
      try {
        const res = await fetch('/api/inquiries', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as { message?: string };
        if (!res.ok) return { ok: false, error: data.message || 'تعذر إرسال الرسالة.' };
        return { ok: true, message: data.message };
      } catch {
        return { ok: false, error: 'تعذر الاتصال بالخادم.' };
      }
    },
    []
  );

  const markNotificationRead = useCallback(async (id: string) => {
    const supabase = await getSupabaseClient();
    if (!supabase) return;
    await supabase.from('notifications').update({ is_read: true }).eq('id', id);
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
  }, []);

  // Overlays
  const openEnrollmentDrawer = useCallback((courseId?: CourseId) => {
    if (courseId) setEnrollmentDrawerCourseId(courseId);
    setEnrollmentDrawerOpen(true);
  }, []);

  const closeEnrollmentDrawer = useCallback(() => setEnrollmentDrawerOpen(false), []);
  const openClassroomModal = useCallback((lesson: LessonSession) => setActiveClassroomLesson(lesson), []);
  const closeClassroomModal = useCallback(() => setActiveClassroomLesson(null), []);

  // Agora calls
  const refreshAgoraToken = useCallback(
    async (lessonId: string, streamKind: 'main' | 'screen' = 'main') => {
      return apiFetch('/api/agora/token', {
        method: 'POST',
        body: JSON.stringify({
          lessonId,
          streamKind,
          channelName: activeClassroomLesson?.agoraChannel || `iqra_${lessonId}`,
          participantId: profile?.id || `guest_${Date.now()}`,
          roleInLesson: profile?.role === 'teacher' ? 'teacher' : 'student',
          lessonType: activeClassroomLesson?.lessonType || 'one_to_one',
        }),
      });
    },
    [activeClassroomLesson, apiFetch, profile]
  );

  const getClassroomToken = useCallback(
    async (
      lessonId: string,
      streamKind: 'main' | 'screen' = 'main',
      _options?: {
        channelName?: string;
        participantId?: string;
        roleInLesson?: string;
        lessonType?: string;
      }
    ): Promise<AgoraTokenResponse> => {
      const res = await refreshAgoraToken(lessonId, streamKind);
      const data = (await res.json()) as AgoraTokenResponse & { code?: string; message?: string };
      if (!res.ok) {
        const err = new Error(data.message || 'تعذر إصدار رمز البث الآمن.');
        (err as Error & { code?: string }).code = data.code;
        throw err;
      }
      return data;
    },
    [refreshAgoraToken]
  );

  const reportAgoraUsage = useCallback(
    async (lessonId: string, minutesDelta: number, sessionEnded: boolean) => {
      try {
        const res = await apiFetch('/api/agora/usage', {
          method: 'POST',
          body: JSON.stringify({ lessonId, minutesDelta, sessionEnded }),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            usage?: {
              monthKey: string;
              usedMinutes: number;
              monthlyLimitMinutes: number;
              sessionsCount: number;
              alertThresholdPercent: number;
              hardStopEnabled: boolean;
            };
          };
          if (data.usage) {
            setAgoraUsage({
              monthKey: data.usage.monthKey,
              usedMinutes: data.usage.usedMinutes,
              monthlyLimitMinutes: data.usage.monthlyLimitMinutes,
              totalSessionsCount: data.usage.sessionsCount,
              alertThresholdPercent: data.usage.alertThresholdPercent,
              hardStopEnabled: data.usage.hardStopEnabled,
            });
          }
        }
      } catch {
        // non-fatal
      }
    },
    [apiFetch]
  );

  // Quran Progress + Supabase Sync
  const saveSurahProgress = useCallback(
    (surahNumber: number, update: Partial<SurahProgress>) => {
      setQuranProgress((prev) => {
        const existing = prev[surahNumber] || {
          status: 'not_started' as const,
          repetitions: 0,
          memorizedAyahs: [],
          revisionAyahs: [],
        };
        const merged: SurahProgress = {
          ...existing,
          ...update,
        };
        const next = { ...prev, [surahNumber]: merged };
        writeLocalJson(QURAN_PROGRESS_KEY, next);
        if (profile && profile.account_status === 'approved') {
          void getSupabaseClient().then((supabase) => {
            if (!supabase) return;
            void supabase.from('quran_progress').upsert({
              user_id: profile.id,
              surah_number: surahNumber,
              status: merged.status,
              repetitions: merged.repetitions,
              memorized_ayahs: merged.memorizedAyahs || [],
              revision_ayahs: merged.revisionAyahs || [],
              last_practiced: merged.lastPracticed || new Date().toISOString(),
            });
          });
        }
        return next;
      });
    },
    [profile]
  );

  const updateQuranState = useCallback(
    (patch: Partial<QuranUserState>) => {
      setQuranState((prev) => {
        const next: QuranUserState = {
          ...prev,
          ...patch,
          updatedAt: new Date().toISOString(),
        };
        writeLocalJson(QURAN_STATE_KEY, next);
        if (profile && profile.account_status === 'approved') {
          void getSupabaseClient().then((supabase) => {
            if (!supabase) return;
            void supabase.from('quran_state').upsert({
              user_id: profile.id,
              last_surah: next.lastSurah,
              last_ayah: next.lastAyah,
              last_page: next.lastPage,
              last_juz: next.lastJuz,
              reciter_id: next.reciterId,
              repeat_count: next.repeatCount,
              pause_seconds: next.pauseSeconds,
              loop_mode: next.loopMode,
              range_start: next.rangeStart,
              range_end: next.rangeEnd,
              target_verses_per_day: next.targetVersesPerDay,
              completed_today: next.completedToday,
              last_goal_date: next.lastGoalDate,
              streak_days: next.streakDays,
              active_dates: next.activeDates,
            });
          });
        }
        return next;
      });
    },
    [profile]
  );

  const recordVersePractice = useCallback(
    (surahNumber: number, ayahNumber: number) => {
      const today = getTodayIsoDate();
      setQuranState((prev) => {
        const isSameDay = prev.lastGoalDate === today;
        const completedToday = isSameDay ? prev.completedToday + 1 : 1;
        const activeDates = prev.activeDates.includes(today)
          ? prev.activeDates
          : [...prev.activeDates.slice(-60), today];
        const next: QuranUserState = {
          ...prev,
          lastSurah: surahNumber,
          lastAyah: ayahNumber,
          completedToday,
          lastGoalDate: today,
          activeDates,
          streakDays: activeDates.length,
          updatedAt: new Date().toISOString(),
        };
        writeLocalJson(QURAN_STATE_KEY, next);
        if (profile && profile.account_status === 'approved') {
          void getSupabaseClient().then((supabase) => {
            if (!supabase) return;
            void supabase.from('quran_state').upsert({
              user_id: profile.id,
              last_surah: next.lastSurah,
              last_ayah: next.lastAyah,
              last_page: next.lastPage,
              last_juz: next.lastJuz,
              reciter_id: next.reciterId,
              repeat_count: next.repeatCount,
              pause_seconds: next.pauseSeconds,
              loop_mode: next.loopMode,
              range_start: next.rangeStart,
              range_end: next.rangeEnd,
              target_verses_per_day: next.targetVersesPerDay,
              completed_today: next.completedToday,
              last_goal_date: next.lastGoalDate,
              streak_days: next.streakDays,
              active_dates: next.activeDates,
            });
          });
        }
        return next;
      });

      const current = quranProgress[surahNumber] || {
        status: 'in_progress' as const,
        repetitions: 0,
        memorizedAyahs: [],
        revisionAyahs: [],
      };
      saveSurahProgress(surahNumber, {
        ...current,
        status: current.status === 'not_started' ? 'in_progress' : current.status,
        repetitions: current.repetitions + 1,
        lastPracticed: new Date().toISOString(),
      });
    },
    [profile, quranProgress, saveSurahProgress]
  );

  const toggleMemorizedAyah = useCallback(
    (surahNumber: number, ayahNumber: number, totalAyahs?: number) => {
      const current = quranProgress[surahNumber] || {
        status: 'in_progress' as const,
        repetitions: 0,
        memorizedAyahs: [],
        revisionAyahs: [],
      };
      const existing = current.memorizedAyahs || [];
      const nextAyahs = existing.includes(ayahNumber)
        ? existing.filter((a) => a !== ayahNumber)
        : [...existing, ayahNumber].sort((a, b) => a - b);
      const isComplete = Boolean(totalAyahs && nextAyahs.length >= totalAyahs);
      saveSurahProgress(surahNumber, {
        ...current,
        status: isComplete ? 'memorized' : nextAyahs.length > 0 ? 'in_progress' : 'not_started',
        memorizedAyahs: nextAyahs,
        lastPracticed: new Date().toISOString(),
      });
    },
    [quranProgress, saveSurahProgress]
  );

  const toggleRevisionAyah = useCallback(
    (surahNumber: number, ayahNumber: number) => {
      const current = quranProgress[surahNumber] || {
        status: 'in_progress' as const,
        repetitions: 0,
        memorizedAyahs: [],
        revisionAyahs: [],
      };
      const existing = current.revisionAyahs || [];
      const nextAyahs = existing.includes(ayahNumber)
        ? existing.filter((a) => a !== ayahNumber)
        : [...existing, ayahNumber].sort((a, b) => a - b);
      saveSurahProgress(surahNumber, {
        ...current,
        revisionAyahs: nextAyahs,
        lastPracticed: new Date().toISOString(),
      });
    },
    [quranProgress, saveSurahProgress]
  );

  const addQuranBookmark = useCallback(
    (entry: Omit<QuranBookmark, 'id' | 'createdAt'>) => {
      const item: QuranBookmark = {
        ...entry,
        id: `bm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        createdAt: new Date().toISOString(),
      };
      setQuranBookmarks((prev) => {
        const next = [item, ...prev];
        writeLocalJson(QURAN_BOOKMARKS_KEY, next);
        return next;
      });
      if (profile && profile.account_status === 'approved') {
        void getSupabaseClient().then((supabase) => {
          if (!supabase) return;
          void supabase.from('quran_bookmarks').insert({
            id: item.id,
            user_id: profile.id,
            surah_number: item.surahNumber,
            ayah_number_in_surah: item.ayahNumberInSurah,
            page: item.page,
            juz: item.juz,
            label: item.label,
            created_at: item.createdAt,
          });
        });
      }
    },
    [profile]
  );

  const removeQuranBookmark = useCallback(
    (id: string) => {
      setQuranBookmarks((prev) => {
        const next = prev.filter((b) => b.id !== id);
        writeLocalJson(QURAN_BOOKMARKS_KEY, next);
        return next;
      });
      if (profile && profile.account_status === 'approved') {
        void getSupabaseClient().then((supabase) => {
          if (!supabase) return;
          void supabase.from('quran_bookmarks').delete().eq('id', id).eq('user_id', profile.id);
        });
      }
    },
    [profile]
  );

  const addQuranRevision = useCallback(
    (entry: Omit<QuranRevisionEntry, 'id' | 'reviewedAt'>) => {
      const item: QuranRevisionEntry = {
        ...entry,
        id: `rev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        reviewedAt: new Date().toISOString(),
      };
      setQuranRevisions((prev) => {
        const next = [item, ...prev];
        writeLocalJson(QURAN_REVISIONS_KEY, next);
        return next;
      });
      if (profile && profile.account_status === 'approved') {
        void getSupabaseClient().then((supabase) => {
          if (!supabase) return;
          void supabase.from('quran_revisions').insert({
            id: item.id,
            user_id: profile.id,
            surah_number: item.surahNumber,
            from_ayah: item.fromAyah,
            to_ayah: item.toAyah,
            quality: item.quality,
            notes: item.notes || '',
            reviewed_at: item.reviewedAt,
          });
        });
      }
    },
    [profile]
  );

  const removeQuranRevision = useCallback(
    (id: string) => {
      setQuranRevisions((prev) => {
        const next = prev.filter((r) => r.id !== id);
        writeLocalJson(QURAN_REVISIONS_KEY, next);
        return next;
      });
      if (profile && profile.account_status === 'approved') {
        void getSupabaseClient().then((supabase) => {
          if (!supabase) return;
          void supabase.from('quran_revisions').delete().eq('id', id).eq('user_id', profile.id);
        });
      }
    },
    [profile]
  );

  return (
    <AcademyContext.Provider
      value={{
        route,
        selectedCourseId,
        navigate,
        focusLoginCard,
        courses: COURSES,
        coursesCatalog: COURSES,
        authLoading,
        supabaseConfigured,
        accessToken,
        profile,
        profileError,
        isAuthenticated,
        isApprovedTeacher,
        isApprovedStudent,
        isPendingStudent,
        signIn,
        signOut,
        resetPassword,
        updateOwnPassword,
        updateOwnProfile,
        refreshSessionData,
        registerStudent,
        verifyTeacherInvite,
        registerTeacherWithInvite,
        dataLoading,
        students,
        teachers,
        relationships,
        invitations,
        approvalLogs,
        enrollments,
        courseAccess,
        courseMaterials,
        lessons,
        payments,
        inquiries,
        notifications,
        auditLogs,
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
        getMaterialSignedUrl,
        loadCourseMaterialsForCourse,
        updateInquiryStatus,
        submitEnrollmentRequest,
        submitInquiry,
        markNotificationRead,
        enrollmentDrawerOpen,
        enrollmentDrawerCourseId,
        openEnrollmentDrawer,
        closeEnrollmentDrawer,
        activeClassroomLesson,
        openClassroomModal,
        closeClassroomModal,
        closeClassroom: closeClassroomModal,
        agoraStatusLoaded,
        agoraConfigured,
        fetchAgoraStatus,
        refreshAgoraToken,
        getClassroomToken,
        reportAgoraUsage,
        reportAgoraUsageMinutes: reportAgoraUsage,
        quranProgress,
        surahProgress: quranProgress,
        quranState,
        quranBookmarks,
        quranRevisions,
        quranSyncMode,
        saveSurahProgress,
        updateSurahProgress: saveSurahProgress,
        updateQuranState,
        recordVersePractice,
        toggleMemorizedAyah,
        toggleAyahMemorized: toggleMemorizedAyah,
        toggleRevisionAyah,
        toggleAyahRevision: toggleRevisionAyah,
        addQuranBookmark,
        removeQuranBookmark,
        addQuranRevision,
        logQuranRevision: addQuranRevision,
        removeQuranRevision,
      }}
    >
      {children}
    </AcademyContext.Provider>
  );
};

export function useAcademy(): AcademyContextValue {
  const ctx = useContext(AcademyContext);
  if (!ctx) {
    throw new Error('useAcademy must be used inside AcademyProvider');
  }
  return ctx;
}
