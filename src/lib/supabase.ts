import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { AccountStatus, PageRoute, ProfileRecord, UserRole } from '../types/academy';

export interface ProfileLoadResult {
  ok: boolean;
  profile?: ProfileRecord;
  code?: 'NOT_CONFIGURED' | 'NOT_FOUND' | 'INVALID_ROLE' | 'QUERY_ERROR';
  message?: string;
}

export function normalizeUserRole(raw: unknown): UserRole | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toLowerCase();
  if (cleaned === 'teacher') return 'teacher';
  if (cleaned === 'student') return 'student';
  return null;
}

export function normalizeAccountStatus(raw: unknown): AccountStatus {
  if (typeof raw !== 'string') return 'pending';
  const cleaned = raw.trim().toLowerCase();
  if (cleaned === 'approved') return 'approved';
  if (cleaned === 'rejected') return 'rejected';
  if (cleaned === 'suspended') return 'suspended';
  if (cleaned === 'pending') return 'pending';
  return 'pending';
}

export function normalizeProfileRecord(row: unknown): ProfileRecord | null {
  if (!row || typeof row !== 'object') return null;
  const r = row as Record<string, unknown>;
  const id = typeof r.id === 'string' ? r.id.trim() : '';
  const role = normalizeUserRole(r.role);
  if (!id || !role) return null;
  return {
    ...(r as unknown as ProfileRecord),
    id,
    role,
    account_status: normalizeAccountStatus(r.account_status),
    availability: Array.isArray(r.availability) ? (r.availability as string[]) : [],
  };
}

export function getDashboardRouteForRole(role: UserRole): PageRoute {
  return role === 'teacher' ? 'teacher-dashboard' : 'student-dashboard';
}

export type RouteGuardDecision =
  | { state: 'loading' }
  | { state: 'profile_error'; message: string }
  | { state: 'unauthenticated' }
  | { state: 'pending'; role: UserRole }
  | { state: 'rejected'; role: UserRole }
  | { state: 'suspended'; role: UserRole }
  | { state: 'wrong_role'; actualRole: UserRole; requiredRole: UserRole; correctDashboard: PageRoute }
  | { state: 'allowed'; role: UserRole };

export function resolveRouteGuardDecision(params: {
  authLoading: boolean;
  sessionActive: boolean;
  profileError: string | null;
  profile: ProfileRecord | null;
  requiredRole: UserRole;
}): RouteGuardDecision {
  if (params.authLoading) {
    return { state: 'loading' };
  }
  if (params.sessionActive && params.profileError) {
    return { state: 'profile_error', message: params.profileError };
  }
  if (!params.profile) {
    return { state: 'unauthenticated' };
  }

  const normalizedRole = normalizeUserRole(params.profile.role);
  if (!normalizedRole) {
    return {
      state: 'profile_error',
      message: 'نوع الحساب المسجل في قاعدة البيانات غير معروف. يرجى التواصل مع إدارة الأكاديمية.',
    };
  }

  const normalizedStatus = normalizeAccountStatus(params.profile.account_status);
  if (normalizedStatus === 'pending') {
    return { state: 'pending', role: normalizedRole };
  }
  if (normalizedStatus === 'rejected') {
    return { state: 'rejected', role: normalizedRole };
  }
  if (normalizedStatus === 'suspended') {
    return { state: 'suspended', role: normalizedRole };
  }

  if (normalizedRole !== params.requiredRole) {
    return {
      state: 'wrong_role',
      actualRole: normalizedRole,
      requiredRole: params.requiredRole,
      correctDashboard: getDashboardRouteForRole(normalizedRole),
    };
  }

  return { state: 'allowed', role: normalizedRole };
}

let cachedClient: SupabaseClient | null = null;
let initPromise: Promise<SupabaseClient | null> | null = null;
let configChecked = false;
let isConfiguredFlag = false;
let lastMissingVars: string[] = [];
let lastConfigError: string | null = null;

function isValidClientSupabaseUrl(raw: string): boolean {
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

function readBuildTimePublicSupabaseConfig(): { url: string; publicKey: string } {
  const url = (import.meta.env.VITE_SUPABASE_URL || '').trim();
  const publicKey = (
    import.meta.env.VITE_SUPABASE_ANON_KEY ||
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();
  return { url, publicKey };
}

export function isSupabaseConfiguredSync(): boolean {
  if (configChecked) return isConfiguredFlag;
  const { url, publicKey } = readBuildTimePublicSupabaseConfig();
  return Boolean(isValidClientSupabaseUrl(url) && publicKey && !publicKey.startsWith('sb_secret_'));
}

export function getSupabaseConfigStatus(): {
  configured: boolean;
  missing: string[];
  error: string | null;
} {
  return {
    configured: isConfiguredFlag,
    missing: [...lastMissingVars],
    error: lastConfigError,
  };
}

export function getSupabaseConfigErrorMessage(): string {
  if (lastConfigError) return lastConfigError;
  if (lastMissingVars.length > 0) {
    return `إعدادات Supabase غير مكتملة. المتغيرات الناقصة أو غير الصالحة: ${lastMissingVars.join('، ')}.`;
  }
  return 'إعدادات Supabase غير مكتملة بعد. يرجى إضافة متغيرات البيئة (VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY أو VITE_SUPABASE_PUBLISHABLE_KEY) ثم إعادة تشغيل أو نشر التطبيق.';
}

export async function getSupabaseClient(): Promise<SupabaseClient | null> {
  if (cachedClient) return cachedClient;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    let { url, publicKey } = readBuildTimePublicSupabaseConfig();
    let missingVars: string[] = [];
    let fetchErrorMessage: string | null = null;

    if (publicKey.startsWith('sb_secret_')) {
      publicKey = '';
      fetchErrorMessage =
        'تم وضع مفتاح سري (sb_secret_) داخل متغير عام للواجهة الأمامية. يرجى استخدام Anon Key أو Publishable Key فقط.';
    }

    // Fallback: fetch public non-secret Supabase URL/key from our server endpoint
    if (!isValidClientSupabaseUrl(url) || !publicKey) {
      try {
        const res = await fetch('/api/supabase/config', { cache: 'no-store' });
        if (res.ok) {
          const data = (await res.json()) as {
            configured?: boolean;
            url?: string;
            anonKey?: string;
            missing?: string[];
          };
          if (
            data.configured &&
            data.url &&
            data.anonKey &&
            isValidClientSupabaseUrl(data.url.trim()) &&
            !data.anonKey.trim().startsWith('sb_secret_')
          ) {
            url = data.url.trim();
            publicKey = data.anonKey.trim();
            fetchErrorMessage = null;
            missingVars = [];
          } else if (Array.isArray(data.missing) && data.missing.length > 0) {
            missingVars = data.missing;
          }
        } else {
          fetchErrorMessage = `تعذر جلب إعدادات Supabase من الخادم (/api/supabase/config - HTTP ${res.status}). تأكد من إضافة متغيرات البيئة في منصة النشر.`;
        }
      } catch {
        fetchErrorMessage =
          'تعذر الاتصال بنقطة إعدادات Supabase (/api/supabase/config). تحقق من تشغيل الخادم وإضافة متغيرات البيئة.';
      }
    }

    if (missingVars.length === 0) {
      if (!isValidClientSupabaseUrl(url)) {
        missingVars.push('VITE_SUPABASE_URL');
      }
      if (!publicKey) {
        missingVars.push('VITE_SUPABASE_ANON_KEY (أو VITE_SUPABASE_PUBLISHABLE_KEY)');
      }
    }

    configChecked = true;
    if (!isValidClientSupabaseUrl(url) || !publicKey) {
      isConfiguredFlag = false;
      lastMissingVars = missingVars;
      lastConfigError = fetchErrorMessage;
      return null;
    }

    try {
      cachedClient = createClient(url, publicKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      });
      isConfiguredFlag = true;
      lastMissingVars = [];
      lastConfigError = null;
      return cachedClient;
    } catch {
      isConfiguredFlag = false;
      lastMissingVars = missingVars;
      lastConfigError = 'تعذر تهيئة اتصال Supabase. تحقق من صحة رابط المشروع والمفتاح العام.';
      return null;
    }
  })();

  const result = await initPromise;
  if (!result) {
    // Allow retry once environment variables or network recover
    initPromise = null;
  }
  return result;
}

export function formatSupabaseErrorArabic(error: unknown): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message: unknown }).message)
      : String(error || '');
  const lower = raw.toLowerCase();

  if (lower.includes('invalid login credentials')) {
    return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
  }
  if (lower.includes('email not confirmed')) {
    return 'يرجى تأكيد بريدك الإلكتروني أولاً قبل تسجيل الدخول.';
  }
  if (lower.includes('already registered') || lower.includes('already exists')) {
    return 'هذا البريد الإلكتروني مسجل مسبقاً في المنصة.';
  }
  if (lower.includes('password') && (lower.includes('weak') || lower.includes('least'))) {
    return 'كلمة المرور ضعيفة. يرجى اختيار كلمة مرور من 8 أحرف على الأقل.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'تم إرسال محاولات كثيرة متتالية. يرجى الانتظار قليلاً ثم المحاولة مجدداً.';
  }
  if (lower.includes('network') || lower.includes('failed to fetch')) {
    return 'تعذر الاتصال بالخادم. يرجى التحقق من اتصال الإنترنت والمحاولة مجدداً.';
  }
  return raw || 'حدث خطأ غير متوقع. يرجى المحاولة لاحقاً.';
}
