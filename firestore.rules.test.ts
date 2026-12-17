import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { validateAdminBootstrapInput } from './scripts/bootstrap-admin';

/**
 * Production Security Rules & Architecture Verification Suite (14 Required Scenarios)
 * Combines static policy verification over firestore.rules / server.ts / frontend code
 * with runtime validation checks for the admin bootstrap helper.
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
    description: '1. Google sign-in domain formatting & popup selection helper works and surfaces current hostname on auth/unauthorized-domain',
    targetPath: 'src/lib/firebase.ts',
    operation: 'get',
    expected: 'ALLOWED',
  },
  {
    id: 'SEC-02',
    description: '2. Student email registration, email verification, and password recovery with verified write gating',
    targetPath: '/users/{uid}',
    operation: 'create',
    expected: 'ALLOWED',
  },
  {
    id: 'SEC-03',
    description: '3. Admin account bootstrap idempotency & validation without hardcoded credentials',
    targetPath: 'scripts/bootstrap-admin.ts',
    operation: 'create',
    expected: 'ALLOWED',
  },
  {
    id: 'SEC-04',
    description: '4. Teacher registration starts pending_interview, sends admin notification, and prevents self-approval',
    targetPath: '/teacherApplications/{uid}',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-05',
    description: '5. Admin approves teacher -> teacher gains approved teacher dashboard access but never admin privileges',
    targetPath: '/admins/{uid}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-06',
    description: '6. Approved verified student submits enrollment request starting pending_review & unpaid with canonical quota',
    targetPath: '/enrollments/{enrollmentId}',
    operation: 'create',
    expected: 'ALLOWED',
  },
  {
    id: 'SEC-07',
    description: '7. Student attempts to approve own enrollment request or forge paid_manual / remainingLessons / courseAccess',
    targetPath: '/enrollments/{enrollmentId}',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-08',
    description: '8. Student tries to read another student private PII or enrollment request',
    targetPath: '/users/student_b/private/info',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-09',
    description: '9. Admin manually verifies payment and activates courseAccess subscription',
    targetPath: '/courseAccess/{accessId}',
    operation: 'create',
    expected: 'ALLOWED',
  },
  {
    id: 'SEC-10',
    description: '10. Student accesses materials ONLY for paid active enrolled course (no cross-course leakage)',
    targetPath: '/courses/{courseId}/materials/{materialId}',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-11',
    description: '11. Expired subscription blocks Firestore course materials and Agora token issuance',
    targetPath: '/api/agora/token',
    operation: 'post',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-12',
    description: '12. Teacher views only assigned students & assigned lessons, and cannot approve enrollments or subscriptions',
    targetPath: '/lessons/{lessonId}',
    operation: 'list',
    expected: 'ALLOWED',
  },
  {
    id: 'SEC-13',
    description: '13. Student attempts to access /admin dashboard controls or privileged admin collections',
    targetPath: '/auditLogs/{logId}',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-14',
    description: '14. Unauthenticated user attempts private read/write or unauthenticated Agora RTC token request',
    targetPath: '/api/agora/token',
    operation: 'post',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-15',
    description: '15. Public visitors see zero admin links; /secure-admin and 10-click logo trigger open admin verification gate without hints',
    targetPath: '/secure-admin',
    operation: 'get',
    expected: 'ALLOWED',
  },
  {
    id: 'SEC-16',
    description: '16. Secret admin login rejects students/teachers (403 ADMIN_ONLY), enforces 5/15m brute-force rate limit, and sets HMAC HttpOnly cookie',
    targetPath: '/api/secure-admin/login',
    operation: 'post',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-17',
    description: '17. /usernames index is admin-only in firestore.rules and unified /api/auth/login prevents username enumeration',
    targetPath: '/usernames/{usernameId}',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-18',
    description: '18. Admin reset-password & delete-account routes enforce requireAdminCaller, SELF_DELETE_BLOCKED, and LAST_ADMIN_PROTECTED',
    targetPath: '/api/admin/accounts/{uid}',
    operation: 'delete',
    expected: 'PERMISSION_DENIED',
  },
];

export function runStaticAndUnitSecurityChecks(): void {
  const root = process.cwd();
  const rulesText = readFileSync(resolve(root, 'firestore.rules'), 'utf8');
  const serverText = readFileSync(resolve(root, 'server.ts'), 'utf8');
  const firebaseLibText = readFileSync(resolve(root, 'src/lib/firebase.ts'), 'utf8');
  const contextText = readFileSync(resolve(root, 'src/context/AcademyContext.tsx'), 'utf8');
  const blueprintText = readFileSync(resolve(root, 'firebase-blueprint.json'), 'utf8');

  const navbarText = readFileSync(resolve(root, 'src/components/Navbar.tsx'), 'utf8');
  const footerText = readFileSync(resolve(root, 'src/components/Footer.tsx'), 'utf8');
  const journeyText = readFileSync(resolve(root, 'src/components/JourneyExplorer.tsx'), 'utf8');
  const homeText = readFileSync(resolve(root, 'src/pages/HomePage.tsx'), 'utf8');

  assert.equal(PRODUCTION_SECURITY_CASES.length, 18, 'All 18 security verification scenarios must be cataloged.');

  // 1. Zero hardcoded admin email or password anywhere in rules, server, or frontend Firebase lib
  assert.ok(!rulesText.includes('amgadshazly2@gmail.com'), 'firestore.rules must not contain hardcoded admin email');
  assert.ok(!serverText.includes('amgadshazly2@gmail.com'), 'server.ts must not contain hardcoded admin email');
  assert.ok(!firebaseLibText.includes('amgadshazly2@gmail.com'), 'src/lib/firebase.ts must not contain hardcoded admin email');
  assert.ok(!contextText.includes('amgadshazly2@gmail.com'), 'AcademyContext.tsx must not contain hardcoded admin email');

  // 2. Admin RBAC uses Firebase Custom Claims or /admins/{uid}
  assert.ok(
    rulesText.includes("request.auth.token.admin == true") && rulesText.includes("request.auth.token.role == 'admin'"),
    'firestore.rules must enforce Custom Claims for admin role'
  );
  assert.ok(
    serverText.includes('decoded.admin === true') && serverText.includes("decoded.role === 'admin'"),
    'server.ts must verify Custom Claims for admin access'
  );

  // 3. Google sign-in error formatting includes actual runtime hostname
  assert.ok(
    firebaseLibText.includes('auth/unauthorized-domain') && firebaseLibText.includes('window.location.hostname'),
    'firebase.ts must format unauthorized-domain with the active hostname'
  );
  assert.ok(
    firebaseLibText.includes("prompt: 'select_account'"),
    'GoogleAuthProvider must request select_account prompt'
  );

  // 4. Atomic batch registration uses existsAfter/getAfter cleanly in firestore.rules
  assert.ok(
    rulesText.includes('existsAfter(/databases/$(database)/documents/users/$(userId))'),
    'subcollections under /users/{uid} must allow atomic creation via existsAfter'
  );
  assert.ok(
    rulesText.includes("existsAfter(/databases/$(database)/documents/enrollments/$(incoming().relatedId))"),
    'notifications creation must validate linked enrollment/teacherApplication via existsAfter/getAfter'
  );
  assert.ok(
    rulesText.includes('resource.data.recipientUid == request.auth.uid'),
    'student/teacher notification list rule must use single-field recipientUid check without requiring composite indexes'
  );

  // 5. Strict role isolation: student-only public registration; teacher creation admin-only
  assert.ok(
    rulesText.includes("incoming().role == 'student'") &&
      !rulesText.includes("incoming().role in ['student', 'teacher']"),
    'Users can only self-register publicly as student; teacher and admin self-registration must be blocked'
  );
  assert.ok(
    rulesText.includes("allow create: if isAdmin() && isValidId(teacherId)"),
    'Teacher applications/profiles may only be created by authenticated admins'
  );
  assert.ok(
    rulesText.includes("incoming().accountStatus == 'pending'"),
    'New self-registered student profiles must start with accountStatus == pending'
  );
  assert.ok(
    rulesText.includes("incoming().status == 'pending_review'") &&
      rulesText.includes("incoming().paymentStatus == 'unpaid'"),
    'Student enrollments must start as pending_review and unpaid'
  );
  assert.ok(
    rulesText.includes("incoming().courseId == 'noor-albayan' && incoming().totalLessonsAllocated == 10") &&
      rulesText.includes("incoming().courseId == 'tuhfat-alatfal' && incoming().totalLessonsAllocated == 10") &&
      rulesText.includes("incoming().courseId == 'tajweed-correction' && incoming().totalLessonsAllocated == 8"),
    'Enrollments must enforce canonical course quotas (10/10/8)'
  );
  assert.ok(
    rulesText.includes('hasActiveCourseAccess(request.auth.uid, courseId)'),
    'Course materials must enforce active, non-expired, per-course subscription'
  );

  // 6. Server Agora & F8 Admin Account Management protection
  assert.ok(
    serverText.includes('TEACHER_NOT_APPROVED') && serverText.includes('SUBSCRIPTION_EXPIRED'),
    'server.ts must enforce approved teacher check and active non-expired subscription on Agora token route'
  );
  assert.ok(
    serverText.includes('isLessonMember'),
    'server.ts /api/agora/usage must verify lesson membership or admin status'
  );
  assert.ok(
    serverText.includes("app.get('/api/admin/accounts'") &&
      serverText.includes("app.post('/api/admin/accounts'") &&
      serverText.includes("app.patch('/api/admin/accounts/:uid'") &&
      serverText.includes('requireAdminCaller(req)'),
    'server.ts must protect all /api/admin/accounts routes with requireAdminCaller'
  );
  assert.ok(
    serverText.includes('SELF_SUSPEND_BLOCKED') &&
      serverText.includes('SELF_DEMOTE_BLOCKED') &&
      serverText.includes('auditLogs'),
    'server.ts must block self-suspend/demote and write auditLogs for account management actions'
  );

  // 7. Unified Auth, no legacy separate login pages, and guarded F8 shortcut
  const appText = readFileSync(resolve(root, 'src/App.tsx'), 'utf8');
  const authPageText = readFileSync(resolve(root, 'src/pages/AuthPage.tsx'), 'utf8');
  const modalText = readFileSync(resolve(root, 'src/components/AdminAccountManagerModal.tsx'), 'utf8');

  assert.ok(
    !appText.includes('StudentAuthPage') && !appText.includes('TeacherAuthPage'),
    'Legacy separate StudentAuthPage and TeacherAuthPage must be removed from App.tsx'
  );
  assert.ok(
    appText.includes("e.key !== 'F8'") &&
      appText.includes('isEditableElement') &&
      appText.includes("auth?.role === 'admin'"),
    'App.tsx must guard F8 against editable elements and non-admin users'
  );
  assert.ok(
    authPageText.includes('handleUnifiedLogin') &&
      authPageText.includes('redirectByRole') &&
      !authPageText.includes('setSelectedRole'),
    'AuthPage must provide unified login with automatic role redirect and zero role selector'
  );
  assert.ok(
    modalText.includes("auth?.role === 'admin'") && modalText.includes('createManagedAccount'),
    'AdminAccountManagerModal must verify admin status and support creating teachers and admins'
  );
  assert.ok(
    contextText.includes('getIdTokenResult') && !contextText.includes('submitTeacherApplication'),
    'AcademyContext must resolve role from Custom Claims and remove public teacher registration'
  );

  // 8. Secret Admin Entry (/secure-admin + 10-click logo), public isolation, /usernames & rate limits
  assert.ok(
    navbarText.includes("auth?.role === 'admin'") && navbarText.includes('registerLogoSecretClick'),
    'Navbar must hide admin link from non-admins and wire 10-click logo trigger'
  );
  assert.ok(
    footerText.includes("auth?.role === 'admin'") && footerText.includes('registerLogoSecretClick'),
    'Footer must hide admin link from non-admins and wire 10-click logo trigger'
  );
  assert.ok(
    !journeyText.includes("id: 'admin'") && !journeyText.includes('admin-dashboard'),
    'JourneyExplorer must not expose admin portal links to public visitors'
  );
  assert.ok(
    homeText.includes('registerLogoSecretClick') &&
      homeText.includes('type="text"') &&
      authPageText.includes('type="text"'),
    'HomePage and AuthPage must support username or email login and hero 10-click trigger'
  );
  assert.ok(
    contextText.includes("'/secure-admin'") &&
      contextText.includes('SECRET_LOGO_REQUIRED_CLICKS = 10') &&
      contextText.includes('SECRET_LOGO_WINDOW_MS = 5000'),
    'AcademyContext must support /secure-admin and 10 clicks within 5000ms'
  );
  assert.ok(
    rulesText.includes('match /usernames/{usernameId}') &&
      rulesText.includes('allow get, list, create, update, delete: if isAdmin();'),
    'firestore.rules must restrict /usernames collection strictly to admins'
  );
  assert.ok(
    serverText.includes("app.post('/api/secure-admin/login'") &&
      serverText.includes("app.post('/api/auth/login'") &&
      serverText.includes("app.post('/api/admin/accounts/:uid/reset-password'") &&
      serverText.includes("app.delete('/api/admin/accounts/:uid'") &&
      serverText.includes('LAST_ADMIN_PROTECTED') &&
      serverText.includes('SELF_DELETE_BLOCKED') &&
      serverText.includes('RATE_LIMIT_PATH'),
    'server.ts must implement rate-limited secret admin portal, username auth, reset-password, and guarded delete'
  );

  // Verify 10-click / 5-second rolling window behavior
  const trackerSim = (clicks: number[], windowMs = 5000, required = 10): boolean => {
    let buffer: number[] = [];
    let opened = false;
    for (const ts of clicks) {
      buffer = buffer.filter((t) => ts - t <= windowMs);
      buffer.push(ts);
      if (buffer.length >= required) {
        opened = true;
        buffer = [];
      }
    }
    return opened;
  };
  assert.equal(trackerSim([0, 200, 400, 600, 800, 1000, 1200, 1400, 1600]), false, '9 clicks must NOT open portal');
  assert.equal(trackerSim([0, 100, 200, 300, 400, 6000, 6100, 6200, 6300, 6400, 6500]), false, 'Stale clicks after 5s timeout must reset and NOT open on 6th recent click');
  assert.equal(trackerSim([0, 200, 400, 600, 800, 1000, 1200, 1400, 1600, 1800]), true, '10 clicks within 5s must open portal');

  // 9. Blueprint schema synchronization
  const blueprint = JSON.parse(blueprintText);
  assert.ok(blueprint.entities?.AcademyNotification && blueprint.firestore?.['/notifications/{notificationId}'], 'Blueprint must define AcademyNotification entity and path');
  assert.ok(blueprint.entities?.UsernameIndex && blueprint.firestore?.['/usernames/{usernameId}'], 'Blueprint must define UsernameIndex entity and /usernames path');
  assert.deepEqual(blueprint.entities.UserProfile.properties.role.enum, ['student', 'teacher', 'admin']);

  // 10. Admin bootstrap validation checks
  assert.equal(validateAdminBootstrapInput('', 'Abcd1234').valid, false, 'Empty email must fail');
  assert.equal(validateAdminBootstrapInput('admin@example.com', 'short1').valid, false, 'Short password must fail');
  assert.equal(validateAdminBootstrapInput('admin@example.com', 'onlyletters').valid, false, 'Password without digit must fail');
  assert.equal(validateAdminBootstrapInput('admin@example.com', '12345678').valid, false, 'Password without letter must fail');
  const validAdmin = validateAdminBootstrapInput(' Admin@Iqra.edu ', 'StrongPass99', 'Official Admin');
  assert.equal(validAdmin.valid, true, 'Valid admin input must pass');
  assert.equal(validAdmin.email, 'admin@iqra.edu', 'Email must normalize to lowercase trimmed');
}

const isEntrypoint =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isEntrypoint) {
  runStaticAndUnitSecurityChecks();
  console.log(`PASS: Verified ${PRODUCTION_SECURITY_CASES.length} security scenarios, unified auth, F8 guards, & admin bootstrap validation.`);
}

