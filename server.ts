import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { initializeApp, getApps, getApp, cert, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

const require = createRequire(import.meta.url);
const { RtcTokenBuilder, RtcRole } = require('agora-token') as {
  RtcTokenBuilder: {
    buildTokenWithUserAccount: (
      appId: string,
      appCertificate: string,
      channelName: string,
      account: string | number,
      role: number,
      tokenExpire: number,
      privilegeExpire: number
    ) => string;
  };
  RtcRole: {
    PUBLISHER: number;
    SUBSCRIBER: number;
  };
};

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8')) as {
  projectId: string;
  firestoreDatabaseId?: string;
};

const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
const FIRESTORE_DATABASE_ID = firebaseConfig.firestoreDatabaseId || '(default)';
const AGORA_FREE_TIER_CAP = 10000;
const USAGE_LEDGER_PATH = '/tmp/iqra_agora_usage.json';

function initAdminAppInstance() {
  if (getApps().length > 0) return getApp();
  const inlineOrPathSa = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (inlineOrPathSa) {
    const jsonString = inlineOrPathSa.startsWith('{')
      ? inlineOrPathSa
      : fs.readFileSync(path.resolve(process.cwd(), inlineOrPathSa), 'utf-8');
    return initializeApp({
      credential: cert(JSON.parse(jsonString)),
      projectId: FIREBASE_PROJECT_ID,
    });
  }
  const gacPath = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
  if (gacPath) {
    return initializeApp({
      credential: cert(JSON.parse(fs.readFileSync(path.resolve(process.cwd(), gacPath), 'utf-8'))),
      projectId: FIREBASE_PROJECT_ID,
    });
  }
  return initializeApp({
    credential: applicationDefault(),
    projectId: FIREBASE_PROJECT_ID,
  });
}

const adminApp = initAdminAppInstance();
const adminAuth = getAuth(adminApp);
const adminDb =
  FIRESTORE_DATABASE_ID && FIRESTORE_DATABASE_ID !== '(default)'
    ? getFirestore(adminApp, FIRESTORE_DATABASE_ID)
    : getFirestore(adminApp);

interface UsageMonthLedger {
  usedMinutes: number;
  sessionsCount: number;
  updatedAt: string;
}

type UsageLedgerStore = Record<string, UsageMonthLedger>;

function getCurrentMonthKey(): string {
  return new Date().toISOString().slice(0, 7);
}

function readLocalUsageStore(): UsageLedgerStore {
  try {
    if (fs.existsSync(USAGE_LEDGER_PATH)) {
      const raw = fs.readFileSync(USAGE_LEDGER_PATH, 'utf-8');
      return JSON.parse(raw) as UsageLedgerStore;
    }
  } catch {
    // ignore corrupt/empty store
  }
  return {};
}

function writeLocalUsageStore(store: UsageLedgerStore): void {
  try {
    fs.writeFileSync(USAGE_LEDGER_PATH, JSON.stringify(store, null, 2), 'utf-8');
  } catch {
    // non-fatal on ephemeral fs
  }
}

interface FirestoreFieldValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  timestampValue?: string;
  arrayValue?: { values?: FirestoreFieldValue[] };
}

interface FirestoreRestDoc {
  name?: string;
  fields?: Record<string, FirestoreFieldValue>;
}

function extractString(field: FirestoreFieldValue | undefined): string {
  return field?.stringValue ?? '';
}

function extractInt(field: FirestoreFieldValue | undefined, fallback = 0): number {
  if (field?.integerValue !== undefined) {
    const parsed = Number(field.integerValue);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  if (typeof field?.doubleValue === 'number') return Math.round(field.doubleValue);
  return fallback;
}

function extractBool(field: FirestoreFieldValue | undefined, fallback = true): boolean {
  return typeof field?.booleanValue === 'boolean' ? field.booleanValue : fallback;
}

function extractTimestampMs(field: FirestoreFieldValue | undefined): number | null {
  if (typeof field?.timestampValue === 'string' && field.timestampValue) {
    const parsed = Date.parse(field.timestampValue);
    return Number.isFinite(parsed) ? parsed : null;
  }
  if (typeof field?.stringValue === 'string' && field.stringValue) {
    const parsed = Date.parse(field.stringValue);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function extractStringArray(field: FirestoreFieldValue | undefined): string[] {
  const vals = field?.arrayValue?.values ?? [];
  return vals.map((v) => v.stringValue).filter((s): s is string => typeof s === 'string');
}

async function fetchFirestoreDocWithUserToken(
  docPath: string,
  idToken: string
): Promise<{ status: number; doc: FirestoreRestDoc | null }> {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    FIREBASE_PROJECT_ID
  )}/databases/${encodeURIComponent(FIRESTORE_DATABASE_ID)}/documents/${docPath}`;

  const resp = await fetch(url, {
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });

  if (!resp.ok) {
    return { status: resp.status, doc: null };
  }
  const json = (await resp.json()) as FirestoreRestDoc;
  return { status: 200, doc: json };
}

async function verifyCaller(req: express.Request): Promise<{
  uid: string;
  email: string;
  emailVerified: boolean;
  isAdminClaim: boolean;
  idToken: string;
}> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    throw Object.assign(new Error('مطلوب توثيق جلسة Firebase للوصول إلى الفصل الدراسي.'), {
      statusCode: 401,
      code: 'AUTH_REQUIRED',
    });
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken) {
    throw Object.assign(new Error('رمز التوثيق غير صالح.'), {
      statusCode: 401,
      code: 'AUTH_INVALID',
    });
  }

  let decoded;
  try {
    decoded = await adminAuth.verifyIdToken(idToken);
  } catch {
    throw Object.assign(new Error('تعذر التحقق من صلاحية جلسة Firebase؛ يرجى تسجيل الدخول مجدداً.'), {
      statusCode: 401,
      code: 'AUTH_INVALID',
    });
  }
  if (!decoded.email_verified) {
    throw Object.assign(new Error('يجب تفعيل البريد الإلكتروني قبل دخول الفصول المرئية.'), {
      statusCode: 403,
      code: 'EMAIL_NOT_VERIFIED',
    });
  }

  return {
    uid: decoded.uid,
    email: decoded.email || '',
    emailVerified: Boolean(decoded.email_verified),
    isAdminClaim: decoded.admin === true || decoded.role === 'admin',
    idToken,
  };
}

async function checkIsAdmin(
  uid: string,
  isAdminClaim: boolean,
  idToken: string
): Promise<boolean> {
  if (isAdminClaim) return true;
  const { status } = await fetchFirestoreDocWithUserToken(`admins/${encodeURIComponent(uid)}`, idToken);
  return status === 200;
}

async function getAuthoritativeUsage(idToken: string): Promise<{
  monthKey: string;
  usedMinutes: number;
  monthlyLimitMinutes: number;
  freeTierCap: number;
  remainingMinutes: number;
  alertThresholdPercent: number;
  hardStopEnabled: boolean;
  usagePercent: number;
  sessionsCount: number;
}> {
  const monthKey = getCurrentMonthKey();
  const store = readLocalUsageStore();
  const localEntry = store[monthKey] ?? { usedMinutes: 0, sessionsCount: 0, updatedAt: '' };

  const envLimitRaw = Number(process.env.AGORA_MONTHLY_LIMIT_MINUTES || 9500);
  const envLimit = Number.isFinite(envLimitRaw)
    ? Math.max(100, Math.min(AGORA_FREE_TIER_CAP, Math.round(envLimitRaw)))
    : 9500;

  let firestoreUsed = 0;
  let firestoreLimit = envLimit;
  let alertThresholdPercent = 80;
  let hardStopEnabled = true;
  let firestoreSessions = 0;

  try {
    const res = await fetchFirestoreDocWithUserToken(`agoraUsage/${monthKey}`, idToken);
    if (res.status === 200 && res.doc?.fields) {
      firestoreUsed = extractInt(res.doc.fields.usedMinutes, 0);
      firestoreLimit = Math.min(
        AGORA_FREE_TIER_CAP,
        Math.max(100, extractInt(res.doc.fields.monthlyLimitMinutes, envLimit))
      );
      alertThresholdPercent = Math.min(
        99,
        Math.max(50, extractInt(res.doc.fields.alertThresholdPercent, 80))
      );
      hardStopEnabled = extractBool(res.doc.fields.hardStopEnabled, true);
      firestoreSessions = extractInt(res.doc.fields.sessionsCount ?? res.doc.fields.totalSessionsCount, 0);
    }
  } catch {
    // fallback to env + local store if Firestore doc does not exist yet
  }

  const usedMinutes = Math.max(localEntry.usedMinutes, firestoreUsed);
  const sessionsCount = Math.max(localEntry.sessionsCount, firestoreSessions);
  const monthlyLimitMinutes = Math.min(AGORA_FREE_TIER_CAP, firestoreLimit);
  const remainingMinutes = Math.max(0, monthlyLimitMinutes - usedMinutes);
  const usagePercent = Math.min(100, Math.round((usedMinutes / monthlyLimitMinutes) * 100));

  return {
    monthKey,
    usedMinutes,
    monthlyLimitMinutes,
    freeTierCap: AGORA_FREE_TIER_CAP,
    remainingMinutes,
    alertThresholdPercent,
    hardStopEnabled,
    usagePercent,
    sessionsCount,
  };
}

function isValidSafeId(value: string): boolean {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(value);
}

function sanitizeChannelName(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return cleaned.length >= 3 ? cleaned : `iqra_${Date.now()}`;
}

const VALID_COURSE_IDS = new Set(['noor-albayan', 'tuhfat-alatfal', 'tajweed-correction']);
const VALID_ROLES = new Set(['student', 'teacher', 'admin']);
const VALID_STATUSES = new Set(['pending', 'approved', 'suspended']);
const VALID_TEACHER_STATUSES = new Set([
  'pending_interview',
  'interview_scheduled',
  'approved',
  'rejected',
]);

function clampText(value: unknown, min: number, max: number, fallback = ''): string {
  const str = typeof value === 'string' ? value.trim().slice(0, max) : '';
  if (str.length < min) return fallback;
  return str;
}

function handleAdminSdkError(err: unknown): { status: number; code: string; message: string } {
  const msg = err instanceof Error ? err.message : String(err || '');
  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  if (
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('7 PERMISSION_DENIED') ||
    msg.includes('Could not load the default credentials') ||
    code.includes('insufficient-permission')
  ) {
    return {
      status: 503,
      code: 'ADMIN_SDK_IAM_REQUIRED',
      message:
        'تعذر تنفيذ إدارة الحسابات عبر Firebase Admin SDK على الخادم لأن حساب الخدمة لا يملك صلاحيات IAM (roles/firebaseauth.admin و roles/datastore.user) على المشروع أو أن المشروع ما زال على خطة Starter التجريبية.',
    };
  }
  if (code === 'auth/email-already-exists') {
    return {
      status: 409,
      code: 'EMAIL_ALREADY_EXISTS',
      message: 'هذا البريد الإلكتروني مسجل بالفعل في Firebase Authentication.',
    };
  }
  if (code === 'auth/user-not-found') {
    return {
      status: 404,
      code: 'USER_NOT_FOUND',
      message: 'لم يتم العثور على المستخدم المطلوب في Firebase Auth.',
    };
  }
  if (code === 'auth/invalid-password') {
    return {
      status: 400,
      code: 'INVALID_PASSWORD',
      message: 'كلمة المرور غير مستوفية لشروط الأمان (8 أحرف فأكثر تشمل حروفاً وأرقاماً).',
    };
  }
  return {
    status: 500,
    code: 'ADMIN_ACCOUNT_OP_FAILED',
    message: msg || 'تعذر إتمام عملية إدارة الحساب.',
  };
}

async function requireAdminCaller(req: express.Request) {
  const caller = await verifyCaller(req);
  const isAdminUser = await checkIsAdmin(caller.uid, caller.isAdminClaim, caller.idToken);
  if (!isAdminUser) {
    throw Object.assign(new Error('هذا الإجراء مقتصر على مسؤولي النظام المعتمدين فقط.'), {
      statusCode: 403,
      code: 'ADMIN_REQUIRED',
    });
  }
  const userLookup = await fetchFirestoreDocWithUserToken(
    `users/${encodeURIComponent(caller.uid)}`,
    caller.idToken
  );
  const callerStatus =
    userLookup.status === 200 ? extractString(userLookup.doc?.fields?.accountStatus) : '';
  if (callerStatus === 'suspended') {
    throw Object.assign(new Error('حساب الإدارة الحالي موقوف ولا يمكنه تنفيذ إجراءات إدارية.'), {
      statusCode: 403,
      code: 'ACCOUNT_SUSPENDED',
    });
  }
  return caller;
}

function serializeTimestamp(val: unknown): string | undefined {
  if (!val) return undefined;
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString().slice(0, 10);
  }
  if (typeof val === 'string') return val.slice(0, 10);
  return undefined;
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '32kb' }));

  // Check Agora configuration and free-tier monthly quota status
  app.get('/api/agora/status', async (req, res) => {
    try {
      const caller = await verifyCaller(req);
      const appId = (process.env.AGORA_APP_ID || '').trim();
      const appCert = (process.env.AGORA_APP_CERTIFICATE || '').trim();
      const configured = Boolean(appId && appCert);
      const usage = await getAuthoritativeUsage(caller.idToken);

      res.json({
        configured,
        usage,
      });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode || 401;
      const code = (err as { code?: string }).code || 'UNAUTHORIZED';
      res.status(status).json({
        code,
        message: err instanceof Error ? err.message : 'تعذر التحقق من الهوية.',
      });
    }
  });

  // Issue temporary server-verified Agora RTC token after checking RBAC & lesson access
  app.post('/api/agora/token', async (req, res) => {
    try {
      const caller = await verifyCaller(req);
      const body = (req.body || {}) as { lessonId?: unknown; streamKind?: unknown };
      const lessonId = typeof body.lessonId === 'string' ? body.lessonId.trim() : '';
      const streamKind = body.streamKind === 'screen' ? 'screen' : 'main';

      if (!isValidSafeId(lessonId)) {
        res.status(400).json({
          code: 'INVALID_LESSON_ID',
          message: 'معرّف الحصة غير صالح.',
        });
        return;
      }

      // Verify caller has access to the lesson in Firestore using their own Bearer token
      const lessonLookup = await fetchFirestoreDocWithUserToken(
        `lessons/${encodeURIComponent(lessonId)}`,
        caller.idToken
      );

      if (lessonLookup.status === 403) {
        res.status(403).json({
          code: 'LESSON_FORBIDDEN',
          message: 'غير مصرح لك بدخول هذه الحلقة؛ الوصول مقتصر على المعلم المسند والطلاب المسجلين والإدارة.',
        });
        return;
      }

      if (lessonLookup.status !== 200 || !lessonLookup.doc?.fields) {
        res.status(404).json({
          code: 'LESSON_NOT_FOUND',
          message: 'لم يتم العثور على بيانات الحصة في قاعدة البيانات.',
        });
        return;
      }

      const fields = lessonLookup.doc.fields;
      const teacherId = extractString(fields.teacherId);
      const studentId = extractString(fields.studentId);
      const studentIds = extractStringArray(fields.studentIds);
      const courseId = extractString(fields.courseId);
      const enrollmentId = extractString(fields.enrollmentId);
      const lessonStatus = extractString(fields.status);
      const existingChannel = extractString(fields.agoraChannel);
      const lessonType = extractString(fields.lessonType) || (studentIds.length > 1 ? 'group' : 'one_to_one');

      const isAdminUser = await checkIsAdmin(caller.uid, caller.isAdminClaim, caller.idToken);
      const isTeacherUser = teacherId === caller.uid;
      const isEnrolledStudent = studentId === caller.uid || studentIds.includes(caller.uid);

      if (!isAdminUser && !isTeacherUser && !isEnrolledStudent) {
        res.status(403).json({
          code: 'LESSON_ACCESS_DENIED',
          message: 'لا تملك صلاحية الانضمام إلى هذه القناة التعليمية.',
        });
        return;
      }

      let callerUserRole = '';
      if (!isAdminUser) {
        const userLookup = await fetchFirestoreDocWithUserToken(
          `users/${encodeURIComponent(caller.uid)}`,
          caller.idToken
        );
        const accountStatus =
          userLookup.status === 200 ? extractString(userLookup.doc?.fields?.accountStatus) : '';
        callerUserRole =
          userLookup.status === 200 ? extractString(userLookup.doc?.fields?.role) : '';
        if (accountStatus !== 'approved') {
          res.status(403).json({
            code: accountStatus === 'suspended' ? 'ACCOUNT_SUSPENDED' : 'ACCOUNT_NOT_APPROVED',
            message:
              accountStatus === 'suspended'
                ? 'تم تعليق هذا الحساب من الإدارة ولا يمكنه دخول الفصول المرئية.'
                : 'حسابك ما زال بانتظار موافقة الإدارة قبل دخول الفصول المرئية.',
          });
          return;
        }
      }

      if (isTeacherUser && !isAdminUser) {
        if (callerUserRole !== 'teacher') {
          res.status(403).json({
            code: 'ROLE_MISMATCH',
            message: 'هذا الحساب غير مسجل بدور معلم معتمد.',
          });
          return;
        }
        const teacherLookup = await fetchFirestoreDocWithUserToken(
          `teacherApplications/${encodeURIComponent(caller.uid)}`,
          caller.idToken
        );
        const teacherStatus =
          teacherLookup.status === 200 ? extractString(teacherLookup.doc?.fields?.status) : '';
        if (teacherStatus !== 'approved') {
          res.status(403).json({
            code: 'TEACHER_NOT_APPROVED',
            message: 'حساب المعلم غير معتمد بعد لدخول قاعات التدريس المباشرة.',
          });
          return;
        }
      }

      if (isEnrolledStudent && !isTeacherUser && !isAdminUser && callerUserRole !== 'student') {
        res.status(403).json({
          code: 'ROLE_MISMATCH',
          message: 'صلاحية الانضمام كطالب مقتصرة على حسابات الطلاب المعتمدة.',
        });
        return;
      }

      if (isEnrolledStudent && !isTeacherUser && !isAdminUser) {
        if (!isValidSafeId(courseId)) {
          res.status(403).json({
            code: 'INVALID_COURSE_CONTEXT',
            message: 'تعذر التحقق من مسار الدورة لهذه الحصة.',
          });
          return;
        }

        const accessDocId = `${caller.uid}__${courseId}`;
        const accessLookup = await fetchFirestoreDocWithUserToken(
          `courseAccess/${encodeURIComponent(accessDocId)}`,
          caller.idToken
        );

        if (accessLookup.status !== 200 || !accessLookup.doc?.fields) {
          res.status(403).json({
            code: 'COURSE_ACCESS_MISSING',
            message: 'لا يوجد اشتراك مفعّل لهذه الدورة على حسابك.',
          });
          return;
        }

        const accessFields = accessLookup.doc.fields;
        const accessStatus = extractString(accessFields.status);
        const accessPaymentStatus = extractString(accessFields.paymentStatus);
        const accessRemaining = extractInt(accessFields.remainingLessons, 0);
        const startsAtMs = extractTimestampMs(accessFields.startsAt);
        const expiresAtMs = extractTimestampMs(accessFields.expiresAt);
        const nowMs = Date.now();

        if (accessStatus !== 'active') {
          res.status(403).json({
            code: accessStatus === 'suspended' ? 'SUBSCRIPTION_SUSPENDED' : 'SUBSCRIPTION_EXPIRED',
            message:
              accessStatus === 'suspended'
                ? 'تم تعليق اشتراكك في هذه الدورة مؤقتاً من الإدارة.'
                : 'انتهت صلاحية اشتراكك في هذه الدورة؛ يرجى التجديد مع الإدارة.',
          });
          return;
        }

        if (accessPaymentStatus !== 'paid_manual') {
          res.status(403).json({
            code: 'UNPAID_SUBSCRIPTION',
            message: 'يلزم تأكيد الدفع اليدوي وتفعيل الاشتراك من الإدارة قبل دخول الحصة.',
          });
          return;
        }

        if (accessRemaining <= 0) {
          res.status(403).json({
            code: 'NO_REMAINING_LESSONS',
            message: 'نفد رصيد الحصص المتاح في اشتراكك لهذه الدورة؛ يرجى التجديد لدى الإدارة.',
          });
          return;
        }

        if (startsAtMs !== null && startsAtMs > nowMs) {
          res.status(403).json({
            code: 'SUBSCRIPTION_NOT_STARTED',
            message: 'لم يبدأ تاريخ سريان اشتراكك في هذه الدورة بعد.',
          });
          return;
        }

        if (expiresAtMs !== null && expiresAtMs <= nowMs) {
          res.status(403).json({
            code: 'SUBSCRIPTION_EXPIRED',
            message: 'انتهت مدة اشتراكك في هذه الدورة؛ يرجى تجديد الاشتراك عبر الإدارة.',
          });
          return;
        }

        if (isValidSafeId(enrollmentId)) {
          const enrollLookup = await fetchFirestoreDocWithUserToken(
            `enrollments/${encodeURIComponent(enrollmentId)}`,
            caller.idToken
          );
          if (enrollLookup.status === 200 && enrollLookup.doc?.fields) {
            const enrollFields = enrollLookup.doc.fields;
            const enrollOwner = extractString(enrollFields.studentId);
            if (enrollOwner === caller.uid) {
              const enrollStatus = extractString(enrollFields.status);
              const enrollPayment = extractString(enrollFields.paymentStatus);
              const enrollCourseId = extractString(enrollFields.courseId);
              const enrollRemaining = extractInt(enrollFields.remainingLessons, 0);
              const enrollExpiresMs = extractTimestampMs(enrollFields.subscriptionExpiresAt);

              if (
                enrollStatus !== 'approved_assigned' ||
                enrollPayment !== 'paid_manual' ||
                enrollCourseId !== courseId ||
                enrollRemaining <= 0 ||
                (enrollExpiresMs !== null && enrollExpiresMs <= nowMs)
              ) {
                res.status(403).json({
                  code: 'ENROLLMENT_NOT_ACTIVE',
                  message: 'حالة تسجيلك في هذه الدورة غير مفعّلة أو منتهية الصلاحية.',
                });
                return;
              }
            }
          }
        }
      }

      if (lessonStatus === 'cancelled' || lessonStatus === 'completed') {
        res.status(409).json({
          code: 'LESSON_CLOSED',
          message:
            lessonStatus === 'completed'
              ? 'انتهت هذه الحصة وتم توثيقها ولا يمكن إعادة فتح البث المباشر.'
              : 'تم إلغاء هذه الحصة.',
        });
        return;
      }

      // Enforce Waiting Room gate server-side: students cannot enter RTC until teacher starts the lesson
      if (!isTeacherUser && !isAdminUser && lessonStatus !== 'in_progress') {
        res.status(409).json({
          code: 'LESSON_WAITING_FOR_TEACHER',
          message: 'لم يبدأ المعلم الحصة بعد. يمكنك البقاء في غرفة الانتظار وسيتم إدخالك تلقائياً فور بدء المعلم.',
        });
        return;
      }

      const usage = await getAuthoritativeUsage(caller.idToken);
      if (usage.hardStopEnabled && usage.usedMinutes >= usage.monthlyLimitMinutes) {
        res.status(429).json({
          code: 'AGORA_QUOTA_EXCEEDED',
          message:
            'تم بلوغ الحد الشهري المجاني المحدد لدقائق البث المرئي (Agora 10,000 دقيقة مجانية). تم إيقاف فتح غرف جديدة لحماية الحساب من أي رسوم تلقائية.',
          usage,
        });
        return;
      }

      const appId = (process.env.AGORA_APP_ID || '').trim();
      const appCertificate = (process.env.AGORA_APP_CERTIFICATE || '').trim();
      if (!appId || !appCertificate) {
        res.status(503).json({
          code: 'AGORA_NOT_CONFIGURED',
          message:
            'بيانات Agora App ID و App Certificate غير مضافة في متغيرات البيئة على الخادم بعد. يرجى إضافتهما في إعدادات الأسرار (Secrets) لتشغيل البث المباشر.',
          usage,
        });
        return;
      }

      const channelName = sanitizeChannelName(existingChannel || `iqra_${lessonId}`);
      const rtcAccount = streamKind === 'screen' ? `${caller.uid}__screen` : caller.uid;
      const ttlSeconds = 3600;
      const token = RtcTokenBuilder.buildTokenWithUserAccount(
        appId,
        appCertificate,
        channelName,
        rtcAccount,
        RtcRole.PUBLISHER,
        ttlSeconds,
        ttlSeconds
      );

      res.json({
        token,
        appId,
        channelName,
        rtcAccount,
        lessonType,
        roleInLesson: isTeacherUser ? 'teacher' : isAdminUser ? 'admin' : 'student',
        expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
        usage,
      });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode || 500;
      const code = (err as { code?: string }).code || 'TOKEN_ISSUE_FAILED';
      res.status(status).json({
        code,
        message: err instanceof Error ? err.message : 'تعذر إصدار رمز البث الآمن.',
      });
    }
  });

  // Server-side Agora usage metering heartbeat / session-end report
  app.post('/api/agora/usage', async (req, res) => {
    try {
      const caller = await verifyCaller(req);
      const body = (req.body || {}) as {
        lessonId?: unknown;
        minutesDelta?: unknown;
        sessionEnded?: unknown;
      };
      const lessonId = typeof body.lessonId === 'string' ? body.lessonId.trim() : '';
      const rawDelta = Number(body.minutesDelta);

      if (!isValidSafeId(lessonId) || !Number.isFinite(rawDelta) || rawDelta < 0 || rawDelta > 300) {
        res.status(400).json({ code: 'INVALID_USAGE_REPORT', message: 'بيانات استهلاك الدقائق غير صالحة.' });
        return;
      }

      const isAdminUser = await checkIsAdmin(caller.uid, caller.isAdminClaim, caller.idToken);
      if (!isAdminUser) {
        const userLookup = await fetchFirestoreDocWithUserToken(
          `users/${encodeURIComponent(caller.uid)}`,
          caller.idToken
        );
        const accountStatus =
          userLookup.status === 200 ? extractString(userLookup.doc?.fields?.accountStatus) : '';
        if (accountStatus !== 'approved') {
          res.status(403).json({ code: 'ACCOUNT_NOT_APPROVED', message: 'الحساب غير معتمد لتسجيل استهلاك البث.' });
          return;
        }
      }

      const lessonLookup = await fetchFirestoreDocWithUserToken(
        `lessons/${encodeURIComponent(lessonId)}`,
        caller.idToken
      );
      if (lessonLookup.status !== 200 || !lessonLookup.doc?.fields) {
        res.status(403).json({ code: 'FORBIDDEN', message: 'غير مصرح بتحديث استهلاك هذه الحصة.' });
        return;
      }
      const lf = lessonLookup.doc.fields;
      const isLessonMember =
        extractString(lf.teacherId) === caller.uid ||
        extractString(lf.studentId) === caller.uid ||
        extractStringArray(lf.studentIds).includes(caller.uid);
      if (!isAdminUser && !isLessonMember) {
        res.status(403).json({ code: 'FORBIDDEN', message: 'غير مصرح بتحديث استهلاك هذه الحصة.' });
        return;
      }

      const monthKey = getCurrentMonthKey();
      const store = readLocalUsageStore();
      const current = store[monthKey] ?? {
        usedMinutes: 0,
        sessionsCount: 0,
        updatedAt: new Date().toISOString(),
      };

      const minutesToAdd = Math.max(0, Math.min(300, Math.round(rawDelta)));
      store[monthKey] = {
        usedMinutes: current.usedMinutes + minutesToAdd,
        sessionsCount: current.sessionsCount + (body.sessionEnded === true ? 1 : 0),
        updatedAt: new Date().toISOString(),
      };
      writeLocalUsageStore(store);

      const usage = await getAuthoritativeUsage(caller.idToken);
      res.json({ usage });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode || 401;
      res.status(status).json({
        code: 'USAGE_LOG_ERROR',
        message: err instanceof Error ? err.message : 'تعذر تحديث عداد الدقائق.',
      });
    }
  });

  // ------------------------------------------------------------------
  // Protected Admin-Only Official Account Management APIs (F8 & Admin)
  // ------------------------------------------------------------------
  app.get('/api/admin/accounts', async (req, res) => {
    try {
      await requireAdminCaller(req);
      const searchQ = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
      const roleFilter = typeof req.query.role === 'string' ? req.query.role.trim() : 'all';

      const [usersSnap, teachersSnap, authList] = await Promise.all([
        adminDb.collection('users').limit(150).get(),
        adminDb.collection('teacherApplications').limit(100).get(),
        adminAuth.listUsers(200),
      ]);

      const teacherMap = new Map<string, Record<string, unknown>>();
      teachersSnap.docs.forEach((d) => {
        teacherMap.set(d.id, d.data());
      });

      const userProfileMap = new Map<string, Record<string, unknown>>();
      usersSnap.docs.forEach((d) => {
        userProfileMap.set(d.id, d.data());
      });

      // Fetch private info docs in parallel for visible users
      const allUids = Array.from(
        new Set([...userProfileMap.keys(), ...authList.users.map((u) => u.uid)])
      );
      const privateSnaps = await Promise.all(
        allUids.slice(0, 150).map((uid) =>
          adminDb
            .collection('users')
            .doc(uid)
            .collection('private')
            .doc('info')
            .get()
            .catch(() => null)
        )
      );
      const privateMap = new Map<string, Record<string, unknown>>();
      privateSnaps.forEach((snap, idx) => {
        if (snap && snap.exists) {
          privateMap.set(allUids[idx]!, snap.data() || {});
        }
      });

      const authMap = new Map(authList.users.map((u) => [u.uid, u]));

      const merged = allUids
        .map((uid) => {
          const authUser = authMap.get(uid);
          const prof = userProfileMap.get(uid);
          const priv = privateMap.get(uid);
          const tData = teacherMap.get(uid);
          const claims = authUser?.customClaims || {};
          const claimRole: 'student' | 'teacher' | 'admin' | null =
            claims.admin === true || claims.role === 'admin'
              ? 'admin'
              : claims.role === 'teacher' || claims.teacher === true
              ? 'teacher'
              : claims.role === 'student'
              ? 'student'
              : null;

          const role = (prof?.role as string) || claimRole || 'student';
          const accountStatus = (prof?.accountStatus as string) || (role === 'admin' ? 'approved' : 'pending');
          const displayName =
            String(prof?.displayName || authUser?.displayName || authUser?.email?.split('@')[0] || 'مستخدم');
          const email = String(priv?.email || authUser?.email || tData?.email || '');
          const phone = String(priv?.phone || tData?.phone || '');

          return {
            uid,
            displayName,
            email,
            phone,
            role: VALID_ROLES.has(role) ? role : 'student',
            claimRole,
            accountStatus: VALID_STATUSES.has(accountStatus) ? accountStatus : 'pending',
            emailVerified: Boolean(authUser?.emailVerified),
            disabled: Boolean(authUser?.disabled),
            createdAt: serializeTimestamp(prof?.createdAt),
            updatedAt: serializeTimestamp(prof?.updatedAt),
            teacherProfile: tData
              ? {
                  qualifications: String(tData.qualifications || ''),
                  experienceSummary: String(tData.experienceSummary || ''),
                  specialties: Array.isArray(tData.specialties) ? tData.specialties : ['noor-albayan'],
                  weeklyHours: String(tData.weeklyHours || ''),
                  availabilityWindows: Array.isArray(tData.availabilityWindows)
                    ? tData.availabilityWindows
                    : [],
                  recitationNote: String(tData.recitationNote || ''),
                  status: String(tData.status || 'pending_interview'),
                }
              : null,
          };
        })
        .filter((item) => {
          if (roleFilter !== 'all' && item.role !== roleFilter) return false;
          if (!searchQ) return true;
          return (
            item.displayName.toLowerCase().includes(searchQ) ||
            item.email.toLowerCase().includes(searchQ) ||
            item.uid.toLowerCase().includes(searchQ) ||
            item.phone.toLowerCase().includes(searchQ)
          );
        });

      res.json({ accounts: merged });
    } catch (err) {
      const explicitStatus = (err as { statusCode?: number }).statusCode;
      if (explicitStatus) {
        res.status(explicitStatus).json({
          code: (err as { code?: string }).code || 'FORBIDDEN',
          message: err instanceof Error ? err.message : 'غير مصرح.',
        });
        return;
      }
      const mapped = handleAdminSdkError(err);
      res.status(mapped.status).json({ code: mapped.code, message: mapped.message });
    }
  });

  app.post('/api/admin/accounts', async (req, res) => {
    let createdAuthUid: string | null = null;
    try {
      const caller = await requireAdminCaller(req);
      const body = (req.body || {}) as Record<string, unknown>;

      const role = typeof body.role === 'string' ? body.role.trim() : '';
      if (role !== 'teacher' && role !== 'admin') {
        res.status(400).json({
          code: 'INVALID_ROLE',
          message: 'يسمح فقط بإنشاء حسابات معلم (teacher) أو مدير نظام (admin) من لوحة الإدارة.',
        });
        return;
      }

      const fullName = clampText(body.fullName, 2, 100);
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

      if (!fullName) {
        res.status(400).json({ code: 'INVALID_NAME', message: 'يرجى إدخال الاسم الكامل (حرفين على الأقل).' });
        return;
      }
      if (!email || email.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ code: 'INVALID_EMAIL', message: 'يرجى إدخال بريد إلكتروني صحيح.' });
        return;
      }
      if (password.length < 8 || password.length > 128 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
        res.status(400).json({
          code: 'INVALID_PASSWORD',
          message: 'كلمة المرور يجب أن تكون 8 أحرف على الأقل وتحتوي على حروف وأرقام.',
        });
        return;
      }
      if (password !== confirmPassword) {
        res.status(400).json({ code: 'PASSWORD_MISMATCH', message: 'كلمة المرور وتأكيد كلمة المرور غير متطابقتين.' });
        return;
      }

      const requiresApproval = body.requiresApproval !== false;
      let teacherDetails:
        | {
            phone: string;
            qualifications: string;
            experienceSummary: string;
            specialties: string[];
            weeklyHours: string;
            availabilityWindows: string[];
            recitationNote: string;
            status: 'pending_interview' | 'approved';
          }
        | undefined;

      const phone = clampText(body.phone, 6, 30, '0100000000');

      if (role === 'teacher') {
        const qualifications = clampText(body.qualifications, 2, 300);
        const experienceSummary = clampText(body.experienceSummary, 5, 800);
        const rawSpecialties = Array.isArray(body.specialties)
          ? body.specialties.filter((s): s is string => typeof s === 'string' && VALID_COURSE_IDS.has(s))
          : [];
        const specialties = Array.from(new Set(rawSpecialties)).slice(0, 3);
        const weeklyHours = clampText(body.weeklyHours, 2, 60, '10 - 15 ساعة أسبوعياً');
        const rawWindows = Array.isArray(body.availabilityWindows)
          ? body.availabilityWindows
              .filter((w): w is string => typeof w === 'string' && w.trim().length >= 2)
              .map((w) => w.trim().slice(0, 80))
          : [];
        const availabilityWindows =
          rawWindows.length > 0 ? Array.from(new Set(rawWindows)).slice(0, 6) : ['المساء (6:00 - 10:00)'];
        const recitationNote = clampText(body.recitationNote, 0, 500, '');

        if (clampText(body.phone, 6, 30) === '') {
          res.status(400).json({ code: 'INVALID_PHONE', message: 'يرجى إدخال رقم هاتف / تواصل صحيح للمعلم.' });
          return;
        }
        if (!qualifications || !experienceSummary || specialties.length === 0) {
          res.status(400).json({
            code: 'INVALID_TEACHER_FIELDS',
            message: 'يرجى استكمال المؤهلات والخبرة واختيار تخصص تدريسي واحد على الأقل للمعلم.',
          });
          return;
        }

        teacherDetails = {
          phone,
          qualifications,
          experienceSummary,
          specialties,
          weeklyHours,
          availabilityWindows,
          recitationNote,
          status: requiresApproval ? 'pending_interview' : 'approved',
        };
      }

      const createdUser = await adminAuth.createUser({
        email,
        password,
        displayName: fullName,
        emailVerified: true,
        disabled: false,
      });
      createdAuthUid = createdUser.uid;

      const claims = role === 'admin' ? { role: 'admin', admin: true } : { role: 'teacher', teacher: true };
      await adminAuth.setCustomUserClaims(createdUser.uid, claims);

      const accountStatus: 'pending' | 'approved' =
        role === 'admin' ? 'approved' : requiresApproval ? 'pending' : 'approved';

      const batch = adminDb.batch();
      const userRef = adminDb.collection('users').doc(createdUser.uid);
      const privateRef = userRef.collection('private').doc('info');

      batch.set(userRef, {
        uid: createdUser.uid,
        displayName: fullName,
        role,
        accountStatus,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      batch.set(privateRef, {
        uid: createdUser.uid,
        email,
        phone,
        updatedAt: FieldValue.serverTimestamp(),
      });

      if (role === 'admin') {
        batch.set(adminDb.collection('admins').doc(createdUser.uid), {
          uid: createdUser.uid,
          email,
          grantedAt: FieldValue.serverTimestamp(),
        });
      } else if (teacherDetails) {
        batch.set(adminDb.collection('teacherApplications').doc(createdUser.uid), {
          uid: createdUser.uid,
          fullName,
          email,
          phone: teacherDetails.phone,
          qualifications: teacherDetails.qualifications,
          experienceSummary: teacherDetails.experienceSummary,
          specialties: teacherDetails.specialties,
          weeklyHours: teacherDetails.weeklyHours,
          availabilityWindows: teacherDetails.availabilityWindows,
          recitationNote: teacherDetails.recitationNote,
          status: teacherDetails.status,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      const auditId = `acc_${Date.now()}_${createdUser.uid.slice(0, 8)}`;
      batch.set(adminDb.collection('auditLogs').doc(auditId), {
        actorUid: caller.uid,
        actorEmail: caller.email || 'admin@academy',
        actionType: role === 'admin' ? 'admin_create_admin' : 'admin_create_teacher',
        targetCollection: 'users',
        targetId: createdUser.uid,
        summary: `إنشاء حساب ${role === 'admin' ? 'مدير نظام' : 'معلم'} رسمي: ${fullName} (${email}) — الحالة: ${accountStatus}`,
        createdAt: FieldValue.serverTimestamp(),
      });

      await batch.commit();
      createdAuthUid = null;

      res.status(201).json({
        account: {
          uid: createdUser.uid,
          displayName: fullName,
          email,
          phone,
          role,
          claimRole: role,
          accountStatus,
          emailVerified: true,
          disabled: false,
          createdAt: new Date().toISOString().slice(0, 10),
          updatedAt: new Date().toISOString().slice(0, 10),
          teacherProfile: teacherDetails || null,
        },
      });
    } catch (err) {
      if (createdAuthUid) {
        await adminAuth.deleteUser(createdAuthUid).catch(() => {});
      }
      const explicitStatus = (err as { statusCode?: number }).statusCode;
      if (explicitStatus) {
        res.status(explicitStatus).json({
          code: (err as { code?: string }).code || 'FORBIDDEN',
          message: err instanceof Error ? err.message : 'غير مصرح.',
        });
        return;
      }
      const mapped = handleAdminSdkError(err);
      res.status(mapped.status).json({ code: mapped.code, message: mapped.message });
    }
  });

  app.patch('/api/admin/accounts/:uid', async (req, res) => {
    try {
      const caller = await requireAdminCaller(req);
      const targetUid = typeof req.params.uid === 'string' ? req.params.uid.trim() : '';
      if (!isValidSafeId(targetUid)) {
        res.status(400).json({ code: 'INVALID_UID', message: 'معرّف المستخدم غير صالح.' });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const userRef = adminDb.collection('users').doc(targetUid);
      const privateRef = userRef.collection('private').doc('info');
      const teacherRef = adminDb.collection('teacherApplications').doc(targetUid);
      const adminRef = adminDb.collection('admins').doc(targetUid);

      const [userSnap, privSnap, teacherSnap, authRecord] = await Promise.all([
        userRef.get(),
        privateRef.get(),
        teacherRef.get(),
        adminAuth.getUser(targetUid),
      ]);

      const existingProfile = userSnap.data() || {};
      const existingPriv = privSnap.data() || {};
      const existingTeacher = teacherSnap.data() || null;
      const currentClaims = authRecord.customClaims || {};

      const nextRole =
        typeof body.role === 'string' && VALID_ROLES.has(body.role.trim())
          ? (body.role.trim() as 'student' | 'teacher' | 'admin')
          : ((existingProfile.role as 'student' | 'teacher' | 'admin') ||
              (currentClaims.admin === true || currentClaims.role === 'admin'
                ? 'admin'
                : currentClaims.role === 'teacher'
                ? 'teacher'
                : 'student'));

      const nextAccountStatus =
        typeof body.accountStatus === 'string' && VALID_STATUSES.has(body.accountStatus.trim())
          ? (body.accountStatus.trim() as 'pending' | 'approved' | 'suspended')
          : ((existingProfile.accountStatus as 'pending' | 'approved' | 'suspended') || 'approved');

      if (targetUid === caller.uid && nextAccountStatus === 'suspended') {
        res.status(400).json({ code: 'SELF_SUSPEND_BLOCKED', message: 'لا يمكنك إيقاف حساب الإدارة الذي تستخدمه حالياً.' });
        return;
      }
      if (targetUid === caller.uid && nextRole !== 'admin') {
        res.status(400).json({ code: 'SELF_DEMOTE_BLOCKED', message: 'لا يمكنك سحب صلاحية الإدارة من حسابك الحالي.' });
        return;
      }

      const nextFullName =
        typeof body.fullName === 'string' && body.fullName.trim().length >= 2
          ? body.fullName.trim().slice(0, 100)
          : String(existingProfile.displayName || authRecord.displayName || 'مستخدم');
      const nextPhone =
        typeof body.phone === 'string' && body.phone.trim().length >= 6
          ? body.phone.trim().slice(0, 30)
          : String(existingPriv.phone || existingTeacher?.phone || '0100000000');

      const nextClaims =
        nextRole === 'admin'
          ? { role: 'admin', admin: true }
          : nextRole === 'teacher'
          ? { role: 'teacher', teacher: true }
          : { role: 'student' };

      await adminAuth.setCustomUserClaims(targetUid, nextClaims);
      await adminAuth.updateUser(targetUid, {
        displayName: nextFullName,
        disabled: nextAccountStatus === 'suspended',
      });

      const batch = adminDb.batch();

      batch.set(
        userRef,
        {
          uid: targetUid,
          displayName: nextFullName,
          role: nextRole,
          accountStatus: nextAccountStatus,
          createdAt: existingProfile.createdAt ?? FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: false }
      );

      batch.set(
        privateRef,
        {
          uid: targetUid,
          email: String(existingPriv.email || authRecord.email || ''),
          phone: nextPhone,
          ...(existingPriv.ageGroup ? { ageGroup: existingPriv.ageGroup } : {}),
          ...(existingPriv.learningLevel ? { learningLevel: existingPriv.learningLevel } : {}),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: false }
      );

      if (nextRole === 'admin') {
        batch.set(adminRef, {
          uid: targetUid,
          email: String(authRecord.email || existingPriv.email || ''),
          grantedAt: FieldValue.serverTimestamp(),
        });
      } else {
        batch.delete(adminRef);
      }

      let updatedTeacherProfile: Record<string, unknown> | null = existingTeacher;

      if (nextRole === 'teacher' || existingTeacher) {
        const rawSpecs = Array.isArray(body.specialties)
          ? body.specialties.filter((s): s is string => typeof s === 'string' && VALID_COURSE_IDS.has(s))
          : Array.isArray(existingTeacher?.specialties)
          ? existingTeacher.specialties
          : ['noor-albayan'];
        const nextSpecialties = rawSpecs.length > 0 ? Array.from(new Set(rawSpecs)).slice(0, 3) : ['noor-albayan'];
        const rawWindows = Array.isArray(body.availabilityWindows)
          ? body.availabilityWindows.filter((w): w is string => typeof w === 'string' && w.trim().length >= 2)
          : Array.isArray(existingTeacher?.availabilityWindows)
          ? existingTeacher.availabilityWindows
          : ['المساء (6:00 - 10:00)'];

        const requestedTeacherStatus =
          typeof body.teacherStatus === 'string' && VALID_TEACHER_STATUSES.has(body.teacherStatus.trim())
            ? body.teacherStatus.trim()
            : null;
        const derivedTeacherStatus =
          requestedTeacherStatus ||
          (body.accountStatus === 'approved'
            ? 'approved'
            : body.accountStatus === 'pending'
            ? 'pending_interview'
            : String(existingTeacher?.status || (nextAccountStatus === 'approved' ? 'approved' : 'pending_interview')));

        updatedTeacherProfile = {
          uid: targetUid,
          fullName: nextFullName,
          email: String(existingTeacher?.email || authRecord.email || existingPriv.email || ''),
          phone: nextPhone,
          qualifications: clampText(
            body.qualifications ?? existingTeacher?.qualifications,
            2,
            300,
            'مؤهل تدريس القرآن الكريم والتجويد'
          ),
          experienceSummary: clampText(
            body.experienceSummary ?? existingTeacher?.experienceSummary,
            5,
            800,
            'خبرة في تعليم القرآن الكريم بالتلقي المباشر'
          ),
          specialties: nextSpecialties,
          weeklyHours: clampText(body.weeklyHours ?? existingTeacher?.weeklyHours, 2, 60, '10 - 15 ساعة أسبوعياً'),
          availabilityWindows: rawWindows.length > 0 ? rawWindows.slice(0, 6) : ['المساء (6:00 - 10:00)'],
          recitationNote: clampText(body.recitationNote ?? existingTeacher?.recitationNote, 0, 500, ''),
          status: derivedTeacherStatus,
          createdAt: existingTeacher?.createdAt ?? FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        };
        batch.set(teacherRef, updatedTeacherProfile, { merge: false });
      }

      const auditId = `acc_upd_${Date.now()}_${targetUid.slice(0, 8)}`;
      batch.set(adminDb.collection('auditLogs').doc(auditId), {
        actorUid: caller.uid,
        actorEmail: caller.email || 'admin@academy',
        actionType: 'admin_update_account',
        targetCollection: 'users',
        targetId: targetUid,
        summary: `تحديث حساب ${nextFullName} (${authRecord.email || targetUid}): الدور=${nextRole}، الحالة=${nextAccountStatus}`,
        createdAt: FieldValue.serverTimestamp(),
      });

      await batch.commit();

      res.json({
        account: {
          uid: targetUid,
          displayName: nextFullName,
          email: String(authRecord.email || existingPriv.email || ''),
          phone: nextPhone,
          role: nextRole,
          claimRole: nextRole,
          accountStatus: nextAccountStatus,
          emailVerified: authRecord.emailVerified,
          disabled: nextAccountStatus === 'suspended',
          createdAt: serializeTimestamp(existingProfile.createdAt),
          updatedAt: new Date().toISOString().slice(0, 10),
          teacherProfile: updatedTeacherProfile
            ? {
                qualifications: String(updatedTeacherProfile.qualifications || ''),
                experienceSummary: String(updatedTeacherProfile.experienceSummary || ''),
                specialties: Array.isArray(updatedTeacherProfile.specialties)
                  ? updatedTeacherProfile.specialties
                  : ['noor-albayan'],
                weeklyHours: String(updatedTeacherProfile.weeklyHours || ''),
                availabilityWindows: Array.isArray(updatedTeacherProfile.availabilityWindows)
                  ? updatedTeacherProfile.availabilityWindows
                  : [],
                recitationNote: String(updatedTeacherProfile.recitationNote || ''),
                status: String(updatedTeacherProfile.status || 'pending_interview'),
              }
            : null,
        },
      });
    } catch (err) {
      const explicitStatus = (err as { statusCode?: number }).statusCode;
      if (explicitStatus) {
        res.status(explicitStatus).json({
          code: (err as { code?: string }).code || 'FORBIDDEN',
          message: err instanceof Error ? err.message : 'غير مصرح.',
        });
        return;
      }
      const mapped = handleAdminSdkError(err);
      res.status(mapped.status).json({ code: mapped.code, message: mapped.message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Iqra Wa Rattil server listening on http://0.0.0.0:${port}`);
  });
}

void startServer();
