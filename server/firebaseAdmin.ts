import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  initializeApp,
  getApps,
  getApp,
  cert,
  applicationDefault,
  type App,
  type ServiceAccount,
} from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

export interface AppletFirebaseConfig {
  projectId: string;
  apiKey?: string;
  firestoreDatabaseId: string;
}

export interface ParsedServiceAccount extends ServiceAccount {
  project_id?: string;
  client_email?: string;
  private_key?: string;
}

export interface AdminSdkDiagnostic {
  code: string;
  message: string;
  safeReason: string;
}

const __currentFile =
  typeof __filename === 'string' && __filename
    ? __filename
    : typeof import.meta !== 'undefined' && typeof import.meta.url === 'string' && import.meta.url
    ? fileURLToPath(import.meta.url)
    : path.join(process.cwd(), 'server', 'firebaseAdmin.ts');
const __currentDir =
  typeof __dirname === 'string' && __dirname ? __dirname : path.dirname(__currentFile);

export function loadAppletFirebaseConfig(): AppletFirebaseConfig {
  const candidates = [
    path.join(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(__currentDir, 'firebase-applet-config.json'),
    path.resolve(__currentDir, '..', 'firebase-applet-config.json'),
    path.resolve(__currentDir, '..', '..', 'firebase-applet-config.json'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const parsed = JSON.parse(fs.readFileSync(candidate, 'utf-8')) as Partial<AppletFirebaseConfig>;
        if (parsed?.projectId) {
          return {
            projectId: parsed.projectId.trim(),
            apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : undefined,
            firestoreDatabaseId: (parsed.firestoreDatabaseId || '(default)').trim(),
          };
        }
      }
    } catch {
      // try next candidate
    }
  }

  return {
    projectId: (process.env.FIREBASE_PROJECT_ID || 'gen-lang-client-0387679680').trim(),
    apiKey: (process.env.FIREBASE_WEB_API_KEY || process.env.FIREBASE_API_KEY || '').trim() || undefined,
    firestoreDatabaseId: (
      process.env.FIREBASE_FIRESTORE_DATABASE_ID || 'ai-studio-fc79b8ef-f04c-4506-b462-169f1f0e55f3'
    ).trim(),
  };
}

export const firebaseAppletConfig = loadAppletFirebaseConfig();
export const FIREBASE_PROJECT_ID = firebaseAppletConfig.projectId;
export const FIRESTORE_DATABASE_ID = firebaseAppletConfig.firestoreDatabaseId || '(default)';
export const FIREBASE_API_KEY = (
  process.env.FIREBASE_WEB_API_KEY ||
  process.env.FIREBASE_API_KEY ||
  firebaseAppletConfig.apiKey ||
  ''
).trim();

export function redactSecretsForLog(text: string): string {
  return text
    .replace(/-----BEGIN[^-]+-----[\s\S]*?-----END[^-]+-----/g, '[REDACTED_PRIVATE_KEY]')
    .replace(/"private_key"\s*:\s*"[^"]*"/g, '"private_key":"[REDACTED]"')
    .replace(/"private_key_id"\s*:\s*"[^"]*"/g, '"private_key_id":"[REDACTED]"')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_API_KEY]')
    .slice(0, 400);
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

export function parseServiceAccountJson(rawJson: string): ParsedServiceAccount {
  let normalized = rawJson.trim();
  if (
    (normalized.startsWith("'") && normalized.endsWith("'")) ||
    (normalized.startsWith('"') && normalized.endsWith('"'))
  ) {
    normalized = normalized.slice(1, -1).trim();
  }

  if (!normalized.startsWith('{')) {
    try {
      const decoded = Buffer.from(normalized, 'base64').toString('utf-8').trim();
      if (decoded.startsWith('{')) {
        normalized = decoded;
      }
    } catch {
      // keep raw string for clear JSON parse error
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
let cachedApp: App | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;

export function logAdminSdkDiagnostic(
  stage: string,
  err: unknown,
  extra?: Record<string, unknown>
): void {
  const errObj = err as { code?: unknown; message?: unknown } | null;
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

function initAdminAppSingleton(): App {
  if (cachedApp) return cachedApp;
  if (getApps().length > 0) {
    cachedApp = getApp();
    return cachedApp;
  }

  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (serviceAccountJson) {
    try {
      const serviceAccount = parseServiceAccountJson(serviceAccountJson);
      parsedServiceAccountProjectMatch = serviceAccount.project_id?.trim() === FIREBASE_PROJECT_ID;
      cachedApp = initializeApp({
        credential: cert(serviceAccount),
        projectId: FIREBASE_PROJECT_ID,
      });
      return cachedApp;
    } catch (err) {
      const code =
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        String((err as { code?: unknown }).code) === 'FIREBASE_PROJECT_ID_MISMATCH'
          ? 'FIREBASE_PROJECT_ID_MISMATCH'
          : 'FIREBASE_SERVICE_ACCOUNT_JSON_INVALID';
      parsedServiceAccountProjectMatch = code === 'FIREBASE_PROJECT_ID_MISMATCH' ? false : null;
      adminSdkDiagnostic = {
        code,
        safeReason: redactSecretsForLog(err instanceof Error ? err.message : String(err)),
        message:
          code === 'FIREBASE_PROJECT_ID_MISMATCH'
            ? `معرّف المشروع في FIREBASE_SERVICE_ACCOUNT_JSON لا يطابق مشروع Firebase الحالي (${FIREBASE_PROJECT_ID}).`
            : 'تعذر قراءة متغير البيئة FIREBASE_SERVICE_ACCOUNT_JSON (تأكد من صحة صيغة JSON ومفتاح private_key).',
      };
      logAdminSdkDiagnostic('init.service_account_json', err, { diagnosticCode: code });
      cachedApp = initializeApp({ projectId: FIREBASE_PROJECT_ID });
      return cachedApp;
    }
  }

  if (process.env.VERCEL) {
    adminSdkDiagnostic = {
      code: 'FIREBASE_SERVICE_ACCOUNT_JSON_MISSING',
      safeReason: 'FIREBASE_SERVICE_ACCOUNT_JSON is not set in Vercel environment variables.',
      message:
        'متغير البيئة FIREBASE_SERVICE_ACCOUNT_JSON غير مُعد على خادم Vercel. أضف مفتاح حساب الخدمة في إعدادات Environment Variables.',
    };
    logAdminSdkDiagnostic('init.missing_env', new Error(adminSdkDiagnostic.safeReason), {
      diagnosticCode: adminSdkDiagnostic.code,
    });
    cachedApp = initializeApp({ projectId: FIREBASE_PROJECT_ID });
    return cachedApp;
  }

  try {
    cachedApp = initializeApp({
      credential: applicationDefault(),
      projectId: FIREBASE_PROJECT_ID,
    });
    return cachedApp;
  } catch (err) {
    adminSdkDiagnostic = {
      code: 'ADMIN_SDK_INIT_FAILED',
      safeReason: redactSecretsForLog(err instanceof Error ? err.message : String(err)),
      message: 'تعذر تهيئة Firebase Admin SDK على الخادم.',
    };
    logAdminSdkDiagnostic('init.application_default', err);
    cachedApp = initializeApp({ projectId: FIREBASE_PROJECT_ID });
    return cachedApp;
  }
}

export function getFirebaseAdminContext(): {
  app: App;
  auth: Auth;
  db: Firestore;
  diagnostic: AdminSdkDiagnostic | null;
} {
  const app = initAdminAppSingleton();
  if (!cachedAuth) {
    cachedAuth = getAuth(app);
  }
  if (!cachedDb) {
    cachedDb =
      FIRESTORE_DATABASE_ID && FIRESTORE_DATABASE_ID !== '(default)'
        ? getFirestore(app, FIRESTORE_DATABASE_ID)
        : getFirestore(app);
  }
  return {
    app,
    auth: cachedAuth,
    db: cachedDb,
    diagnostic: adminSdkDiagnostic,
  };
}

export function getAdminSdkDiagnostic(): AdminSdkDiagnostic | null {
  initAdminAppSingleton();
  return adminSdkDiagnostic;
}

export function handleAdminSdkError(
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
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';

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
  if (
    code === '5' ||
    code === 'not-found' ||
    msg.includes('5 NOT_FOUND') ||
    (msg.includes('Database') && msg.includes('does not exist'))
  ) {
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
        'تعذر تنفيذ إدارة الحسابات عبر Firebase Admin SDK على الخادم. تأكد من إعداد متغير البيئة FIREBASE_SERVICE_ACCOUNT_JSON بصلاحيات Firebase Auth Admin و Cloud Datastore User.',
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
