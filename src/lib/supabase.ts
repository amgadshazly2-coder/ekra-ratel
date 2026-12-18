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

export function isSupabaseConfiguredSync(): boolean {
  if (configChecked) return isConfiguredFlag;
  const envUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
  const envKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
  return Boolean(envUrl && envKey);
}

export async function getSupabaseClient(): Promise<SupabaseClient | null> {
  if (cachedClient) return cachedClient;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    let url = (import.meta.env.VITE_SUPABASE_URL || '').trim();
    let anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

    // Fallback: fetch public non-secret Supabase URL/anonKey from our server
    if (!url || !anonKey) {
      try {
        const res = await fetch('/api/supabase/config');
        if (res.ok) {
          const data = (await res.json()) as {
            configured?: boolean;
            url?: string;
            anonKey?: string;
          };
          if (data.configured && data.url && data.anonKey) {
            url = data.url;
            anonKey = data.anonKey;
          }
        }
      } catch {
        // leave unconfigured gracefully
      }
    }

    configChecked = true;
    if (!url || !anonKey) {
      isConfiguredFlag = false;
      return null;
    }

    isConfiguredFlag = true;
    cachedClient = createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
    return cachedClient;
  })();

  const result = await initPromise;
  if (!result) {
    // Allow retry if server env becomes available later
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
