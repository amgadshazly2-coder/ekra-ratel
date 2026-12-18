#!/usr/bin/env node
/**
 * One-time idempotent Firebase Admin SDK bootstrap & Custom Claims sync script.
 *
 * Uses Application Default Credentials (NO service account keys or hardcoded passwords).
 * Targets the exact Firebase project and Firestore database configured in firebase-applet-config.json.
 * Preserves ALL existing Firestore data and Auth users.
 *
 * Usage:
 *   ADMIN_EMAIL="amgadshazly2@gmail.com" npm run bootstrap:admin
 *   ADMIN_EMAIL="amgadshazly2@gmail.com" ADMIN_PASSWORD="<strong-password>" npm run bootstrap:admin
 *   npm run bootstrap:admin -- --sync-claims
 */
import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const configPath = path.resolve(rootDir, 'firebase-applet-config.json');
if (!fs.existsSync(configPath)) {
  console.error('Missing firebase-applet-config.json in project root.');
  process.exit(1);
}

const firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
const projectId = firebaseConfig.projectId;
const firestoreDatabaseId = firebaseConfig.firestoreDatabaseId;

if (!projectId || projectId === 'remixed-project-id') {
  console.error('Invalid projectId in firebase-applet-config.json.');
  process.exit(1);
}

const app = getApps().length ? getApp() : initializeApp({ projectId });
const adminAuth = getAuth(app);
const adminDb =
  firestoreDatabaseId && firestoreDatabaseId !== '(default)'
    ? getFirestore(app, firestoreDatabaseId)
    : getFirestore(app);

const syncAllOnly = process.argv.includes('--sync-claims');

async function computeClaimsForUid(uid, email, existingClaims = {}) {
  const adminSnap = await adminDb.doc(`admins/${uid}`).get();
  const isBootstrappedAdmin =
    Boolean(process.env.ADMIN_EMAIL ? email === process.env.ADMIN_EMAIL : email === 'amgadshazly2@gmail.com');

  if (adminSnap.exists || isBootstrappedAdmin) {
    return {
      ...existingClaims,
      role: 'admin',
      accountStatus: 'approved',
      teacherApproved: false,
      admin: true,
    };
  }

  const userSnap = await adminDb.doc(`users/${uid}`).get();
  const userData = userSnap.exists ? userSnap.data() : {};
  const role = userData?.role === 'teacher' ? 'teacher' : 'student';
  const accountStatus =
    userData?.accountStatus === 'approved' || userData?.accountStatus === 'suspended'
      ? userData.accountStatus
      : 'pending';

  let teacherApproved = false;
  if (role === 'teacher' && accountStatus === 'approved') {
    const teacherSnap = await adminDb.doc(`teacherApplications/${uid}`).get();
    teacherApproved = teacherSnap.exists && teacherSnap.data()?.status === 'approved';
  }

  return {
    ...existingClaims,
    role,
    accountStatus,
    teacherApproved,
    admin: false,
  };
}

function claimsDiffer(a = {}, b = {}) {
  return (
    a.role !== b.role ||
    a.accountStatus !== b.accountStatus ||
    Boolean(a.teacherApproved) !== Boolean(b.teacherApproved) ||
    Boolean(a.admin) !== Boolean(b.admin)
  );
}

async function bootstrapAdmin() {
  const adminEmail = (process.env.ADMIN_EMAIL || 'amgadshazly2@gmail.com').trim();
  const adminDisplayName = (process.env.ADMIN_DISPLAY_NAME || 'مدير أكاديمية اقرأ ورتّل').trim();
  const adminPassword = process.env.ADMIN_PASSWORD || '';

  if (!adminEmail || !adminEmail.includes('@')) {
    console.error('Invalid ADMIN_EMAIL.');
    process.exit(1);
  }

  let userRecord = null;
  try {
    userRecord = await adminAuth.getUserByEmail(adminEmail);
    console.log(`Found existing Firebase Auth user for admin: ${userRecord.uid} (${userRecord.email})`);
    if (!userRecord.emailVerified) {
      userRecord = await adminAuth.updateUser(userRecord.uid, { emailVerified: true });
      console.log('Marked existing admin Auth user emailVerified=true.');
    }
  } catch (err) {
    if (err && err.code === 'auth/user-not-found') {
      if (!adminPassword || adminPassword.length < 8) {
        console.error(
          `Admin account ${adminEmail} does not exist yet in Firebase Auth. ` +
            'Either sign in once with Google using that email OR provide ADMIN_PASSWORD (min 8 chars) via environment variable when running this script.'
        );
        process.exit(1);
      }
      userRecord = await adminAuth.createUser({
        email: adminEmail,
        password: adminPassword,
        displayName: adminDisplayName,
        emailVerified: true,
      });
      console.log(`Created admin user in Firebase Auth: ${userRecord.uid}`);
    } else {
      throw err;
    }
  }

  const nextClaims = {
    ...(userRecord.customClaims || {}),
    role: 'admin',
    accountStatus: 'approved',
    teacherApproved: false,
    admin: true,
  };

  if (claimsDiffer(userRecord.customClaims, nextClaims)) {
    await adminAuth.setCustomUserClaims(userRecord.uid, nextClaims);
    console.log(`Updated Firebase Custom Claims for admin ${userRecord.uid}:`, nextClaims);
  } else {
    console.log(`Custom Claims already up to date for admin ${userRecord.uid}.`);
  }

  const adminRef = adminDb.doc(`admins/${userRecord.uid}`);
  const adminSnap = await adminRef.get();
  if (!adminSnap.exists) {
    await adminRef.set({
      uid: userRecord.uid,
      email: adminEmail,
      grantedAt: FieldValue.serverTimestamp(),
    });
    console.log(`Created missing /admins/${userRecord.uid} marker document.`);
  } else {
    console.log(`/admins/${userRecord.uid} marker already exists (preserved without overwriting).`);
  }
}

async function syncAllExistingUserClaims() {
  console.log('Syncing Custom Claims for existing users in Firestore (non-destructive)...');
  const usersSnap = await adminDb.collection('users').get();
  let updatedCount = 0;

  for (const docSnap of usersSnap.docs) {
    const uid = docSnap.id;
    try {
      const userRecord = await adminAuth.getUser(uid);
      const nextClaims = await computeClaimsForUid(
        uid,
        userRecord.email || '',
        userRecord.customClaims || {}
      );
      if (claimsDiffer(userRecord.customClaims, nextClaims)) {
        await adminAuth.setCustomUserClaims(uid, nextClaims);
        updatedCount += 1;
        console.log(`Synced claims for ${uid}:`, nextClaims);
      }
    } catch (err) {
      console.warn(`Skipped ${uid}:`, err?.message || err);
    }
  }

  console.log(`Completed non-destructive Custom Claims sync (${updatedCount} user(s) updated).`);
}

async function main() {
  console.log(`Project: ${projectId} | Database: ${firestoreDatabaseId || '(default)'}`);
  await bootstrapAdmin();
  if (syncAllOnly) {
    await syncAllExistingUserClaims();
  }
}

main().catch((err) => {
  console.error('Bootstrap failed:', err?.message || err);
  process.exit(1);
});
