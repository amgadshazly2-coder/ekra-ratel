import crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import {
  FIREBASE_PROJECT_ID,
  FIRESTORE_DATABASE_ID,
  getFirebaseAdminContext,
} from './firebaseAdmin';

export const FIRST_SUPER_ADMIN_SPEC = {
  name: 'Amgad Shazly',
  email: 'amgadshazly1@gmail.com',
  username: 'amgadshazly1',
  role: 'super_admin' as const,
  permissions: ['*'] as const,
};

export const SUPER_ADMIN_INIT_LOCK_DOC = 'superAdminInit';

export function sha256IndexKey(value: string): string {
  return crypto.createHash('sha256').update(value.trim().toLowerCase(), 'utf8').digest('hex');
}

export function isValidStrongPassword(password: string): boolean {
  return (
    typeof password === 'string' &&
    password.length >= 8 &&
    password.length <= 128 &&
    /[A-Za-z]/.test(password) &&
    /[0-9]/.test(password)
  );
}

export interface SuperAdminInitResult {
  ok: true;
  action: 'super_admin_created' | 'super_admin_reconciled';
  uid: string;
  name: string;
  email: string;
  username: string;
  role: 'super_admin';
  active: true;
  mustChangePassword: true;
  projectId: string;
  databaseId: string;
}

export async function isSuperAdminInitialized(): Promise<boolean> {
  const { db, diagnostic } = getFirebaseAdminContext();
  if (diagnostic) {
    throw Object.assign(new Error(diagnostic.message), {
      statusCode: 503,
      code: diagnostic.code,
    });
  }

  const [initSnap, superAdminUsersSnap] = await Promise.all([
    db.collection('systemState').doc(SUPER_ADMIN_INIT_LOCK_DOC).get(),
    db.collection('users').where('role', '==', 'super_admin').limit(1).get(),
  ]);
  const initData = initSnap.exists ? initSnap.data() : undefined;
  return Boolean(
    initData?.completed === true ||
      initData?.initialized === true ||
      !superAdminUsersSnap.empty
  );
}

export async function runFirstSuperAdminInitialization(): Promise<SuperAdminInitResult> {
  const { auth, db, diagnostic } = getFirebaseAdminContext();
  if (diagnostic) {
    throw Object.assign(new Error(diagnostic.message), {
      statusCode: 503,
      code: diagnostic.code,
    });
  }

  const initialPassword = process.env.SUPER_ADMIN_INITIAL_PASSWORD || '';
  if (!initialPassword) {
    throw Object.assign(
      new Error(
        'متغير البيئة SUPER_ADMIN_INITIAL_PASSWORD غير مضبوط على الخادم. يجب تزويد كلمة المرور المبدئية عبر البيئة قبل تشغيل التهيئة.'
      ),
      {
        statusCode: 503,
        code: 'SUPER_ADMIN_INITIAL_PASSWORD_MISSING',
      }
    );
  }
  if (!isValidStrongPassword(initialPassword)) {
    throw Object.assign(
      new Error(
        'قيمة SUPER_ADMIN_INITIAL_PASSWORD غير مستوفية لشروط الأمان (8 أحرف فأكثر وتشمل حروفاً وأرقاماً).'
      ),
      {
        statusCode: 400,
        code: 'INVALID_INITIAL_PASSWORD',
      }
    );
  }

  const { name, email, username } = FIRST_SUPER_ADMIN_SPEC;
  const usernameKey = sha256IndexKey(username);
  const emailKey = sha256IndexKey(email);

  const lockRef = db.collection('systemState').doc(SUPER_ADMIN_INIT_LOCK_DOC);
  const usernameRef = db.collection('usernames').doc(usernameKey);
  const emailRef = db.collection('userEmails').doc(emailKey);

  let lockAcquired = false;
  let reservedUsername = false;
  let reservedEmail = false;
  let createdNewAuthUser = false;
  let targetUid: string | null = null;

  try {
    await db.runTransaction(async (tx) => {
      const [lockSnap, superAdminsSnap, existingUnameSnap, existingEmailSnap, usersByUnameSnap, usersByEmailSnap] =
        await Promise.all([
          tx.get(lockRef),
          tx.get(db.collection('users').where('role', '==', 'super_admin').limit(1)),
          tx.get(usernameRef),
          tx.get(emailRef),
          tx.get(db.collection('users').where('username', '==', username).limit(1)),
          tx.get(db.collection('users').where('email', '==', email).limit(1)),
        ]);

      const lockData = lockSnap.exists ? lockSnap.data() : undefined;
      if (
        lockData?.completed === true ||
        lockData?.initialized === true ||
        !superAdminsSnap.empty
      ) {
        throw Object.assign(
          new Error('تم تنفيذ التهيئة الآمنة لحساب Super Admin الأول مسبقاً ولا يمكن تكرارها.'),
          { statusCode: 409, code: 'SUPER_ADMIN_ALREADY_INITIALIZED' }
        );
      }

      if (lockData?.status === 'in_progress') {
        const claimedAtMs = typeof lockData.claimedAtMs === 'number' ? lockData.claimedAtMs : 0;
        if (Date.now() - claimedAtMs < 60_000) {
          throw Object.assign(
            new Error('توجد عملية تهيئة آمنة قيد التنفيذ حالياً؛ يرجى الانتظار لحظات.'),
            { statusCode: 409, code: 'SUPER_ADMIN_INIT_IN_PROGRESS' }
          );
        }
      }

      if (existingUnameSnap.exists || !usersByUnameSnap.empty) {
        throw Object.assign(
          new Error(`اسم المستخدم (${username}) محجوز لحساب موجود بالفعل في قاعدة البيانات.`),
          { statusCode: 409, code: 'USERNAME_ALREADY_EXISTS' }
        );
      }
      if (existingEmailSnap.exists || !usersByEmailSnap.empty) {
        throw Object.assign(
          new Error(`البريد الإلكتروني (${email}) مسجل لحساب موجود بالفعل في قاعدة البيانات.`),
          { statusCode: 409, code: 'EMAIL_ALREADY_EXISTS' }
        );
      }

      tx.set(lockRef, {
        status: 'in_progress',
        initialized: false,
        completed: false,
        targetEmail: email,
        targetUsername: username,
        claimedAtMs: Date.now(),
        claimedAt: FieldValue.serverTimestamp(),
      });
      tx.set(usernameRef, {
        username,
        email,
        role: 'super_admin',
        status: 'reserved_init',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.set(emailRef, {
        email,
        username,
        role: 'super_admin',
        status: 'reserved_init',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    });

    lockAcquired = true;
    reservedUsername = true;
    reservedEmail = true;

    let action: 'super_admin_created' | 'super_admin_reconciled' = 'super_admin_created';
    try {
      const existingAuth = await auth.getUserByEmail(email);
      targetUid = existingAuth.uid;
      action = 'super_admin_reconciled';
      await auth.updateUser(targetUid, {
        displayName: name,
        password: initialPassword,
        emailVerified: true,
        disabled: false,
      });
    } catch (authErr: unknown) {
      const code = (authErr as { code?: string })?.code;
      if (code !== 'auth/user-not-found') {
        throw authErr;
      }
      const createdAuth = await auth.createUser({
        email,
        password: initialPassword,
        displayName: name,
        emailVerified: true,
        disabled: false,
      });
      targetUid = createdAuth.uid;
      createdNewAuthUser = true;
    }

    if (!targetUid) {
      throw new Error('Failed to resolve UID for first Super Admin.');
    }

    await auth.setCustomUserClaims(targetUid, {
      role: 'super_admin',
      mustChangePassword: true,
      permissions: ['*'],
    });

    const userRef = db.collection('users').doc(targetUid);
    const privateRef = userRef.collection('private').doc('info');
    const auditRef = db.collection('auditLogs').doc(`super_init_${Date.now()}_${targetUid.slice(0, 8)}`);

    const batch = db.batch();
    batch.set(
      userRef,
      {
        uid: targetUid,
        name,
        username,
        email,
        role: 'super_admin',
        active: true,
        mustChangePassword: true,
        permissions: ['*'],
        accountStatus: 'approved',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: false }
    );
    batch.set(
      privateRef,
      {
        uid: targetUid,
        username,
        email,
        phone: '',
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: false }
    );
    batch.set(
      usernameRef,
      {
        uid: targetUid,
        username,
        email,
        role: 'super_admin',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: false }
    );
    batch.set(
      emailRef,
      {
        uid: targetUid,
        email,
        username,
        role: 'super_admin',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: false }
    );
    batch.set(
      auditRef,
      {
        actorUid: targetUid,
        actorEmail: email,
        actionType: action,
        targetCollection: 'users',
        targetId: targetUid,
        summary: `تهيئة حساب Super Admin الأول (${name} — ${username}) عبر الخادم المحمي وإغلاق التهيئة.`,
        createdAt: FieldValue.serverTimestamp(),
      },
      { merge: false }
    );
    await batch.commit();

    // Verify Auth Claims + Firestore Document before sealing the permanent init lock
    const [verifiedAuth, verifiedUserDoc] = await Promise.all([
      auth.getUser(targetUid),
      userRef.get(),
    ]);
    const claims = verifiedAuth.customClaims || {};
    const uData = verifiedUserDoc.data() || {};
    if (
      claims.role !== 'super_admin' ||
      claims.mustChangePassword !== true ||
      !verifiedUserDoc.exists ||
      uData.role !== 'super_admin' ||
      uData.active !== true
    ) {
      throw new Error('Verification failed after writing Super Admin Auth claims and Firestore profile.');
    }

    await lockRef.set(
      {
        status: 'completed',
        initialized: true,
        completed: true,
        uid: targetUid,
        email,
        username,
        completedAt: FieldValue.serverTimestamp(),
      },
      { merge: false }
    );

    lockAcquired = false;
    reservedUsername = false;
    reservedEmail = false;
    createdNewAuthUser = false;

    return {
      ok: true,
      action,
      uid: targetUid,
      name,
      email,
      username,
      role: 'super_admin',
      active: true,
      mustChangePassword: true,
      projectId: FIREBASE_PROJECT_ID,
      databaseId: FIRESTORE_DATABASE_ID,
    };
  } catch (err) {
    if (createdNewAuthUser && targetUid) {
      await auth.deleteUser(targetUid).catch(() => {});
    }
    if (reservedUsername) {
      await usernameRef.delete().catch(() => {});
    }
    if (reservedEmail) {
      await emailRef.delete().catch(() => {});
    }
    if (lockAcquired) {
      await lockRef.delete().catch(() => {});
    }
    throw err;
  }
}
