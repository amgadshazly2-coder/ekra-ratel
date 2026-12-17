import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import readline from 'node:readline';
import { pathToFileURL } from 'node:url';
import { applicationDefault, cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

export interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

export interface AdminInputValidationResult {
  valid: boolean;
  email: string;
  displayName: string;
  error?: string;
}

export function validateAdminBootstrapInput(
  rawEmail: string,
  rawPassword: string,
  rawDisplayName?: string
): AdminInputValidationResult {
  const email = rawEmail.trim().toLowerCase();
  const displayName = (rawDisplayName || '').trim() || 'مدير الأكاديمية الرسمي';

  if (!email || email.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return {
      valid: false,
      email,
      displayName,
      error: 'ADMIN_EMAIL must be a valid email address (max 150 characters).',
    };
  }

  if (!rawPassword || rawPassword.length < 8 || rawPassword.length > 128) {
    return {
      valid: false,
      email,
      displayName,
      error: 'ADMIN_PASSWORD must be between 8 and 128 characters.',
    };
  }

  if (!/[A-Za-z]/.test(rawPassword) || !/[0-9]/.test(rawPassword)) {
    return {
      valid: false,
      email,
      displayName,
      error: 'ADMIN_PASSWORD must contain at least one letter and one number.',
    };
  }

  if (displayName.length < 2 || displayName.length > 80) {
    return {
      valid: false,
      email,
      displayName,
      error: 'ADMIN_DISPLAY_NAME must be between 2 and 80 characters.',
    };
  }

  return { valid: true, email, displayName };
}

function loadAppletConfig(): FirebaseAppletConfig {
  const configPath = resolve(process.cwd(), 'firebase-applet-config.json');
  const raw = readFileSync(configPath, 'utf8');
  const parsed = JSON.parse(raw) as Partial<FirebaseAppletConfig>;
  if (!parsed.projectId) {
    throw new Error('Missing projectId in firebase-applet-config.json');
  }
  return {
    projectId: parsed.projectId,
    firestoreDatabaseId: parsed.firestoreDatabaseId || '(default)',
  };
}

function initAdminApp(projectId: string): App {
  if (getApps().length > 0) {
    return getApps()[0]!;
  }

  const rawSaJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawSaJson) {
    const cleaned =
      (rawSaJson.startsWith("'") && rawSaJson.endsWith("'")) ||
      (rawSaJson.startsWith('"') && rawSaJson.endsWith('"'))
        ? rawSaJson.slice(1, -1).trim()
        : rawSaJson;
    const serviceAccount = JSON.parse(cleaned) as Record<string, unknown>;
    if (typeof serviceAccount.private_key === 'string') {
      serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, '\n');
    }
    return initializeApp({
      credential: cert(serviceAccount),
      projectId,
    });
  }

  return initializeApp({
    credential: applicationDefault(),
    projectId,
  });
}

function promptQuestion(rl: readline.Interface, query: string): Promise<string> {
  return new Promise((resolvePromise) => {
    rl.question(query, (answer) => resolvePromise(answer));
  });
}

function promptHiddenPassword(query: string): Promise<string> {
  return new Promise((resolvePromise, rejectPromise) => {
    if (!process.stdin.isTTY) {
      rejectPromise(
        new Error(
          'Non-interactive terminal detected without ADMIN_PASSWORD env var. Set ADMIN_EMAIL and ADMIN_PASSWORD via environment variables.'
        )
      );
      return;
    }

    process.stdout.write(query);
    const stdin = process.stdin;
    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');

    let password = '';
    const onData = (ch: string) => {
      if (ch === '\n' || ch === '\r' || ch === '\u0004') {
        stdin.setRawMode(Boolean(wasRaw));
        stdin.pause();
        stdin.removeListener('data', onData);
        process.stdout.write('\n');
        resolvePromise(password);
        return;
      }
      if (ch === '\u0003') {
        stdin.setRawMode(Boolean(wasRaw));
        stdin.pause();
        stdin.removeListener('data', onData);
        process.stdout.write('\n');
        rejectPromise(new Error('Aborted by user.'));
        return;
      }
      if (ch === '\u007f' || ch === '\b') {
        if (password.length > 0) {
          password = password.slice(0, -1);
          process.stdout.write('\b \b');
        }
        return;
      }
      password += ch;
      process.stdout.write('*');
    };

    stdin.on('data', onData);
  });
}

async function resolveCredentialsInput(): Promise<{
  email: string;
  password: string;
  displayName: string;
}> {
  let email = process.env.ADMIN_EMAIL?.trim() || '';
  let password = process.env.ADMIN_PASSWORD || '';
  let displayName = process.env.ADMIN_DISPLAY_NAME?.trim() || '';

  if ((!email || !password) && process.stdin.isTTY) {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    try {
      if (!email) {
        email = (await promptQuestion(rl, 'Official Admin Email: ')).trim();
      }
      if (!displayName) {
        displayName = (await promptQuestion(rl, 'Official Admin Display Name (optional): ')).trim();
      }
    } finally {
      rl.close();
    }

    if (!password) {
      password = await promptHiddenPassword('Official Admin Password (min 8 chars, letters+numbers): ');
    }
  }

  const validation = validateAdminBootstrapInput(email, password, displayName);
  if (!validation.valid) {
    throw new Error(
      `${validation.error}\nProvide ADMIN_EMAIL and ADMIN_PASSWORD via environment variables or run interactively in a TTY.`
    );
  }

  return {
    email: validation.email,
    password,
    displayName: validation.displayName,
  };
}

export async function runBootstrapAdmin(): Promise<void> {
  const { projectId, firestoreDatabaseId } = loadAppletConfig();
  const { email, password, displayName } = await resolveCredentialsInput();

  const app = initAdminApp(projectId);
  const adminAuth = getAuth(app);
  const adminDb = getFirestore(app, firestoreDatabaseId || '(default)');

  let existingUid: string | null = null;
  let action: 'admin_bootstrap_created' | 'admin_bootstrap_reconciled' = 'admin_bootstrap_created';

  try {
    const existingUser = await adminAuth.getUserByEmail(email);
    existingUid = existingUser.uid;
    action = 'admin_bootstrap_reconciled';
    await adminAuth.updateUser(existingUser.uid, {
      emailVerified: true,
      password,
      displayName,
      disabled: false,
    });
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/user-not-found') {
      const createdUser = await adminAuth.createUser({
        email,
        password,
        displayName,
        emailVerified: true,
        disabled: false,
      });
      existingUid = createdUser.uid;
    } else {
      throw err;
    }
  }

  if (!existingUid) {
    throw new Error('Failed to resolve administrator UID.');
  }

  await adminAuth.setCustomUserClaims(existingUid, {
    role: 'super_admin',
    super_admin: true,
    superAdmin: true,
    canManageAdmins: true,
  });

  const adminRef = adminDb.collection('admins').doc(existingUid);
  const userRef = adminDb.collection('users').doc(existingUid);
  const privateInfoRef = userRef.collection('private').doc('info');
  const bootstrapRef = adminDb.collection('systemState').doc('adminBootstrap');
  const auditRef = adminDb.collection('auditLogs').doc(`boot_${existingUid}_${Date.now()}`);

  const [adminSnap, userSnap] = await Promise.all([adminRef.get(), userRef.get()]);

  const batch = adminDb.batch();

  batch.set(
    bootstrapRef,
    {
      status: 'completed',
      initialized: true,
      completed: true,
      adminUid: existingUid,
      adminEmail: email,
      completedAt: FieldValue.serverTimestamp(),
    },
    { merge: false }
  );

  batch.set(
    adminRef,
    {
      uid: existingUid,
      email,
      grantedAt: adminSnap.exists
        ? (adminSnap.data()?.grantedAt ?? FieldValue.serverTimestamp())
        : FieldValue.serverTimestamp(),
    },
    { merge: false }
  );

  batch.set(
    userRef,
    {
      uid: existingUid,
      displayName,
      role: 'super_admin',
      accountStatus: 'approved',
      canManageAdmins: true,
      createdAt: userSnap.exists
        ? (userSnap.data()?.createdAt ?? FieldValue.serverTimestamp())
        : FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: false }
  );

  batch.set(
    privateInfoRef,
    {
      uid: existingUid,
      email,
      phone: '',
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: false }
  );

  batch.set(auditRef, {
    actorUid: existingUid,
    actorEmail: email,
    actionType: action,
    targetCollection: 'admins',
    targetId: existingUid,
    summary: `Official Super Admin account ${action === 'admin_bootstrap_created' ? 'created' : 'reconciled'} via bootstrap CLI.`,
    createdAt: FieldValue.serverTimestamp(),
  });

  await batch.commit();

  console.log(
    JSON.stringify(
      {
        status: 'ok',
        action,
        projectId,
        firestoreDatabaseId,
        uid: existingUid,
        email,
        role: 'super_admin',
        customClaims: {
          role: 'super_admin',
          super_admin: true,
          superAdmin: true,
          canManageAdmins: true,
        },
      },
      null,
      2
    )
  );
}

const isEntrypoint =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isEntrypoint) {
  runBootstrapAdmin().catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    console.error('\n[bootstrap:admin] Failed:', message);
    if (
      message.includes('PERMISSION_DENIED') ||
      message.includes('Could not load the default credentials') ||
      message.includes('7 PERMISSION_DENIED')
    ) {
      console.error(
        '[bootstrap:admin] Hint: Ensure FIREBASE_SERVICE_ACCOUNT_JSON contains valid Firebase Service Account JSON with Firebase Auth Admin and Cloud Datastore User permissions on project',
        'gen-lang-client-0387679680.'
      );
    }
    process.exit(1);
  });
}
