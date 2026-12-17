import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath, pathToFileURL } from 'url';
import agoraTokenPkg from 'agora-token';
import { initializeApp, getApps, getApp, cert, applicationDefault, type ServiceAccount } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

const { RtcTokenBuilder, RtcRole } = agoraTokenPkg as unknown as {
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

const __currentFile =
  typeof __filename === 'string' && __filename
    ? __filename
    : typeof import.meta !== 'undefined' && typeof import.meta.url === 'string' && import.meta.url
    ? fileURLToPath(import.meta.url)
    : path.join(process.cwd(), 'server.ts');
const __currentDir =
  typeof __dirname === 'string' && __dirname ? __dirname : path.dirname(__currentFile);

interface AppletFirebaseConfig {
  projectId: string;
  apiKey?: string;
  firestoreDatabaseId?: string;
}

function loadAppletFirebaseConfig(): AppletFirebaseConfig {
  const candidates = [
    path.join(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(__currentDir, 'firebase-applet-config.json'),
    path.resolve(__currentDir, '..', 'firebase-applet-config.json'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const parsed = JSON.parse(fs.readFileSync(candidate, 'utf-8')) as Partial<AppletFirebaseConfig>;
        if (parsed?.projectId) {
          return {
            projectId: parsed.projectId,
            apiKey: parsed.apiKey,
            firestoreDatabaseId: parsed.firestoreDatabaseId,
          };
        }
      }
    } catch {
      // Try next candidate
    }
  }

  return {
    projectId: (process.env.FIREBASE_PROJECT_ID || 'gen-lang-client-0387679680').trim(),
    apiKey: process.env.FIREBASE_WEB_API_KEY || process.env.FIREBASE_API_KEY,
    firestoreDatabaseId:
      (process.env.FIREBASE_FIRESTORE_DATABASE_ID || 'ai-studio-fc79b8ef-f04c-4506-b462-169f1f0e55f3').trim(),
  };
}

const firebaseConfig = loadAppletFirebaseConfig();

const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
const FIREBASE_API_KEY = (
  process.env.FIREBASE_WEB_API_KEY ||
  process.env.FIREBASE_API_KEY ||
  firebaseConfig.apiKey ||
  ''
).trim();
const FIRESTORE_DATABASE_ID = firebaseConfig.firestoreDatabaseId || '(default)';
const AGORA_FREE_TIER_CAP = 10000;
const USAGE_LEDGER_PATH = '/tmp/iqra_agora_usage.json';
const RATE_LIMIT_PATH = '/tmp/iqra_rate_limit.json';
const SESSION_COOKIE_NAME = 'iqra_admin_sess';
const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32);

interface ParsedServiceAccount extends ServiceAccount {
  project_id?: string;
  client_email?: string;
  private_key?: string;
}

interface AdminSdkDiagnostic {
  code: string;
  message: string;
  safeReason: string;
}

function redactSecretsForLog(text: string): string {
  return text
    .replace(/-----BEGIN[^-]+-----[\s\S]*?-----END[^-]+-----/g, '[REDACTED_PRIVATE_KEY]')
    .replace(/"private_key"\s*:\s*"[^"]*"/g, '"private_key":"[REDACTED]"')
    .replace(/"private_key_id"\s*:\s*"[^"]*"/g, '"private_key_id":"[REDACTED]"')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_API_KEY]')
    .slice(0, 400);
}

function logAdminSdkDiagnostic(stage: string, err: unknown, extra?: Record<string, unknown>): void {
  const errObj = err as { code?: unknown; message?: unknown; name?: unknown } | null;
  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof errObj?.message === 'string'
      ? errObj.message
      : String(err || 'Unknown error');
  const payload = {
    stage,
    code: errObj && 'code' in errObj ? String(errObj.code ?? '') : undefined,
    name: err instanceof Error ? err.name : undefined,
    message: redactSecretsForLog(rawMessage),
    projectId: FIREBASE_PROJECT_ID,
    databaseId: FIRESTORE_DATABASE_ID,
    isVercel: Boolean(process.env.VERCEL),
    hasServiceAccountEnv: Boolean(process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim()),
    ...extra,
  };
  console.error('[firebase-admin-diagnostic]', JSON.stringify(payload));
}

function escapeRawControlCharsInJsonStrings(input: string): string {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i]!;
    if (escaped) {
      out += ch;
      escaped = false;
      continue;
    }
    if (ch === '\\' && inString) {
      out += ch;
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      out += ch;
      continue;
    }
    if (inString && ch === '\n') {
      out += '\\n';
      continue;
    }
    if (inString && ch === '\r') {
      out += '\\r';
      continue;
    }
    out += ch;
  }
  return out;
}

function parseServiceAccountJson(rawJson: string): ParsedServiceAccount {
  let normalized = rawJson.trim();
  if (
    (normalized.startsWith("'") && normalized.endsWith("'")) ||
    (normalized.startsWith('"') && normalized.endsWith('"'))
  ) {
    normalized = normalized.slice(1, -1).trim();
  }

  // Allow base64-encoded JSON if an operator stored base64 in Vercel env
  if (!normalized.startsWith('{')) {
    try {
      const decoded = Buffer.from(normalized, 'base64').toString('utf-8').trim();
      if (decoded.startsWith('{')) {
        normalized = decoded;
      }
    } catch {
      // Keep original string for JSON.parse error reporting
    }
  }

  let parsed: ParsedServiceAccount;
  try {
    parsed = JSON.parse(normalized) as ParsedServiceAccount;
  } catch {
    parsed = JSON.parse(escapeRawControlCharsInJsonStrings(normalized)) as ParsedServiceAccount;
  }

  if (typeof parsed.private_key === 'string') {
    let key = parsed.private_key
      .replace(/\\\\n/g, '\n')
      .replace(/\\n/g, '\n')
      .replace(/\r\n/g, '\n')
      .trim();
    // Handle case where newlines inside PEM body were flattened to spaces
    if (!key.includes('\n') && key.includes('-----BEGIN PRIVATE KEY-----')) {
      key = key
        .replace('-----BEGIN PRIVATE KEY----- ', '-----BEGIN PRIVATE KEY-----\n')
        .replace(' -----END PRIVATE KEY-----', '\n-----END PRIVATE KEY-----')
        .replace(/ +/g, '\n');
    }
    if (!key.endsWith('\n')) {
      key += '\n';
    }
    parsed.private_key = key;
  }

  if (!parsed.client_email || typeof parsed.client_email !== 'string') {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is missing client_email.');
  }
  if (
    !parsed.private_key ||
    typeof parsed.private_key !== 'string' ||
    !parsed.private_key.includes('BEGIN') ||
    !parsed.private_key.includes('PRIVATE KEY')
  ) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON has an invalid or missing private_key PEM.');
  }
  if (!parsed.project_id || typeof parsed.project_id !== 'string') {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is missing project_id.');
  }
  if (parsed.project_id.trim() !== FIREBASE_PROJECT_ID) {
    throw Object.assign(
      new Error(
        `Service account project_id mismatch (expected ${FIREBASE_PROJECT_ID}, got ${parsed.project_id.trim()}).`
      ),
      { code: 'FIREBASE_PROJECT_ID_MISMATCH' }
    );
  }
  return parsed;
}

let adminSdkDiagnostic: AdminSdkDiagnostic | null = null;
let parsedServiceAccountProjectMatch: boolean | null = null;

function initAdminAppInstance() {
  if (getApps().length > 0) return getApp();
  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (serviceAccountJson) {
    try {
      const serviceAccount = parseServiceAccountJson(serviceAccountJson);
      parsedServiceAccountProjectMatch = serviceAccount.project_id?.trim() === FIREBASE_PROJECT_ID;
      return initializeApp({
        credential: cert(serviceAccount),
        projectId: FIREBASE_PROJECT_ID,
      });
    } catch (err) {
      const code =
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        String((err as { code?: unknown }).code) === 'FIREBASE_PROJECT_ID_MISMATCH'
          ? 'FIREBASE_PROJECT_ID_MISMATCH'
          : 'FIREBASE_SERVICE_ACCOUNT_JSON_INVALID';
      parsedServiceAccountProjectMatch = code === 'FIREBASE_PROJECT_ID_MISMATCH' ? false : null;
      const safeReason = redactSecretsForLog(err instanceof Error ? err.message : String(err));
      adminSdkDiagnostic = {
        code,
        safeReason,
        message:
          code === 'FIREBASE_PROJECT_ID_MISMATCH'
            ? `معرّف المشروع في FIREBASE_SERVICE_ACCOUNT_JSON لا يطابق مشروع Firebase الحالي (${FIREBASE_PROJECT_ID}).`
            : 'تعذر قراءة أو تحليل متغير البيئة FIREBASE_SERVICE_ACCOUNT_JSON (تأكد من صحة صيغة JSON ومفتاح private_key).',
      };
      logAdminSdkDiagnostic('init.service_account_json', err, { diagnosticCode: code });
      return initializeApp({ projectId: FIREBASE_PROJECT_ID });
    }
  }

  if (process.env.VERCEL) {
    adminSdkDiagnostic = {
      code: 'FIREBASE_SERVICE_ACCOUNT_JSON_MISSING',
      safeReason: 'FIREBASE_SERVICE_ACCOUNT_JSON is not set in Vercel environment variables.',
      message:
        'متغير البيئة FIREBASE_SERVICE_ACCOUNT_JSON غير مُعد على خادم Vercel. أضف محتوى مفتاح حساب الخدمة JSON في إعدادات Environment Variables.',
    };
    logAdminSdkDiagnostic('init.missing_env', new Error(adminSdkDiagnostic.safeReason), {
      diagnosticCode: adminSdkDiagnostic.code,
    });
    return initializeApp({ projectId: FIREBASE_PROJECT_ID });
  }

  try {
    return initializeApp({
      credential: applicationDefault(),
      projectId: FIREBASE_PROJECT_ID,
    });
  } catch (err) {
    adminSdkDiagnostic = {
      code: 'ADMIN_SDK_INIT_FAILED',
      safeReason: redactSecretsForLog(err instanceof Error ? err.message : String(err)),
      message: 'تعذر تهيئة Firebase Admin SDK على الخادم.',
    };
    logAdminSdkDiagnostic('init.application_default', err);
    return initializeApp({ projectId: FIREBASE_PROJECT_ID });
  }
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

type CanonicalRole = 'student' | 'teacher' | 'admin' | 'super_admin';

function normalizeCanonicalRole(raw: unknown): CanonicalRole | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed === 'super_admin') return 'super_admin';
  if (trimmed === 'admin' || trimmed === 'manager') return 'admin';
  if (trimmed === 'teacher') return 'teacher';
  if (trimmed === 'student') return 'student';
  return null;
}

interface VerifiedCaller {
  uid: string;
  email: string;
  emailVerified: boolean;
  isSuperAdminClaim: boolean;
  isAdminClaim: boolean;
  canManageAdminsClaim: boolean;
  idToken: string;
}

interface ManagerOrAdminContext {
  isAuthorized: boolean;
  isSuperAdmin: boolean;
  isAdmin: boolean;
  canManageAdmins: boolean;
  accountStatus: string;
  role: CanonicalRole;
}

async function verifyCaller(req: express.Request): Promise<VerifiedCaller> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    throw Object.assign(new Error('مطلوب توثيق جلسة Firebase للوصول إلى هذا الإجراء.'), {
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
    throw Object.assign(new Error('يجب تفعيل البريد الإلكتروني قبل متابعة هذا الإجراء.'), {
      statusCode: 403,
      code: 'EMAIL_NOT_VERIFIED',
    });
  }

  const isSuperAdminClaim =
    decoded.role === 'super_admin' ||
    decoded.super_admin === true ||
    decoded.superAdmin === true;
  const isAdminClaim =
    !isSuperAdminClaim &&
    (decoded.role === 'admin' ||
      decoded.admin === true ||
      decoded.role === 'manager' ||
      decoded.manager === true);

  return {
    uid: decoded.uid,
    email: (decoded.email || '').toLowerCase(),
    emailVerified: Boolean(decoded.email_verified),
    isSuperAdminClaim,
    isAdminClaim,
    canManageAdminsClaim:
      decoded.canManageAdmins === true || decoded.canManageManagers === true,
    idToken,
  };
}

async function checkIsManagerOrAdmin(
  caller: VerifiedCaller
): Promise<ManagerOrAdminContext> {
  const [adminDocRes, userDocRes] = await Promise.all([
    fetchFirestoreDocWithUserToken(`admins/${encodeURIComponent(caller.uid)}`, caller.idToken).catch(
      () => ({ status: 500, doc: null })
    ),
    fetchFirestoreDocWithUserToken(`users/${encodeURIComponent(caller.uid)}`, caller.idToken).catch(
      () => ({ status: 500, doc: null })
    ),
  ]);

  const userFields = userDocRes.status === 200 ? userDocRes.doc?.fields : undefined;
  const dbRoleNormalized = userFields ? normalizeCanonicalRole(extractString(userFields.role)) : null;
  const accountStatus = userFields ? extractString(userFields.accountStatus) : '';
  const dbCanManageAdmins = userFields
    ? extractBool(
        userFields.canManageAdmins,
        extractBool(userFields.canManageManagers, false)
      )
    : false;

  // Super Admin strictly requires BOTH verified Firebase Custom Claims AND /admins/{uid} doc
  const isSuperAdmin = Boolean(caller.isSuperAdminClaim && adminDocRes.status === 200);

  if (accountStatus === 'suspended') {
    return {
      isAuthorized: false,
      isSuperAdmin,
      isAdmin: false,
      canManageAdmins: false,
      accountStatus,
      role: isSuperAdmin ? 'super_admin' : dbRoleNormalized || 'student',
    };
  }

  if (isSuperAdmin) {
    return {
      isAuthorized: true,
      isSuperAdmin: true,
      isAdmin: false,
      canManageAdmins: true,
      accountStatus: accountStatus || 'approved',
      role: 'super_admin',
    };
  }

  const isAdmin =
    (caller.isAdminClaim || dbRoleNormalized === 'admin') &&
    (!userFields || accountStatus === 'approved');

  if (isAdmin) {
    return {
      isAuthorized: true,
      isSuperAdmin: false,
      isAdmin: true,
      canManageAdmins: Boolean(caller.canManageAdminsClaim || dbCanManageAdmins),
      accountStatus: accountStatus || 'approved',
      role: 'admin',
    };
  }

  const fallbackRole: CanonicalRole =
    dbRoleNormalized === 'teacher' ? 'teacher' : 'student';

  return {
    isAuthorized: false,
    isSuperAdmin: false,
    isAdmin: false,
    canManageAdmins: false,
    accountStatus: accountStatus || 'pending',
    role: fallbackRole,
  };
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
const VALID_ROLES = new Set(['student', 'teacher', 'admin', 'super_admin']);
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

function normalizeUsername(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

function isValidUsername(username: string): boolean {
  return /^[a-z0-9._-]{3,40}$/.test(username);
}

function isValidEmail(email: string): boolean {
  return Boolean(email && email.length <= 150 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
}

function isValidStrongPassword(password: string): boolean {
  return (
    password.length >= 8 &&
    password.length <= 128 &&
    /[A-Za-z]/.test(password) &&
    /[0-9]/.test(password)
  );
}

// ------------------------------------------------------------------
// Rate Limiting & Signed HttpOnly Secret-Admin Session Cookie
// ------------------------------------------------------------------
interface RateLimitEntry {
  count: number;
  resetAt: number;
}

type RateLimitScope = 'secure_admin' | 'unified_auth' | 'secret_setup';

const rateLimitMemory = new Map<string, RateLimitEntry>();
let rateLimitLoaded = false;

function ensureRateLimitLoaded(): void {
  if (rateLimitLoaded) return;
  rateLimitLoaded = true;
  try {
    if (fs.existsSync(RATE_LIMIT_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(RATE_LIMIT_PATH, 'utf-8')) as Record<string, RateLimitEntry>;
      const now = Date.now();
      Object.entries(parsed).forEach(([k, v]) => {
        if (v && typeof v.count === 'number' && typeof v.resetAt === 'number' && v.resetAt > now) {
          rateLimitMemory.set(k, v);
        }
      });
    }
  } catch {
    // ignore corrupt/empty store
  }
}

function persistRateLimits(): void {
  try {
    const now = Date.now();
    const obj: Record<string, RateLimitEntry> = {};
    for (const [k, v] of rateLimitMemory.entries()) {
      if (v.resetAt > now) {
        obj[k] = v;
      } else {
        rateLimitMemory.delete(k);
      }
    }
    fs.writeFileSync(RATE_LIMIT_PATH, JSON.stringify(obj), 'utf-8');
  } catch {
    // non-fatal
  }
}

function getClientIp(req: express.Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0]!.trim().slice(0, 64);
  }
  return (req.ip || 'unknown').slice(0, 64);
}

function getRateLimitBounds(scope: RateLimitScope): { windowMs: number; maxPerTarget: number; maxPerIp: number } {
  if (scope === 'secure_admin' || scope === 'secret_setup') {
    return { windowMs: 15 * 60 * 1000, maxPerTarget: 5, maxPerIp: 15 };
  }
  return { windowMs: 15 * 60 * 1000, maxPerTarget: 10, maxPerIp: 30 };
}

function checkRateLimit(
  scope: RateLimitScope,
  ip: string,
  identifier: string
): { blocked: boolean; retryAfterSeconds: number } {
  ensureRateLimitLoaded();
  const { maxPerTarget, maxPerIp } = getRateLimitBounds(scope);
  const now = Date.now();
  const normId = identifier.trim().toLowerCase().slice(0, 120);
  const keys = [`${scope}:ip:${ip}`, `${scope}:id:${ip}:${normId}`];
  const limits = [maxPerIp, maxPerTarget];

  for (let i = 0; i < keys.length; i++) {
    const entry = rateLimitMemory.get(keys[i]!);
    if (entry) {
      if (entry.resetAt <= now) {
        rateLimitMemory.delete(keys[i]!);
      } else if (entry.count >= limits[i]!) {
        return {
          blocked: true,
          retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
        };
      }
    }
  }
  return { blocked: false, retryAfterSeconds: 0 };
}

function recordFailedAttempt(scope: RateLimitScope, ip: string, identifier: string): void {
  ensureRateLimitLoaded();
  const { windowMs } = getRateLimitBounds(scope);
  const now = Date.now();
  const normId = identifier.trim().toLowerCase().slice(0, 120);
  const keys = [`${scope}:ip:${ip}`, `${scope}:id:${ip}:${normId}`];
  for (const key of keys) {
    const cur = rateLimitMemory.get(key);
    if (!cur || cur.resetAt <= now) {
      rateLimitMemory.set(key, { count: 1, resetAt: now + windowMs });
    } else {
      cur.count += 1;
    }
  }
  persistRateLimits();
}

function clearFailedAttempts(scope: RateLimitScope, ip: string, identifier: string): void {
  ensureRateLimitLoaded();
  const normId = identifier.trim().toLowerCase().slice(0, 120);
  rateLimitMemory.delete(`${scope}:id:${ip}:${normId}`);
  persistRateLimits();
}

function getSessionSecretKey(): Buffer {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured) {
    return crypto.createHash('sha256').update(configured).digest();
  }
  return EPHEMERAL_SESSION_SECRET;
}

interface SecretAdminCookiePayload {
  uid: string;
  email: string;
  role: 'admin';
  iat: number;
  exp: number;
}

function signSecretAdminToken(payload: SecretAdminCookiePayload): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecretKey()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifySecretAdminToken(token: string | undefined): SecretAdminCookiePayload | null {
  if (!token || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  try {
    const expectedSig = crypto
      .createHmac('sha256', getSessionSecretKey())
      .update(body)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf-8')) as SecretAdminCookiePayload;
    if (
      !parsed ||
      typeof parsed.uid !== 'string' ||
      parsed.role !== 'admin' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(req: express.Request): Record<string, string> {
  const raw = req.headers.cookie;
  const out: Record<string, string> = {};
  if (!raw) return out;
  for (const part of raw.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function isHttpsRequest(req: express.Request): boolean {
  if (req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return proto.includes('https');
}

function setSecretAdminCookie(req: express.Request, res: express.Response, payload: SecretAdminCookiePayload): void {
  const token = signSecretAdminToken(payload);
  const https = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'Max-Age=7200',
    https ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (https) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSecretAdminCookie(req: express.Request, res: express.Response): void {
  const https = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    https ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (https) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function assertSameOrigin(req: express.Request): void {
  const originHeader = req.headers.origin;
  if (!originHeader) return;
  const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
  if (!expectedHost) return;
  try {
    const parsedOrigin = new URL(originHeader);
    if (parsedOrigin.host.toLowerCase() !== expectedHost) {
      throw Object.assign(new Error('مصدر الطلب غير مصرح به (Cross-Origin Rejected).'), {
        statusCode: 403,
        code: 'CSRF_ORIGIN_MISMATCH',
      });
    }
  } catch (err) {
    if ((err as { statusCode?: number }).statusCode === 403) throw err;
    throw Object.assign(new Error('ترويسة الأصل غير صالحة.'), {
      statusCode: 403,
      code: 'CSRF_INVALID_ORIGIN',
    });
  }
}

async function resolveIdentifierToEmail(
  identifierRaw: string
): Promise<{ email: string; uid?: string; fromUsername: boolean } | null> {
  const trimmed = identifierRaw.trim().toLowerCase();
  if (!trimmed) return null;
  if (trimmed.includes('@')) {
    return isValidEmail(trimmed) ? { email: trimmed, fromUsername: false } : null;
  }
  if (!isValidUsername(trimmed)) {
    return null;
  }
  const unameSnap = await adminDb.collection('usernames').doc(trimmed).get();
  if (unameSnap.exists) {
    const data = unameSnap.data() || {};
    const email = String(data.email || '').trim().toLowerCase();
    const uid = String(data.uid || '').trim();
    if (email) {
      return { email, uid, fromUsername: true };
    }
  }
  const userQuery = await adminDb.collection('users').where('username', '==', trimmed).limit(1).get();
  if (!userQuery.empty) {
    const docSnap = userQuery.docs[0]!;
    const uid = docSnap.id;
    const privSnap = await adminDb.collection('users').doc(uid).collection('private').doc('info').get();
    const privEmail = privSnap.exists ? String(privSnap.data()?.email || '').trim().toLowerCase() : '';
    if (privEmail) {
      return { email: privEmail, uid, fromUsername: true };
    }
    const authUser = await adminAuth.getUser(uid);
    if (authUser.email) {
      return { email: authUser.email.toLowerCase(), uid, fromUsername: true };
    }
  }
  return null;
}

async function verifyPasswordViaIdentityToolkit(
  email: string,
  password: string
): Promise<{ idToken: string; localId: string; email: string }> {
  if (!FIREBASE_API_KEY) {
    throw Object.assign(new Error('مفتاح Firebase API غير متاح للتحقق من كلمة المرور.'), {
      statusCode: 500,
      code: 'FIREBASE_API_KEY_MISSING',
    });
  }
  const resp = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(FIREBASE_API_KEY)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        password,
        returnSecureToken: true,
      }),
    }
  );
  const data = (await resp.json().catch(() => ({}))) as {
    idToken?: string;
    localId?: string;
    email?: string;
    error?: { message?: string };
  };
  if (!resp.ok || !data.idToken || !data.localId) {
    const reason = String(data.error?.message || '');
    if (reason.includes('USER_DISABLED')) {
      throw Object.assign(new Error('هذا الحساب معطل من إدارة الأكاديمية.'), {
        statusCode: 403,
        code: 'ACCOUNT_DISABLED',
      });
    }
    if (reason.includes('TOO_MANY_ATTEMPTS_TRY_LATER')) {
      throw Object.assign(new Error('تم حظر المحاولات مؤقتاً لكثرة الإدخالات الخاطئة؛ حاول بعد قليل.'), {
        statusCode: 429,
        code: 'TOO_MANY_ATTEMPTS',
      });
    }
    throw Object.assign(new Error('بيانات الدخول غير صحيحة.'), {
      statusCode: 401,
      code: 'INVALID_CREDENTIALS',
    });
  }
  return {
    idToken: data.idToken,
    localId: data.localId,
    email: (data.email || email).toLowerCase(),
  };
}

function handleAdminSdkError(
  err: unknown,
  stage = 'admin_sdk'
): { status: number; code: string; message: string } {
  if (adminSdkDiagnostic) {
    logAdminSdkDiagnostic(stage, err ?? new Error(adminSdkDiagnostic.safeReason), {
      diagnosticCode: adminSdkDiagnostic.code,
      parsedProjectIdMatch: parsedServiceAccountProjectMatch,
    });
    return {
      status: 503,
      code: adminSdkDiagnostic.code,
      message: adminSdkDiagnostic.message,
    };
  }

  logAdminSdkDiagnostic(stage, err, {
    parsedProjectIdMatch: parsedServiceAccountProjectMatch,
  });

  const msg = err instanceof Error ? err.message : String(err || '');
  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code || '') : '';

  if (
    msg.includes('ERR_OSSL') ||
    msg.includes('DECODER routines') ||
    msg.includes('PEM routines') ||
    msg.includes('Invalid PEM')
  ) {
    return {
      status: 503,
      code: 'FIREBASE_SERVICE_ACCOUNT_JSON_INVALID',
      message:
        'مفتاح private_key داخل FIREBASE_SERVICE_ACCOUNT_JSON غير صالح. تأكد من الحفاظ على تنسيق \\n وعدم اقتصاص المفتاح.',
    };
  }
  if (code === '5' || code === 'not-found' || msg.includes('5 NOT_FOUND') || msg.includes('Database') && msg.includes('does not exist')) {
    return {
      status: 503,
      code: 'FIRESTORE_DATABASE_NOT_FOUND',
      message: `تعذر العثور على قاعدة بيانات Firestore (${FIRESTORE_DATABASE_ID}) في المشروع (${FIREBASE_PROJECT_ID}).`,
    };
  }
  if (
    code === '16' ||
    code === 'unauthenticated' ||
    msg.includes('16 UNAUTHENTICATED') ||
    msg.includes('invalid_grant')
  ) {
    return {
      status: 503,
      code: 'ADMIN_SDK_AUTH_FAILED',
      message:
        'فشلت مصادقة Firebase Admin SDK باستخدام مفتاح حساب الخدمة الحالي (قد يكون المفتاح مُلغى أو غير مطابق للمشروع).',
    };
  }
  if (
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('7 PERMISSION_DENIED') ||
    msg.includes('Could not load the default credentials') ||
    msg.includes('metadata.google.internal') ||
    code === '7' ||
    code.includes('insufficient-permission')
  ) {
    return {
      status: 503,
      code: 'ADMIN_SDK_IAM_REQUIRED',
      message:
        'تعذر تنفيذ إدارة الحسابات عبر Firebase Admin SDK على الخادم. تأكد من إعداد متغير البيئة FIREBASE_SERVICE_ACCOUNT_JSON على الخادم (أو منح حساب الخدمة صلاحيات roles/firebaseauth.admin و roles/datastore.user على المشروع).',
    };
  }
  if (
    code === '14' ||
    code === '4' ||
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    msg.includes('14 UNAVAILABLE') ||
    msg.includes('4 DEADLINE_EXCEEDED') ||
    msg.includes('ETIMEDOUT') ||
    msg.includes('ECONNRESET')
  ) {
    return {
      status: 503,
      code: 'FIRESTORE_UNAVAILABLE',
      message: 'تعذر الوصول إلى قاعدة بيانات Firestore مؤقتاً. يرجى المحاولة بعد لحظات.',
    };
  }
  if (
    code === '8' ||
    code === 'resource-exhausted' ||
    msg.includes('8 RESOURCE_EXHAUSTED') ||
    msg.includes('Quota exceeded')
  ) {
    return {
      status: 503,
      code: 'FIRESTORE_QUOTA_EXCEEDED',
      message: 'تم تجاوز حصة القراءة/الكتابة اليومية في قاعدة بيانات Firestore.',
    };
  }
  if (code === '9' || code === 'failed-precondition' || msg.includes('9 FAILED_PRECONDITION')) {
    return {
      status: 503,
      code: 'FIRESTORE_PRECONDITION_FAILED',
      message: 'تعذر تنفيذ الاستعلام في Firestore بسبب شرط مسبق أو فهرس مطلوب.',
    };
  }
  if (code === '3' || code === 'invalid-argument' || msg.includes('3 INVALID_ARGUMENT')) {
    return {
      status: 503,
      code: 'FIRESTORE_INVALID_ARGUMENT',
      message: `معاملات الاتصال بقاعدة بيانات Firestore غير صالحة (${FIRESTORE_DATABASE_ID}).`,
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
    message: 'تعذر إتمام عملية التحقق أو إدارة الحساب عبر الخادم حالياً.',
  };
}

async function requireManagerOrAdminCaller(
  req: express.Request
): Promise<VerifiedCaller & ManagerOrAdminContext> {
  assertSameOrigin(req);
  const caller = await verifyCaller(req);
  const roleCtx = await checkIsManagerOrAdmin(caller);
  if (roleCtx.accountStatus === 'suspended') {
    throw Object.assign(new Error('هذا الحساب موقوف حالياً ولا يمكنه تنفيذ إجراءات إدارية.'), {
      statusCode: 403,
      code: 'ACCOUNT_SUSPENDED',
    });
  }
  if (!roleCtx.isAuthorized) {
    throw Object.assign(new Error('هذا الإجراء مقتصر على الإدارة والمديرين المعتمدين فقط.'), {
      statusCode: 403,
      code: 'MANAGER_OR_ADMIN_REQUIRED',
    });
  }
  return { ...caller, ...roleCtx };
}

function serializeTimestamp(val: unknown): string | undefined {
  if (!val) return undefined;
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString().slice(0, 10);
  }
  if (typeof val === 'string') return val.slice(0, 10);
  return undefined;
}

function serializeTimestampIso(val: unknown): string | undefined {
  if (!val) return undefined;
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return undefined;
}

function hashInviteToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken.trim()).digest('hex');
}

function buildPublicOrigin(req: express.Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (originHeader && /^https?:\/\//i.test(originHeader)) {
    return originHeader.replace(/\/+$/, '');
  }
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000').trim();
  const proto = isHttpsRequest(req) ? 'https' : 'http';
  return `${proto}://${host}`;
}

async function resolveAuthoritativeRoleForLogin(
  uid: string,
  decodedClaims: Record<string, unknown>,
  idToken: string
): Promise<{ role: CanonicalRole; accountStatus: string }> {
  const [adminLookup, userLookup] = await Promise.all([
    fetchFirestoreDocWithUserToken(`admins/${encodeURIComponent(uid)}`, idToken).catch(() => ({
      status: 500,
      doc: null,
    })),
    fetchFirestoreDocWithUserToken(`users/${encodeURIComponent(uid)}`, idToken).catch(() => ({
      status: 500,
      doc: null,
    })),
  ]);

  const userFields = userLookup.status === 200 ? userLookup.doc?.fields : undefined;
  const dbRoleNormalized = userFields ? normalizeCanonicalRole(extractString(userFields.role)) : null;
  const accountStatus = userFields ? extractString(userFields.accountStatus) : '';

  const isSuperAdminClaim =
    decodedClaims.role === 'super_admin' ||
    decodedClaims.super_admin === true ||
    decodedClaims.superAdmin === true;

  if (isSuperAdminClaim && adminLookup.status === 200) {
    return { role: 'super_admin', accountStatus: accountStatus || 'approved' };
  }

  if (
    decodedClaims.role === 'admin' ||
    decodedClaims.admin === true ||
    decodedClaims.role === 'manager' ||
    decodedClaims.manager === true ||
    dbRoleNormalized === 'admin'
  ) {
    return { role: 'admin', accountStatus: accountStatus || 'approved' };
  }
  if (
    decodedClaims.role === 'teacher' ||
    decodedClaims.teacher === true ||
    dbRoleNormalized === 'teacher'
  ) {
    return { role: 'teacher', accountStatus: accountStatus || 'pending' };
  }
  return { role: 'student', accountStatus: accountStatus || 'pending' };
}

async function checkFirstAdminInitialized(): Promise<boolean> {
  const [bootstrapSnap, adminsSnap, superAdminUsersSnap] = await Promise.all([
    adminDb.collection('systemState').doc('adminBootstrap').get(),
    adminDb.collection('admins').limit(1).get(),
    adminDb.collection('users').where('role', '==', 'super_admin').limit(1).get(),
  ]);
  const bootData = bootstrapSnap.exists ? bootstrapSnap.data() : undefined;
  return Boolean(
    bootData?.completed === true ||
      bootData?.initialized === true ||
      !adminsSnap.empty ||
      !superAdminUsersSnap.empty
  );
}

export function createApiApp(): express.Express {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '32kb' }));

  // ------------------------------------------------------------------
  // Secret First-Super-Admin Bootstrap API (/secret-admin-setup)
  // ------------------------------------------------------------------
  app.get('/api/secret-admin-setup/status', async (_req, res) => {
    try {
      if (adminSdkDiagnostic) {
        const mapped = handleAdminSdkError(
          new Error(adminSdkDiagnostic.safeReason),
          'secret_admin_setup.status.preflight'
        );
        res.status(mapped.status).json({
          initialized: false,
          setupEnabled: false,
          code: mapped.code,
          message: mapped.message,
        });
        return;
      }

      const secretConfigured = Boolean((process.env.ADMIN_SETUP_SECRET || '').trim());
      const initialized = await checkFirstAdminInitialized();
      res.json({
        initialized,
        setupEnabled: !initialized && secretConfigured,
        secretConfigured,
        ...(initialized ? { message: 'تم إغلاق مرحلة التأسيس، يرجى تسجيل الدخول.' } : {}),
      });
    } catch (err) {
      const mapped = handleAdminSdkError(err, 'secret_admin_setup.status.firestore_read');
      res.status(mapped.status).json({
        initialized: false,
        setupEnabled: false,
        code: mapped.code,
        message: mapped.message,
      });
    }
  });

  app.post('/api/secret-admin-setup', async (req, res) => {
    const ip = getClientIp(req);
    const body = (req.body || {}) as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const username = normalizeUsername(body.username);
    let lockAcquired = false;
    let reservedUsernameLock: string | null = null;
    let createdAuthUid: string | null = null;
    const bootstrapRef = adminDb.collection('systemState').doc('adminBootstrap');

    try {
      if (adminSdkDiagnostic) {
        const mapped = handleAdminSdkError(
          new Error(adminSdkDiagnostic.safeReason),
          'secret_admin_setup.post.preflight'
        );
        res.status(mapped.status).json({ code: mapped.code, message: mapped.message });
        return;
      }

      assertSameOrigin(req);

      const rateCheck = checkRateLimit('secret_setup', ip, email || 'bootstrap');
      if (rateCheck.blocked) {
        res.status(429).json({
          code: 'RATE_LIMITED',
          retryAfterSeconds: rateCheck.retryAfterSeconds,
          message: `تم تجاوز الحد المسموح لمحاولات التأسيس. يرجى الانتظار ${Math.ceil(
            rateCheck.retryAfterSeconds / 60
          )} دقيقة.`,
        });
        return;
      }

      const configuredSecret = (process.env.ADMIN_SETUP_SECRET || '').trim();
      if (!configuredSecret) {
        res.status(503).json({
          code: 'ADMIN_SETUP_SECRET_NOT_CONFIGURED',
          message: 'مفتاح التأسيس السري غير مُعد على الخادم (ADMIN_SETUP_SECRET).',
        });
        return;
      }

      const fullName = clampText(body.fullName, 2, 100);
      const password = typeof body.password === 'string' ? body.password : '';
      const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';
      const providedSecret = typeof body.setupSecret === 'string' ? body.setupSecret.trim() : '';

      if (!fullName) {
        res.status(400).json({ code: 'INVALID_NAME', message: 'يرجى إدخال الاسم الكامل (حرفين على الأقل).' });
        return;
      }
      if (username && !isValidUsername(username)) {
        res.status(400).json({
          code: 'INVALID_USERNAME',
          message: 'اسم المستخدم يجب أن يكون 3 إلى 40 حرفاً بالإنجليزية والأرقام أو (. _ -) فقط.',
        });
        return;
      }
      if (!isValidEmail(email) || email.endsWith('.local')) {
        res.status(400).json({ code: 'INVALID_EMAIL', message: 'يرجى إدخال بريد إلكتروني صحيح.' });
        return;
      }
      if (!isValidStrongPassword(password)) {
        res.status(400).json({
          code: 'INVALID_PASSWORD',
          message: 'كلمة المرور يجب أن تكون 8 أحرف على الأقل وتشمل حروفاً وأرقاماً.',
        });
        return;
      }
      if (password !== confirmPassword) {
        res.status(400).json({
          code: 'PASSWORD_MISMATCH',
          message: 'كلمة المرور وتأكيد كلمة المرور غير متطابقتين.',
        });
        return;
      }
      if (!providedSecret) {
        res.status(400).json({
          code: 'SETUP_SECRET_REQUIRED',
          message: 'يرجى إدخال مفتاح التأسيس السري.',
        });
        return;
      }

      const expectedDigest = crypto.createHash('sha256').update(configuredSecret, 'utf8').digest();
      const providedDigest = crypto.createHash('sha256').update(providedSecret, 'utf8').digest();
      if (!crypto.timingSafeEqual(expectedDigest, providedDigest)) {
        recordFailedAttempt('secret_setup', ip, email || 'bootstrap');
        res.status(403).json({
          code: 'INVALID_SETUP_SECRET',
          message: 'مفتاح التأسيس السري غير صحيح.',
        });
        return;
      }

      // Atomic Firestore transaction to prevent concurrent creation of two first Super Admins
      await adminDb.runTransaction(async (tx) => {
        const txReads: [
          Promise<FirebaseFirestore.DocumentSnapshot>,
          Promise<FirebaseFirestore.QuerySnapshot>,
          Promise<FirebaseFirestore.QuerySnapshot>,
          Promise<FirebaseFirestore.DocumentSnapshot | null>,
          Promise<FirebaseFirestore.QuerySnapshot | null>
        ] = [
          tx.get(bootstrapRef),
          tx.get(adminDb.collection('admins').limit(1)),
          tx.get(adminDb.collection('users').where('role', '==', 'super_admin').limit(1)),
          username ? tx.get(adminDb.collection('usernames').doc(username)) : Promise.resolve(null),
          username ? tx.get(adminDb.collection('users').where('username', '==', username).limit(1)) : Promise.resolve(null),
        ];
        const [bootSnap, adminsSnap, superAdminUsersSnap, unameSnap, unameUsersSnap] = await Promise.all(txReads);

        const bootData = bootSnap.exists ? bootSnap.data() : undefined;
        if (
          bootData?.completed === true ||
          bootData?.initialized === true ||
          !adminsSnap.empty ||
          !superAdminUsersSnap.empty
        ) {
          throw Object.assign(new Error('تم إغلاق مرحلة التأسيس، يرجى تسجيل الدخول.'), {
            statusCode: 409,
            code: 'ADMIN_ALREADY_EXISTS',
          });
        }

        if (bootData?.status === 'in_progress') {
          const claimedAtMs = typeof bootData.claimedAtMs === 'number' ? bootData.claimedAtMs : 0;
          if (Date.now() - claimedAtMs < 60_000) {
            throw Object.assign(
              new Error('توجد عملية تأسيس قيد التنفيذ حالياً؛ يرجى الانتظار لحظات.'),
              {
                statusCode: 409,
                code: 'SETUP_IN_PROGRESS',
              }
            );
          }
        }

        if (username && ((unameSnap && unameSnap.exists) || (unameUsersSnap && !unameUsersSnap.empty))) {
          throw Object.assign(new Error('اسم المستخدم مسجل مسبقاً؛ يرجى اختيار اسم مستخدم آخر.'), {
            statusCode: 409,
            code: 'USERNAME_ALREADY_EXISTS',
          });
        }

        tx.set(bootstrapRef, {
          status: 'in_progress',
          initialized: false,
          completed: false,
          claimedByEmail: email,
          ...(username ? { claimedUsername: username } : {}),
          claimedAtMs: Date.now(),
          claimedAt: FieldValue.serverTimestamp(),
        });

        if (username) {
          tx.set(adminDb.collection('usernames').doc(username), {
            username,
            email,
            role: 'super_admin',
            status: 'reserved_bootstrap',
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
      });
      lockAcquired = true;
      reservedUsernameLock = username || null;

      const createdUser = await adminAuth.createUser({
        email,
        password,
        displayName: fullName,
        emailVerified: true,
        disabled: false,
      });
      createdAuthUid = createdUser.uid;

      await adminAuth.setCustomUserClaims(createdUser.uid, {
        role: 'super_admin',
        super_admin: true,
        superAdmin: true,
        canManageAdmins: true,
      });

      const batch = adminDb.batch();
      const userRef = adminDb.collection('users').doc(createdUser.uid);
      const privateRef = userRef.collection('private').doc('info');
      const adminRef = adminDb.collection('admins').doc(createdUser.uid);

      batch.set(bootstrapRef, {
        status: 'completed',
        initialized: true,
        completed: true,
        adminUid: createdUser.uid,
        adminEmail: email,
        ...(username ? { adminUsername: username } : {}),
        completedAt: FieldValue.serverTimestamp(),
      });

      batch.set(adminRef, {
        uid: createdUser.uid,
        email,
        grantedAt: FieldValue.serverTimestamp(),
      });

      batch.set(userRef, {
        uid: createdUser.uid,
        displayName: fullName,
        ...(username ? { username } : {}),
        role: 'super_admin',
        accountStatus: 'approved',
        canManageAdmins: true,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      batch.set(privateRef, {
        uid: createdUser.uid,
        ...(username ? { username } : {}),
        email,
        phone: '0100000000',
        updatedAt: FieldValue.serverTimestamp(),
      });

      if (username) {
        batch.set(adminDb.collection('usernames').doc(username), {
          username,
          uid: createdUser.uid,
          email,
          role: 'super_admin',
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      batch.set(adminDb.collection('auditLogs').doc(`boot_${Date.now()}_${createdUser.uid.slice(0, 8)}`), {
        actorUid: createdUser.uid,
        actorEmail: email,
        actionType: 'secret_admin_bootstrap',
        targetCollection: 'admins',
        targetId: createdUser.uid,
        summary: `تأسيس أول مدير عام للنظام (Super Admin) وإغلاق مرحلة التأسيس: ${fullName} (${email})`,
        createdAt: FieldValue.serverTimestamp(),
      });

      await batch.commit();
      createdAuthUid = null;
      lockAcquired = false;
      reservedUsernameLock = null;
      clearFailedAttempts('secret_setup', ip, email || 'bootstrap');

      res.status(201).json({
        ok: true,
        uid: createdUser.uid,
        email,
        ...(username ? { username } : {}),
        displayName: fullName,
        role: 'super_admin',
        message: 'تم إنشاء أول حساب مدير عام (Super Admin) بنجاح وإغلاق صفحة التأسيس نهائياً.',
      });
    } catch (err) {
      if (createdAuthUid) {
        await adminAuth.deleteUser(createdAuthUid).catch(() => {});
      }
      if (reservedUsernameLock) {
        await adminDb.collection('usernames').doc(reservedUsernameLock).delete().catch(() => {});
      }
      if (lockAcquired) {
        await bootstrapRef.delete().catch(() => {});
      }
      const explicitStatus = (err as { statusCode?: number }).statusCode;
      if (explicitStatus) {
        res.status(explicitStatus).json({
          code: (err as { code?: string }).code || 'BOOTSTRAP_FAILED',
          message: err instanceof Error ? err.message : 'تعذر إتمام التأسيس.',
        });
        return;
      }
      const mapped = handleAdminSdkError(err, 'secret_admin_setup.post.error');
      res.status(mapped.status).json({ code: mapped.code, message: mapped.message });
    }
  });

  // ------------------------------------------------------------------
  // Unified Login Resolver (Single Auth Entrypoint - Supports Email OR Legacy Username)
  // ------------------------------------------------------------------
  app.post('/api/auth/login', async (req, res) => {
    const ip = getClientIp(req);
    const body = (req.body || {}) as { identifier?: unknown; password?: unknown };
    const identifier = typeof body.identifier === 'string' ? body.identifier.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!identifier || !password) {
      res.status(400).json({
        code: 'MISSING_CREDENTIALS',
        message: 'يرجى إدخال البريد الإلكتروني وكلمة المرور.',
      });
      return;
    }

    const rateCheck = checkRateLimit('unified_auth', ip, identifier);
    if (rateCheck.blocked) {
      res.status(429).json({
        code: 'RATE_LIMITED',
        retryAfterSeconds: rateCheck.retryAfterSeconds,
        message: `تم تجاوز الحد المسموح لمحاولات الدخول. يرجى المحاولة بعد ${Math.ceil(rateCheck.retryAfterSeconds / 60)} دقيقة.`,
      });
      return;
    }

    try {
      const resolved = await resolveIdentifierToEmail(identifier);
      if (!resolved) {
        recordFailedAttempt('unified_auth', ip, identifier);
        res.status(401).json({
          code: 'INVALID_CREDENTIALS',
          message: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
        });
        return;
      }

      const authResult = await verifyPasswordViaIdentityToolkit(resolved.email, password);
      const decoded = await adminAuth.verifyIdToken(authResult.idToken);

      const { role, accountStatus } = await resolveAuthoritativeRoleForLogin(
        decoded.uid,
        decoded as unknown as Record<string, unknown>,
        authResult.idToken
      );

      if (accountStatus === 'suspended') {
        res.status(403).json({
          code: 'ACCOUNT_SUSPENDED',
          message: 'تم إيقاف هذا الحساب من إدارة الأكاديمية.',
        });
        return;
      }

      clearFailedAttempts('unified_auth', ip, identifier);
      res.json({
        ok: true,
        email: authResult.email,
        role,
        accountStatus,
      });
    } catch (err) {
      const explicitStatus = (err as { statusCode?: number }).statusCode;
      const explicitCode = (err as { code?: string }).code;
      if (explicitStatus === 401 || explicitStatus === 403 || explicitStatus === 429) {
        if (explicitStatus === 401) {
          recordFailedAttempt('unified_auth', ip, identifier);
        }
        res.status(explicitStatus).json({
          code: explicitCode || 'AUTH_FAILED',
          message: err instanceof Error ? err.message : 'تعذر تسجيل الدخول.',
        });
        return;
      }
      const mapped = handleAdminSdkError(err);
      res.status(mapped.status).json({ code: mapped.code, message: mapped.message });
    }
  });

  // Legacy separate admin login portal is retired: all authentication uses the single unified homepage login.
  app.post('/api/secure-admin/login', (_req, res) => {
    res.status(410).json({
      code: 'UNIFIED_LOGIN_ONLY',
      message: 'تم توحيد تسجيل الدخول عبر النموذج الرئيسي في الصفحة الرئيسية فقط.',
    });
  });

  app.get('/api/secure-admin/session', async (req, res) => {
    try {
      const caller = await requireManagerOrAdminCaller(req);
      res.json({
        verified: true,
        uid: caller.uid,
        email: caller.email,
        role: caller.role,
        isSuperAdmin: caller.isSuperAdmin,
        canManageAdmins: caller.canManageAdmins,
      });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode || 401;
      res.status(status).json({
        verified: false,
        code: (err as { code?: string }).code || 'UNAUTHORIZED',
        message: err instanceof Error ? err.message : 'غير مصرح.',
      });
    }
  });

  app.post('/api/secure-admin/logout', (req, res) => {
    try {
      assertSameOrigin(req);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode || 403;
      res.status(status).json({
        code: (err as { code?: string }).code || 'CSRF_REJECTED',
        message: err instanceof Error ? err.message : 'مصدر غير مصرح.',
      });
      return;
    }
    clearSecretAdminCookie(req, res);
    res.json({ ok: true });
  });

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

      const roleCtx = await checkIsManagerOrAdmin(caller);
      const isAdminUser = roleCtx.isAuthorized;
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
        roleInLesson: isTeacherUser
          ? 'teacher'
          : roleCtx.isSuperAdmin
          ? 'super_admin'
          : roleCtx.isAdmin
          ? 'admin'
          : 'student',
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

      const roleCtx = await checkIsManagerOrAdmin(caller);
      const isAdminUser = roleCtx.isAuthorized;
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
  // Protected Admin/Super-Admin Account Management & Invitations APIs
  // ------------------------------------------------------------------
  app.get('/api/admin/accounts', async (req, res) => {
    try {
      const caller = await requireManagerOrAdminCaller(req);
      const searchQ = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
      const roleFilter = typeof req.query.role === 'string' ? req.query.role.trim() : 'all';

      const [usersSnap, teachersSnap, usernamesSnap, adminsSnap, authList] = await Promise.all([
        adminDb.collection('users').limit(150).get(),
        adminDb.collection('teacherApplications').limit(100).get(),
        adminDb.collection('usernames').limit(200).get(),
        adminDb.collection('admins').limit(50).get(),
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

      const adminMarkerSet = new Set<string>(adminsSnap.docs.map((d) => d.id));

      const usernameByUidMap = new Map<string, string>();
      usernamesSnap.docs.forEach((d) => {
        const data = d.data();
        const uid = String(data.uid || '').trim();
        if (uid) usernameByUidMap.set(uid, String(data.username || d.id));
      });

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
          const isSuperAdmin = Boolean(
            adminMarkerSet.has(uid) &&
              (claims.role === 'super_admin' ||
                claims.super_admin === true ||
                claims.superAdmin === true)
          );
          const profRoleNormalized = normalizeCanonicalRole(prof?.role);
          const claimRole: CanonicalRole | null = isSuperAdmin
            ? 'super_admin'
            : claims.role === 'admin' ||
              claims.admin === true ||
              claims.role === 'manager' ||
              claims.manager === true
            ? 'admin'
            : claims.role === 'teacher' || claims.teacher === true
            ? 'teacher'
            : claims.role === 'student'
            ? 'student'
            : null;

          const role: CanonicalRole = isSuperAdmin
            ? 'super_admin'
            : profRoleNormalized && profRoleNormalized !== 'super_admin'
            ? profRoleNormalized
            : claimRole || 'student';
          const accountStatus =
            (prof?.accountStatus as string) ||
            (role === 'super_admin' || role === 'admin' ? 'approved' : 'pending');
          const displayName = String(
            prof?.displayName || authUser?.displayName || authUser?.email?.split('@')[0] || 'مستخدم'
          );
          const username =
            String(prof?.username || usernameByUidMap.get(uid) || priv?.username || '')
              .trim()
              .toLowerCase() || undefined;
          const email = String(priv?.email || authUser?.email || tData?.email || '');
          const phone = String(priv?.phone || tData?.phone || '');
          const canManageAdmins = Boolean(
            isSuperAdmin ||
              prof?.canManageAdmins === true ||
              prof?.canManageManagers === true ||
              claims.canManageAdmins === true ||
              claims.canManageManagers === true
          );

          return {
            uid,
            username,
            displayName,
            email,
            phone,
            role,
            claimRole,
            isSuperAdmin,
            canManageAdmins,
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
          // Ordinary admins cannot view or tamper with Super Admin accounts
          if (!caller.isSuperAdmin && item.isSuperAdmin) {
            return false;
          }
          if (roleFilter === 'staff') {
            if (item.role !== 'super_admin' && item.role !== 'admin' && item.role !== 'teacher') {
              return false;
            }
          } else if (roleFilter !== 'all' && item.role !== roleFilter) {
            return false;
          }
          if (!searchQ) return true;
          return (
            item.displayName.toLowerCase().includes(searchQ) ||
            (item.username || '').includes(searchQ) ||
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

  // Method A: Direct account provisioning (admin or teacher; super_admin creation strictly blocked here)
  app.post('/api/admin/accounts', async (req, res) => {
    let createdAuthUid: string | null = null;
    let reservedUsername: string | null = null;
    try {
      const caller = await requireManagerOrAdminCaller(req);
      const body = (req.body || {}) as Record<string, unknown>;

      const rawRole = typeof body.role === 'string' ? body.role.trim() : '';
      if (rawRole === 'super_admin') {
        res.status(403).json({
          code: 'SUPER_ADMIN_IMMUTABLE',
          message: 'لا يمكن إنشاء حساب مدير عام (Super Admin) إلا عبر مرحلة التأسيس الأولى.',
        });
        return;
      }
      const role = rawRole === 'manager' ? 'admin' : rawRole;
      if (role !== 'teacher' && role !== 'admin') {
        res.status(400).json({
          code: 'INVALID_ROLE',
          message: 'يسمح فقط بإنشاء حسابات معلم (teacher) أو مدير (admin) من لوحة الإدارة.',
        });
        return;
      }

      if (role === 'admin' && !caller.isSuperAdmin && !caller.canManageAdmins) {
        res.status(403).json({
          code: 'ADMIN_PERMISSION_REQUIRED',
          message: 'إنشاء حساب مدير جديد يتطلب تفويضاً صريحاً أو صلاحية المدير العام (Super Admin).',
        });
        return;
      }

      const requestedCanManageAdmins =
        typeof body.canManageAdmins === 'boolean'
          ? body.canManageAdmins
          : body.canManageManagers === true;
      const grantCanManageAdmins = role === 'admin' ? Boolean(requestedCanManageAdmins) : false;
      if (role === 'admin' && grantCanManageAdmins && !caller.isSuperAdmin) {
        res.status(403).json({
          code: 'SUPER_ADMIN_ONLY',
          message: 'تفويض صلاحية إدارة المديرين مقتصر على المدير العام للنظام (Super Admin) فقط.',
        });
        return;
      }

      const fullName = clampText(body.fullName, 2, 100);
      const rawUsername = normalizeUsername(body.username);
      const rawEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const provisioningMode = body.provisioningMode === 'setup_link' ? 'setup_link' : 'direct_password';

      if (!fullName) {
        res.status(400).json({ code: 'INVALID_NAME', message: 'يرجى إدخال الاسم الكامل (حرفين على الأقل).' });
        return;
      }

      if (rawUsername && !isValidUsername(rawUsername)) {
        res.status(400).json({
          code: 'INVALID_USERNAME',
          message: 'اسم المستخدم يجب أن يكون 3 إلى 40 حرفاً بالإنجليزية والأرقام أو (. _ -) فقط.',
        });
        return;
      }

      const email = rawEmail || (rawUsername ? `${rawUsername}@accounts.iqra-academy.local` : '');
      if (!isValidEmail(email)) {
        res.status(400).json({ code: 'INVALID_EMAIL', message: 'يرجى إدخال بريد إلكتروني صحيح.' });
        return;
      }

      if (provisioningMode === 'setup_link' && email.endsWith('.local')) {
        res.status(400).json({
          code: 'REAL_EMAIL_REQUIRED_FOR_SETUP_LINK',
          message: 'إصدار رابط إعداد كلمة المرور يتطلب بريداً إلكترونياً حقيقياً لصاحب الحساب.',
        });
        return;
      }

      let passwordToUse = '';
      if (provisioningMode === 'setup_link') {
        passwordToUse = `${crypto.randomBytes(24).toString('base64url')}Aq1`;
      } else {
        const password = typeof body.password === 'string' ? body.password : '';
        const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';
        if (!isValidStrongPassword(password)) {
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
        passwordToUse = password;
      }

      const requiresApproval = body.requiresApproval === true;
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
        const qualifications = clampText(body.qualifications, 2, 300, 'معلم قرآن كريم وتجويد معتمد');
        const experienceSummary = clampText(body.experienceSummary, 5, 800, 'خبرة في تعليم القرآن الكريم بالتلقي المباشر');
        const rawSpecialties = Array.isArray(body.specialties)
          ? body.specialties.filter((s): s is string => typeof s === 'string' && VALID_COURSE_IDS.has(s))
          : ['noor-albayan'];
        const specialties = rawSpecialties.length > 0 ? Array.from(new Set(rawSpecialties)).slice(0, 3) : ['noor-albayan'];
        const weeklyHours = clampText(body.weeklyHours, 2, 60, '10 - 15 ساعة أسبوعياً');
        const rawWindows = Array.isArray(body.availabilityWindows)
          ? body.availabilityWindows
              .filter((w): w is string => typeof w === 'string' && w.trim().length >= 2)
              .map((w) => w.trim().slice(0, 80))
          : [];
        const availabilityWindows =
          rawWindows.length > 0 ? Array.from(new Set(rawWindows)).slice(0, 6) : ['الفترة المسائية (6 م - 10 م)'];
        const recitationNote = clampText(body.recitationNote, 0, 500, '');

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

      if (rawUsername) {
        await adminDb.runTransaction(async (tx) => {
          const unameRef = adminDb.collection('usernames').doc(rawUsername);
          const [existingUsernameSnap, existingUserByNameSnap] = await Promise.all([
            tx.get(unameRef),
            tx.get(adminDb.collection('users').where('username', '==', rawUsername).limit(1)),
          ]);
          if (existingUsernameSnap.exists || !existingUserByNameSnap.empty) {
            throw Object.assign(
              new Error('اسم المستخدم مسجل مسبقاً؛ يرجى اختيار اسم مستخدم آخر.'),
              { statusCode: 409, code: 'USERNAME_ALREADY_EXISTS' }
            );
          }
          tx.set(unameRef, {
            username: rawUsername,
            email,
            role,
            status: 'reserved_pending',
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
        });
        reservedUsername = rawUsername;
      }

      const createdUser = await adminAuth.createUser({
        email,
        password: passwordToUse,
        displayName: fullName,
        emailVerified: true,
        disabled: false,
      });
      createdAuthUid = createdUser.uid;

      const claims =
        role === 'admin'
          ? {
              role: 'admin',
              admin: true,
              super_admin: false,
              superAdmin: false,
              canManageAdmins: grantCanManageAdmins,
            }
          : {
              role: 'teacher',
              teacher: true,
              super_admin: false,
              superAdmin: false,
            };
      await adminAuth.setCustomUserClaims(createdUser.uid, claims);

      let passwordSetupLink: string | undefined;
      if (provisioningMode === 'setup_link') {
        try {
          passwordSetupLink = await adminAuth.generatePasswordResetLink(email, {
            url: `${buildPublicOrigin(req)}/#home`,
          });
        } catch {
          passwordSetupLink = await adminAuth.generatePasswordResetLink(email).catch(() => undefined);
        }
      }

      const accountStatus: 'pending' | 'approved' =
        role === 'admin' ? 'approved' : requiresApproval ? 'pending' : 'approved';

      const batch = adminDb.batch();
      const userRef = adminDb.collection('users').doc(createdUser.uid);
      const privateRef = userRef.collection('private').doc('info');

      const userDoc: Record<string, unknown> = {
        uid: createdUser.uid,
        displayName: fullName,
        role,
        accountStatus,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };
      if (rawUsername) userDoc.username = rawUsername;
      if (role === 'admin') {
        userDoc.canManageAdmins = grantCanManageAdmins;
      }
      batch.set(userRef, userDoc);

      batch.set(privateRef, {
        uid: createdUser.uid,
        ...(rawUsername ? { username: rawUsername } : {}),
        email,
        phone,
        updatedAt: FieldValue.serverTimestamp(),
      });

      if (rawUsername) {
        batch.set(adminDb.collection('usernames').doc(rawUsername), {
          username: rawUsername,
          uid: createdUser.uid,
          email,
          role,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      if (teacherDetails) {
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
        summary: `إنشاء حساب ${
          role === 'admin' ? 'مدير (Admin)' : 'معلم'
        }: ${fullName} (${email}) — الحالة: ${accountStatus}`,
        createdAt: FieldValue.serverTimestamp(),
      });

      await batch.commit();
      createdAuthUid = null;
      reservedUsername = null;

      res.status(201).json({
        account: {
          uid: createdUser.uid,
          username: rawUsername || undefined,
          displayName: fullName,
          email,
          phone,
          role,
          claimRole: role,
          isSuperAdmin: false,
          canManageAdmins: role === 'admin' && grantCanManageAdmins,
          accountStatus,
          emailVerified: true,
          disabled: false,
          createdAt: new Date().toISOString().slice(0, 10),
          updatedAt: new Date().toISOString().slice(0, 10),
          teacherProfile: teacherDetails || null,
        },
        passwordSetupLink,
      });
    } catch (err) {
      if (createdAuthUid) {
        await adminAuth.deleteUser(createdAuthUid).catch(() => {});
      }
      if (reservedUsername) {
        await adminDb.collection('usernames').doc(reservedUsername).delete().catch(() => {});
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

  app.post('/api/admin/accounts/:uid/setup-link', async (req, res) => {
    try {
      const caller = await requireManagerOrAdminCaller(req);
      const targetUid = typeof req.params.uid === 'string' ? req.params.uid.trim() : '';
      if (!isValidSafeId(targetUid)) {
        res.status(400).json({ code: 'INVALID_UID', message: 'معرّف المستخدم غير صالح.' });
        return;
      }

      const [userSnap, adminSnap, targetAuth] = await Promise.all([
        adminDb.collection('users').doc(targetUid).get(),
        adminDb.collection('admins').doc(targetUid).get(),
        adminAuth.getUser(targetUid),
      ]);
      const prof = userSnap.data() || {};
      const claims = targetAuth.customClaims || {};
      const targetIsSuperAdmin = Boolean(
        adminSnap.exists ||
          claims.role === 'super_admin' ||
          claims.super_admin === true ||
          claims.superAdmin === true ||
          prof.role === 'super_admin'
      );
      const profRoleNormalized = normalizeCanonicalRole(prof.role);
      const targetIsAdmin = Boolean(
        !targetIsSuperAdmin &&
          (profRoleNormalized === 'admin' ||
            claims.role === 'admin' ||
            claims.admin === true ||
            claims.role === 'manager' ||
            claims.manager === true)
      );

      if (targetIsSuperAdmin && !caller.isSuperAdmin) {
        res.status(403).json({
          code: 'SUPER_ADMIN_PROTECTED',
          message: 'لا يمكن لمدير عادي إدارة حساب المدير العام للنظام (Super Admin).',
        });
        return;
      }
      if (targetIsAdmin && targetUid !== caller.uid && !caller.isSuperAdmin && !caller.canManageAdmins) {
        res.status(403).json({
          code: 'ADMIN_PERMISSION_REQUIRED',
          message: 'إدارة حسابات المديرين تتطلب تفويضاً صريحاً أو صلاحية المدير العام.',
        });
        return;
      }

      const email = (targetAuth.email || '').trim().toLowerCase();
      if (!email || email.endsWith('.local')) {
        res.status(400).json({
          code: 'REAL_EMAIL_REQUIRED',
          message: 'لا يملك هذا الحساب بريداً إلكترونياً حقيقياً لإصدار رابط إعداد كلمة المرور.',
        });
        return;
      }

      let passwordSetupLink: string;
      try {
        passwordSetupLink = await adminAuth.generatePasswordResetLink(email, {
          url: `${buildPublicOrigin(req)}/#home`,
        });
      } catch {
        passwordSetupLink = await adminAuth.generatePasswordResetLink(email);
      }

      await adminDb.collection('auditLogs').doc(`acc_link_${Date.now()}_${targetUid.slice(0, 8)}`).set({
        actorUid: caller.uid,
        actorEmail: caller.email || 'admin@academy',
        actionType: 'admin_generate_setup_link',
        targetCollection: 'users',
        targetId: targetUid,
        summary: `إصدار رابط إعداد/تحديث كلمة المرور للحساب ${targetAuth.displayName || email}`,
        createdAt: FieldValue.serverTimestamp(),
      });

      res.json({ ok: true, uid: targetUid, email, passwordSetupLink });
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

  app.patch('/api/admin/accounts/:uid', async (req, res) => {
    try {
      const caller = await requireManagerOrAdminCaller(req);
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

      const [userSnap, privSnap, teacherSnap, adminSnap, authRecord] = await Promise.all([
        userRef.get(),
        privateRef.get(),
        teacherRef.get(),
        adminRef.get(),
        adminAuth.getUser(targetUid),
      ]);

      const existingProfile = userSnap.data() || {};
      const existingPriv = privSnap.data() || {};
      const existingTeacher = teacherSnap.data() || null;
      const currentClaims = authRecord.customClaims || {};

      const targetIsSuperAdmin = Boolean(
        adminSnap.exists ||
          existingProfile.role === 'super_admin' ||
          currentClaims.role === 'super_admin' ||
          currentClaims.super_admin === true ||
          currentClaims.superAdmin === true
      );

      if (targetIsSuperAdmin && !caller.isSuperAdmin) {
        res.status(403).json({
          code: 'SUPER_ADMIN_PROTECTED',
          message: 'لا يملك المدير صلاحية تعديل أو تعطيل حساب المدير العام (Super Admin).',
        });
        return;
      }

      const existingProfRole = normalizeCanonicalRole(existingProfile.role);
      const existingRole: CanonicalRole = targetIsSuperAdmin
        ? 'super_admin'
        : existingProfRole && existingProfRole !== 'super_admin'
        ? existingProfRole
        : currentClaims.role === 'admin' ||
          currentClaims.admin === true ||
          currentClaims.role === 'manager' ||
          currentClaims.manager === true
        ? 'admin'
        : currentClaims.role === 'teacher' || currentClaims.teacher === true
        ? 'teacher'
        : 'student';

      if (
        existingRole === 'admin' &&
        !targetIsSuperAdmin &&
        targetUid !== caller.uid &&
        !caller.isSuperAdmin &&
        !caller.canManageAdmins
      ) {
        res.status(403).json({
          code: 'ADMIN_PERMISSION_REQUIRED',
          message: 'تعديل حساب مدير آخر يتطلب تفويضاً صريحاً أو صلاحية المدير العام.',
        });
        return;
      }

      const rawRequestedRole = typeof body.role === 'string' ? body.role.trim() : '';
      const requestedRole = rawRequestedRole
        ? normalizeCanonicalRole(rawRequestedRole) || existingRole
        : existingRole;

      // Never assign Super Admin via ordinary account editing API
      if (requestedRole === 'super_admin' && !targetIsSuperAdmin) {
        res.status(403).json({
          code: 'SUPER_ADMIN_IMMUTABLE',
          message: 'لا يمكن ترقية أي حساب إلى المدير العام للنظام (Super Admin) عبر لوحة الإدارة.',
        });
        return;
      }

      if (targetIsSuperAdmin && requestedRole !== 'super_admin') {
        res.status(403).json({
          code: 'SUPER_ADMIN_IMMUTABLE',
          message: 'صلاحية المدير العام محفوظة ولا يمكن سحبها عبر هذه الواجهة.',
        });
        return;
      }

      const nextRole: CanonicalRole = requestedRole;

      if (
        nextRole === 'admin' &&
        existingRole !== 'admin' &&
        !caller.isSuperAdmin &&
        !caller.canManageAdmins
      ) {
        res.status(403).json({
          code: 'ADMIN_PERMISSION_REQUIRED',
          message: 'منح دور المدير يتطلب تفويضاً صريحاً أو صلاحية المدير العام.',
        });
        return;
      }

      const existingCanManageAdmins = Boolean(
        existingProfile.canManageAdmins === true ||
          existingProfile.canManageManagers === true ||
          currentClaims.canManageAdmins === true ||
          currentClaims.canManageManagers === true
      );
      const requestedCanManageFlag =
        typeof body.canManageAdmins === 'boolean'
          ? body.canManageAdmins
          : typeof body.canManageManagers === 'boolean'
          ? body.canManageManagers
          : undefined;

      let nextCanManageAdmins = existingCanManageAdmins;
      if (typeof requestedCanManageFlag === 'boolean') {
        if (!caller.isSuperAdmin) {
          res.status(403).json({
            code: 'SUPER_ADMIN_ONLY',
            message: 'تعديل صلاحية إدارة المديرين مقتصر على المدير العام للنظام فقط.',
          });
          return;
        }
        nextCanManageAdmins =
          nextRole === 'super_admin'
            ? true
            : nextRole === 'admin'
            ? requestedCanManageFlag
            : false;
      } else if (nextRole === 'super_admin') {
        nextCanManageAdmins = true;
      } else if (nextRole !== 'admin') {
        nextCanManageAdmins = false;
      }

      const nextAccountStatus =
        typeof body.accountStatus === 'string' && VALID_STATUSES.has(body.accountStatus.trim())
          ? (body.accountStatus.trim() as 'pending' | 'approved' | 'suspended')
          : ((existingProfile.accountStatus as 'pending' | 'approved' | 'suspended') || 'approved');

      if (targetUid === caller.uid && nextAccountStatus === 'suspended') {
        res.status(400).json({ code: 'SELF_SUSPEND_BLOCKED', message: 'لا يمكنك إيقاف الحساب الذي تستخدمه حالياً.' });
        return;
      }
      if (targetIsSuperAdmin && nextAccountStatus === 'suspended') {
        const adminsSnap = await adminDb.collection('admins').limit(5).get();
        if (adminsSnap.size <= 1) {
          res.status(400).json({
            code: 'LAST_ADMIN_PROTECTED',
            message: 'لا يمكن إيقاف آخر حساب مدير عام معتمد في المنصة.',
          });
          return;
        }
      }
      if (targetUid === caller.uid && nextRole !== existingRole) {
        res.status(400).json({ code: 'SELF_DEMOTE_BLOCKED', message: 'لا يمكنك تغيير دور الحساب الذي تستخدمه حالياً.' });
        return;
      }

      const oldUsername = normalizeUsername(existingProfile.username || existingPriv.username || '');
      let nextUsername = oldUsername;
      if (typeof body.username === 'string' && body.username.trim().length > 0) {
        const candidateUsername = normalizeUsername(body.username);
        if (!isValidUsername(candidateUsername)) {
          res.status(400).json({
            code: 'INVALID_USERNAME',
            message: 'اسم المستخدم يجب أن يكون 3 إلى 40 حرفاً بالإنجليزية والأرقام أو (. _ -) فقط.',
          });
          return;
        }
        nextUsername = candidateUsername;
      }

      const currentEmail = String(authRecord.email || existingPriv.email || '').toLowerCase();
      let nextEmail = currentEmail;
      if (typeof body.email === 'string' && body.email.trim().length > 0) {
        const candidateEmail = body.email.trim().toLowerCase();
        if (!isValidEmail(candidateEmail)) {
          res.status(400).json({ code: 'INVALID_EMAIL', message: 'البريد الإلكتروني غير صالح.' });
          return;
        }
        nextEmail = candidateEmail;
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
        nextRole === 'super_admin'
          ? { role: 'super_admin', super_admin: true, superAdmin: true, canManageAdmins: true }
          : nextRole === 'admin'
          ? {
              role: 'admin',
              admin: true,
              super_admin: false,
              superAdmin: false,
              canManageAdmins: nextCanManageAdmins,
            }
          : nextRole === 'teacher'
          ? { role: 'teacher', teacher: true, super_admin: false, superAdmin: false }
          : { role: 'student', super_admin: false, superAdmin: false };

      if (nextUsername && nextUsername !== oldUsername) {
        await adminDb.runTransaction(async (tx) => {
          const unameRef = adminDb.collection('usernames').doc(nextUsername);
          const [unameSnap, unameUsersSnap] = await Promise.all([
            tx.get(unameRef),
            tx.get(adminDb.collection('users').where('username', '==', nextUsername).limit(1)),
          ]);
          const ownerDoc = unameUsersSnap.docs[0];
          if (
            (unameSnap.exists && String(unameSnap.data()?.uid || '') !== targetUid) ||
            (ownerDoc && ownerDoc.id !== targetUid)
          ) {
            throw Object.assign(
              new Error('اسم المستخدم الجديد مستخدم بالفعل لحساب آخر.'),
              { statusCode: 409, code: 'USERNAME_ALREADY_EXISTS' }
            );
          }
          if (oldUsername) {
            tx.delete(adminDb.collection('usernames').doc(oldUsername));
          }
          tx.set(unameRef, {
            username: nextUsername,
            uid: targetUid,
            email: nextEmail,
            role: nextRole,
            updatedAt: FieldValue.serverTimestamp(),
          });
        });
      }

      await adminAuth.setCustomUserClaims(targetUid, nextClaims);
      await adminAuth.updateUser(targetUid, {
        displayName: nextFullName,
        disabled: nextAccountStatus === 'suspended',
        ...(nextEmail && nextEmail !== currentEmail ? { email: nextEmail, emailVerified: true } : {}),
      });

      const batch = adminDb.batch();

      const nextUserDoc: Record<string, unknown> = {
        uid: targetUid,
        displayName: nextFullName,
        role: nextRole,
        accountStatus: nextAccountStatus,
        createdAt: existingProfile.createdAt ?? FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };
      if (nextUsername) nextUserDoc.username = nextUsername;
      if (nextRole === 'admin' || nextRole === 'super_admin') {
        nextUserDoc.canManageAdmins = nextRole === 'super_admin' ? true : nextCanManageAdmins;
      }
      batch.set(userRef, nextUserDoc, { merge: false });

      const nextPrivDoc: Record<string, unknown> = {
        uid: targetUid,
        email: nextEmail,
        phone: nextPhone,
        ...(nextUsername ? { username: nextUsername } : {}),
        ...(existingPriv.ageGroup ? { ageGroup: existingPriv.ageGroup } : {}),
        ...(existingPriv.learningLevel ? { learningLevel: existingPriv.learningLevel } : {}),
        updatedAt: FieldValue.serverTimestamp(),
      };
      batch.set(privateRef, nextPrivDoc, { merge: false });

      if (nextUsername) {
        batch.set(
          adminDb.collection('usernames').doc(nextUsername),
          {
            username: nextUsername,
            uid: targetUid,
            email: nextEmail,
            role: nextRole,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }

      if (nextRole === 'super_admin') {
        batch.set(
          adminRef,
          {
            uid: targetUid,
            email: nextEmail,
            grantedAt: adminSnap.exists
              ? (adminSnap.data()?.grantedAt ?? FieldValue.serverTimestamp())
              : FieldValue.serverTimestamp(),
          },
          { merge: false }
        );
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
          : ['الفترة المسائية (6 م - 10 م)'];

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
          email: nextEmail,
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
          availabilityWindows: rawWindows.length > 0 ? rawWindows.slice(0, 6) : ['الفترة المسائية (6 م - 10 م)'],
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
        summary: `تحديث حساب ${nextFullName} (${nextEmail || targetUid}): الدور=${nextRole}، الحالة=${nextAccountStatus}`,
        createdAt: FieldValue.serverTimestamp(),
      });

      await batch.commit();

      res.json({
        account: {
          uid: targetUid,
          username: nextUsername || undefined,
          displayName: nextFullName,
          email: nextEmail,
          phone: nextPhone,
          role: nextRole,
          claimRole: nextRole,
          isSuperAdmin: targetIsSuperAdmin,
          canManageAdmins: nextRole === 'super_admin' ? true : nextCanManageAdmins,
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

  app.post('/api/admin/accounts/:uid/reset-password', async (req, res) => {
    try {
      const caller = await requireManagerOrAdminCaller(req);
      const targetUid = typeof req.params.uid === 'string' ? req.params.uid.trim() : '';
      if (!isValidSafeId(targetUid)) {
        res.status(400).json({ code: 'INVALID_UID', message: 'معرّف المستخدم غير صالح.' });
        return;
      }

      const body = (req.body || {}) as { newPassword?: unknown; confirmPassword?: unknown };
      const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
      const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

      if (!isValidStrongPassword(newPassword)) {
        res.status(400).json({
          code: 'INVALID_PASSWORD',
          message: 'كلمة المرور الجديدة يجب أن لا تقل عن 8 أحرف وتشمل حروفاً وأرقاماً.',
        });
        return;
      }
      if (newPassword !== confirmPassword) {
        res.status(400).json({
          code: 'PASSWORD_MISMATCH',
          message: 'كلمتا المرور غير متطابقتين.',
        });
        return;
      }

      const [userSnap, adminSnap, targetAuth] = await Promise.all([
        adminDb.collection('users').doc(targetUid).get(),
        adminDb.collection('admins').doc(targetUid).get(),
        adminAuth.getUser(targetUid),
      ]);
      const prof = userSnap.data() || {};
      const claims = targetAuth.customClaims || {};
      const targetIsSuperAdmin = Boolean(
        adminSnap.exists ||
          prof.role === 'super_admin' ||
          claims.role === 'super_admin' ||
          claims.super_admin === true ||
          claims.superAdmin === true
      );
      const profRoleNormalized = normalizeCanonicalRole(prof.role);
      const targetIsAdmin = Boolean(
        !targetIsSuperAdmin &&
          (profRoleNormalized === 'admin' ||
            claims.role === 'admin' ||
            claims.admin === true ||
            claims.role === 'manager' ||
            claims.manager === true)
      );

      if (targetIsSuperAdmin && !caller.isSuperAdmin) {
        res.status(403).json({
          code: 'SUPER_ADMIN_PROTECTED',
          message: 'لا يمكن لمدير عادي تغيير كلمة مرور المدير العام للنظام.',
        });
        return;
      }
      if (targetIsAdmin && targetUid !== caller.uid && !caller.isSuperAdmin && !caller.canManageAdmins) {
        res.status(403).json({
          code: 'ADMIN_PERMISSION_REQUIRED',
          message: 'تغيير كلمة مرور مدير آخر يتطلب تفويضاً صريحاً أو صلاحية المدير العام.',
        });
        return;
      }

      await adminAuth.updateUser(targetUid, { password: newPassword });
      await adminAuth.revokeRefreshTokens(targetUid);

      await adminDb.collection('auditLogs').doc(`acc_pw_${Date.now()}_${targetUid.slice(0, 8)}`).set({
        actorUid: caller.uid,
        actorEmail: caller.email || 'admin@academy',
        actionType: 'admin_reset_password',
        targetCollection: 'users',
        targetId: targetUid,
        summary: `إعادة تعيين كلمة مرور الحساب: ${targetAuth.displayName || targetAuth.email || targetUid}`,
        createdAt: FieldValue.serverTimestamp(),
      });

      res.json({ ok: true, uid: targetUid });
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

  app.delete('/api/admin/accounts/:uid', async (req, res) => {
    try {
      const caller = await requireManagerOrAdminCaller(req);
      const targetUid = typeof req.params.uid === 'string' ? req.params.uid.trim() : '';
      if (!isValidSafeId(targetUid)) {
        res.status(400).json({ code: 'INVALID_UID', message: 'معرّف المستخدم غير صالح.' });
        return;
      }

      if (targetUid === caller.uid) {
        res.status(400).json({
          code: 'SELF_DELETE_BLOCKED',
          message: 'لا يمكنك حذف الحساب الذي تستخدمه حالياً.',
        });
        return;
      }

      const userRef = adminDb.collection('users').doc(targetUid);
      const privateRef = userRef.collection('private').doc('info');
      const teacherRef = adminDb.collection('teacherApplications').doc(targetUid);
      const adminRef = adminDb.collection('admins').doc(targetUid);

      const [userSnap, privSnap, adminSnap, authRecord] = await Promise.all([
        userRef.get(),
        privateRef.get(),
        adminRef.get(),
        adminAuth.getUser(targetUid).catch(() => null),
      ]);

      const profileData = userSnap.data() || {};
      const privData = privSnap.data() || {};
      const claims = authRecord?.customClaims || {};
      const targetIsSuperAdmin =
        profileData.role === 'super_admin' ||
        adminSnap.exists ||
        claims.role === 'super_admin' ||
        claims.super_admin === true ||
        claims.superAdmin === true;
      const profRoleNormalized = normalizeCanonicalRole(profileData.role);
      const targetIsAdmin =
        !targetIsSuperAdmin &&
        (profRoleNormalized === 'admin' ||
          claims.role === 'admin' ||
          claims.admin === true ||
          claims.role === 'manager' ||
          claims.manager === true);

      if (targetIsSuperAdmin && !caller.isSuperAdmin) {
        res.status(403).json({
          code: 'SUPER_ADMIN_PROTECTED',
          message: 'لا يمكن لمدير عادي حذف حساب المدير العام للنظام.',
        });
        return;
      }

      if (targetIsAdmin && !caller.isSuperAdmin && !caller.canManageAdmins) {
        res.status(403).json({
          code: 'ADMIN_PERMISSION_REQUIRED',
          message: 'حذف حساب مدير آخر يتطلب تفويضاً صريحاً أو صلاحية المدير العام.',
        });
        return;
      }

      if (targetIsSuperAdmin) {
        const adminsSnap = await adminDb.collection('admins').limit(5).get();
        if (adminsSnap.size <= 1) {
          res.status(400).json({
            code: 'LAST_ADMIN_PROTECTED',
            message: 'لا يمكن حذف آخر حساب مدير عام معتمد في المنصة.',
          });
          return;
        }
      }

      const usernameToRemove = normalizeUsername(profileData.username || privData.username || '');

      const [studentCourseAccessSnap, studentEnrollmentsSnap, teacherEnrollmentsSnap] = await Promise.all([
        adminDb.collection('courseAccess').where('studentId', '==', targetUid).limit(100).get(),
        adminDb.collection('enrollments').where('studentId', '==', targetUid).limit(100).get(),
        adminDb.collection('enrollments').where('assignedTeacherId', '==', targetUid).limit(100).get(),
      ]);

      if (authRecord) {
        await adminAuth.deleteUser(targetUid);
      }

      const batch = adminDb.batch();
      batch.delete(privateRef);
      batch.delete(userRef);
      batch.delete(teacherRef);
      batch.delete(adminRef);
      if (usernameToRemove) {
        batch.delete(adminDb.collection('usernames').doc(usernameToRemove));
      }

      studentCourseAccessSnap.docs.forEach((docSnap) => {
        batch.delete(docSnap.ref);
      });
      studentEnrollmentsSnap.docs.forEach((docSnap) => {
        batch.update(docSnap.ref, {
          status: 'suspended',
          accessActive: false,
          notes: 'تم أرشفة الطلب تلقائياً بعد حذف حساب الطالب',
          updatedAt: FieldValue.serverTimestamp(),
        });
      });
      teacherEnrollmentsSnap.docs.forEach((docSnap) => {
        batch.update(docSnap.ref, {
          assignedTeacherId: '',
          assignedTeacherName: '',
          updatedAt: FieldValue.serverTimestamp(),
        });
      });

      batch.set(adminDb.collection('auditLogs').doc(`acc_del_${Date.now()}_${targetUid.slice(0, 8)}`), {
        actorUid: caller.uid,
        actorEmail: caller.email || 'admin@academy',
        actionType: 'admin_delete_account',
        targetCollection: 'users',
        targetId: targetUid,
        summary: `حذف الحساب نهائياً وتنظيف صلاحياته المرتبطة: ${String(profileData.displayName || authRecord?.displayName || authRecord?.email || targetUid)}`,
        createdAt: FieldValue.serverTimestamp(),
      });

      await batch.commit();

      res.json({ ok: true, uid: targetUid });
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

  // ------------------------------------------------------------------
  // Method B: Single-Use Expiring Invitation System (Teacher & Admin)
  // ------------------------------------------------------------------
  app.get('/api/admin/invitations', async (req, res) => {
    try {
      const caller = await requireManagerOrAdminCaller(req);
      const snap = await adminDb
        .collection('accountInvitations')
        .orderBy('createdAt', 'desc')
        .limit(100)
        .get();

      const nowMs = Date.now();
      const invitations = snap.docs
        .map((d) => {
          const data = d.data() || {};
          const expiresAtIso = serializeTimestampIso(data.expiresAt) || new Date(nowMs).toISOString();
          const expired = Date.parse(expiresAtIso) <= nowMs;
          const rawStatus = String(data.status || 'pending');
          const status = rawStatus === 'pending' && expired ? 'expired' : rawStatus;
          const invRole: 'teacher' | 'admin' =
            data.role === 'admin' || data.role === 'manager' ? 'admin' : 'teacher';
          return {
            id: d.id,
            email: String(data.email || ''),
            fullName: String(data.fullName || ''),
            role: invRole,
            canManageAdmins: Boolean(data.canManageAdmins === true || data.canManageManagers === true),
            status,
            expiresAt: expiresAtIso,
            createdAt: serializeTimestamp(data.createdAt),
            createdByUid: String(data.createdByUid || ''),
            createdByEmail: String(data.createdByEmail || ''),
            acceptedAt: serializeTimestampIso(data.acceptedAt),
          };
        })
        .filter((inv) => {
          if (inv.role === 'admin' && !caller.isSuperAdmin && !caller.canManageAdmins) {
            return false;
          }
          return true;
        });

      res.json({ invitations });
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

  app.post('/api/admin/invitations', async (req, res) => {
    try {
      const caller = await requireManagerOrAdminCaller(req);
      const body = (req.body || {}) as Record<string, unknown>;

      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const fullName = clampText(body.fullName, 2, 100);
      const rawRole = typeof body.role === 'string' ? body.role.trim() : '';

      if (rawRole === 'super_admin') {
        res.status(403).json({
          code: 'SUPER_ADMIN_IMMUTABLE',
          message: 'لا يمكن إرسال دعوة بصلاحية المدير العام (Super Admin).',
        });
        return;
      }
      const role = rawRole === 'manager' ? 'admin' : rawRole;
      if (role !== 'teacher' && role !== 'admin') {
        res.status(400).json({
          code: 'INVALID_ROLE',
          message: 'الدعوات المصرح بها تقتصر على دور معلم (teacher) أو مدير (admin) فقط.',
        });
        return;
      }
      if (role === 'admin' && !caller.isSuperAdmin && !caller.canManageAdmins) {
        res.status(403).json({
          code: 'ADMIN_PERMISSION_REQUIRED',
          message: 'إنشاء دعوة مدير جديد يتطلب تفويضاً صريحاً أو صلاحية المدير العام.',
        });
        return;
      }

      const grantCanManageAdmins =
        typeof body.canManageAdmins === 'boolean'
          ? body.canManageAdmins
          : body.canManageManagers === true;
      if (grantCanManageAdmins && !caller.isSuperAdmin) {
        res.status(403).json({
          code: 'SUPER_ADMIN_ONLY',
          message: 'تفويض صلاحية إدارة المديرين مقتصر على المدير العام للنظام فقط.',
        });
        return;
      }

      if (!isValidEmail(email) || email.endsWith('.local')) {
        res.status(400).json({
          code: 'INVALID_EMAIL',
          message: 'يرجى إدخال بريد إلكتروني حقيقي وصالح لإرسال الدعوة.',
        });
        return;
      }
      if (!fullName) {
        res.status(400).json({
          code: 'INVALID_NAME',
          message: 'يرجى إدخال اسم المدعو الكامل.',
        });
        return;
      }

      const hoursRaw = Number(body.expiresInHours ?? 72);
      const expiresInHours = Number.isFinite(hoursRaw)
        ? Math.max(1, Math.min(168, Math.round(hoursRaw)))
        : 72;

      const rawToken = crypto.randomBytes(32).toString('base64url');
      const tokenHash = hashInviteToken(rawToken);
      const inviteId = `inv_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const expiresAtDate = new Date(Date.now() + expiresInHours * 60 * 60 * 1000);

      const rawSpecs = Array.isArray(body.specialties)
        ? body.specialties.filter((s): s is string => typeof s === 'string' && VALID_COURSE_IDS.has(s))
        : ['noor-albayan'];
      const specialties = rawSpecs.length > 0 ? Array.from(new Set(rawSpecs)).slice(0, 3) : ['noor-albayan'];
      const phone = clampText(body.phone, 6, 30, '0100000000');
      const qualifications = clampText(body.qualifications, 2, 300, 'معلم قرآن كريم وتجويد معتمد');

      const existingPendingSnap = await adminDb
        .collection('accountInvitations')
        .where('email', '==', email)
        .where('status', '==', 'pending')
        .limit(20)
        .get();

      const batch = adminDb.batch();
      existingPendingSnap.docs.forEach((docSnap) => {
        batch.update(docSnap.ref, {
          status: 'revoked',
          revokedByUid: caller.uid,
          revokedAt: FieldValue.serverTimestamp(),
        });
      });

      const inviteDoc: Record<string, unknown> = {
        email,
        fullName,
        role,
        canManageAdmins: role === 'admin' ? Boolean(grantCanManageAdmins) : false,
        tokenHash,
        status: 'pending',
        expiresAt: expiresAtDate,
        createdByUid: caller.uid,
        createdByEmail: caller.email || 'admin@academy',
        createdAt: FieldValue.serverTimestamp(),
      };
      if (role === 'teacher') {
        inviteDoc.teacherDefaults = {
          phone,
          qualifications,
          specialties,
        };
      }
      batch.set(adminDb.collection('accountInvitations').doc(inviteId), inviteDoc);

      batch.set(adminDb.collection('auditLogs').doc(`inv_crt_${Date.now()}_${inviteId.slice(-6)}`), {
        actorUid: caller.uid,
        actorEmail: caller.email || 'admin@academy',
        actionType: 'admin_create_invitation',
        targetCollection: 'accountInvitations',
        targetId: inviteId,
        summary: `إنشاء دعوة ${role === 'admin' ? 'مدير' : 'معلم'} لـ ${fullName} (${email}) صالحة ${expiresInHours} ساعة`,
        createdAt: FieldValue.serverTimestamp(),
      });

      await batch.commit();

      const activationUrl = `${buildPublicOrigin(req)}/#invite=${rawToken}`;

      res.status(201).json({
        invitation: {
          id: inviteId,
          email,
          fullName,
          role,
          canManageAdmins: role === 'admin' ? Boolean(grantCanManageAdmins) : false,
          status: 'pending',
          expiresAt: expiresAtDate.toISOString(),
          createdAt: new Date().toISOString().slice(0, 10),
          createdByUid: caller.uid,
          createdByEmail: caller.email || 'admin@academy',
        },
        activationUrl,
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

  app.delete('/api/admin/invitations/:inviteId', async (req, res) => {
    try {
      const caller = await requireManagerOrAdminCaller(req);
      const inviteId = typeof req.params.inviteId === 'string' ? req.params.inviteId.trim() : '';
      if (!isValidSafeId(inviteId)) {
        res.status(400).json({ code: 'INVALID_INVITE_ID', message: 'معرّف الدعوة غير صالح.' });
        return;
      }

      const invRef = adminDb.collection('accountInvitations').doc(inviteId);
      const invSnap = await invRef.get();
      if (!invSnap.exists) {
        res.status(404).json({ code: 'INVITE_NOT_FOUND', message: 'الدعوة غير موجودة.' });
        return;
      }
      const data = invSnap.data() || {};
      const invRole = data.role === 'admin' || data.role === 'manager' ? 'admin' : 'teacher';
      if (invRole === 'admin' && !caller.isSuperAdmin && !caller.canManageAdmins) {
        res.status(403).json({
          code: 'ADMIN_PERMISSION_REQUIRED',
          message: 'إلغاء دعوة مدير يتطلب تفويضاً صريحاً أو صلاحية المدير العام.',
        });
        return;
      }

      const batch = adminDb.batch();
      batch.update(invRef, {
        status: 'revoked',
        revokedByUid: caller.uid,
        revokedAt: FieldValue.serverTimestamp(),
      });
      batch.set(adminDb.collection('auditLogs').doc(`inv_rev_${Date.now()}_${inviteId.slice(-6)}`), {
        actorUid: caller.uid,
        actorEmail: caller.email || 'admin@academy',
        actionType: 'admin_revoke_invitation',
        targetCollection: 'accountInvitations',
        targetId: inviteId,
        summary: `إلغاء دعوة ${String(data.email || inviteId)}`,
        createdAt: FieldValue.serverTimestamp(),
      });
      await batch.commit();

      res.json({ ok: true, id: inviteId });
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

  app.get('/api/invitations/verify', async (req, res) => {
    const ip = getClientIp(req);
    const rawToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    if (!rawToken || rawToken.length < 16 || rawToken.length > 256) {
      res.status(400).json({
        valid: false,
        code: 'INVALID_TOKEN',
        message: 'رابط التفعيل غير صالح أو منقوص.',
      });
      return;
    }

    const rateCheck = checkRateLimit('unified_auth', ip, rawToken.slice(0, 24));
    if (rateCheck.blocked) {
      res.status(429).json({
        valid: false,
        code: 'RATE_LIMITED',
        message: 'محاولات تحقق كثيرة؛ يرجى الانتظار قليلاً ثم المحاولة مجدداً.',
      });
      return;
    }

    try {
      const tokenHash = hashInviteToken(rawToken);
      const snap = await adminDb
        .collection('accountInvitations')
        .where('tokenHash', '==', tokenHash)
        .limit(1)
        .get();

      if (snap.empty) {
        recordFailedAttempt('unified_auth', ip, rawToken.slice(0, 24));
        res.status(404).json({
          valid: false,
          code: 'INVITE_NOT_FOUND',
          message: 'لم يتم العثور على دعوة مطابقة لهذا الرابط.',
        });
        return;
      }

      const docSnap = snap.docs[0]!;
      const data = docSnap.data() || {};
      const status = String(data.status || 'pending');
      const expiresIso = serializeTimestampIso(data.expiresAt) || new Date(0).toISOString();

      if (status === 'accepted') {
        res.status(409).json({
          valid: false,
          code: 'INVITE_ALREADY_USED',
          message: 'تم استخدام رابط التفعيل هذا مسبقاً؛ يرجى تسجيل الدخول عبر الصفحة الرئيسية.',
        });
        return;
      }
      if (status === 'revoked') {
        res.status(410).json({
          valid: false,
          code: 'INVITE_REVOKED',
          message: 'تم إلغاء هذه الدعوة من قِبل إدارة الأكاديمية.',
        });
        return;
      }
      if (status === 'expired' || Date.parse(expiresIso) <= Date.now()) {
        if (status === 'pending') {
          await docSnap.ref.update({ status: 'expired' }).catch(() => {});
        }
        res.status(410).json({
          valid: false,
          code: 'INVITE_EXPIRED',
          message: 'انتهت صلاحية رابط الدعوة؛ يرجى طلب رابط تفعيل جديد من الإدارة.',
        });
        return;
      }

      const invRole: 'teacher' | 'admin' =
        data.role === 'admin' || data.role === 'manager' ? 'admin' : 'teacher';
      res.json({
        valid: true,
        email: String(data.email || ''),
        fullName: String(data.fullName || ''),
        role: invRole,
        expiresAt: expiresIso,
      });
    } catch (err) {
      const mapped = handleAdminSdkError(err);
      res.status(mapped.status).json({ valid: false, code: mapped.code, message: mapped.message });
    }
  });

  app.post('/api/invitations/accept', async (req, res) => {
    try {
      assertSameOrigin(req);
      const caller = await verifyCaller(req);
      const body = (req.body || {}) as { token?: unknown; fullName?: unknown; phone?: unknown };
      const rawToken = typeof body.token === 'string' ? body.token.trim() : '';

      if (!rawToken || rawToken.length < 16 || rawToken.length > 256) {
        res.status(400).json({ code: 'INVALID_TOKEN', message: 'رمز الدعوة غير صالح.' });
        return;
      }

      const tokenHash = hashInviteToken(rawToken);
      const inviteQuery = await adminDb
        .collection('accountInvitations')
        .where('tokenHash', '==', tokenHash)
        .limit(1)
        .get();

      if (inviteQuery.empty) {
        res.status(404).json({ code: 'INVITE_NOT_FOUND', message: 'الدعوة غير موجودة أو غير صالحة.' });
        return;
      }

      const inviteRef = inviteQuery.docs[0]!.ref;
      const txResult = await adminDb.runTransaction(async (tx) => {
        const [invSnap, userSnap, adminSnap] = await Promise.all([
          tx.get(inviteRef),
          tx.get(adminDb.collection('users').doc(caller.uid)),
          tx.get(adminDb.collection('admins').doc(caller.uid)),
        ]);

        if (!invSnap.exists) {
          throw Object.assign(new Error('الدعوة غير موجودة.'), { statusCode: 404, code: 'INVITE_NOT_FOUND' });
        }
        const inv = invSnap.data() || {};
        const expiresIso = serializeTimestampIso(inv.expiresAt) || new Date(0).toISOString();

        if (inv.status === 'accepted') {
          throw Object.assign(new Error('تم استهلاك هذه الدعوة مسبقاً ولا يمكن إعادة استخدامها.'), {
            statusCode: 409,
            code: 'INVITE_ALREADY_USED',
          });
        }
        if (inv.status === 'revoked') {
          throw Object.assign(new Error('تم إلغاء هذه الدعوة من الإدارة.'), {
            statusCode: 410,
            code: 'INVITE_REVOKED',
          });
        }
        if (inv.status === 'expired' || Date.parse(expiresIso) <= Date.now()) {
          tx.update(inviteRef, { status: 'expired' });
          throw Object.assign(new Error('انتهت صلاحية رابط الدعوة.'), {
            statusCode: 410,
            code: 'INVITE_EXPIRED',
          });
        }

        const invitedEmail = String(inv.email || '').trim().toLowerCase();
        if (!invitedEmail || caller.email !== invitedEmail) {
          throw Object.assign(
            new Error(`يجب تسجيل الدخول والتفعيل بنفس البريد المدعو (${invitedEmail}) لإتمام التفعيل.`),
            { statusCode: 403, code: 'INVITE_EMAIL_MISMATCH' }
          );
        }

        const existingUser = userSnap.data() || {};
        if (adminSnap.exists || existingUser.role === 'super_admin' || caller.isSuperAdminClaim) {
          throw Object.assign(
            new Error('الحساب الحالي هو مدير عام للنظام ولا يمكن استبدال صلاحياته عبر رابط دعوة.'),
            { statusCode: 409, code: 'SUPER_ADMIN_PROTECTED' }
          );
        }

        const assignedRole: 'teacher' | 'admin' =
          inv.role === 'admin' || inv.role === 'manager' ? 'admin' : 'teacher';
        const grantedCanManageAdmins =
          assignedRole === 'admin' &&
          (inv.canManageAdmins === true || inv.canManageManagers === true);

        const finalName = clampText(
          body.fullName ?? inv.fullName ?? existingUser.displayName,
          2,
          100,
          'عضو الأكاديمية'
        );
        const defaults = (inv.teacherDefaults || {}) as {
          phone?: string;
          qualifications?: string;
          specialties?: string[];
        };
        const finalPhone = clampText(body.phone ?? defaults.phone, 6, 30, '0100000000');

        tx.update(inviteRef, {
          status: 'accepted',
          acceptedByUid: caller.uid,
          acceptedAt: FieldValue.serverTimestamp(),
        });

        const userRef = adminDb.collection('users').doc(caller.uid);
        const privateRef = userRef.collection('private').doc('info');

        tx.set(
          userRef,
          {
            uid: caller.uid,
            displayName: finalName,
            role: assignedRole,
            accountStatus: 'approved',
            ...(assignedRole === 'admin' ? { canManageAdmins: grantedCanManageAdmins } : {}),
            createdAt: existingUser.createdAt ?? FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: false }
        );

        tx.set(
          privateRef,
          {
            uid: caller.uid,
            email: caller.email,
            phone: finalPhone,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );

        if (assignedRole === 'teacher') {
          const tRef = adminDb.collection('teacherApplications').doc(caller.uid);
          const specs =
            Array.isArray(defaults.specialties) && defaults.specialties.length > 0
              ? defaults.specialties.filter((s) => VALID_COURSE_IDS.has(s))
              : ['noor-albayan'];
          tx.set(
            tRef,
            {
              uid: caller.uid,
              fullName: finalName,
              email: caller.email,
              phone: finalPhone,
              qualifications: clampText(defaults.qualifications, 2, 300, 'معلم قرآن كريم وتجويد معتمد'),
              experienceSummary: 'تم التفعيل عبر دعوة إدارية رسمية',
              specialties: specs.length > 0 ? specs : ['noor-albayan'],
              weeklyHours: '10 - 15 ساعة أسبوعياً',
              availabilityWindows: ['الفترة المسائية (6 م - 10 م)'],
              recitationNote: '',
              status: 'approved',
              createdAt: FieldValue.serverTimestamp(),
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
        }

        tx.set(adminDb.collection('auditLogs').doc(`inv_acc_${Date.now()}_${caller.uid.slice(0, 8)}`), {
          actorUid: caller.uid,
          actorEmail: caller.email,
          actionType: 'invitation_accepted',
          targetCollection: 'accountInvitations',
          targetId: invSnap.id,
          summary: `قبول دعوة ${assignedRole === 'admin' ? 'مدير' : 'معلم'} وتفعيل الحساب (${caller.email})`,
          createdAt: FieldValue.serverTimestamp(),
        });
        return {
          assignedRole,
          grantedCanManageAdmins,
          finalName,
        };
      });

      const claims =
        txResult.assignedRole === 'admin'
          ? {
              role: 'admin',
              admin: true,
              super_admin: false,
              superAdmin: false,
              canManageAdmins: txResult.grantedCanManageAdmins,
            }
          : { role: 'teacher', teacher: true, super_admin: false, superAdmin: false };
      await adminAuth.setCustomUserClaims(caller.uid, claims);

      res.json({
        ok: true,
        role: txResult.assignedRole,
        canManageAdmins: txResult.grantedCanManageAdmins,
        name: txResult.finalName,
        accountStatus: 'approved',
      });
    } catch (err) {
      const explicitStatus = (err as { statusCode?: number }).statusCode;
      if (explicitStatus) {
        res.status(explicitStatus).json({
          code: (err as { code?: string }).code || 'INVITE_ACCEPT_FAILED',
          message: err instanceof Error ? err.message : 'تعذر تفعيل الدعوة.',
        });
        return;
      }
      const mapped = handleAdminSdkError(err);
      res.status(mapped.status).json({ code: mapped.code, message: mapped.message });
    }
  });

  return app;
}

export async function startServer(): Promise<void> {
  const app = createApiApp();

  if (process.env.NODE_ENV !== 'production' && !process.env.VERCEL) {
    const vitePkgName = ['vi', 'te'].join('');
    const { createServer: createViteServer } = (await import(vitePkgName)) as typeof import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__currentDir, 'dist');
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

const isDirectEntrypoint =
  typeof process !== 'undefined' &&
  !process.env.VERCEL &&
  typeof import.meta !== 'undefined' &&
  typeof import.meta.url === 'string' &&
  Boolean(import.meta.url) &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectEntrypoint) {
  void startServer();
}
