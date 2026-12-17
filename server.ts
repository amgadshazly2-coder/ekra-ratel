import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath, pathToFileURL } from 'url';
import agoraTokenPkg from 'agora-token';
import { FieldValue } from 'firebase-admin/firestore';
import {
  FIREBASE_API_KEY,
  FIREBASE_PROJECT_ID,
  FIRESTORE_DATABASE_ID,
  getFirebaseAdminContext,
  handleAdminSdkError,
} from './server/firebaseAdmin';
import {
  isSuperAdminInitialized,
  isValidStrongPassword,
  runFirstSuperAdminInitialization,
  sha256IndexKey,
} from './server/superAdminInit';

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

const AGORA_FREE_TIER_CAP = 10000;
const USAGE_LEDGER_PATH = '/tmp/iqra_agora_usage.json';
const RATE_LIMIT_PATH = '/tmp/iqra_rate_limit.json';

const VALID_COURSE_IDS = new Set(['noor-albayan', 'tuhfat-alatfal', 'tajweed-correction']);
const VALID_STATUSES = new Set(['pending', 'approved', 'suspended']);
const VALID_TEACHER_STATUSES = new Set([
  'pending_interview',
  'interview_scheduled',
  'approved',
  'rejected',
]);

export type CanonicalRole = 'student' | 'teacher' | 'admin' | 'super_admin';

export const ADMIN_PERMISSION_KEYS = [
  'manage_students',
  'manage_teachers',
  'manage_courses',
  'manage_enrollments',
  'manage_payments',
  'manage_schedule',
  'manage_inquiries',
  'manage_accounts',
  'view_audit',
  'manage_settings',
] as const;

export type AdminPermission = (typeof ADMIN_PERMISSION_KEYS)[number];
const VALID_ADMIN_PERMISSION_SET = new Set<string>(ADMIN_PERMISSION_KEYS);

function sanitizeAdminPermissions(raw: unknown): AdminPermission[] {
  if (!Array.isArray(raw)) return [];
  const clean = new Set<AdminPermission>();
  for (const item of raw) {
    if (typeof item === 'string' && VALID_ADMIN_PERMISSION_SET.has(item.trim())) {
      clean.add(item.trim() as AdminPermission);
    }
  }
  return Array.from(clean);
}

function normalizeCanonicalRole(raw: unknown): CanonicalRole | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed === 'super_admin') return 'super_admin';
  if (trimmed === 'admin') return 'admin';
  if (trimmed === 'teacher') return 'teacher';
  if (trimmed === 'student') return 'student';
  return null;
}

function isValidSafeId(value: string): boolean {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(value);
}

function sanitizeChannelName(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return cleaned.length >= 3 ? cleaned : `iqra_${Date.now()}`;
}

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

function hashInviteToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken.trim()).digest('hex');
}

function isHttpsRequest(req: express.Request): boolean {
  if (req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return proto.includes('https');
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

function serializeTimestamp(val: unknown): string | undefined {
  if (!val) return undefined;
  if (
    typeof val === 'object' &&
    val !== null &&
    'toDate' in val &&
    typeof (val as { toDate: () => Date }).toDate === 'function'
  ) {
    return (val as { toDate: () => Date }).toDate().toISOString().slice(0, 10);
  }
  if (typeof val === 'string') return val.slice(0, 10);
  return undefined;
}

function serializeTimestampIso(val: unknown): string | undefined {
  if (!val) return undefined;
  if (
    typeof val === 'object' &&
    val !== null &&
    'toDate' in val &&
    typeof (val as { toDate: () => Date }).toDate === 'function'
  ) {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return undefined;
}

function timestampToMs(val: unknown): number | null {
  if (!val) return null;
  if (
    typeof val === 'object' &&
    val !== null &&
    'toDate' in val &&
    typeof (val as { toDate: () => Date }).toDate === 'function'
  ) {
    return (val as { toDate: () => Date }).toDate().getTime();
  }
  if (typeof val === 'string') {
    const ms = Date.parse(val);
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

// ------------------------------------------------------------------
// Usage Ledger Store (Agora Free-Tier Protection)
// ------------------------------------------------------------------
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
      return JSON.parse(fs.readFileSync(USAGE_LEDGER_PATH, 'utf-8')) as UsageLedgerStore;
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

async function getAuthoritativeUsage(): Promise<{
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
  const { db } = getFirebaseAdminContext();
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
    const snap = await db.collection('agoraUsage').doc(monthKey).get();
    if (snap.exists) {
      const d = snap.data() || {};
      if (typeof d.usedMinutes === 'number') firestoreUsed = Math.round(d.usedMinutes);
      if (typeof d.monthlyLimitMinutes === 'number') {
        firestoreLimit = Math.min(AGORA_FREE_TIER_CAP, Math.max(100, Math.round(d.monthlyLimitMinutes)));
      }
      if (typeof d.alertThresholdPercent === 'number') {
        alertThresholdPercent = Math.min(99, Math.max(50, Math.round(d.alertThresholdPercent)));
      }
      if (typeof d.hardStopEnabled === 'boolean') hardStopEnabled = d.hardStopEnabled;
      const sc = d.sessionsCount ?? d.totalSessionsCount;
      if (typeof sc === 'number') firestoreSessions = Math.round(sc);
    }
  } catch {
    // fallback to env + local store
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

// ------------------------------------------------------------------
// Rate Limiting
// ------------------------------------------------------------------
interface RateLimitEntry {
  count: number;
  resetAt: number;
}

type RateLimitScope = 'unified_auth' | 'system_init';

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
      if (v.resetAt > now) obj[k] = v;
      else rateLimitMemory.delete(k);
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
  if (scope === 'system_init') {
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

// ------------------------------------------------------------------
// Verified Caller & Authoritative 4-Role RBAC Resolution
// ------------------------------------------------------------------
interface VerifiedCaller {
  uid: string;
  email: string;
  emailVerified: boolean;
  claimRole: CanonicalRole | null;
  claimPermissions: string[];
  claimMustChangePassword: boolean;
  authTime: number;
  idToken: string;
}

interface StaffContext {
  isAuthorized: boolean;
  isSuperAdmin: boolean;
  isAdmin: boolean;
  role: CanonicalRole;
  active: boolean;
  mustChangePassword: boolean;
  permissions: AdminPermission[];
  accountStatus: string;
}

async function verifyCaller(req: express.Request): Promise<VerifiedCaller> {
  const { auth, diagnostic } = getFirebaseAdminContext();
  if (diagnostic) {
    throw Object.assign(new Error(diagnostic.message), {
      statusCode: 503,
      code: diagnostic.code,
    });
  }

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
    decoded = await auth.verifyIdToken(idToken);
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

  return {
    uid: decoded.uid,
    email: (decoded.email || '').toLowerCase(),
    emailVerified: Boolean(decoded.email_verified),
    claimRole: normalizeCanonicalRole(decoded.role),
    claimPermissions: Array.isArray(decoded.permissions)
      ? decoded.permissions.filter((p): p is string => typeof p === 'string')
      : [],
    claimMustChangePassword: decoded.mustChangePassword === true,
    authTime: typeof decoded.auth_time === 'number' ? decoded.auth_time : 0,
    idToken,
  };
}

async function resolveStaffContext(caller: VerifiedCaller): Promise<StaffContext> {
  const { db } = getFirebaseAdminContext();
  const userSnap = await db.collection('users').doc(caller.uid).get();
  const uData = userSnap.exists ? userSnap.data() || {} : {};

  const dbRole = normalizeCanonicalRole(uData.role);
  const active = typeof uData.active === 'boolean' ? uData.active : uData.accountStatus !== 'suspended';
  const accountStatus = String(uData.accountStatus || (active ? 'approved' : 'suspended'));
  const mustChangePassword = Boolean(caller.claimMustChangePassword || uData.mustChangePassword === true);

  if (!active || accountStatus === 'suspended') {
    return {
      isAuthorized: false,
      isSuperAdmin: false,
      isAdmin: false,
      role: dbRole || caller.claimRole || 'student',
      active: false,
      mustChangePassword,
      permissions: [],
      accountStatus: 'suspended',
    };
  }

  // Super Admin strictly requires BOTH Auth Custom Claim role=='super_admin' AND active users/{uid}.role=='super_admin'
  if (caller.claimRole === 'super_admin' && dbRole === 'super_admin' && accountStatus === 'approved') {
    return {
      isAuthorized: true,
      isSuperAdmin: true,
      isAdmin: false,
      role: 'super_admin',
      active: true,
      mustChangePassword,
      permissions: [...ADMIN_PERMISSION_KEYS],
      accountStatus: 'approved',
    };
  }

  // Admin requires BOTH Auth Custom Claim role=='admin' AND active users/{uid}.role=='admin'
  if (caller.claimRole === 'admin' && dbRole === 'admin' && accountStatus === 'approved') {
    const permissions = sanitizeAdminPermissions(uData.permissions ?? caller.claimPermissions);
    return {
      isAuthorized: true,
      isSuperAdmin: false,
      isAdmin: true,
      role: 'admin',
      active: true,
      mustChangePassword,
      permissions,
      accountStatus: 'approved',
    };
  }

  return {
    isAuthorized: false,
    isSuperAdmin: false,
    isAdmin: false,
    role: dbRole === 'teacher' ? 'teacher' : 'student',
    active: true,
    mustChangePassword,
    permissions: [],
    accountStatus,
  };
}

async function requireActiveStaffCaller(
  req: express.Request
): Promise<VerifiedCaller & StaffContext> {
  assertSameOrigin(req);
  const caller = await verifyCaller(req);
  const ctx = await resolveStaffContext(caller);
  if (!ctx.active || ctx.accountStatus === 'suspended') {
    throw Object.assign(new Error('هذا الحساب موقوف حالياً ولا يمكنه تنفيذ إجراءات إدارية.'), {
      statusCode: 403,
      code: 'ACCOUNT_DISABLED',
    });
  }
  if (!ctx.isAuthorized) {
    throw Object.assign(new Error('هذا الإجراء مقتصر على الإدارة والمدير العام فقط.'), {
      statusCode: 403,
      code: 'STAFF_ROLE_REQUIRED',
    });
  }
  if (ctx.mustChangePassword) {
    throw Object.assign(new Error('يجب تغيير كلمة المرور المبدئية أولاً قبل استخدام لوحة الإدارة.'), {
      statusCode: 403,
      code: 'PASSWORD_CHANGE_REQUIRED',
    });
  }
  return { ...caller, ...ctx };
}

function hasAnyPermission(ctx: StaffContext, allowed: AdminPermission[]): boolean {
  if (ctx.isSuperAdmin) return true;
  return allowed.some((perm) => ctx.permissions.includes(perm));
}

async function resolveIdentifierToAccount(identifierRaw: string): Promise<{
  email: string;
  uid?: string;
  fromUsername: boolean;
} | null> {
  const { auth, db } = getFirebaseAdminContext();
  const trimmed = identifierRaw.trim().toLowerCase();
  if (!trimmed) return null;

  if (trimmed.includes('@')) {
    if (!isValidEmail(trimmed)) return null;
    const emailSnap = await db.collection('userEmails').doc(sha256IndexKey(trimmed)).get();
    if (emailSnap.exists) {
      const d = emailSnap.data() || {};
      return {
        email: String(d.email || trimmed).toLowerCase(),
        uid: typeof d.uid === 'string' && d.uid ? d.uid : undefined,
        fromUsername: false,
      };
    }
    const usersByEmail = await db.collection('users').where('email', '==', trimmed).limit(1).get();
    if (!usersByEmail.empty) {
      return { email: trimmed, uid: usersByEmail.docs[0]!.id, fromUsername: false };
    }
    return { email: trimmed, fromUsername: false };
  }

  if (!isValidUsername(trimmed)) {
    return null;
  }

  const unameSnap = await db.collection('usernames').doc(sha256IndexKey(trimmed)).get();
  if (unameSnap.exists) {
    const data = unameSnap.data() || {};
    const email = String(data.email || '').trim().toLowerCase();
    const uid = String(data.uid || '').trim();
    if (email) {
      return { email, uid: uid || undefined, fromUsername: true };
    }
  }

  const userQuery = await db.collection('users').where('username', '==', trimmed).limit(1).get();
  if (!userQuery.empty) {
    const docSnap = userQuery.docs[0]!;
    const uid = docSnap.id;
    const uData = docSnap.data() || {};
    if (typeof uData.email === 'string' && uData.email.trim()) {
      return { email: uData.email.trim().toLowerCase(), uid, fromUsername: true };
    }
    const privSnap = await db.collection('users').doc(uid).collection('private').doc('info').get();
    const privEmail = privSnap.exists ? String(privSnap.data()?.email || '').trim().toLowerCase() : '';
    if (privEmail) {
      return { email: privEmail, uid, fromUsername: true };
    }
    const authUser = await auth.getUser(uid);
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

export function createApiApp(): express.Express {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '32kb' }));

  // ------------------------------------------------------------------
  // Retired Public Bootstrap Route (/secret-admin-setup)
  // Kept strictly as a closed status endpoint; never creates admins.
  // ------------------------------------------------------------------
  app.get('/api/secret-admin-setup/status', async (_req, res) => {
    try {
      const initialized = await isSuperAdminInitialized();
      res.json({
        ok: true,
        retired: true,
        setupEnabled: false,
        initialized,
        message:
          'تم إغلاق التأسيس عبر المتصفح نهائياً. تتم تهيئة حساب المدير العام الأول عبر الخادم المحمي فقط.',
      });
    } catch (err) {
      const mapped = handleAdminSdkError(err, 'secret_admin_setup.status');
      res.status(mapped.status).json({
        ok: false,
        retired: true,
        setupEnabled: false,
        initialized: false,
        code: mapped.code,
        message: mapped.message,
      });
    }
  });

  app.post('/api/secret-admin-setup', (_req, res) => {
    res.status(410).json({
      code: 'BOOTSTRAP_RETIRED',
      message:
        'تم إيقاف إنشاء المدير العام عبر الواجهة العامة نهائياً. استخدم مسار التهيئة الخادمي المحمي فقط.',
    });
  });

  // ------------------------------------------------------------------
  // Independent Server-Only First Super Admin Initialization Endpoint
  // Protected by SYSTEM_INIT_SECRET; never exposed in browser UI.
  // ------------------------------------------------------------------
  app.post('/api/internal/init-super-admin', async (req, res) => {
    const ip = getClientIp(req);
    const rateCheck = checkRateLimit('system_init', ip, 'super_admin_init');
    if (rateCheck.blocked) {
      res.status(429).json({
        code: 'RATE_LIMITED',
        retryAfterSeconds: rateCheck.retryAfterSeconds,
        message: `تم تجاوز الحد المسموح لمحاولات التهيئة المحمية. انتظر ${Math.ceil(
          rateCheck.retryAfterSeconds / 60
        )} دقيقة.`,
      });
      return;
    }

    const configuredSecret = (process.env.SYSTEM_INIT_SECRET || '').trim();
    if (!configuredSecret) {
      res.status(503).json({
        code: 'SYSTEM_INIT_SECRET_NOT_CONFIGURED',
        message: 'متغير البيئة SYSTEM_INIT_SECRET غير مضبوط على الخادم.',
      });
      return;
    }

    const headerSecret =
      typeof req.headers['x-system-init-secret'] === 'string'
        ? req.headers['x-system-init-secret'].trim()
        : '';
    const authHeader =
      typeof req.headers.authorization === 'string' && req.headers.authorization.startsWith('Bearer ')
        ? req.headers.authorization.slice(7).trim()
        : '';
    const providedSecret = headerSecret || authHeader;

    if (!providedSecret) {
      recordFailedAttempt('system_init', ip, 'super_admin_init');
      res.status(401).json({
        code: 'SYSTEM_INIT_SECRET_REQUIRED',
        message: 'مطلوب رمز التفويض الخادمي SYSTEM_INIT_SECRET لتشغيل التهيئة.',
      });
      return;
    }

    const expectedDigest = crypto.createHash('sha256').update(configuredSecret, 'utf8').digest();
    const providedDigest = crypto.createHash('sha256').update(providedSecret, 'utf8').digest();
    if (!crypto.timingSafeEqual(expectedDigest, providedDigest)) {
      recordFailedAttempt('system_init', ip, 'super_admin_init');
      res.status(403).json({
        code: 'INVALID_SYSTEM_INIT_SECRET',
        message: 'رمز التفويض الخادمي غير صحيح.',
      });
      return;
    }

    try {
      const result = await runFirstSuperAdminInitialization();
      clearFailedAttempts('system_init', ip, 'super_admin_init');
      res.status(201).json(result);
    } catch (err) {
      const explicitStatus = (err as { statusCode?: number }).statusCode;
      if (explicitStatus) {
        res.status(explicitStatus).json({
          code: (err as { code?: string }).code || 'SUPER_ADMIN_INIT_FAILED',
          message: err instanceof Error ? err.message : 'تعذر إتمام تهيئة المدير العام.',
        });
        return;
      }
      const mapped = handleAdminSdkError(err, 'internal.init_super_admin');
      res.status(mapped.status).json({ code: mapped.code, message: mapped.message });
    }
  });

  // ------------------------------------------------------------------
  // Unified Login Resolver (Email OR Username -> Single Auth Entrypoint)
  // ------------------------------------------------------------------
  app.post('/api/auth/login', async (req, res) => {
    const ip = getClientIp(req);
    const body = (req.body || {}) as { identifier?: unknown; password?: unknown };
    const identifier = typeof body.identifier === 'string' ? body.identifier.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!identifier || !password) {
      res.status(400).json({
        code: 'MISSING_CREDENTIALS',
        message: 'يرجى إدخال البريد الإلكتروني أو اسم المستخدم وكلمة المرور.',
      });
      return;
    }

    const rateCheck = checkRateLimit('unified_auth', ip, identifier);
    if (rateCheck.blocked) {
      res.status(429).json({
        code: 'RATE_LIMITED',
        retryAfterSeconds: rateCheck.retryAfterSeconds,
        message: `تم تجاوز الحد المسموح لمحاولات الدخول. يرجى المحاولة بعد ${Math.ceil(
          rateCheck.retryAfterSeconds / 60
        )} دقيقة.`,
      });
      return;
    }

    try {
      const { auth, db, diagnostic } = getFirebaseAdminContext();
      if (diagnostic) {
        const mapped = handleAdminSdkError(new Error(diagnostic.safeReason), 'auth.login.preflight');
        res.status(mapped.status).json({ code: mapped.code, message: mapped.message });
        return;
      }

      const resolved = await resolveIdentifierToAccount(identifier);
      if (!resolved) {
        recordFailedAttempt('unified_auth', ip, identifier);
        res.status(401).json({
          code: 'INVALID_CREDENTIALS',
          message: 'بيانات الدخول غير صحيحة.',
        });
        return;
      }

      if (resolved.uid) {
        const preSnap = await db.collection('users').doc(resolved.uid).get();
        if (preSnap.exists) {
          const preData = preSnap.data() || {};
          if (preData.active === false || preData.accountStatus === 'suspended') {
            res.status(403).json({
              code: 'ACCOUNT_DISABLED',
              message: 'تم تعطيل هذا الحساب من إدارة الأكاديمية.',
            });
            return;
          }
        }
      }

      const authResult = await verifyPasswordViaIdentityToolkit(resolved.email, password);
      const decoded = await auth.verifyIdToken(authResult.idToken);
      const userSnap = await db.collection('users').doc(decoded.uid).get();
      const uData = userSnap.exists ? userSnap.data() || {} : {};

      const active =
        typeof uData.active === 'boolean' ? uData.active : uData.accountStatus !== 'suspended';
      const accountStatus = String(uData.accountStatus || (active ? 'approved' : 'suspended'));

      if (!active || accountStatus === 'suspended') {
        res.status(403).json({
          code: 'ACCOUNT_DISABLED',
          message: 'تم تعطيل أو إيقاف هذا الحساب من إدارة الأكاديمية.',
        });
        return;
      }

      const claimRole = normalizeCanonicalRole(decoded.role);
      const dbRole = normalizeCanonicalRole(uData.role);
      const role: CanonicalRole =
        claimRole === 'super_admin' && dbRole === 'super_admin'
          ? 'super_admin'
          : claimRole === 'admin' && dbRole === 'admin'
          ? 'admin'
          : dbRole && dbRole !== 'super_admin' && dbRole !== 'admin'
          ? dbRole
          : claimRole === 'teacher'
          ? 'teacher'
          : 'student';

      const mustChangePassword = Boolean(
        decoded.mustChangePassword === true || uData.mustChangePassword === true
      );
      const permissions =
        role === 'super_admin'
          ? ['*']
          : role === 'admin'
          ? sanitizeAdminPermissions(uData.permissions ?? decoded.permissions)
          : [];

      clearFailedAttempts('unified_auth', ip, identifier);
      res.json({
        ok: true,
        uid: decoded.uid,
        email: authResult.email,
        name: String(uData.name || uData.displayName || decoded.name || ''),
        username: typeof uData.username === 'string' ? uData.username : undefined,
        role,
        active,
        mustChangePassword,
        permissions,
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
      const mapped = handleAdminSdkError(err, 'auth.login');
      res.status(mapped.status).json({ code: mapped.code, message: mapped.message });
    }
  });

  // ------------------------------------------------------------------
  // Mandatory First-Login Password Change Completion
  // ------------------------------------------------------------------
  app.post('/api/auth/complete-password-change', async (req, res) => {
    try {
      assertSameOrigin(req);
      const caller = await verifyCaller(req);
      const { auth, db } = getFirebaseAdminContext();

      // Require recent authentication within last 15 minutes so client must have updated/reauthenticated
      const nowSec = Math.floor(Date.now() / 1000);
      if (!caller.authTime || nowSec - caller.authTime > 900) {
        res.status(403).json({
          code: 'RECENT_AUTH_REQUIRED',
          message: 'يرجى إعادة تأكيد كلمة المرور الحالية وتحديث كلمة المرور الآن.',
        });
        return;
      }

      const [authUser, userSnap] = await Promise.all([
        auth.getUser(caller.uid),
        db.collection('users').doc(caller.uid).get(),
      ]);
      const uData = userSnap.exists ? userSnap.data() || {} : {};
      const active =
        typeof uData.active === 'boolean' ? uData.active : uData.accountStatus !== 'suspended';
      if (!active || authUser.disabled || uData.accountStatus === 'suspended') {
        res.status(403).json({
          code: 'ACCOUNT_DISABLED',
          message: 'الحساب معطل حالياً.',
        });
        return;
      }

      const existingClaims = authUser.customClaims || {};
      const role = normalizeCanonicalRole(existingClaims.role ?? uData.role) || 'student';
      const nextClaims: Record<string, unknown> = {
        ...existingClaims,
        role,
        mustChangePassword: false,
      };
      if (role === 'super_admin') {
        nextClaims.permissions = ['*'];
      } else if (role === 'admin') {
        nextClaims.permissions = sanitizeAdminPermissions(
          uData.permissions ?? existingClaims.permissions
        );
      }

      await auth.setCustomUserClaims(caller.uid, nextClaims);

      const batch = db.batch();
      if (userSnap.exists) {
        batch.update(db.collection('users').doc(caller.uid), {
          mustChangePassword: false,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
      batch.set(
        db.collection('auditLogs').doc(`pw_chg_${Date.now()}_${caller.uid.slice(0, 8)}`),
        {
          actorUid: caller.uid,
          actorEmail: caller.email || authUser.email || 'user@academy',
          actionType: 'mandatory_password_changed',
          targetCollection: 'users',
          targetId: caller.uid,
          summary: `إتمام تغيير كلمة المرور الإلزامي للحساب ${String(
            uData.name || uData.displayName || caller.email
          )}`,
          createdAt: FieldValue.serverTimestamp(),
        }
      );
      await batch.commit();

      res.json({ ok: true, mustChangePassword: false });
    } catch (err) {
      const explicitStatus = (err as { statusCode?: number }).statusCode;
      if (explicitStatus) {
        res.status(explicitStatus).json({
          code: (err as { code?: string }).code || 'PASSWORD_CHANGE_FAILED',
          message: err instanceof Error ? err.message : 'تعذر تأكيد تغيير كلمة المرور.',
        });
        return;
      }
      const mapped = handleAdminSdkError(err, 'auth.complete_password_change');
      res.status(mapped.status).json({ code: mapped.code, message: mapped.message });
    }
  });

  // ------------------------------------------------------------------
  // Agora Classroom Status, Token Issuance & Usage Metering
  // ------------------------------------------------------------------
  app.get('/api/agora/status', async (req, res) => {
    try {
      await verifyCaller(req);
      const appId = (process.env.AGORA_APP_ID || '').trim();
      const appCert = (process.env.AGORA_APP_CERTIFICATE || '').trim();
      const configured = Boolean(appId && appCert);
      const usage = await getAuthoritativeUsage();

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

  app.post('/api/agora/token', async (req, res) => {
    try {
      const caller = await verifyCaller(req);
      const { db } = getFirebaseAdminContext();
      const body = (req.body || {}) as { lessonId?: unknown; streamKind?: unknown };
      const lessonId = typeof body.lessonId === 'string' ? body.lessonId.trim() : '';
      const streamKind = body.streamKind === 'screen' ? 'screen' : 'main';

      if (!isValidSafeId(lessonId)) {
        res.status(400).json({ code: 'INVALID_LESSON_ID', message: 'معرّف الحصة غير صالح.' });
        return;
      }

      const lessonSnap = await db.collection('lessons').doc(lessonId).get();
      if (!lessonSnap.exists) {
        res.status(404).json({ code: 'LESSON_NOT_FOUND', message: 'لم يتم العثور على بيانات الحصة.' });
        return;
      }

      const lf = lessonSnap.data() || {};
      const teacherId = String(lf.teacherId || '');
      const studentId = String(lf.studentId || '');
      const studentIds = Array.isArray(lf.studentIds)
        ? lf.studentIds.filter((s): s is string => typeof s === 'string')
        : [];
      const courseId = String(lf.courseId || '');
      const enrollmentId = String(lf.enrollmentId || '');
      const lessonStatus = String(lf.status || '');
      const existingChannel = String(lf.agoraChannel || '');
      const lessonType = String(lf.lessonType || (studentIds.length > 1 ? 'group' : 'one_to_one'));

      const staffCtx = await resolveStaffContext(caller);
      if (staffCtx.mustChangePassword) {
        res.status(403).json({
          code: 'PASSWORD_CHANGE_REQUIRED',
          message: 'يرجى إتمام تغيير كلمة المرور الإلزامي أولاً.',
        });
        return;
      }

      const isAdminUser = staffCtx.isAuthorized;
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
        const userSnap = await db.collection('users').doc(caller.uid).get();
        const uData = userSnap.exists ? userSnap.data() || {} : {};
        const active =
          typeof uData.active === 'boolean' ? uData.active : uData.accountStatus !== 'suspended';
        const accountStatus = String(uData.accountStatus || 'pending');
        callerUserRole = String(uData.role || '');

        if (!active || accountStatus === 'suspended') {
          res.status(403).json({
            code: 'ACCOUNT_DISABLED',
            message: 'تم تعليق هذا الحساب من الإدارة ولا يمكنه دخول الفصول المرئية.',
          });
          return;
        }
        if (uData.mustChangePassword === true || caller.claimMustChangePassword) {
          res.status(403).json({
            code: 'PASSWORD_CHANGE_REQUIRED',
            message: 'يرجى إتمام تغيير كلمة المرور الإلزامي أولاً.',
          });
          return;
        }
        if (accountStatus !== 'approved') {
          res.status(403).json({
            code: 'ACCOUNT_NOT_APPROVED',
            message: 'حسابك ما زال بانتظار موافقة الإدارة قبل دخول الفصول المرئية.',
          });
          return;
        }
      }

      if (isTeacherUser && !isAdminUser) {
        if (callerUserRole !== 'teacher') {
          res.status(403).json({ code: 'ROLE_MISMATCH', message: 'هذا الحساب غير مسجل بدور معلم معتمد.' });
          return;
        }
        const teacherSnap = await db.collection('teacherApplications').doc(caller.uid).get();
        const teacherStatus = teacherSnap.exists ? String(teacherSnap.data()?.status || '') : '';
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

        const accessSnap = await db.collection('courseAccess').doc(`${caller.uid}__${courseId}`).get();
        if (!accessSnap.exists) {
          res.status(403).json({
            code: 'COURSE_ACCESS_MISSING',
            message: 'لا يوجد اشتراك مفعّل لهذه الدورة على حسابك.',
          });
          return;
        }

        const af = accessSnap.data() || {};
        const accessStatus = String(af.status || '');
        const accessPaymentStatus = String(af.paymentStatus || '');
        const accessRemaining = typeof af.remainingLessons === 'number' ? af.remainingLessons : 0;
        const startsAtMs = timestampToMs(af.startsAt);
        const expiresAtMs = timestampToMs(af.expiresAt);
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
          const enrollSnap = await db.collection('enrollments').doc(enrollmentId).get();
          if (enrollSnap.exists) {
            const ef = enrollSnap.data() || {};
            if (ef.studentId === caller.uid) {
              const enrollRemaining = typeof ef.remainingLessons === 'number' ? ef.remainingLessons : 0;
              const enrollExpiresMs = timestampToMs(ef.subscriptionExpiresAt);
              if (
                ef.status !== 'approved_assigned' ||
                ef.paymentStatus !== 'paid_manual' ||
                ef.courseId !== courseId ||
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

      if (!isTeacherUser && !isAdminUser && lessonStatus !== 'in_progress') {
        res.status(409).json({
          code: 'LESSON_WAITING_FOR_TEACHER',
          message: 'لم يبدأ المعلم الحصة بعد. يمكنك البقاء في غرفة الانتظار وسيتم إدخالك تلقائياً فور بدء المعلم.',
        });
        return;
      }

      const usage = await getAuthoritativeUsage();
      if (usage.hardStopEnabled && usage.usedMinutes >= usage.monthlyLimitMinutes) {
        res.status(429).json({
          code: 'AGORA_QUOTA_EXCEEDED',
          message: 'تم بلوغ الحد الشهري المجاني المحدد لدقائق البث المرئي (10,000 دقيقة).',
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
            'بيانات Agora App ID و App Certificate غير مضافة في متغيرات البيئة على الخادم بعد.',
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
          : staffCtx.isSuperAdmin
          ? 'super_admin'
          : staffCtx.isAdmin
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

  app.post('/api/agora/usage', async (req, res) => {
    try {
      const caller = await verifyCaller(req);
      const { db } = getFirebaseAdminContext();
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

      const staffCtx = await resolveStaffContext(caller);
      const isAdminUser = staffCtx.isAuthorized;
      if (!isAdminUser) {
        const userSnap = await db.collection('users').doc(caller.uid).get();
        const uData = userSnap.exists ? userSnap.data() || {} : {};
        if (uData.active === false || uData.accountStatus !== 'approved') {
          res.status(403).json({ code: 'ACCOUNT_NOT_APPROVED', message: 'الحساب غير معتمد لتسجيل استهلاك البث.' });
          return;
        }
      }

      const lessonSnap = await db.collection('lessons').doc(lessonId).get();
      if (!lessonSnap.exists) {
        res.status(403).json({ code: 'FORBIDDEN', message: 'غير مصرح بتحديث استهلاك هذه الحصة.' });
        return;
      }
      const lf = lessonSnap.data() || {};
      const studentIds = Array.isArray(lf.studentIds) ? lf.studentIds : [];
      const isLessonMember =
        lf.teacherId === caller.uid || lf.studentId === caller.uid || studentIds.includes(caller.uid);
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

      const usage = await getAuthoritativeUsage();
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
  // Protected RBAC Account Management API (/api/admin/accounts)
  // ------------------------------------------------------------------
  app.get('/api/admin/accounts', async (req, res) => {
    try {
      const caller = await requireActiveStaffCaller(req);
      if (
        !hasAnyPermission(caller, [
          'manage_accounts',
          'manage_teachers',
          'manage_students',
          'manage_enrollments',
        ])
      ) {
        res.status(403).json({
          code: 'PERMISSION_DENIED',
          message: 'لا تملك صلاحية استعراض إدارة الحسابات.',
        });
        return;
      }

      const { auth, db } = getFirebaseAdminContext();
      const searchQ = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
      const roleFilter = typeof req.query.role === 'string' ? req.query.role.trim() : 'all';

      const [usersSnap, teachersSnap, usernamesSnap, authList] = await Promise.all([
        db.collection('users').limit(200).get(),
        db.collection('teacherApplications').limit(150).get(),
        db.collection('usernames').limit(250).get(),
        auth.listUsers(250),
      ]);

      const teacherMap = new Map<string, Record<string, unknown>>();
      teachersSnap.docs.forEach((d) => teacherMap.set(d.id, d.data()));

      const userProfileMap = new Map<string, Record<string, unknown>>();
      usersSnap.docs.forEach((d) => userProfileMap.set(d.id, d.data()));

      const usernameByUidMap = new Map<string, string>();
      usernamesSnap.docs.forEach((d) => {
        const data = d.data();
        const uid = String(data.uid || '').trim();
        if (uid && typeof data.username === 'string') {
          usernameByUidMap.set(uid, data.username.trim().toLowerCase());
        }
      });

      const allUids = Array.from(
        new Set([...userProfileMap.keys(), ...authList.users.map((u) => u.uid)])
      );
      const privateSnaps = await Promise.all(
        allUids.slice(0, 200).map((uid) =>
          db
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
        if (snap && snap.exists) privateMap.set(allUids[idx]!, snap.data() || {});
      });

      const authMap = new Map(authList.users.map((u) => [u.uid, u]));

      const merged = allUids
        .map((uid) => {
          const authUser = authMap.get(uid);
          const prof = userProfileMap.get(uid);
          const priv = privateMap.get(uid);
          const tData = teacherMap.get(uid);
          const claims = authUser?.customClaims || {};

          const claimRole = normalizeCanonicalRole(claims.role);
          const profRole = normalizeCanonicalRole(prof?.role);

          const isSuperAdmin = Boolean(claimRole === 'super_admin' && profRole === 'super_admin');
          const role: CanonicalRole = isSuperAdmin
            ? 'super_admin'
            : profRole && profRole !== 'super_admin'
            ? profRole
            : claimRole && claimRole !== 'super_admin'
            ? claimRole
            : 'student';

          const active =
            typeof prof?.active === 'boolean'
              ? prof.active && !authUser?.disabled
              : !authUser?.disabled && prof?.accountStatus !== 'suspended';

          const accountStatus = !active
            ? 'suspended'
            : typeof prof?.accountStatus === 'string' && VALID_STATUSES.has(prof.accountStatus)
            ? (prof.accountStatus as 'pending' | 'approved' | 'suspended')
            : role === 'super_admin' || role === 'admin'
            ? 'approved'
            : 'pending';

          const mustChangePassword = Boolean(
            claims.mustChangePassword === true || prof?.mustChangePassword === true
          );
          const permissions =
            role === 'super_admin'
              ? [...ADMIN_PERMISSION_KEYS]
              : role === 'admin'
              ? sanitizeAdminPermissions(prof?.permissions ?? claims.permissions)
              : [];

          const name = String(
            prof?.name || prof?.displayName || authUser?.displayName || authUser?.email?.split('@')[0] || 'مستخدم'
          );
          const username =
            String(prof?.username || usernameByUidMap.get(uid) || priv?.username || '')
              .trim()
              .toLowerCase() || undefined;
          const email = String(prof?.email || priv?.email || authUser?.email || tData?.email || '');
          const phone = String(priv?.phone || tData?.phone || '');

          return {
            uid,
            name,
            username,
            email,
            phone,
            role,
            active,
            mustChangePassword,
            permissions,
            isSuperAdmin,
            accountStatus,
            emailVerified: Boolean(authUser?.emailVerified),
            disabled: !active,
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
          // Ordinary admins cannot view or tamper with Super Admin or other Admin accounts
          if (!caller.isSuperAdmin && (item.isSuperAdmin || item.role === 'admin')) {
            return false;
          }
          if (!caller.isSuperAdmin) {
            if (item.role === 'teacher' && !hasAnyPermission(caller, ['manage_teachers', 'manage_accounts', 'manage_enrollments'])) {
              return false;
            }
            if (item.role === 'student' && !hasAnyPermission(caller, ['manage_students', 'manage_accounts', 'manage_enrollments'])) {
              return false;
            }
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
            item.name.toLowerCase().includes(searchQ) ||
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
      const mapped = handleAdminSdkError(err, 'admin.accounts.list');
      res.status(mapped.status).json({ code: mapped.code, message: mapped.message });
    }
  });

  app.post('/api/admin/accounts', async (req, res) => {
    const { auth, db } = getFirebaseAdminContext();
    let createdAuthUid: string | null = null;
    let reservedUsernameKey: string | null = null;
    let reservedEmailKey: string | null = null;

    try {
      const caller = await requireActiveStaffCaller(req);
      const body = (req.body || {}) as Record<string, unknown>;

      const rawRole = typeof body.role === 'string' ? body.role.trim() : '';
      if (rawRole === 'super_admin') {
        res.status(403).json({
          code: 'SUPER_ADMIN_IMMUTABLE',
          message: 'لا يمكن إنشاء حساب مدير عام (Super Admin) إلا عبر التهيئة المحمية للخادم.',
        });
        return;
      }

      if (rawRole !== 'teacher' && rawRole !== 'admin') {
        res.status(400).json({
          code: 'INVALID_ROLE',
          message: 'يسمح فقط بإنشاء حسابات معلم (teacher) أو مدير (admin).',
        });
        return;
      }
      const role: 'teacher' | 'admin' = rawRole;

      // Strict RBAC: ONLY super_admin can create admin accounts and grant granular permissions
      if (role === 'admin' && !caller.isSuperAdmin) {
        res.status(403).json({
          code: 'SUPER_ADMIN_ONLY',
          message: 'إنشاء حسابات المديرين وتفويض صلاحياتهم مقتصر على المدير العام (Super Admin) فقط.',
        });
        return;
      }
      if (
        role === 'teacher' &&
        !hasAnyPermission(caller, ['manage_teachers', 'manage_accounts'])
      ) {
        res.status(403).json({
          code: 'PERMISSION_DENIED',
          message: 'لا تملك صلاحية إنشاء حسابات المعلمين.',
        });
        return;
      }

      const grantedPermissions: AdminPermission[] =
        role === 'admin' ? sanitizeAdminPermissions(body.permissions) : [];

      const fullName = clampText(body.name ?? body.fullName, 2, 100);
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
      let mustChangePassword = false;
      if (provisioningMode === 'setup_link') {
        passwordToUse = `${crypto.randomBytes(24).toString('base64url')}Aq1`;
        mustChangePassword = false;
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
        mustChangePassword = body.mustChangePassword !== false;
      }

      const requiresApproval = body.requiresApproval === true;
      const phone = clampText(body.phone, 6, 30, '0100000000');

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

      if (role === 'teacher') {
        const qualifications = clampText(body.qualifications, 2, 300, 'معلم قرآن كريم وتجويد معتمد');
        const experienceSummary = clampText(
          body.experienceSummary,
          5,
          800,
          'خبرة في تعليم القرآن الكريم بالتلقي المباشر'
        );
        const rawSpecialties = Array.isArray(body.specialties)
          ? body.specialties.filter((s): s is string => typeof s === 'string' && VALID_COURSE_IDS.has(s))
          : ['noor-albayan'];
        const specialties =
          rawSpecialties.length > 0 ? Array.from(new Set(rawSpecialties)).slice(0, 3) : ['noor-albayan'];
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

      const usernameKey = rawUsername ? sha256IndexKey(rawUsername) : null;
      const emailKey = sha256IndexKey(email);

      await db.runTransaction(async (tx) => {
        const emailRef = db.collection('userEmails').doc(emailKey);
        const unameRef = usernameKey ? db.collection('usernames').doc(usernameKey) : null;

        const [emailIdxSnap, usersByEmailSnap, unameIdxSnap, usersByUnameSnap] = await Promise.all([
          tx.get(emailRef),
          tx.get(db.collection('users').where('email', '==', email).limit(1)),
          unameRef ? tx.get(unameRef) : Promise.resolve(null),
          rawUsername
            ? tx.get(db.collection('users').where('username', '==', rawUsername).limit(1))
            : Promise.resolve(null),
        ]);

        if (emailIdxSnap.exists || !usersByEmailSnap.empty) {
          throw Object.assign(
            new Error('البريد الإلكتروني مسجل مسبقاً لحساب آخر.'),
            { statusCode: 409, code: 'EMAIL_ALREADY_EXISTS' }
          );
        }
        if (rawUsername && ((unameIdxSnap && unameIdxSnap.exists) || (usersByUnameSnap && !usersByUnameSnap.empty))) {
          throw Object.assign(
            new Error('اسم المستخدم مسجل مسبقاً؛ يرجى اختيار اسم مستخدم آخر.'),
            { statusCode: 409, code: 'USERNAME_ALREADY_EXISTS' }
          );
        }

        tx.set(emailRef, {
          email,
          ...(rawUsername ? { username: rawUsername } : {}),
          role,
          status: 'reserved_pending',
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
        if (unameRef && rawUsername) {
          tx.set(unameRef, {
            username: rawUsername,
            email,
            role,
            status: 'reserved_pending',
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
      });

      reservedEmailKey = emailKey;
      reservedUsernameKey = usernameKey;

      const createdUser = await auth.createUser({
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
              mustChangePassword,
              permissions: grantedPermissions,
            }
          : {
              role: 'teacher',
              mustChangePassword,
              permissions: [],
            };
      await auth.setCustomUserClaims(createdUser.uid, claims);

      let passwordSetupLink: string | undefined;
      if (provisioningMode === 'setup_link') {
        try {
          passwordSetupLink = await auth.generatePasswordResetLink(email, {
            url: `${buildPublicOrigin(req)}/#home`,
          });
        } catch {
          passwordSetupLink = await auth.generatePasswordResetLink(email).catch(() => undefined);
        }
      }

      const accountStatus: 'pending' | 'approved' =
        role === 'admin' ? 'approved' : requiresApproval ? 'pending' : 'approved';

      const batch = db.batch();
      const userRef = db.collection('users').doc(createdUser.uid);
      const privateRef = userRef.collection('private').doc('info');

      const userDoc: Record<string, unknown> = {
        uid: createdUser.uid,
        name: fullName,
        ...(rawUsername ? { username: rawUsername } : {}),
        email,
        role,
        active: true,
        mustChangePassword,
        permissions: grantedPermissions,
        accountStatus,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };
      batch.set(userRef, userDoc);

      batch.set(privateRef, {
        uid: createdUser.uid,
        ...(rawUsername ? { username: rawUsername } : {}),
        email,
        phone,
        updatedAt: FieldValue.serverTimestamp(),
      });

      batch.set(db.collection('userEmails').doc(emailKey), {
        uid: createdUser.uid,
        email,
        ...(rawUsername ? { username: rawUsername } : {}),
        role,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      if (usernameKey && rawUsername) {
        batch.set(db.collection('usernames').doc(usernameKey), {
          uid: createdUser.uid,
          username: rawUsername,
          email,
          role,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      if (teacherDetails) {
        batch.set(db.collection('teacherApplications').doc(createdUser.uid), {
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

      batch.set(db.collection('auditLogs').doc(`acc_${Date.now()}_${createdUser.uid.slice(0, 8)}`), {
        actorUid: caller.uid,
        actorEmail: caller.email || 'admin@academy',
        actionType: role === 'admin' ? 'super_admin_create_admin' : 'staff_create_teacher',
        targetCollection: 'users',
        targetId: createdUser.uid,
        summary: `إنشاء حساب ${role === 'admin' ? 'مدير (Admin)' : 'معلم'}: ${fullName} (${email})`,
        createdAt: FieldValue.serverTimestamp(),
      });

      await batch.commit();
      createdAuthUid = null;
      reservedUsernameKey = null;
      reservedEmailKey = null;

      res.status(201).json({
        account: {
          uid: createdUser.uid,
          name: fullName,
          username: rawUsername || undefined,
          email,
          phone,
          role,
          active: true,
          mustChangePassword,
          permissions: grantedPermissions,
          isSuperAdmin: false,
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
        await auth.deleteUser(createdAuthUid).catch(() => {});
      }
      if (reservedUsernameKey) {
        await db.collection('usernames').doc(reservedUsernameKey).delete().catch(() => {});
      }
      if (reservedEmailKey) {
        await db.collection('userEmails').doc(reservedEmailKey).delete().catch(() => {});
      }
      const explicitStatus = (err as { statusCode?: number }).statusCode;
      if (explicitStatus) {
        res.status(explicitStatus).json({
          code: (err as { code?: string }).code || 'FORBIDDEN',
          message: err instanceof Error ? err.message : 'غير مصرح.',
        });
        return;
      }
      const mapped = handleAdminSdkError(err, 'admin.accounts.create');
      res.status(mapped.status).json({ code: mapped.code, message: mapped.message });
    }
  });

  app.post('/api/admin/accounts/:uid/setup-link', async (req, res) => {
    try {
      const caller = await requireActiveStaffCaller(req);
      const { auth, db } = getFirebaseAdminContext();
      const targetUid = typeof req.params.uid === 'string' ? req.params.uid.trim() : '';
      if (!isValidSafeId(targetUid)) {
        res.status(400).json({ code: 'INVALID_UID', message: 'معرّف المستخدم غير صالح.' });
        return;
      }

      const [userSnap, targetAuth] = await Promise.all([
        db.collection('users').doc(targetUid).get(),
        auth.getUser(targetUid),
      ]);
      const prof = userSnap.data() || {};
      const claims = targetAuth.customClaims || {};
      const targetRole = normalizeCanonicalRole(prof.role ?? claims.role) || 'student';

      if (targetRole === 'super_admin' && !caller.isSuperAdmin) {
        res.status(403).json({
          code: 'SUPER_ADMIN_PROTECTED',
          message: 'لا يمكن لمدير عادي إدارة حساب المدير العام (Super Admin).',
        });
        return;
      }
      if (targetRole === 'admin' && targetUid !== caller.uid && !caller.isSuperAdmin) {
        res.status(403).json({
          code: 'SUPER_ADMIN_ONLY',
          message: 'إدارة حسابات المديرين مقتصرة على المدير العام فقط.',
        });
        return;
      }
      if (
        targetRole === 'teacher' &&
        !hasAnyPermission(caller, ['manage_teachers', 'manage_accounts'])
      ) {
        res.status(403).json({ code: 'PERMISSION_DENIED', message: 'لا تملك صلاحية إدارة المعلمين.' });
        return;
      }
      if (
        targetRole === 'student' &&
        !hasAnyPermission(caller, ['manage_students', 'manage_accounts'])
      ) {
        res.status(403).json({ code: 'PERMISSION_DENIED', message: 'لا تملك صلاحية إدارة الطلاب.' });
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
        passwordSetupLink = await auth.generatePasswordResetLink(email, {
          url: `${buildPublicOrigin(req)}/#home`,
        });
      } catch {
        passwordSetupLink = await auth.generatePasswordResetLink(email);
      }

      await db.collection('auditLogs').doc(`acc_link_${Date.now()}_${targetUid.slice(0, 8)}`).set({
        actorUid: caller.uid,
        actorEmail: caller.email || 'admin@academy',
        actionType: 'admin_generate_setup_link',
        targetCollection: 'users',
        targetId: targetUid,
        summary: `إصدار رابط إعداد/تحديث كلمة المرور للحساب ${String(prof.name || targetAuth.displayName || email)}`,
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
      const mapped = handleAdminSdkError(err, 'admin.accounts.setup_link');
      res.status(mapped.status).json({ code: mapped.code, message: mapped.message });
    }
  });

  app.patch('/api/admin/accounts/:uid', async (req, res) => {
    try {
      const caller = await requireActiveStaffCaller(req);
      const { auth, db } = getFirebaseAdminContext();
      const targetUid = typeof req.params.uid === 'string' ? req.params.uid.trim() : '';
      if (!isValidSafeId(targetUid)) {
        res.status(400).json({ code: 'INVALID_UID', message: 'معرّف المستخدم غير صالح.' });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const userRef = db.collection('users').doc(targetUid);
      const privateRef = userRef.collection('private').doc('info');
      const teacherRef = db.collection('teacherApplications').doc(targetUid);

      const [userSnap, privSnap, teacherSnap, authRecord] = await Promise.all([
        userRef.get(),
        privateRef.get(),
        teacherRef.get(),
        auth.getUser(targetUid),
      ]);

      const existingProfile = userSnap.data() || {};
      const existingPriv = privSnap.data() || {};
      const existingTeacher = teacherSnap.data() || null;
      const currentClaims = authRecord.customClaims || {};

      const existingClaimRole = normalizeCanonicalRole(currentClaims.role);
      const existingProfRole = normalizeCanonicalRole(existingProfile.role);
      const targetIsSuperAdmin = Boolean(
        existingClaimRole === 'super_admin' || existingProfRole === 'super_admin'
      );

      if (targetIsSuperAdmin && !caller.isSuperAdmin) {
        res.status(403).json({
          code: 'SUPER_ADMIN_PROTECTED',
          message: 'لا يملك المدير صلاحية تعديل أو تعطيل حساب المدير العام (Super Admin).',
        });
        return;
      }

      const existingRole: CanonicalRole = targetIsSuperAdmin
        ? 'super_admin'
        : existingProfRole && existingProfRole !== 'super_admin'
        ? existingProfRole
        : existingClaimRole && existingClaimRole !== 'super_admin'
        ? existingClaimRole
        : 'student';

      if (existingRole === 'admin' && targetUid !== caller.uid && !caller.isSuperAdmin) {
        res.status(403).json({
          code: 'SUPER_ADMIN_ONLY',
          message: 'تعديل حسابات المديرين وصلاحياتهم مقتصر على المدير العام فقط.',
        });
        return;
      }
      if (
        existingRole === 'teacher' &&
        !hasAnyPermission(caller, ['manage_teachers', 'manage_accounts'])
      ) {
        res.status(403).json({ code: 'PERMISSION_DENIED', message: 'لا تملك صلاحية تعديل المعلمين.' });
        return;
      }
      if (
        existingRole === 'student' &&
        !hasAnyPermission(caller, ['manage_students', 'manage_accounts'])
      ) {
        res.status(403).json({ code: 'PERMISSION_DENIED', message: 'لا تملك صلاحية تعديل الطلاب.' });
        return;
      }

      const rawRequestedRole = typeof body.role === 'string' ? body.role.trim() : '';
      const requestedRole = rawRequestedRole
        ? normalizeCanonicalRole(rawRequestedRole) || existingRole
        : existingRole;

      if (requestedRole === 'super_admin' && !targetIsSuperAdmin) {
        res.status(403).json({
          code: 'SUPER_ADMIN_IMMUTABLE',
          message: 'لا يمكن ترقية أي حساب إلى المدير العام للنظام (Super Admin).',
        });
        return;
      }
      if (targetIsSuperAdmin && requestedRole !== 'super_admin') {
        res.status(403).json({
          code: 'SUPER_ADMIN_IMMUTABLE',
          message: 'صلاحية المدير العام محفوظة ولا يمكن سحبها.',
        });
        return;
      }
      if (requestedRole === 'admin' && existingRole !== 'admin' && !caller.isSuperAdmin) {
        res.status(403).json({
          code: 'SUPER_ADMIN_ONLY',
          message: 'ترقية حساب إلى مدير مقتصر على المدير العام فقط.',
        });
        return;
      }

      const nextRole: CanonicalRole = requestedRole;

      let nextPermissions: AdminPermission[] = [];
      if (nextRole === 'super_admin') {
        nextPermissions = [...ADMIN_PERMISSION_KEYS];
      } else if (nextRole === 'admin') {
        if (Array.isArray(body.permissions)) {
          if (!caller.isSuperAdmin) {
            res.status(403).json({
              code: 'SUPER_ADMIN_ONLY',
              message: 'تعديل صلاحيات المديرين مقتصر على المدير العام فقط.',
            });
            return;
          }
          nextPermissions = sanitizeAdminPermissions(body.permissions);
        } else {
          nextPermissions = sanitizeAdminPermissions(
            existingProfile.permissions ?? currentClaims.permissions
          );
        }
      }

      const requestedActive = typeof body.active === 'boolean' ? body.active : undefined;
      let nextAccountStatus: 'pending' | 'approved' | 'suspended' =
        typeof body.accountStatus === 'string' && VALID_STATUSES.has(body.accountStatus.trim())
          ? (body.accountStatus.trim() as 'pending' | 'approved' | 'suspended')
          : typeof existingProfile.accountStatus === 'string' && VALID_STATUSES.has(existingProfile.accountStatus)
          ? (existingProfile.accountStatus as 'pending' | 'approved' | 'suspended')
          : 'approved';

      if (requestedActive === false) {
        nextAccountStatus = 'suspended';
      } else if (requestedActive === true && nextAccountStatus === 'suspended') {
        nextAccountStatus = 'approved';
      }
      const nextActive = nextAccountStatus !== 'suspended';

      if (targetUid === caller.uid && (!nextActive || nextAccountStatus === 'suspended')) {
        res.status(400).json({ code: 'SELF_SUSPEND_BLOCKED', message: 'لا يمكنك إيقاف الحساب الذي تستخدمه حالياً.' });
        return;
      }
      if (targetIsSuperAdmin && (!nextActive || nextAccountStatus === 'suspended')) {
        res.status(400).json({
          code: 'SUPER_ADMIN_PROTECTED',
          message: 'لا يمكن تعطيل حساب المدير العام الأول.',
        });
        return;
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

      const currentEmail = String(authRecord.email || existingProfile.email || existingPriv.email || '').toLowerCase();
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
        typeof (body.name ?? body.fullName) === 'string' && String(body.name ?? body.fullName).trim().length >= 2
          ? String(body.name ?? body.fullName).trim().slice(0, 100)
          : String(existingProfile.name || existingProfile.displayName || authRecord.displayName || 'مستخدم');
      const nextPhone =
        typeof body.phone === 'string' && body.phone.trim().length >= 6
          ? body.phone.trim().slice(0, 30)
          : String(existingPriv.phone || existingTeacher?.phone || '0100000000');

      const nextMustChangePassword =
        typeof body.mustChangePassword === 'boolean'
          ? body.mustChangePassword
          : Boolean(currentClaims.mustChangePassword === true || existingProfile.mustChangePassword === true);

      // Atomically check/update username and email uniqueness indexes
      const oldEmailKey = currentEmail ? sha256IndexKey(currentEmail) : '';
      const nextEmailKey = nextEmail ? sha256IndexKey(nextEmail) : '';
      const oldUsernameKey = oldUsername ? sha256IndexKey(oldUsername) : '';
      const nextUsernameKey = nextUsername ? sha256IndexKey(nextUsername) : '';

      if ((nextUsername && nextUsername !== oldUsername) || (nextEmail && nextEmail !== currentEmail)) {
        await db.runTransaction(async (tx) => {
          const checks: Promise<unknown>[] = [];
          if (nextUsername && nextUsername !== oldUsername) {
            checks.push(
              tx.get(db.collection('usernames').doc(nextUsernameKey)),
              tx.get(db.collection('users').where('username', '==', nextUsername).limit(1))
            );
          } else {
            checks.push(Promise.resolve(null), Promise.resolve(null));
          }
          if (nextEmail && nextEmail !== currentEmail) {
            checks.push(
              tx.get(db.collection('userEmails').doc(nextEmailKey)),
              tx.get(db.collection('users').where('email', '==', nextEmail).limit(1))
            );
          } else {
            checks.push(Promise.resolve(null), Promise.resolve(null));
          }

          const [uIdxSnap, uUsersSnap, eIdxSnap, eUsersSnap] = (await Promise.all(checks)) as [
            FirebaseFirestore.DocumentSnapshot | null,
            FirebaseFirestore.QuerySnapshot | null,
            FirebaseFirestore.DocumentSnapshot | null,
            FirebaseFirestore.QuerySnapshot | null,
          ];

          if (
            uIdxSnap &&
            ((uIdxSnap.exists && String(uIdxSnap.data()?.uid || '') !== targetUid) ||
              (uUsersSnap && !uUsersSnap.empty && uUsersSnap.docs[0]!.id !== targetUid))
          ) {
            throw Object.assign(new Error('اسم المستخدم الجديد مستخدم بالفعل لحساب آخر.'), {
              statusCode: 409,
              code: 'USERNAME_ALREADY_EXISTS',
            });
          }
          if (
            eIdxSnap &&
            ((eIdxSnap.exists && String(eIdxSnap.data()?.uid || '') !== targetUid) ||
              (eUsersSnap && !eUsersSnap.empty && eUsersSnap.docs[0]!.id !== targetUid))
          ) {
            throw Object.assign(new Error('البريد الإلكتروني الجديد مسجل بالفعل لحساب آخر.'), {
              statusCode: 409,
              code: 'EMAIL_ALREADY_EXISTS',
            });
          }

          if (nextUsername && nextUsername !== oldUsername) {
            if (oldUsernameKey) tx.delete(db.collection('usernames').doc(oldUsernameKey));
            tx.set(db.collection('usernames').doc(nextUsernameKey), {
              uid: targetUid,
              username: nextUsername,
              email: nextEmail,
              role: nextRole,
              updatedAt: FieldValue.serverTimestamp(),
            });
          }
          if (nextEmail && nextEmail !== currentEmail) {
            if (oldEmailKey) tx.delete(db.collection('userEmails').doc(oldEmailKey));
            tx.set(db.collection('userEmails').doc(nextEmailKey), {
              uid: targetUid,
              email: nextEmail,
              ...(nextUsername ? { username: nextUsername } : {}),
              role: nextRole,
              updatedAt: FieldValue.serverTimestamp(),
            });
          }
        });
      }

      const nextClaims =
        nextRole === 'super_admin'
          ? { role: 'super_admin', mustChangePassword: nextMustChangePassword, permissions: ['*'] }
          : nextRole === 'admin'
          ? { role: 'admin', mustChangePassword: nextMustChangePassword, permissions: nextPermissions }
          : { role: nextRole, mustChangePassword: nextMustChangePassword, permissions: [] };

      await auth.setCustomUserClaims(targetUid, nextClaims);
      await auth.updateUser(targetUid, {
        displayName: nextFullName,
        disabled: !nextActive,
        ...(nextEmail && nextEmail !== currentEmail ? { email: nextEmail, emailVerified: true } : {}),
      });

      const batch = db.batch();
      const nextUserDoc: Record<string, unknown> = {
        uid: targetUid,
        name: nextFullName,
        ...(nextUsername ? { username: nextUsername } : {}),
        email: nextEmail,
        role: nextRole,
        active: nextActive,
        mustChangePassword: nextMustChangePassword,
        permissions: nextRole === 'super_admin' ? ['*'] : nextPermissions,
        accountStatus: nextAccountStatus,
        createdAt: existingProfile.createdAt ?? FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };
      batch.set(userRef, nextUserDoc, { merge: false });

      batch.set(
        privateRef,
        {
          uid: targetUid,
          email: nextEmail,
          phone: nextPhone,
          ...(nextUsername ? { username: nextUsername } : {}),
          ...(existingPriv.ageGroup ? { ageGroup: existingPriv.ageGroup } : {}),
          ...(existingPriv.learningLevel ? { learningLevel: existingPriv.learningLevel } : {}),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: false }
      );

      if (nextEmailKey) {
        batch.set(
          db.collection('userEmails').doc(nextEmailKey),
          {
            uid: targetUid,
            email: nextEmail,
            ...(nextUsername ? { username: nextUsername } : {}),
            role: nextRole,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }
      if (nextUsernameKey && nextUsername) {
        batch.set(
          db.collection('usernames').doc(nextUsernameKey),
          {
            uid: targetUid,
            username: nextUsername,
            email: nextEmail,
            role: nextRole,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }

      let updatedTeacherProfile: Record<string, unknown> | null = existingTeacher;
      if (nextRole === 'teacher' || existingTeacher) {
        const rawSpecs = Array.isArray(body.specialties)
          ? body.specialties.filter((s): s is string => typeof s === 'string' && VALID_COURSE_IDS.has(s))
          : Array.isArray(existingTeacher?.specialties)
          ? existingTeacher.specialties
          : ['noor-albayan'];
        const nextSpecialties =
          rawSpecs.length > 0 ? Array.from(new Set(rawSpecs)).slice(0, 3) : ['noor-albayan'];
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
          (nextAccountStatus === 'approved'
            ? 'approved'
            : nextAccountStatus === 'pending'
            ? 'pending_interview'
            : String(existingTeacher?.status || 'pending_interview'));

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

      batch.set(db.collection('auditLogs').doc(`acc_upd_${Date.now()}_${targetUid.slice(0, 8)}`), {
        actorUid: caller.uid,
        actorEmail: caller.email || 'admin@academy',
        actionType: 'admin_update_account',
        targetCollection: 'users',
        targetId: targetUid,
        summary: `تحديث حساب ${nextFullName} (${nextEmail || targetUid}): الدور=${nextRole}، نشط=${nextActive}`,
        createdAt: FieldValue.serverTimestamp(),
      });

      await batch.commit();

      res.json({
        account: {
          uid: targetUid,
          name: nextFullName,
          username: nextUsername || undefined,
          email: nextEmail,
          phone: nextPhone,
          role: nextRole,
          active: nextActive,
          mustChangePassword: nextMustChangePassword,
          permissions: nextPermissions,
          isSuperAdmin: targetIsSuperAdmin,
          accountStatus: nextAccountStatus,
          emailVerified: authRecord.emailVerified,
          disabled: !nextActive,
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
      const mapped = handleAdminSdkError(err, 'admin.accounts.update');
      res.status(mapped.status).json({ code: mapped.code, message: mapped.message });
    }
  });

  app.post('/api/admin/accounts/:uid/reset-password', async (req, res) => {
    try {
      const caller = await requireActiveStaffCaller(req);
      const { auth, db } = getFirebaseAdminContext();
      const targetUid = typeof req.params.uid === 'string' ? req.params.uid.trim() : '';
      if (!isValidSafeId(targetUid)) {
        res.status(400).json({ code: 'INVALID_UID', message: 'معرّف المستخدم غير صالح.' });
        return;
      }

      const body = (req.body || {}) as {
        newPassword?: unknown;
        confirmPassword?: unknown;
        requireChangeOnLogin?: unknown;
      };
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
        res.status(400).json({ code: 'PASSWORD_MISMATCH', message: 'كلمتا المرور غير متطابقتين.' });
        return;
      }

      const [userSnap, targetAuth] = await Promise.all([
        db.collection('users').doc(targetUid).get(),
        auth.getUser(targetUid),
      ]);
      const prof = userSnap.data() || {};
      const claims = targetAuth.customClaims || {};
      const targetRole = normalizeCanonicalRole(prof.role ?? claims.role) || 'student';

      if (targetRole === 'super_admin' && !caller.isSuperAdmin) {
        res.status(403).json({
          code: 'SUPER_ADMIN_PROTECTED',
          message: 'لا يمكن لمدير عادي تغيير كلمة مرور المدير العام للنظام.',
        });
        return;
      }
      if (targetRole === 'admin' && targetUid !== caller.uid && !caller.isSuperAdmin) {
        res.status(403).json({
          code: 'SUPER_ADMIN_ONLY',
          message: 'تغيير كلمة مرور مدير آخر مقتصر على المدير العام فقط.',
        });
        return;
      }
      if (
        targetRole === 'teacher' &&
        !hasAnyPermission(caller, ['manage_teachers', 'manage_accounts'])
      ) {
        res.status(403).json({ code: 'PERMISSION_DENIED', message: 'لا تملك صلاحية إدارة المعلمين.' });
        return;
      }
      if (
        targetRole === 'student' &&
        !hasAnyPermission(caller, ['manage_students', 'manage_accounts'])
      ) {
        res.status(403).json({ code: 'PERMISSION_DENIED', message: 'لا تملك صلاحية إدارة الطلاب.' });
        return;
      }

      const mustChangeNext = body.requireChangeOnLogin === true && targetUid !== caller.uid;

      await auth.updateUser(targetUid, { password: newPassword });
      await auth.revokeRefreshTokens(targetUid);
      if (mustChangeNext) {
        await auth.setCustomUserClaims(targetUid, {
          ...claims,
          mustChangePassword: true,
        });
        if (userSnap.exists) {
          await db.collection('users').doc(targetUid).update({
            mustChangePassword: true,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
      }

      await db.collection('auditLogs').doc(`acc_pw_${Date.now()}_${targetUid.slice(0, 8)}`).set({
        actorUid: caller.uid,
        actorEmail: caller.email || 'admin@academy',
        actionType: 'admin_reset_password',
        targetCollection: 'users',
        targetId: targetUid,
        summary: `إعادة تعيين كلمة مرور الحساب: ${String(prof.name || targetAuth.displayName || targetAuth.email || targetUid)}`,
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
      const mapped = handleAdminSdkError(err, 'admin.accounts.reset_password');
      res.status(mapped.status).json({ code: mapped.code, message: mapped.message });
    }
  });

  app.delete('/api/admin/accounts/:uid', async (req, res) => {
    try {
      const caller = await requireActiveStaffCaller(req);
      const { auth, db } = getFirebaseAdminContext();
      const targetUid = typeof req.params.uid === 'string' ? req.params.uid.trim() : '';
      if (!isValidSafeId(targetUid)) {
        res.status(400).json({ code: 'INVALID_UID', message: 'معرّف المستخدم غير صالح.' });
        return;
      }
      if (targetUid === caller.uid) {
        res.status(400).json({ code: 'SELF_DELETE_BLOCKED', message: 'لا يمكنك حذف الحساب الذي تستخدمه حالياً.' });
        return;
      }

      const userRef = db.collection('users').doc(targetUid);
      const privateRef = userRef.collection('private').doc('info');
      const teacherRef = db.collection('teacherApplications').doc(targetUid);

      const [userSnap, privSnap, authRecord] = await Promise.all([
        userRef.get(),
        privateRef.get(),
        auth.getUser(targetUid).catch(() => null),
      ]);

      const profileData = userSnap.data() || {};
      const privData = privSnap.data() || {};
      const claims = authRecord?.customClaims || {};
      const targetRole = normalizeCanonicalRole(profileData.role ?? claims.role) || 'student';

      if (targetRole === 'super_admin') {
        res.status(403).json({
          code: 'SUPER_ADMIN_PROTECTED',
          message: 'حساب المدير العام الأول محمي ولا يمكن حذفه.',
        });
        return;
      }
      if (targetRole === 'admin' && !caller.isSuperAdmin) {
        res.status(403).json({
          code: 'SUPER_ADMIN_ONLY',
          message: 'حذف حساب مدير مقتصر على المدير العام للنظام فقط.',
        });
        return;
      }
      if (
        targetRole === 'teacher' &&
        !hasAnyPermission(caller, ['manage_teachers', 'manage_accounts'])
      ) {
        res.status(403).json({ code: 'PERMISSION_DENIED', message: 'لا تملك صلاحية حذف المعلمين.' });
        return;
      }
      if (
        targetRole === 'student' &&
        !hasAnyPermission(caller, ['manage_students', 'manage_accounts'])
      ) {
        res.status(403).json({ code: 'PERMISSION_DENIED', message: 'لا تملك صلاحية حذف الطلاب.' });
        return;
      }

      const usernameToRemove = normalizeUsername(profileData.username || privData.username || '');
      const emailToRemove = String(
        profileData.email || privData.email || authRecord?.email || ''
      )
        .trim()
        .toLowerCase();

      const [studentCourseAccessSnap, studentEnrollmentsSnap, teacherEnrollmentsSnap] = await Promise.all([
        db.collection('courseAccess').where('studentId', '==', targetUid).limit(100).get(),
        db.collection('enrollments').where('studentId', '==', targetUid).limit(100).get(),
        db.collection('enrollments').where('assignedTeacherId', '==', targetUid).limit(100).get(),
      ]);

      if (authRecord) {
        await auth.deleteUser(targetUid);
      }

      const batch = db.batch();
      batch.delete(privateRef);
      batch.delete(userRef);
      batch.delete(teacherRef);
      if (usernameToRemove) {
        batch.delete(db.collection('usernames').doc(sha256IndexKey(usernameToRemove)));
      }
      if (emailToRemove) {
        batch.delete(db.collection('userEmails').doc(sha256IndexKey(emailToRemove)));
      }

      studentCourseAccessSnap.docs.forEach((docSnap) => batch.delete(docSnap.ref));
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

      batch.set(db.collection('auditLogs').doc(`acc_del_${Date.now()}_${targetUid.slice(0, 8)}`), {
        actorUid: caller.uid,
        actorEmail: caller.email || 'admin@academy',
        actionType: 'admin_delete_account',
        targetCollection: 'users',
        targetId: targetUid,
        summary: `حذف الحساب نهائياً وتنظيف صلاحياته: ${String(
          profileData.name || profileData.displayName || authRecord?.displayName || emailToRemove || targetUid
        )}`,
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
      const mapped = handleAdminSdkError(err, 'admin.accounts.delete');
      res.status(mapped.status).json({ code: mapped.code, message: mapped.message });
    }
  });

  // ------------------------------------------------------------------
  // Single-Use Expiring Invitation System (Teacher & Admin)
  // ------------------------------------------------------------------
  app.get('/api/admin/invitations', async (req, res) => {
    try {
      const caller = await requireActiveStaffCaller(req);
      if (!hasAnyPermission(caller, ['manage_accounts', 'manage_teachers'])) {
        res.status(403).json({ code: 'PERMISSION_DENIED', message: 'لا تملك صلاحية استعراض الدعوات.' });
        return;
      }
      const { db } = getFirebaseAdminContext();
      const snap = await db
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
          const invRole: 'teacher' | 'admin' = data.role === 'admin' ? 'admin' : 'teacher';
          return {
            id: d.id,
            email: String(data.email || ''),
            fullName: String(data.fullName || ''),
            role: invRole,
            permissions: invRole === 'admin' ? sanitizeAdminPermissions(data.permissions) : [],
            status,
            expiresAt: expiresAtIso,
            createdAt: serializeTimestamp(data.createdAt),
            createdByUid: String(data.createdByUid || ''),
            createdByEmail: String(data.createdByEmail || ''),
            acceptedAt: serializeTimestampIso(data.acceptedAt),
          };
        })
        .filter((inv) => !(inv.role === 'admin' && !caller.isSuperAdmin));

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
      const mapped = handleAdminSdkError(err, 'admin.invitations.list');
      res.status(mapped.status).json({ code: mapped.code, message: mapped.message });
    }
  });

  app.post('/api/admin/invitations', async (req, res) => {
    try {
      const caller = await requireActiveStaffCaller(req);
      const { db } = getFirebaseAdminContext();
      const body = (req.body || {}) as Record<string, unknown>;

      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const fullName = clampText(body.fullName ?? body.name, 2, 100);
      const rawRole = typeof body.role === 'string' ? body.role.trim() : '';

      if (rawRole === 'super_admin') {
        res.status(403).json({
          code: 'SUPER_ADMIN_IMMUTABLE',
          message: 'لا يمكن إرسال دعوة بصلاحية المدير العام (Super Admin).',
        });
        return;
      }
      if (rawRole !== 'teacher' && rawRole !== 'admin') {
        res.status(400).json({
          code: 'INVALID_ROLE',
          message: 'الدعوات المصرح بها تقتصر على دور معلم (teacher) أو مدير (admin) فقط.',
        });
        return;
      }
      const role: 'teacher' | 'admin' = rawRole;

      if (role === 'admin' && !caller.isSuperAdmin) {
        res.status(403).json({
          code: 'SUPER_ADMIN_ONLY',
          message: 'إنشاء دعوة مدير جديد وتحديد صلاحياته مقتصر على المدير العام فقط.',
        });
        return;
      }
      if (role === 'teacher' && !hasAnyPermission(caller, ['manage_teachers', 'manage_accounts'])) {
        res.status(403).json({ code: 'PERMISSION_DENIED', message: 'لا تملك صلاحية دعوة معلمين.' });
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
        res.status(400).json({ code: 'INVALID_NAME', message: 'يرجى إدخال اسم المدعو الكامل.' });
        return;
      }

      const grantedPermissions = role === 'admin' ? sanitizeAdminPermissions(body.permissions) : [];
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
      const specialties =
        rawSpecs.length > 0 ? Array.from(new Set(rawSpecs)).slice(0, 3) : ['noor-albayan'];
      const phone = clampText(body.phone, 6, 30, '0100000000');
      const qualifications = clampText(body.qualifications, 2, 300, 'معلم قرآن كريم وتجويد معتمد');

      const existingPendingSnap = await db
        .collection('accountInvitations')
        .where('email', '==', email)
        .where('status', '==', 'pending')
        .limit(20)
        .get();

      const batch = db.batch();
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
        permissions: grantedPermissions,
        tokenHash,
        status: 'pending',
        expiresAt: expiresAtDate,
        createdByUid: caller.uid,
        createdByEmail: caller.email || 'admin@academy',
        createdAt: FieldValue.serverTimestamp(),
      };
      if (role === 'teacher') {
        inviteDoc.teacherDefaults = { phone, qualifications, specialties };
      }
      batch.set(db.collection('accountInvitations').doc(inviteId), inviteDoc);

      batch.set(db.collection('auditLogs').doc(`inv_crt_${Date.now()}_${inviteId.slice(-6)}`), {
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
          permissions: grantedPermissions,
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
      const mapped = handleAdminSdkError(err, 'admin.invitations.create');
      res.status(mapped.status).json({ code: mapped.code, message: mapped.message });
    }
  });

  app.delete('/api/admin/invitations/:inviteId', async (req, res) => {
    try {
      const caller = await requireActiveStaffCaller(req);
      const { db } = getFirebaseAdminContext();
      const inviteId = typeof req.params.inviteId === 'string' ? req.params.inviteId.trim() : '';
      if (!isValidSafeId(inviteId)) {
        res.status(400).json({ code: 'INVALID_INVITE_ID', message: 'معرّف الدعوة غير صالح.' });
        return;
      }

      const invRef = db.collection('accountInvitations').doc(inviteId);
      const invSnap = await invRef.get();
      if (!invSnap.exists) {
        res.status(404).json({ code: 'INVITE_NOT_FOUND', message: 'الدعوة غير موجودة.' });
        return;
      }
      const data = invSnap.data() || {};
      const invRole = data.role === 'admin' ? 'admin' : 'teacher';
      if (invRole === 'admin' && !caller.isSuperAdmin) {
        res.status(403).json({
          code: 'SUPER_ADMIN_ONLY',
          message: 'إلغاء دعوة مدير مقتصر على المدير العام فقط.',
        });
        return;
      }
      if (invRole === 'teacher' && !hasAnyPermission(caller, ['manage_teachers', 'manage_accounts'])) {
        res.status(403).json({ code: 'PERMISSION_DENIED', message: 'لا تملك صلاحية إلغاء دعوات المعلمين.' });
        return;
      }

      const batch = db.batch();
      batch.update(invRef, {
        status: 'revoked',
        revokedByUid: caller.uid,
        revokedAt: FieldValue.serverTimestamp(),
      });
      batch.set(db.collection('auditLogs').doc(`inv_rev_${Date.now()}_${inviteId.slice(-6)}`), {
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
      const mapped = handleAdminSdkError(err, 'admin.invitations.revoke');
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
      const { db } = getFirebaseAdminContext();
      const tokenHash = hashInviteToken(rawToken);
      const snap = await db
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

      const invRole: 'teacher' | 'admin' = data.role === 'admin' ? 'admin' : 'teacher';
      res.json({
        valid: true,
        email: String(data.email || ''),
        fullName: String(data.fullName || ''),
        role: invRole,
        expiresAt: expiresIso,
      });
    } catch (err) {
      const mapped = handleAdminSdkError(err, 'invitations.verify');
      res.status(mapped.status).json({ valid: false, code: mapped.code, message: mapped.message });
    }
  });

  app.post('/api/invitations/accept', async (req, res) => {
    try {
      assertSameOrigin(req);
      const caller = await verifyCaller(req);
      const { auth, db } = getFirebaseAdminContext();
      const body = (req.body || {}) as { token?: unknown; fullName?: unknown; phone?: unknown };
      const rawToken = typeof body.token === 'string' ? body.token.trim() : '';

      if (!rawToken || rawToken.length < 16 || rawToken.length > 256) {
        res.status(400).json({ code: 'INVALID_TOKEN', message: 'رمز الدعوة غير صالح.' });
        return;
      }

      const tokenHash = hashInviteToken(rawToken);
      const inviteQuery = await db
        .collection('accountInvitations')
        .where('tokenHash', '==', tokenHash)
        .limit(1)
        .get();

      if (inviteQuery.empty) {
        res.status(404).json({ code: 'INVITE_NOT_FOUND', message: 'الدعوة غير موجودة أو غير صالحة.' });
        return;
      }

      const inviteRef = inviteQuery.docs[0]!.ref;
      const txResult = await db.runTransaction(async (tx) => {
        const [invSnap, userSnap] = await Promise.all([
          tx.get(inviteRef),
          tx.get(db.collection('users').doc(caller.uid)),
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
        if (existingUser.role === 'super_admin' || caller.claimRole === 'super_admin') {
          throw Object.assign(
            new Error('الحساب الحالي هو مدير عام للنظام ولا يمكن استبدال صلاحياته عبر رابط دعوة.'),
            { statusCode: 409, code: 'SUPER_ADMIN_PROTECTED' }
          );
        }

        const assignedRole: 'teacher' | 'admin' = inv.role === 'admin' ? 'admin' : 'teacher';
        const grantedPermissions =
          assignedRole === 'admin' ? sanitizeAdminPermissions(inv.permissions) : [];

        const finalName = clampText(
          body.fullName ?? inv.fullName ?? existingUser.name ?? existingUser.displayName,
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

        const userRef = db.collection('users').doc(caller.uid);
        const privateRef = userRef.collection('private').doc('info');
        const emailRef = db.collection('userEmails').doc(sha256IndexKey(caller.email));

        tx.set(
          userRef,
          {
            uid: caller.uid,
            name: finalName,
            email: caller.email,
            role: assignedRole,
            active: true,
            mustChangePassword: false,
            permissions: grantedPermissions,
            accountStatus: 'approved',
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

        tx.set(
          emailRef,
          {
            uid: caller.uid,
            email: caller.email,
            role: assignedRole,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );

        if (assignedRole === 'teacher') {
          const tRef = db.collection('teacherApplications').doc(caller.uid);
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

        tx.set(db.collection('auditLogs').doc(`inv_acc_${Date.now()}_${caller.uid.slice(0, 8)}`), {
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
          grantedPermissions,
          finalName,
        };
      });

      const claims =
        txResult.assignedRole === 'admin'
          ? {
              role: 'admin',
              mustChangePassword: false,
              permissions: txResult.grantedPermissions,
            }
          : {
              role: 'teacher',
              mustChangePassword: false,
              permissions: [],
            };
      await auth.setCustomUserClaims(caller.uid, claims);

      res.json({
        ok: true,
        role: txResult.assignedRole,
        permissions: txResult.grantedPermissions,
        name: txResult.finalName,
        accountStatus: 'approved',
        active: true,
        mustChangePassword: false,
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
      const mapped = handleAdminSdkError(err, 'invitations.accept');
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
    console.log(
      `Iqra Wa Rattil server listening on http://0.0.0.0:${port} (project=${FIREBASE_PROJECT_ID}, db=${FIRESTORE_DATABASE_ID})`
    );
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
