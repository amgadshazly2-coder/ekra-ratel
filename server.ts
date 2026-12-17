import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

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
const BOOTSTRAPPED_ADMIN_EMAIL = 'amgadshazly2@gmail.com';
const AGORA_FREE_TIER_CAP = 10000;
const USAGE_LEDGER_PATH = '/tmp/iqra_agora_usage.json';

const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: FIREBASE_PROJECT_ID });
const adminAuth = getAuth(adminApp);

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
    idToken,
  };
}

async function checkIsAdmin(uid: string, email: string, idToken: string): Promise<boolean> {
  if (email === BOOTSTRAPPED_ADMIN_EMAIL) return true;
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

      const isAdminUser = await checkIsAdmin(caller.uid, caller.email, caller.idToken);
      const isTeacherUser = teacherId === caller.uid;
      const isEnrolledStudent = studentId === caller.uid || studentIds.includes(caller.uid);

      if (!isAdminUser && !isTeacherUser && !isEnrolledStudent) {
        res.status(403).json({
          code: 'LESSON_ACCESS_DENIED',
          message: 'لا تملك صلاحية الانضمام إلى هذه القناة التعليمية.',
        });
        return;
      }

      if (!isAdminUser) {
        const userLookup = await fetchFirestoreDocWithUserToken(
          `users/${encodeURIComponent(caller.uid)}`,
          caller.idToken
        );
        const accountStatus =
          userLookup.status === 200 ? extractString(userLookup.doc?.fields?.accountStatus) : '';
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

      const isAdminUser = await checkIsAdmin(caller.uid, caller.email, caller.idToken);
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
