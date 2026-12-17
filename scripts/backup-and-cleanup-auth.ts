import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  FIREBASE_PROJECT_ID,
  FIRESTORE_DATABASE_ID,
  getFirebaseAdminContext,
} from '../server/firebaseAdmin';

interface BackupOutput {
  exportedAt: string;
  projectId: string;
  databaseId: string;
  authUsers: Array<{
    uid: string;
    email: string | null;
    displayName: string | null;
    emailVerified: boolean;
    disabled: boolean;
    customClaims: Record<string, unknown> | null;
    creationTime: string;
  }>;
  collections: {
    users: Array<{ id: string; data: Record<string, unknown>; privateInfo?: Record<string, unknown> }>;
    admins: Array<{ id: string; data: Record<string, unknown> }>;
    usernames: Array<{ id: string; data: Record<string, unknown> }>;
    userEmails: Array<{ id: string; data: Record<string, unknown> }>;
    accountInvitations: Array<{ id: string; data: Record<string, unknown> }>;
    systemState: Array<{ id: string; data: Record<string, unknown> }>;
  };
}

function serializeValue(v: unknown): unknown {
  if (v === null || v === undefined) return v;
  if (typeof v === 'object' && v !== null && 'toDate' in v && typeof (v as { toDate: () => Date }).toDate === 'function') {
    return (v as { toDate: () => Date }).toDate().toISOString();
  }
  if (Array.isArray(v)) return v.map(serializeValue);
  if (typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      out[k] = serializeValue(val);
    }
    return out;
  }
  return v;
}

async function listAllAuthUsers() {
  const { auth } = getFirebaseAdminContext();
  const users: BackupOutput['authUsers'] = [];
  let pageToken: string | undefined;
  do {
    const page = await auth.listUsers(1000, pageToken);
    for (const u of page.users) {
      users.push({
        uid: u.uid,
        email: u.email ?? null,
        displayName: u.displayName ?? null,
        emailVerified: u.emailVerified,
        disabled: u.disabled,
        customClaims: (u.customClaims as Record<string, unknown> | undefined) ?? null,
        creationTime: u.metadata.creationTime,
      });
    }
    pageToken = page.pageToken;
  } while (pageToken);
  return users;
}

async function dumpCollection(name: string): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  const { db } = getFirebaseAdminContext();
  const snap = await db.collection(name).get();
  return snap.docs.map((d) => ({
    id: d.id,
    data: serializeValue(d.data()) as Record<string, unknown>,
  }));
}

export async function runBackupAndOptionalCleanup(cleanLegacy: boolean): Promise<void> {
  const { db, diagnostic } = getFirebaseAdminContext();
  if (diagnostic) {
    throw new Error(`${diagnostic.code}: ${diagnostic.message}`);
  }

  const [authUsers, usersRaw, admins, usernames, userEmails, accountInvitations, systemState] =
    await Promise.all([
      listAllAuthUsers(),
      dumpCollection('users'),
      dumpCollection('admins'),
      dumpCollection('usernames'),
      dumpCollection('userEmails'),
      dumpCollection('accountInvitations'),
      dumpCollection('systemState'),
    ]);

  const usersWithPrivate = await Promise.all(
    usersRaw.map(async (u) => {
      const privSnap = await db.collection('users').doc(u.id).collection('private').doc('info').get();
      return {
        ...u,
        ...(privSnap.exists ? { privateInfo: serializeValue(privSnap.data()) as Record<string, unknown> } : {}),
      };
    })
  );

  const backup: BackupOutput = {
    exportedAt: new Date().toISOString(),
    projectId: FIREBASE_PROJECT_ID,
    databaseId: FIRESTORE_DATABASE_ID,
    authUsers,
    collections: {
      users: usersWithPrivate,
      admins,
      usernames,
      userEmails,
      accountInvitations,
      systemState,
    },
  };

  const backupDir = path.resolve(process.cwd(), 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupFile = path.join(backupDir, `auth-backup-${stamp}.json`);
  fs.writeFileSync(backupFile, JSON.stringify(backup, null, 2), 'utf-8');

  console.log(
    JSON.stringify(
      {
        backupCreated: backupFile,
        counts: {
          authUsers: authUsers.length,
          users: usersWithPrivate.length,
          admins: admins.length,
          usernames: usernames.length,
          userEmails: userEmails.length,
          accountInvitations: accountInvitations.length,
          systemState: systemState.length,
        },
      },
      null,
      2
    )
  );

  if (!cleanLegacy) {
    return;
  }

  // Delete ONLY obsolete legacy bootstrap/admin artifacts.
  // Never touch students, teachers, enrollments, courseAccess, lessons, attendance, payments, courses, or academy data.
  let deletedDocs = 0;

  const adminDocs = await db.collection('admins').get();
  if (!adminDocs.empty) {
    const batch = db.batch();
    adminDocs.docs.forEach((docSnap) => {
      batch.delete(docSnap.ref);
      deletedDocs += 1;
    });
    await batch.commit();
  }

  const oldBootstrapRef = db.collection('systemState').doc('adminBootstrap');
  const oldBootstrapSnap = await oldBootstrapRef.get();
  if (oldBootstrapSnap.exists) {
    await oldBootstrapRef.delete();
    deletedDocs += 1;
  }

  // Remove old legacy usernames that used raw non-sha256 doc IDs (preserving nothing broken),
  // leaving canonical sha256 entries untouched.
  const unameDocs = await db.collection('usernames').get();
  const sha256Regex = /^[a-f0-9]{64}$/;
  const legacyUnames = unameDocs.docs.filter((d) => !sha256Regex.test(d.id));
  if (legacyUnames.length > 0) {
    const batch = db.batch();
    legacyUnames.forEach((d) => {
      batch.delete(d.ref);
      deletedDocs += 1;
    });
    await batch.commit();
  }

  // Remove expired/revoked legacy invitations
  const invDocs = await db.collection('accountInvitations').get();
  const obsoleteInvs = invDocs.docs.filter((d) => {
    const st = String(d.data()?.status || '');
    return st === 'expired' || st === 'revoked';
  });
  if (obsoleteInvs.length > 0) {
    const batch = db.batch();
    obsoleteInvs.forEach((d) => {
      batch.delete(d.ref);
      deletedDocs += 1;
    });
    await batch.commit();
  }

  console.log(
    JSON.stringify(
      {
        cleanupCompleted: true,
        deletedObsoleteAuthArtifacts: deletedDocs,
        preservedAcademyData: true,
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
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint) {
  const cleanFlag = process.argv.includes('--clean');
  runBackupAndOptionalCleanup(cleanFlag).catch((err) => {
    console.error('[backup-and-cleanup-auth] Failed:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
