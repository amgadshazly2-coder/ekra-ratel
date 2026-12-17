#!/usr/bin/env node
/**
 * Provision & Reset Isolated Demo Accounts for «اقرأ ورتّل»
 *
 * Usage:
 *   node scripts/seed-demo-accounts.mjs
 *   node scripts/seed-demo-accounts.mjs --reset
 *
 * Prerequisites:
 *   1. Enable "Email/Password" provider in Firebase Console -> Authentication -> Sign-in method.
 *   2. Authenticate with Firebase Admin credentials, e.g.:
 *        export GOOGLE_APPLICATION_CREDENTIALS="/path/to/serviceAccountKey.json"
 *      (or run inside an environment with Application Default Credentials having Firebase Admin + Cloud Datastore User roles).
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { initializeApp, applicationDefault, cert, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

const DEMO_STUDENT = {
  email: 'student@iqraarattil.com',
  password: process.env.DEMO_STUDENT_PASSWORD || 'Student@123',
  displayName: 'أحمد محمود (طالب تجريبي)',
  role: 'student',
};

const DEMO_TEACHER = {
  email: 'teacher@iqraarattil.com',
  password: process.env.DEMO_TEACHER_PASSWORD || 'Teacher@123',
  displayName: 'الشيخ عبد الرحمن الحسيني (معلم تجريبي)',
  role: 'teacher',
};

const isReset = process.argv.includes('--reset');

function loadFirebaseConfig() {
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) {
    throw new Error(`Missing firebase-applet-config.json at ${configPath}`);
  }
  return JSON.parse(fs.readFileSync(configPath, 'utf8'));
}

function initAdminApp(projectId) {
  if (getApps().length > 0) return getApps()[0];
  const serviceAccountPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (serviceAccountPath && fs.existsSync(serviceAccountPath)) {
    const serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, 'utf8'));
    return initializeApp({
      credential: cert(serviceAccount),
      projectId: serviceAccount.project_id || projectId,
    });
  }
  return initializeApp({
    credential: applicationDefault(),
    projectId,
  });
}

async function upsertAuthUser(auth, spec) {
  let userRecord = null;
  try {
    userRecord = await auth.getUserByEmail(spec.email);
  } catch (err) {
    if (err?.code !== 'auth/user-not-found') throw err;
  }

  if (!userRecord) {
    userRecord = await auth.createUser({
      email: spec.email,
      password: spec.password,
      displayName: spec.displayName,
      emailVerified: true,
      disabled: false,
    });
    console.log(`[auth] Created user ${spec.email} (uid=${userRecord.uid})`);
  } else {
    userRecord = await auth.updateUser(userRecord.uid, {
      password: spec.password,
      displayName: spec.displayName,
      emailVerified: true,
      disabled: false,
    });
    console.log(`[auth] Updated user ${spec.email} (uid=${userRecord.uid})`);
  }

  // Enforce zero admin custom claims on demo accounts
  await auth.setCustomUserClaims(userRecord.uid, null);
  return userRecord;
}

async function deleteSubcollectionDocs(db, parentPath, subcollectionName) {
  const snap = await db.collection(`${parentPath}/${subcollectionName}`).get();
  if (snap.empty) return;
  const batch = db.batch();
  snap.docs.forEach((docSnap) => batch.delete(docSnap.ref));
  await batch.commit();
}

async function cleanupExistingDemoData(db, studentUid, teacherUid) {
  console.log('[reset] Removing previous isolated demo Firestore documents...');
  for (const sub of ['private', 'quranProgress', 'quranState', 'quranBookmarks', 'quranRevisions']) {
    await deleteSubcollectionDocs(db, `users/${studentUid}`, sub);
    await deleteSubcollectionDocs(db, `users/${teacherUid}`, sub);
  }

  const demoEnrollments = await db.collection('enrollments').where('isDemo', '==', true).get();
  for (const enr of demoEnrollments.docs) {
    await enr.ref.delete();
  }

  const demoLessons = await db.collection('lessons').where('isDemo', '==', true).get();
  for (const lesson of demoLessons.docs) {
    await deleteSubcollectionDocs(db, `lessons/${lesson.id}`, 'participants');
    await deleteSubcollectionDocs(db, `lessons/${lesson.id}`, 'attendance');
    await lesson.ref.delete();
  }

  await db.doc(`teacherApplications/${teacherUid}`).delete().catch(() => {});
  await db.doc(`admins/${studentUid}`).delete().catch(() => {});
  await db.doc(`admins/${teacherUid}`).delete().catch(() => {});
}

async function seedDemoFirestore(db, studentUid, teacherUid) {
  const now = FieldValue.serverTimestamp();
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);

  // Ensure demo users can never exist in /admins
  await db.doc(`admins/${studentUid}`).delete().catch(() => {});
  await db.doc(`admins/${teacherUid}`).delete().catch(() => {});

  const batch = db.batch();

  // 1. User Profiles + Private Info
  batch.set(db.doc(`users/${studentUid}`), {
    uid: studentUid,
    displayName: DEMO_STUDENT.displayName,
    role: 'student',
    accountStatus: 'approved',
    isDemo: true,
    createdAt: now,
    updatedAt: now,
  });

  batch.set(db.doc(`users/${studentUid}/private/info`), {
    uid: studentUid,
    email: DEMO_STUDENT.email,
    phone: '01099887766',
    ageGroup: 'ناشئ (11 - 17 سنة)',
    learningLevel: 'يحفظ جزء عمّ كاملاً ويراجع سورة الملك مع تحسين أحكام النون الساكنة.',
    updatedAt: now,
  });

  batch.set(db.doc(`users/${teacherUid}`), {
    uid: teacherUid,
    displayName: DEMO_TEACHER.displayName,
    role: 'teacher',
    accountStatus: 'approved',
    isDemo: true,
    createdAt: now,
    updatedAt: now,
  });

  batch.set(db.doc(`users/${teacherUid}/private/info`), {
    uid: teacherUid,
    email: DEMO_TEACHER.email,
    phone: '01277665544',
    updatedAt: now,
  });

  // 2. Approved Teacher Application
  batch.set(db.doc(`teacherApplications/${teacherUid}`), {
    uid: teacherUid,
    fullName: DEMO_TEACHER.displayName,
    email: DEMO_TEACHER.email,
    phone: '01277665544',
    qualifications: 'إجازة في رواية حفص عن عاصم وشهادة تدريس نور البيان وتحفة الأطفال',
    experienceSummary: 'خبرة تعليمية في تصحيح التلاوة وتحفيظ الناشئة وتطبيق أحكام التجويد عملياً.',
    specialties: ['noor-albayan', 'tuhfat-alatfal', 'tajweed-correction'],
    weeklyHours: '15 - 25 ساعة أسبوعياً',
    availabilityWindows: ['العصر (3:00 - 6:00)', 'المساء (6:00 - 10:00)'],
    recitationNote: 'حساب معلم تجريبي لعرض لوحة المعلم والفصول الافتراضية.',
    status: 'approved',
    isDemo: true,
    createdAt: now,
    updatedAt: now,
  });

  // 3. Demo Enrollment
  const demoEnrId = 'demo_enr_tajweed_1';
  batch.set(db.doc(`enrollments/${demoEnrId}`), {
    studentId: studentUid,
    studentName: DEMO_STUDENT.displayName,
    studentEmail: DEMO_STUDENT.email,
    studentPhone: '01099887766',
    ageGroup: 'ناشئ (11 - 17 سنة)',
    courseId: 'tajweed-correction',
    currentLevel: 'جزء عمّ مع تطبيق أحكام الإظهار والإدغام',
    preferredSchedule: 'الفترة المسائية (6:00 - 10:00)',
    notes: 'بيانات تجربة معزولة — دورة تصحيح التلاوة',
    status: 'approved_assigned',
    assignedTeacherId: teacherUid,
    assignedTeacherName: DEMO_TEACHER.displayName,
    totalLessonsAllocated: 8,
    lessonsCompleted: 2,
    remainingLessons: 6,
    paymentStatus: 'paid_manual',
    firstLessonDate: 'الأربعاء القادم',
    firstLessonTime: '7:00 مساءً بتوقيت القاهرة',
    isDemo: true,
    createdAt: now,
    updatedAt: now,
  });

  // 4. Demo Lessons (Upcoming + Completed + Attendance Record)
  batch.set(db.doc('lessons/demo_lesson_upcoming_1'), {
    enrollmentId: demoEnrId,
    studentId: studentUid,
    studentIds: [studentUid],
    studentName: DEMO_STUDENT.displayName,
    teacherId: teacherUid,
    teacherName: DEMO_TEACHER.displayName,
    courseId: 'tajweed-correction',
    lessonType: 'one_to_one',
    agoraChannel: 'iqra_demo_lesson_upcoming_1',
    lessonTitle: 'تسميع سورة الملك (1-15) وتطبيق الغنة',
    lessonNumber: 3,
    dateLabel: 'الأربعاء القادم',
    timeLabel: '7:00 مساءً بتوقيت القاهرة',
    status: 'scheduled',
    attendanceStatus: 'pending',
    durationMinutes: 0,
    isDemo: true,
    createdAt: now,
    updatedAt: now,
  });

  batch.set(db.doc('lessons/demo_lesson_completed_1'), {
    enrollmentId: demoEnrId,
    studentId: studentUid,
    studentIds: [studentUid],
    studentName: DEMO_STUDENT.displayName,
    teacherId: teacherUid,
    teacherName: DEMO_TEACHER.displayName,
    courseId: 'tajweed-correction',
    lessonType: 'one_to_one',
    agoraChannel: 'iqra_demo_lesson_completed_1',
    lessonTitle: 'مراجعة سورة النبأ وأحكام النون الساكنة',
    lessonNumber: 1,
    dateLabel: yesterday,
    timeLabel: '7:00 مساءً بتوقيت القاهرة',
    status: 'completed',
    attendanceStatus: 'present',
    durationMinutes: 45,
    tajweedNote: 'التلاوة منضبطة في مخارج الحروف مع العناية بزمن الغنة في الإدغام بغنة.',
    nextAssignment: 'مراجعة سورة الملك الآيات 1 إلى 15 خمس مرات قبل الحصة القادمة.',
    evaluationScore: 'ممتاز',
    isDemo: true,
    createdAt: now,
    updatedAt: now,
  });

  batch.set(db.doc(`lessons/demo_lesson_completed_1/attendance/${studentUid}`), {
    lessonId: 'demo_lesson_completed_1',
    studentId: studentUid,
    studentName: DEMO_STUDENT.displayName,
    enrollmentId: demoEnrId,
    status: 'present',
    durationMinutes: 45,
    teacherNote: 'حضور مبكر وتلاوة ممتازة مع التزام بأحكام المد.',
    recordedByUid: teacherUid,
    updatedAt: now,
  });

  // 5. Demo Student Quran Progress, State, Bookmark, Revision
  batch.set(db.doc(`users/${studentUid}/quranProgress/1`), {
    uid: studentUid,
    surahNumber: 1,
    status: 'memorized',
    repetitions: 12,
    memorizedAyahs: [1, 2, 3, 4, 5, 6, 7],
    revisionAyahs: [],
    updatedAt: now,
  });

  batch.set(db.doc(`users/${studentUid}/quranProgress/112`), {
    uid: studentUid,
    surahNumber: 112,
    status: 'memorized',
    repetitions: 8,
    memorizedAyahs: [1, 2, 3, 4],
    revisionAyahs: [],
    updatedAt: now,
  });

  batch.set(db.doc(`users/${studentUid}/quranProgress/67`), {
    uid: studentUid,
    surahNumber: 67,
    status: 'in_progress',
    repetitions: 4,
    memorizedAyahs: [1, 2, 3, 4, 5],
    revisionAyahs: [4, 5],
    updatedAt: now,
  });

  batch.set(db.doc(`users/${studentUid}/quranState/profile`), {
    uid: studentUid,
    lastSurah: 67,
    lastAyah: 5,
    lastPage: 562,
    lastJuz: 29,
    reciterId: 'ar.alafasy',
    repeatCount: 3,
    pauseSeconds: 2,
    loopMode: 'single',
    rangeStart: 1,
    rangeEnd: 10,
    targetVersesPerDay: 5,
    completedToday: 3,
    lastGoalDate: today,
    streakDays: 4,
    activeDates: [yesterday, today],
    updatedAt: now,
  });

  batch.set(db.doc(`users/${studentUid}/quranBookmarks/demo_bm_67_5`), {
    uid: studentUid,
    surahNumber: 67,
    ayahNumberInSurah: 5,
    page: 562,
    juz: 29,
    label: 'ورد الحفظ الحالي — سورة الملك',
    createdAt: now,
  });

  batch.set(db.doc(`users/${studentUid}/quranRevisions/demo_rev_1`), {
    uid: studentUid,
    surahNumber: 112,
    fromAyah: 1,
    toAyah: 4,
    quality: 'excellent',
    notes: 'تسميع متقن بدون أخطاء',
    reviewedAt: now,
  });

  await batch.commit();
  console.log('[firestore] Seeded isolated demo data successfully.');
}

async function main() {
  const config = loadFirebaseConfig();
  const app = initAdminApp(config.projectId);
  const auth = getAuth(app);
  const db = config.firestoreDatabaseId
    ? getFirestore(app, config.firestoreDatabaseId)
    : getFirestore(app);

  console.log(`Target Firebase project: ${config.projectId} (db: ${config.firestoreDatabaseId || '(default)'})`);

  const studentUser = await upsertAuthUser(auth, DEMO_STUDENT);
  const teacherUser = await upsertAuthUser(auth, DEMO_TEACHER);

  if (isReset) {
    await cleanupExistingDemoData(db, studentUser.uid, teacherUser.uid);
  }

  await seedDemoFirestore(db, studentUser.uid, teacherUser.uid);

  console.log('\nDone! Demo accounts are ready:');
  console.log(`  Demo Student -> ${DEMO_STUDENT.email} / ${DEMO_STUDENT.password} (uid=${studentUser.uid})`);
  console.log(`  Demo Teacher -> ${DEMO_TEACHER.email} / ${DEMO_TEACHER.password} (uid=${teacherUser.uid})`);
}

main().catch((err) => {
  console.error('\n[error] Failed to seed demo accounts:', err?.message || err);
  console.error(
    'Make sure GOOGLE_APPLICATION_CREDENTIALS points to a Firebase Admin service account JSON key ' +
    'and Email/Password sign-in is enabled in Firebase Authentication.'
  );
  process.exit(1);
});
