export type PageRoute =
  | 'home'
  | 'about'
  | 'courses'
  | 'course-detail'
  | 'quran'
  | 'contact'
  | 'register'
  | 'teacher-register'
  | 'student-dashboard'
  | 'teacher-dashboard';

export type CourseId = 'noor-albayan' | 'tuhfat-alatfal' | 'tajweed-correction';

/** Only two authoritative roles exist in the platform. */
export type UserRole = 'student' | 'teacher';

export type AccountStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export type CourseMaterialKind =
  | 'lesson_guide'
  | 'pdf_resource'
  | 'audio_drill'
  | 'assignment'
  | 'quran_track';

export interface ProfileRecord {
  id: string;
  email: string;
  full_name: string;
  phone: string;
  age_group: string;
  learning_level: string;
  role: UserRole;
  account_status: AccountStatus;
  specialization: string;
  bio: string;
  availability: string[];
  approved_by: string | null;
  approved_at: string | null;
  rejection_reason: string;
  created_at: string;
  updated_at: string;
}

export interface TeacherStudentRelationship {
  id: string;
  teacher_id: string;
  student_id: string;
  status: 'active' | 'paused' | 'ended';
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface TeacherInvitationRecord {
  id: string;
  email: string;
  invited_name: string;
  invited_by: string | null;
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  expires_at: string;
  used_at: string | null;
  used_by: string | null;
  created_at: string;
}

export interface StudentApprovalLog {
  id: string;
  student_id: string;
  decided_by: string | null;
  previous_status: AccountStatus;
  new_status: AccountStatus;
  note: string;
  created_at: string;
}

export interface Course {
  id: CourseId;
  title: string;
  subtitle: string;
  category: 'foundation' | 'tajweed-text' | 'recitation';
  categoryLabel: string;
  priceEgp: number;
  billingLabel: string;
  billingType: 'per_10_lessons' | 'monthly';
  totalLessons: number;
  lessonsCountText: string;
  lessonDurationMinutes: number;
  active?: boolean;
  targetAudience: string;
  image: string;
  summary: string;
  prerequisites: string;
  outcomes: string[];
  syllabus: {
    moduleNumber: string;
    title: string;
    topics: string;
  }[];
}

export interface CourseRestrictedMaterial {
  id: string;
  course_id: CourseId;
  title: string;
  lesson_order: number;
  material_type: CourseMaterialKind;
  summary: string;
  content_url: string;
  storage_path: string;
  published: boolean;
  created_by: string | null;
  created_at: string;
}

export interface StudentEnrollment {
  id: string;
  student_id: string;
  course_id: CourseId;
  teacher_id: string | null;
  preferred_time: string;
  preferred_days: string[];
  level_note: string;
  status: 'pending' | 'approved' | 'rejected' | 'suspended' | 'completed';
  total_lessons: number;
  remaining_lessons: number;
  price_egp: number;
  payment_status: 'unpaid' | 'partially_paid' | 'paid';
  admin_note: string;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CourseAccessGrant {
  id: string;
  student_id: string;
  course_id: CourseId;
  enrollment_id: string | null;
  access_status: 'active' | 'suspended' | 'expired';
  granted_by: string | null;
  granted_at: string;
  expires_at: string | null;
}

export interface ManualPayment {
  id: string;
  enrollment_id: string;
  student_id: string;
  amount_egp: number;
  currency: string;
  payment_method: string;
  reference_note: string;
  recorded_by: string | null;
  paid_at: string;
  created_at: string;
}

export interface ContactInquiry {
  id: string;
  sender_name: string;
  sender_email: string;
  sender_phone: string;
  subject: string;
  message: string;
  status: 'new' | 'read' | 'replied' | 'archived';
  handled_by: string | null;
  reply_note: string;
  created_at: string;
}

export interface AcademyNotification {
  id: string;
  user_id: string;
  title: string;
  body: string;
  type: string;
  is_read: boolean;
  link_route: string;
  created_at: string;
}

export interface AuditLogEntry {
  id: string;
  actor_id: string | null;
  action: string;
  target_type: string;
  target_id: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface JourneyStep {
  stepNumber: string;
  title: string;
  actorAction: string;
  systemOutcome: string;
  durationHint: string;
}

export interface RoleJourney {
  role: UserRole;
  roleTitle: string;
  summary: string;
  steps: JourneyStep[];
}

export type LessonType = 'one_to_one' | 'group';
export type LessonStatus = 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
export type AttendanceStatus = 'pending' | 'present' | 'absent';

export interface LessonSession {
  id: string;
  enrollmentId: string;
  studentId: string;
  studentIds?: string[];
  studentName: string;
  teacherId: string;
  teacherName: string;
  courseId: CourseId;
  lessonType?: LessonType;
  agoraChannel?: string;
  lessonTitle: string;
  lessonNumber: number;
  dateLabel: string;
  timeLabel: string;
  meetingUrl?: string;
  status: LessonStatus;
  attendanceStatus: AttendanceStatus;
  startedAt?: string;
  endedAt?: string;
  durationMinutes?: number;
  tajweedNote?: string;
  nextAssignment?: string;
  evaluationScore?: string;
  createdAt: string;
}

export interface LessonParticipant {
  uid: string;
  displayName: string;
  role: 'student' | 'teacher';
  state: 'waiting' | 'in_room' | 'left';
  audioEnabled: boolean;
  videoEnabled: boolean;
  screenSharing: boolean;
  joinedAt?: string;
  updatedAt?: string;
}

export interface LessonAttendanceRecord {
  lessonId: string;
  studentId: string;
  studentName: string;
  enrollmentId?: string;
  status: 'waiting' | 'joined' | 'present' | 'absent';
  durationMinutes: number;
  teacherNote?: string;
  recordedByUid: string;
  joinedAt?: string;
  leftAt?: string;
  updatedAt?: string;
}

export interface AgoraMonthlyUsage {
  monthKey: string;
  usedMinutes: number;
  monthlyLimitMinutes: number;
  totalSessionsCount: number;
  alertThresholdPercent: number;
  hardStopEnabled: boolean;
  updatedAt?: string;
}

export interface AgoraTokenResponse {
  token: string;
  appId: string;
  channelName: string;
  rtcAccount: string;
  lessonType: LessonType;
  roleInLesson: 'teacher' | 'student';
  expiresAt: string;
  usage: {
    monthKey: string;
    usedMinutes: number;
    monthlyLimitMinutes: number;
    freeTierCap: number;
    remainingMinutes: number;
    alertThresholdPercent: number;
    hardStopEnabled: boolean;
    usagePercent: number;
    sessionsCount: number;
  };
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
  category: string;
}

export type MemorizationStatus = 'not_started' | 'in_progress' | 'memorized';

export interface SurahProgress {
  status: MemorizationStatus;
  repetitions: number;
  memorizedAyahs?: number[];
  revisionAyahs?: number[];
  lastPracticed?: string;
}

export interface FullQuranVerse {
  number: number;
  numberInSurah: number;
  text: string;
  juz: number;
  page: number;
  hizbQuarter: number;
  sajda: boolean | { id?: number; recommended?: boolean; obligatory?: boolean };
}

export interface FullQuranSurah {
  number: number;
  name: string;
  englishName: string;
  revelationType: 'مكية' | 'مدنية';
  ayahCount: number;
  ayahs: FullQuranVerse[];
}

export interface FullQuranDataset {
  edition: string;
  surahCount: number;
  ayahCount: number;
  surahs: FullQuranSurah[];
}

export type QuranLoopMode = 'single' | 'range' | 'surah';

export interface QuranUserState {
  lastSurah: number;
  lastAyah: number;
  lastPage: number;
  lastJuz: number;
  reciterId: string;
  repeatCount: number;
  pauseSeconds: number;
  loopMode: QuranLoopMode;
  rangeStart: number;
  rangeEnd: number;
  targetVersesPerDay: number;
  completedToday: number;
  lastGoalDate: string;
  streakDays: number;
  activeDates: string[];
  updatedAt?: string;
}

export interface QuranBookmark {
  id: string;
  surahNumber: number;
  ayahNumberInSurah: number;
  page: number;
  juz: number;
  label: string;
  createdAt: string;
}

export type QuranRevisionQuality = 'excellent' | 'good' | 'needs_review';

export interface QuranRevisionEntry {
  id: string;
  surahNumber: number;
  fromAyah: number;
  toAyah: number;
  quality: QuranRevisionQuality;
  notes?: string;
  reviewedAt: string;
}

export interface Ayah {
  number: number;
  text: string;
  tajweedHints?: {
    rule: string;
    detail: string;
  }[];
}

export interface Surah {
  number: number;
  name: string;
  revelationType: 'مكية' | 'مدنية';
  ayahCount: number;
  summary: string;
  ayahs: Ayah[];
}
