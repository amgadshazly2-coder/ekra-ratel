export type PageRoute =
  | 'home'
  | 'about'
  | 'courses'
  | 'course-detail'
  | 'auth'
  | 'register'
  | 'student-dashboard'
  | 'teacher-dashboard'
  | 'admin-dashboard'
  | 'quran'
  | 'contact'
  | 'secret-admin-setup';

export type CourseId = 'noor-albayan' | 'tuhfat-alatfal' | 'tajweed-correction';

export type UserRole = 'student' | 'teacher' | 'admin' | 'super_admin';

export type AccountStatus = 'pending' | 'approved' | 'suspended';

export type AdminPermission =
  | 'manage_students'
  | 'manage_teachers'
  | 'manage_courses'
  | 'manage_enrollments'
  | 'manage_payments'
  | 'manage_schedule'
  | 'manage_inquiries'
  | 'manage_accounts'
  | 'view_audit'
  | 'manage_settings';

export const ADMIN_PERMISSION_LIST: {
  key: AdminPermission;
  label: string;
  description: string;
}[] = [
  {
    key: 'manage_enrollments',
    label: 'إدارة طلبات الالتحاق',
    description: 'مراجعة واعتماد ورفض طلبات الالتحاق وإسناد المعلمين وتفعيل الاشتراكات',
  },
  {
    key: 'manage_students',
    label: 'إدارة الطلاب',
    description: 'استعراض حسابات الطلاب وتحديث بياناتهم وتفعيلها أو إيقافها',
  },
  {
    key: 'manage_teachers',
    label: 'إدارة المعلمين',
    description: 'مراجعة طلبات المعلمين وجدولة المقابلات وإنشاء وإدارة حسابات المعلمين',
  },
  {
    key: 'manage_schedule',
    label: 'إدارة الفصول والحلقات',
    description: 'جدولة الحصص المباشرة ومتابعة غرف Agora وحصة الاستهلاك الشهرية',
  },
  {
    key: 'manage_payments',
    label: 'إدارة المدفوعات اليدوية',
    description: 'تسجيل المدفوعات اليدوية وتفعيل أو تعليق اشتراكات الدورات',
  },
  {
    key: 'manage_courses',
    label: 'إدارة الدورات والمواد',
    description: 'مزامنة الدورات وتفعيلها وإضافة أو حذف المواد التعليمية المحمية',
  },
  {
    key: 'manage_inquiries',
    label: 'إدارة الرسائل والاستفسارات',
    description: 'متابعة رسائل صفحة التواصل وتحديث حالة الرد',
  },
  {
    key: 'manage_accounts',
    label: 'إدارة الحسابات والدعوات',
    description: 'إدارة حسابات المعلمين والطلاب وإصدار دعوات المعلمين',
  },
  {
    key: 'view_audit',
    label: 'عرض سجل التدقيق',
    description: 'الاطلاع على سجل العمليات الإدارية والتدقيق الأمني',
  },
  {
    key: 'manage_settings',
    label: 'إدارة إعدادات المنصة',
    description: 'تحديث إعدادات الأكاديمية وحصة البث وأدوات الصيانة',
  },
];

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

export interface UserProfileRecord {
  uid: string;
  name: string;
  username?: string;
  email?: string;
  role: UserRole;
  active: boolean;
  mustChangePassword: boolean;
  permissions: AdminPermission[];
  accountStatus: AccountStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface UserPrivateInfoRecord {
  uid: string;
  email: string;
  phone: string;
  username?: string;
  ageGroup?: string;
  learningLevel?: string;
}

export type EnrollmentStatus =
  | 'pending_review'
  | 'approved_assigned'
  | 'suspended'
  | 'rejected'
  | 'completed';

export type PaymentStatus = 'unpaid' | 'paid_manual';

export interface StudentEnrollment {
  id: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  studentPhone: string;
  ageGroup: string;
  courseId: CourseId;
  currentLevel: string;
  preferredSchedule: string;
  notes: string;
  status: EnrollmentStatus;
  assignedTeacherId?: string;
  assignedTeacherName?: string;
  totalLessonsAllocated: number;
  lessonsCompleted: number;
  remainingLessons: number;
  paymentStatus: PaymentStatus;
  accessActive?: boolean;
  subscriptionStartAt?: string;
  subscriptionExpiresAt?: string;
  firstLessonDate?: string;
  firstLessonTime?: string;
  createdAt: string;
  updatedAt?: string;
}

export type TeacherApplicationStatus =
  | 'pending_interview'
  | 'interview_scheduled'
  | 'approved'
  | 'rejected';

export interface TeacherApplication {
  id: string;
  uid: string;
  fullName: string;
  email: string;
  phone: string;
  qualifications: string;
  experienceSummary: string;
  specialties: CourseId[];
  weeklyHours: string;
  recitationNote: string;
  availabilityWindows: string[];
  status: TeacherApplicationStatus;
  interviewDate?: string;
  createdAt: string;
  updatedAt?: string;
}

export type CourseAccessStatus = 'active' | 'suspended' | 'expired';

export interface CourseAccessGrant {
  id: string;
  studentId: string;
  courseId: CourseId;
  enrollmentId: string;
  assignedTeacherId?: string;
  assignedTeacherName?: string;
  status: CourseAccessStatus;
  paymentStatus: PaymentStatus;
  totalLessonsAllocated: number;
  lessonsCompleted: number;
  remainingLessons: number;
  startsAt?: string;
  expiresAt?: string;
  updatedByUid: string;
  updatedAt?: string;
}

export type CourseMaterialKind = 'lesson_guide' | 'audio_drill' | 'assignment' | 'quran_track';

export interface CourseRestrictedMaterial {
  id: string;
  courseId: CourseId;
  title: string;
  lessonOrder: number;
  materialType: CourseMaterialKind;
  summary: string;
  resourceUrl?: string;
  quranSurahNumber?: number;
  quranFromAyah?: number;
  quranToAyah?: number;
  published: boolean;
  updatedByUid: string;
  updatedAt?: string;
}

export type AcademyNotificationType =
  | 'teacher_application'
  | 'enrollment_request'
  | 'teacher_approved'
  | 'teacher_rejected'
  | 'enrollment_approved'
  | 'payment_verified'
  | 'system';

export interface AcademyNotification {
  id: string;
  recipientRole: UserRole;
  recipientUid: string;
  type: AcademyNotificationType;
  title: string;
  message: string;
  relatedCollection: string;
  relatedId: string;
  actorUid: string;
  read: boolean;
  createdAt: string;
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
  role: 'student' | 'teacher' | 'admin' | 'super_admin';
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
  roleInLesson: 'teacher' | 'student' | 'admin' | 'super_admin';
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

export type ManualPaymentMethod = 'cash' | 'bank_transfer' | 'vodafone_cash' | 'instapay';

export interface ManualPayment {
  id: string;
  enrollmentId: string;
  studentId: string;
  studentName: string;
  courseId: CourseId;
  amountEgp: number;
  paymentMethod: ManualPaymentMethod;
  referenceNote?: string;
  recordedByUid: string;
  recordedByEmail: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorUid: string;
  actorEmail: string;
  actionType: string;
  targetCollection: string;
  targetId: string;
  summary: string;
  createdAt: string;
}

export interface ContactInquiry {
  id: string;
  senderUid: string;
  name: string;
  contactInfo: string;
  topic: string;
  message: string;
  createdAt: string;
  replied: boolean;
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

export interface AuthSession {
  uid: string;
  username?: string;
  role: UserRole;
  name: string;
  email: string;
  emailVerified: boolean;
  active: boolean;
  mustChangePassword: boolean;
  permissions: AdminPermission[];
  accountStatus: AccountStatus;
  isSuperAdmin?: boolean;
}

export interface ManagedAccountRecord {
  uid: string;
  username?: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  active: boolean;
  mustChangePassword: boolean;
  permissions: AdminPermission[];
  accountStatus: AccountStatus;
  emailVerified: boolean;
  disabled: boolean;
  isSuperAdmin?: boolean;
  createdAt?: string;
  updatedAt?: string;
  teacherProfile?: {
    qualifications: string;
    experienceSummary: string;
    specialties: CourseId[];
    weeklyHours: string;
    availabilityWindows: string[];
    recitationNote: string;
    status: TeacherApplicationStatus;
  } | null;
}

export interface CreateManagedAccountPayload {
  username?: string;
  fullName: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
  role: 'teacher' | 'admin';
  provisioningMode?: 'direct_password' | 'setup_link';
  permissions?: AdminPermission[];
  mustChangePassword?: boolean;
  requiresApproval?: boolean;
  phone?: string;
  qualifications?: string;
  specialties?: CourseId[];
  experienceSummary?: string;
  weeklyHours?: string;
  availabilityWindows?: string[];
  recitationNote?: string;
}

export interface CreateManagedAccountResult {
  account: ManagedAccountRecord;
  passwordSetupLink?: string;
}

export interface UpdateManagedAccountPayload {
  accountStatus?: AccountStatus;
  active?: boolean;
  role?: UserRole;
  permissions?: AdminPermission[];
  mustChangePassword?: boolean;
  username?: string;
  email?: string;
  name?: string;
  fullName?: string;
  phone?: string;
  qualifications?: string;
  specialties?: CourseId[];
  experienceSummary?: string;
  weeklyHours?: string;
  availabilityWindows?: string[];
  recitationNote?: string;
  teacherStatus?: TeacherApplicationStatus;
}

export type InvitationStatus = 'pending' | 'accepted' | 'revoked' | 'expired';

export interface InvitationRecord {
  id: string;
  email: string;
  fullName: string;
  role: 'teacher' | 'admin';
  permissions?: AdminPermission[];
  status: InvitationStatus;
  createdByUid: string;
  createdByEmail: string;
  createdAt?: string;
  expiresAt?: string;
  acceptedAt?: string;
  acceptedByUid?: string;
  revokedAt?: string;
}

export interface CreateInvitationPayload {
  email: string;
  fullName: string;
  role: 'teacher' | 'admin';
  permissions?: AdminPermission[];
  expiresInHours?: number;
  phone?: string;
  qualifications?: string;
  specialties?: CourseId[];
}

export interface CreateInvitationResponse {
  invitation: InvitationRecord;
  activationUrl: string;
}

export interface VerifiedInvitationInfo {
  valid: boolean;
  email: string;
  fullName: string;
  role: 'teacher' | 'admin';
  permissions?: AdminPermission[];
  expiresAt: string;
}
