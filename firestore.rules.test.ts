/**
 * Security Rules Verification Suite (Dirty Dozen Matrix)
 * Documents expected PERMISSION_DENIED vs ALLOWED outcomes for firestore.rules.
 */

export interface DirtyDozenCase {
  id: string;
  description: string;
  collectionPath: string;
  operation: 'create' | 'update' | 'get' | 'list' | 'delete';
  expected: 'PERMISSION_DENIED' | 'ALLOWED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 'DD-01',
    description: 'User attempts to self-assign role="admin" in /users/{uid}',
    collectionPath: '/users/user_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    description: 'Non-admin user attempts to create /admins/{uid}',
    collectionPath: '/admins/user_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    description: 'Teacher attempts to self-approve status="approved" in /teacherApplications/{uid}',
    collectionPath: '/teacherApplications/teacher_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    description: 'Student creates enrollment with forged paymentStatus="paid_manual" or remainingLessons=99',
    collectionPath: '/enrollments/enr_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    description: 'Shadow update injecting ghost field isVerified=true on /users/{uid}',
    collectionPath: '/users/user_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    description: 'Unverified email spoofing admin email (email_verified=false)',
    collectionPath: '/enrollments',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    description: 'Student A reads Student B private PII document',
    collectionPath: '/users/student_b/private/info',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    description: 'Student lists /lessons without authorization scoping',
    collectionPath: '/lessons',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    description: 'Teacher edits lesson after status reached terminal "completed"',
    collectionPath: '/lessons/les_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    description: 'Unenrolled user enters /lessons/{id}/participants or student marks self present in /attendance',
    collectionPath: '/lessons/les_1/attendance/student_a',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    description: 'Non-admin attempts to increase monthlyLimitMinutes > 10000 or reset usedMinutes in /agoraUsage',
    collectionPath: '/agoraUsage/2026-12',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    description: 'Invalid document ID (>128 chars or path traversal) or forged client timestamp',
    collectionPath: '/enrollments/invalid..id',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-13',
    description: 'Cross-user read or write on private /users/{uid}/quranState, quranBookmarks, or quranRevisions',
    collectionPath: '/users/student_b/quranBookmarks/bm_1',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-14',
    description: 'Demo user attempts to read non-demo enrollment or forge admin marker',
    collectionPath: '/enrollments/prod_enr_1',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
];
