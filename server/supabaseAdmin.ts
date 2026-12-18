import crypto from 'crypto';
import type { Request, Response } from 'express';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type ServerUserRole = 'teacher' | 'student';
export type ServerAccountStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export interface ServerProfileRow {
  id: string;
  email: string;
  full_name: string;
  phone: string;
  age_group: string;
  learning_level: string;
  role: ServerUserRole;
  account_status: ServerAccountStatus;
  specialization: string;
  bio: string;
  availability: string[];
  approved_by: string | null;
  approved_at: string | null;
  rejection_reason: string;
  created_at: string;
  updated_at: string;
}

export interface AuthenticatedCaller {
  userId: string;
  email: string;
  profile: ServerProfileRow;
  token: string;
}

let cachedAdminClient: SupabaseClient | null = null;
let cachedConfigKey = '';

export function isValidSupabaseUrl(raw: string): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:') return Boolean(parsed.hostname);
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function isSecretSupabaseKey(raw: string): boolean {
  return raw.startsWith('sb_secret_');
}

export interface PublicSupabaseConfig {
  configured: boolean;
  url: string;
  anonKey: string;
  keyType: 'publishable' | 'anon_jwt' | 'other' | 'missing' | 'invalid_secret_key';
  missing: string[];
}

export function getPublicSupabaseConfig(): PublicSupabaseConfig {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const publicKey = (
    process.env.SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();

  const missing: string[] = [];
  if (!isValidSupabaseUrl(url)) {
    missing.push('SUPABASE_URL / VITE_SUPABASE_URL');
  }

  let keyType: PublicSupabaseConfig['keyType'] = 'missing';
  if (!publicKey) {
    missing.push('SUPABASE_ANON_KEY (أو SUPABASE_PUBLISHABLE_KEY)');
  } else if (isSecretSupabaseKey(publicKey)) {
    keyType = 'invalid_secret_key';
    missing.push('SUPABASE_ANON_KEY (المفتاح الحالي سري sb_secret_ ولا يجوز إرساله للمتصفح)');
  } else if (publicKey.startsWith('sb_publishable_')) {
    keyType = 'publishable';
  } else if (publicKey.startsWith('eyJ')) {
    keyType = 'anon_jwt';
  } else {
    keyType = 'other';
  }

  const configured = missing.length === 0;
  return {
    configured,
    url: configured ? url : '',
    anonKey: configured ? publicKey : '',
    keyType,
    missing,
  };
}

export function getSupabaseServerDiagnostics(): {
  publicConfigured: boolean;
  adminConfigured: boolean;
  missingPublic: string[];
  missingAdmin: string[];
  keyType: PublicSupabaseConfig['keyType'];
} {
  const pub = getPublicSupabaseConfig();
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const missingAdmin: string[] = [];
  if (!isValidSupabaseUrl(url)) {
    missingAdmin.push('SUPABASE_URL');
  }
  if (!serviceKey) {
    missingAdmin.push('SUPABASE_SERVICE_ROLE_KEY');
  }
  return {
    publicConfigured: pub.configured,
    adminConfigured: missingAdmin.length === 0,
    missingPublic: pub.missing,
    missingAdmin,
    keyType: pub.keyType,
  };
}

export function isSupabaseAdminConfigured(): boolean {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return Boolean(isValidSupabaseUrl(url) && serviceKey);
}

export function getSupabaseAdmin(): SupabaseClient | null {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!isValidSupabaseUrl(url) || !serviceKey) {
    return null;
  }

  const key = `${url}::${serviceKey.slice(0, 8)}`;
  if (cachedAdminClient && cachedConfigKey === key) {
    return cachedAdminClient;
  }

  cachedAdminClient = createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  cachedConfigKey = key;
  return cachedAdminClient;
}

export function sha256Hex(raw: string): string {
  return crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
}

export function generateInviteToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function isValidUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value
  );
}

export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}

export function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export function extractBearerToken(req: Request): string {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}

export type VerifyAuthResult =
  | { ok: true; caller: AuthenticatedCaller; admin: SupabaseClient }
  | { ok: false; status: number; code: string; message: string };

export function sendAuthError(res: Response, auth: VerifyAuthResult): void {
  const err = auth as { status?: number; code?: string; message?: string };
  res.status(err.status || 401).json({
    code: err.code || 'UNAUTHORIZED',
    message: err.message || 'غير مصرح بالوصول.',
  });
}

export function normalizeRole(raw: unknown): ServerUserRole | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toLowerCase();
  if (cleaned === 'teacher') return 'teacher';
  if (cleaned === 'student') return 'student';
  return null;
}

export function normalizeAccountStatus(raw: unknown): ServerAccountStatus {
  if (typeof raw !== 'string') return 'pending';
  const cleaned = raw.trim().toLowerCase();
  if (cleaned === 'approved') return 'approved';
  if (cleaned === 'rejected') return 'rejected';
  if (cleaned === 'suspended') return 'suspended';
  if (cleaned === 'pending') return 'pending';
  return 'pending';
}

export function normalizeProfileRow(row: unknown): ServerProfileRow | null {
  if (!row || typeof row !== 'object') return null;
  const r = row as Record<string, unknown>;
  const id = typeof r.id === 'string' ? r.id.trim() : '';
  const role = normalizeRole(r.role);
  if (!id || !role) return null;
  return {
    ...(r as unknown as ServerProfileRow),
    id,
    role,
    account_status: normalizeAccountStatus(r.account_status),
    availability: Array.isArray(r.availability) ? (r.availability as string[]) : [],
  };
}

export async function verifySupabaseBearer(req: Request): Promise<VerifyAuthResult> {
  const admin = getSupabaseAdmin();
  if (!admin) {
    return {
      ok: false,
      status: 503,
      code: 'SUPABASE_NOT_CONFIGURED',
      message: 'إعدادات Supabase غير مكتملة على الخادم بعد.',
    };
  }

  const token = extractBearerToken(req);
  if (!token) {
    return {
      ok: false,
      status: 401,
      code: 'AUTH_REQUIRED',
      message: 'يرجى تسجيل الدخول للمتابعة.',
    };
  }

  const { data: userData, error: userError } = await admin.auth.getUser(token);
  if (userError || !userData?.user) {
    return {
      ok: false,
      status: 401,
      code: 'INVALID_SESSION',
      message: 'جلسة الدخول منتهية أو غير صالحة. يرجى تسجيل الدخول مجدداً.',
    };
  }

  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .select('*')
    .eq('id', userData.user.id)
    .maybeSingle();

  if (profileError || !profile) {
    return {
      ok: false,
      status: 403,
      code: 'PROFILE_NOT_FOUND',
      message: 'لم يتم العثور على ملف المستخدم في قاعدة البيانات.',
    };
  }

  const normalizedProfile = normalizeProfileRow(profile);
  if (!normalizedProfile) {
    return {
      ok: false,
      status: 403,
      code: 'INVALID_ROLE',
      message: 'نوع الحساب المسجل في قاعدة البيانات غير صالح أو غير معتمد.',
    };
  }

  return {
    ok: true,
    admin,
    caller: {
      userId: userData.user.id,
      email: (userData.user.email || '').toLowerCase(),
      profile: normalizedProfile,
      token,
    },
  };
}

export async function requireApprovedTeacher(req: Request): Promise<VerifyAuthResult> {
  const auth = await verifySupabaseBearer(req);
  if (!auth.ok) return auth;

  if (auth.caller.profile.role !== 'teacher' || auth.caller.profile.account_status !== 'approved') {
    return {
      ok: false,
      status: 403,
      code: 'TEACHER_ROLE_REQUIRED',
      message: 'هذا الإجراء متاح للمدرسين المعتمدين فقط.',
    };
  }

  return auth;
}

export async function requireApprovedUser(req: Request): Promise<VerifyAuthResult> {
  const auth = await verifySupabaseBearer(req);
  if (!auth.ok) return auth;

  if (auth.caller.profile.account_status !== 'approved') {
    return {
      ok: false,
      status: 403,
      code: 'ACCOUNT_NOT_APPROVED',
      message: 'حسابك قيد المراجعة أو غير مفعل حالياً.',
    };
  }

  return auth;
}

export function getAppBaseUrl(req: Request): string {
  const envUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (envUrl && /^https?:\/\//i.test(envUrl)) {
    return envUrl;
  }
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
  const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || 'localhost:3000';
  return `${proto.split(',')[0].trim()}://${host.split(',')[0].trim()}`;
}

export function formatAuthErrorArabic(message: string): string {
  const lower = (message || '').toLowerCase();
  if (lower.includes('already registered') || lower.includes('already exists') || lower.includes('duplicate')) {
    return 'هذا البريد الإلكتروني مسجل مسبقاً في المنصة.';
  }
  if (lower.includes('password') && lower.includes('short')) {
    return 'كلمة المرور قصيرة جداً. يجب أن تكون 8 أحرف على الأقل.';
  }
  if (lower.includes('invalid email')) {
    return 'صيغة البريد الإلكتروني غير صحيحة.';
  }
  return 'تعذر إتمام الطلب في الوقت الحالي. يرجى المحاولة لاحقاً.';
}
