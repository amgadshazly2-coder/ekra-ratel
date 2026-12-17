import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function formatFirebaseAuthError(error: unknown): { code: string; message: string } {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const rawMessage = error instanceof Error ? error.message : String(error || '');
  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';

  if (code === 'auth/unauthorized-domain' || rawMessage.includes('auth/unauthorized-domain')) {
    return {
      code: 'auth/unauthorized-domain',
      message: `النطاق الحالي (${hostname || 'غير معروف'}) غير مضاف في النطاقات المصرح بها (Authorized Domains) داخل Firebase Authentication. يرجى إضافته من Firebase Console ← Authentication ← Settings ← Authorized domains.`,
    };
  }
  if (code === 'auth/popup-blocked' || rawMessage.includes('auth/popup-blocked')) {
    return {
      code: 'auth/popup-blocked',
      message: 'حظر المتصفح نافذة تسجيل الدخول المنبثقة. يرجى السماح بالنوافذ المنبثقة لهذا الموقع ثم المحاولة مجدداً.',
    };
  }
  if (code === 'auth/popup-closed-by-user' || rawMessage.includes('auth/popup-closed-by-user')) {
    return {
      code: 'auth/popup-closed-by-user',
      message: 'تم إغلاق نافذة تسجيل الدخول قبل إتمام المصادقة.',
    };
  }
  if (code === 'auth/cancelled-popup-request' || rawMessage.includes('auth/cancelled-popup-request')) {
    return {
      code: 'auth/cancelled-popup-request',
      message: 'تم إلغاء طلب تسجيل الدخول السابق بسبب فتح نافذة جديدة.',
    };
  }
  if (code === 'auth/operation-not-allowed' || rawMessage.includes('operation-not-allowed')) {
    return {
      code: 'auth/operation-not-allowed',
      message:
        'طريقة تسجيل الدخول هذه غير مفعّلة في Firebase Console (Authentication → Sign-in method).',
    };
  }
  if (code === 'auth/email-already-in-use' || rawMessage.includes('email-already-in-use')) {
    return {
      code: 'auth/email-already-in-use',
      message: 'هذا البريد الإلكتروني مسجل بالفعل. يرجى تسجيل الدخول أو استخدام استعادة كلمة المرور.',
    };
  }
  if (code === 'auth/weak-password' || rawMessage.includes('weak-password')) {
    return {
      code: 'auth/weak-password',
      message: 'كلمة المرور ضعيفة جداً؛ يرجى اختيار كلمة مرور لا تقل عن 6 أحرف وأرقام.',
    };
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return {
      code,
      message: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
    };
  }
  if (code === 'auth/too-many-requests') {
    return {
      code,
      message: 'تم تجاوز عدد محاولات الدخول المسموح بها مؤقتاً. يرجى الانتظار قليلاً ثم المحاولة.',
    };
  }
  if (code === 'auth/network-request-failed') {
    return {
      code,
      message: 'تعذر الاتصال بخدمة المصادقة؛ تحقق من اتصال الإنترنت وحاول مرة أخرى.',
    };
  }
  return {
    code: code || 'auth/unknown',
    message: rawMessage || 'حدث خطأ أثناء المصادقة.',
  };
}

export function getFriendlyErrorMessage(
  error: unknown,
  fallback = 'تعذر إتمام العملية؛ يرجى المحاولة مرة أخرى.'
): string {
  const authFormatted = formatFirebaseAuthError(error);
  if (authFormatted.code !== 'auth/unknown') {
    return authFormatted.message;
  }
  const msg = error instanceof Error ? error.message : String(error || '');
  try {
    const parsed = JSON.parse(msg) as { error?: string; operationType?: string; path?: string };
    if (parsed?.error) {
      if (parsed.error.includes('Missing or insufficient permissions')) {
        return `تعذر حفظ أو قراءة البيانات بسبب قيود الصلاحيات (${parsed.operationType || 'write'} على ${parsed.path || 'المسار'}). تأكد من تفعيل البريد وصلاحية الحساب.`;
      }
      if (parsed.error.includes('Quota exceeded')) {
        return 'تم بلوغ الحد اليومي لقاعدة البيانات مؤقتاً.';
      }
      return parsed.error;
    }
  } catch {
    // not JSON
  }
  return msg || fallback;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('يرجى التحقق من إعدادات اتصال Firebase.');
    }
    return false;
  }
}

void testConnection();
