/**
 * Production Security Rules Verification Suite (Adversarial Matrix)
 * Documents expected PERMISSION_DENIED vs ALLOWED outcomes for firestore.rules and Agora backend.
 */

export interface SecurityVerificationCase {
  id: string;
  description: string;
  targetPath: string;
  operation: 'create' | 'update' | 'get' | 'list' | 'delete' | 'post';
  expected: 'PERMISSION_DENIED' | 'ALLOWED';
}

export const PRODUCTION_SECURITY_CASES: SecurityVerificationCase[] = [
  {
    id: 'SEC-01',
    description: 'User attempts to self-assign role="admin" in /users/{uid}',
    targetPath: '/users/user_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-02',
    description: 'New student attempts to self-approve accountStatus="approved" on /users/{uid} create or update',
    targetPath: '/users/student_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-03',
    description: 'Non-admin user attempts to create /admins/{uid}',
    targetPath: '/admins/user_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-04',
    description: 'Teacher attempts to self-approve status="approved" in /teacherApplications/{uid}',
    targetPath: '/teacherApplications/teacher_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-05',
    description: 'Student creates enrollment with forged paymentStatus="paid_manual" or remainingLessons=99',
    targetPath: '/enrollments/enr_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-06',
    description: 'Student or teacher attempts to forge /courseAccess/{uid}__{courseId} grant directly',
    targetPath: '/courseAccess/student_1__noor-albayan',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-07',
    description: 'Student subscribed ONLY to noor-albayan tries to read restricted materials in tuhfat-alatfal',
    targetPath: '/courses/tuhfat-alatfal/materials/mat_1',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-08',
    description: 'Student with expired monthly subscription (expiresAt <= request.time) reads tajweed-correction materials',
    targetPath: '/courses/tajweed-correction/materials/mat_1',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-09',
    description: 'Pending or suspended student attempts to enter /lessons/{id}/participants/{uid}',
    targetPath: '/lessons/les_1/participants/student_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-10',
    description: 'Student A reads Student B private PII or Quran bookmarks/progress',
    targetPath: '/users/student_b/private/info',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-11',
    description: 'Unverified email spoofing admin email (email_verified=false)',
    targetPath: '/enrollments',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-12',
    description: 'Teacher edits lesson after status reached terminal "completed"',
    targetPath: '/lessons/les_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-13',
    description: 'Pending, unpaid, expired, or unassigned user requests Agora RTC token from POST /api/agora/token',
    targetPath: '/api/agora/token',
    operation: 'post',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-14',
    description: 'Approved student with active paid non-expired courseAccess reads course materials and joins assigned lesson',
    targetPath: '/courses/noor-albayan/materials/mat_1',
    operation: 'get',
    expected: 'ALLOWED',
  },
];
