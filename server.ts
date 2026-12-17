import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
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
  apiKey?: string;
  firestoreDatabaseId?: string;
};

const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
const FIREBASE_API_KEY = (process.env.FIREBASE_WEB_API_KEY || firebaseConfig.apiKey || '').trim();
const FIRESTORE_DATABASE_ID = firebaseConfig.firestoreDatabaseId || '(default)';
const AGORA_FREE_TIER_CAP = 10000;
const USAGE_LEDGER_PATH = '/tmp/iqra_agora_usage.json';
const RATE_LIMIT_PATH = '/tmp/iqra_rate_limit.json';
const SESSION_COOKIE_NAME = 'iqra_admin_sess';
const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32);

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

type RateLimitScope = 'secure_admin' | 'unified_auth';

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
  if (scope === 'secure_admin') {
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
  assertSameOrigin(req);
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

  // ------------------------------------------------------------------
  // Unified Login Resolver (Supports Username OR Email without enumeration)
  // ------------------------------------------------------------------
  app.post('/api/auth/login', async (req, res) => {
    const ip = getClientIp(req);
    const body = (req.body || {}) as { identifier?: unknown; password?: unknown };
    const identifier = typeof body.identifier === 'string' ? body.identifier.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!identifier || !password) {
      res.status(400).json({
        code: 'MISSING_CREDENTIALS',
        message: 'يرجى إدخال اسم المستخدم أو البريد الإلكتروني وكلمة المرور.',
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
          message: 'اسم المستخدم أو البريد الإلكتروني أو كلمة المرور غير صحيحة.',
        });
        return;
      }

      const authResult = await verifyPasswordViaIdentityToolkit(resolved.email, password);
      const decoded = await adminAuth.verifyIdToken(authResult.idToken);

      const userLookup = await fetchFirestoreDocWithUserToken(
        `users/${encodeURIComponent(decoded.uid)}`,
        authResult.idToken
      );
      const accountStatus =
        userLookup.status === 200 ? extractString(userLookup.doc?.fields?.accountStatus) : '';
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

  // ------------------------------------------------------------------
  // Secret Admin Portal Authentication (Rate-Limited, Admin-Only, Signed Cookie)
  // ------------------------------------------------------------------
  app.post('/api/secure-admin/login', async (req, res) => {
    const ip = getClientIp(req);
    const body = (req.body || {}) as { username?: unknown; password?: unknown };
    const usernameOrEmail = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';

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

    if (!usernameOrEmail || !password) {
      res.status(400).json({
        code: 'MISSING_CREDENTIALS',
        message: 'يرجى إدخال اسم المستخدم وكلمة المرور.',
      });
      return;
    }

    const rateCheck = checkRateLimit('secure_admin', ip, usernameOrEmail);
    if (rateCheck.blocked) {
      res.status(429).json({
        code: 'RATE_LIMITED',
        retryAfterSeconds: rateCheck.retryAfterSeconds,
        message: `تم تعليق محاولات الدخول لهذا المدخل مؤقتاً لمدة ${Math.ceil(rateCheck.retryAfterSeconds / 60)} دقيقة حفاظاً على الأمان.`,
      });
      return;
    }

    try {
      const resolved = await resolveIdentifierToEmail(usernameOrEmail);
      if (!resolved) {
        recordFailedAttempt('secure_admin', ip, usernameOrEmail);
        res.status(401).json({
          code: 'INVALID_CREDENTIALS',
          message: 'اسم المستخدم أو كلمة المرور غير صحيحة.',
        });
        return;
      }

      const authResult = await verifyPasswordViaIdentityToolkit(resolved.email, password);
      const decoded = await adminAuth.verifyIdToken(authResult.idToken);

      if (!decoded.email_verified) {
        recordFailedAttempt('secure_admin', ip, usernameOrEmail);
        res.status(403).json({
          code: 'EMAIL_NOT_VERIFIED',
          message: 'حساب الإدارة غير موثق البريد الإلكتروني.',
        });
        return;
      }

      const isAdminUser = await checkIsAdmin(
        decoded.uid,
        decoded.admin === true || decoded.role === 'admin',
        authResult.idToken
      );

      if (!isAdminUser) {
        recordFailedAttempt('secure_admin', ip, usernameOrEmail);
        await adminDb
          .collection('auditLogs')
          .doc(`sec_deny_${Date.now()}_${decoded.uid.slice(0, 8)}`)
          .set({
            actorUid: decoded.uid,
            actorEmail: decoded.email || resolved.email,
            actionType: 'secret_admin_non_admin_rejected',
            targetCollection: 'admins',
            targetId: decoded.uid,
            summary: `رفض محاولة دخول غير إداري إلى بوابة الإدارة السرية من العنوان ${ip}`,
            createdAt: FieldValue.serverTimestamp(),
          })
          .catch(() => {});
        res.status(403).json({
          code: 'ADMIN_ONLY',
          message: 'هذا المدخل مقتصر على حسابات الإدارة المصرح لها فقط.',
        });
        return;
      }

      const userLookup = await fetchFirestoreDocWithUserToken(
        `users/${encodeURIComponent(decoded.uid)}`,
        authResult.idToken
      );
      const accountStatus =
        userLookup.status === 200 ? extractString(userLookup.doc?.fields?.accountStatus) : '';
      if (accountStatus === 'suspended') {
        recordFailedAttempt('secure_admin', ip, usernameOrEmail);
        res.status(403).json({
          code: 'ACCOUNT_SUSPENDED',
          message: 'حساب الإدارة هذا موقوف حالياً.',
        });
        return;
      }

      clearFailedAttempts('secure_admin', ip, usernameOrEmail);

      const now = Date.now();
      setSecretAdminCookie(req, res, {
        uid: decoded.uid,
        email: decoded.email || resolved.email,
        role: 'admin',
        iat: now,
        exp: now + 2 * 60 * 60 * 1000,
      });

      await adminDb
        .collection('auditLogs')
        .doc(`sec_ok_${Date.now()}_${decoded.uid.slice(0, 8)}`)
        .set({
          actorUid: decoded.uid,
          actorEmail: decoded.email || resolved.email,
          actionType: 'admin_secret_portal_login',
          targetCollection: 'admins',
          targetId: decoded.uid,
          summary: `تسجيل دخول مسؤول معتمد إلى بوابة الإدارة السرية (${decoded.email || resolved.email})`,
          createdAt: FieldValue.serverTimestamp(),
        })
        .catch(() => {});

      const displayName =
        (userLookup.status === 200 ? extractString(userLookup.doc?.fields?.displayName) : '') ||
        String(decoded.name || decoded.email || 'مسؤول الإدارة');

      res.json({
        ok: true,
        resolvedEmail: authResult.email,
        admin: {
          uid: decoded.uid,
          email: decoded.email || authResult.email,
          displayName,
        },
      });
    } catch (err) {
      const explicitStatus = (err as { statusCode?: number }).statusCode;
      if (explicitStatus === 401 || explicitStatus === 403 || explicitStatus === 429) {
        if (explicitStatus === 401) {
          recordFailedAttempt('secure_admin', ip, usernameOrEmail);
        }
        res.status(explicitStatus).json({
          code: (err as { code?: string }).code || 'UNAUTHORIZED',
          message: err instanceof Error ? err.message : 'تعذر التحقق من حساب الإدارة.',
        });
        return;
      }
      const mapped = handleAdminSdkError(err);
      res.status(mapped.status).json({ code: mapped.code, message: mapped.message });
    }
  });

  app.get('/api/secure-admin/session', async (req, res) => {
    try {
      const cookies = parseCookies(req);
      const cookiePayload = verifySecretAdminToken(cookies[SESSION_COOKIE_NAME]);
      const hasBearer = Boolean(req.headers.authorization?.startsWith('Bearer '));

      if (hasBearer) {
        const caller = await requireAdminCaller(req);
        if (!cookiePayload || cookiePayload.uid !== caller.uid) {
          const now = Date.now();
          setSecretAdminCookie(req, res, {
            uid: caller.uid,
            email: caller.email,
            role: 'admin',
            iat: now,
            exp: now + 2 * 60 * 60 * 1000,
          });
        }
        res.json({
          verified: true,
          uid: caller.uid,
          email: caller.email,
        });
        return;
      }

      if (!cookiePayload) {
        res.status(401).json({
          verified: false,
          code: 'ADMIN_SESSION_REQUIRED',
          message: 'مطلوب تسجيل الدخول بحساب إدارة موثق.',
        });
        return;
      }

      // Cross-check revocation/suspension if Admin SDK IAM is available
      try {
        const authUser = await adminAuth.getUser(cookiePayload.uid);
        if (authUser.disabled) {
          clearSecretAdminCookie(req, res);
          res.status(403).json({ verified: false, code: 'ACCOUNT_DISABLED', message: 'الحساب معطل.' });
          return;
        }
        const claims = authUser.customClaims || {};
        if (claims.admin !== true && claims.role !== 'admin') {
          const adminDoc = await adminDb.collection('admins').doc(cookiePayload.uid).get();
          if (!adminDoc.exists) {
            clearSecretAdminCookie(req, res);
            res.status(403).json({ verified: false, code: 'ADMIN_REQUIRED', message: 'الصلاحية الإدارية ملغاة.' });
            return;
          }
        }
      } catch (sdkErr) {
        const mapped = handleAdminSdkError(sdkErr);
        if (mapped.code !== 'ADMIN_SDK_IAM_REQUIRED') {
          clearSecretAdminCookie(req, res);
          res.status(401).json({ verified: false, code: 'SESSION_INVALID', message: 'تعذر التحقق من الجلسة.' });
          return;
        }
      }

      res.json({
        verified: true,
        uid: cookiePayload.uid,
        email: cookiePayload.email,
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
  // Protected Admin-Only Official Account Management APIs
  // ------------------------------------------------------------------
  app.get('/api/admin/accounts', async (req, res) => {
    try {
      await requireAdminCaller(req);
      const searchQ = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
      const roleFilter = typeof req.query.role === 'string' ? req.query.role.trim() : 'all';

      const [usersSnap, teachersSnap, usernamesSnap, authList] = await Promise.all([
        adminDb.collection('users').limit(150).get(),
        adminDb.collection('teacherApplications').limit(100).get(),
        adminDb.collection('usernames').limit(200).get(),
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
          const username =
            String(prof?.username || usernameByUidMap.get(uid) || priv?.username || '').trim().toLowerCase() ||
            undefined;
          const email = String(priv?.email || authUser?.email || tData?.email || '');
          const phone = String(priv?.phone || tData?.phone || '');

          return {
            uid,
            username,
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
          if (roleFilter === 'staff') {
            if (item.role !== 'admin' && item.role !== 'teacher') return false;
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
      const username = normalizeUsername(body.username);
      const rawEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const email = rawEmail || (username ? `${username}@accounts.iqra-academy.local` : '');
      const password = typeof body.password === 'string' ? body.password : '';
      const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

      if (!fullName) {
        res.status(400).json({ code: 'INVALID_NAME', message: 'يرجى إدخال الاسم الكامل (حرفين على الأقل).' });
        return;
      }
      if (!isValidUsername(username)) {
        res.status(400).json({
          code: 'INVALID_USERNAME',
          message: 'اسم المستخدم يجب أن يكون 3 إلى 40 حرفاً بالإنجليزية والأرقام أو (. _ -) فقط.',
        });
        return;
      }
      if (!isValidEmail(email)) {
        res.status(400).json({ code: 'INVALID_EMAIL', message: 'يرجى إدخال بريد إلكتروني صحيح أو تركه فارغاً للتوليد التلقائي.' });
        return;
      }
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

      const [existingUsernameSnap, existingUserByNameSnap] = await Promise.all([
        adminDb.collection('usernames').doc(username).get(),
        adminDb.collection('users').where('username', '==', username).limit(1).get(),
      ]);

      if (existingUsernameSnap.exists || !existingUserByNameSnap.empty) {
        res.status(409).json({
          code: 'USERNAME_ALREADY_EXISTS',
          message: 'اسم المستخدم مسجل مسبقاً؛ يرجى اختيار اسم مستخدم آخر.',
        });
        return;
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
      const usernameRef = adminDb.collection('usernames').doc(username);

      batch.set(userRef, {
        uid: createdUser.uid,
        username,
        displayName: fullName,
        role,
        accountStatus,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      batch.set(privateRef, {
        uid: createdUser.uid,
        username,
        email,
        phone,
        updatedAt: FieldValue.serverTimestamp(),
      });

      batch.set(usernameRef, {
        username,
        uid: createdUser.uid,
        email,
        role,
        createdAt: FieldValue.serverTimestamp(),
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
        summary: `إنشاء حساب ${role === 'admin' ? 'مدير نظام' : 'معلم'}: ${fullName} (@${username}) — الحالة: ${accountStatus}`,
        createdAt: FieldValue.serverTimestamp(),
      });

      await batch.commit();
      createdAuthUid = null;

      res.status(201).json({
        account: {
          uid: createdUser.uid,
          username,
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
        if (candidateUsername !== oldUsername) {
          const unameSnap = await adminDb.collection('usernames').doc(candidateUsername).get();
          if (unameSnap.exists && String(unameSnap.data()?.uid || '') !== targetUid) {
            res.status(409).json({
              code: 'USERNAME_ALREADY_EXISTS',
              message: 'اسم المستخدم الجديد مستخدم بالفعل لحساب آخر.',
            });
            return;
          }
          nextUsername = candidateUsername;
        }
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
        nextRole === 'admin'
          ? { role: 'admin', admin: true }
          : nextRole === 'teacher'
          ? { role: 'teacher', teacher: true }
          : { role: 'student' };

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

      if (oldUsername && nextUsername && oldUsername !== nextUsername) {
        batch.delete(adminDb.collection('usernames').doc(oldUsername));
      }
      if (nextUsername) {
        batch.set(adminDb.collection('usernames').doc(nextUsername), {
          username: nextUsername,
          uid: targetUid,
          email: nextEmail,
          role: nextRole,
          updatedAt: FieldValue.serverTimestamp(),
        }, { merge: true });
      }

      if (nextRole === 'admin') {
        batch.set(adminRef, {
          uid: targetUid,
          email: nextEmail,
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
        summary: `تحديث حساب ${nextFullName} (${nextUsername ? `@${nextUsername}` : nextEmail || targetUid}): الدور=${nextRole}، الحالة=${nextAccountStatus}`,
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
      const caller = await requireAdminCaller(req);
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

      const targetAuth = await adminAuth.getUser(targetUid);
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
      const caller = await requireAdminCaller(req);
      const targetUid = typeof req.params.uid === 'string' ? req.params.uid.trim() : '';
      if (!isValidSafeId(targetUid)) {
        res.status(400).json({ code: 'INVALID_UID', message: 'معرّف المستخدم غير صالح.' });
        return;
      }

      if (targetUid === caller.uid) {
        res.status(400).json({
          code: 'SELF_DELETE_BLOCKED',
          message: 'لا يمكنك حذف حساب الإدارة الذي تستخدمه حالياً.',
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
      const targetIsAdmin =
        profileData.role === 'admin' ||
        adminSnap.exists ||
        claims.admin === true ||
        claims.role === 'admin';

      if (targetIsAdmin) {
        const adminsSnap = await adminDb.collection('admins').limit(5).get();
        if (adminsSnap.size <= 1) {
          res.status(400).json({
            code: 'LAST_ADMIN_PROTECTED',
            message: 'لا يمكن حذف آخر حساب مسؤول معتمد في المنصة.',
          });
          return;
        }
      }

      const usernameToRemove = normalizeUsername(profileData.username || privData.username || '');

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

      batch.set(adminDb.collection('auditLogs').doc(`acc_del_${Date.now()}_${targetUid.slice(0, 8)}`), {
        actorUid: caller.uid,
        actorEmail: caller.email || 'admin@academy',
        actionType: 'admin_delete_account',
        targetCollection: 'users',
        targetId: targetUid,
        summary: `حذف الحساب نهائياً: ${String(profileData.displayName || authRecord?.displayName || authRecord?.email || targetUid)}`,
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
