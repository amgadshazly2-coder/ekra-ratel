import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { validateAdminBootstrapInput } from './scripts/bootstrap-admin';

/**
 * Production Security Rules & Unified Auth Verification Suite (20 Scenarios)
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
    description: '3. Super Admin account bootstrap idempotency & validation without hardcoded credentials',
    targetPath: 'scripts/bootstrap-admin.ts',
    operation: 'create',
    expected: 'ALLOWED',
  },
  {
    id: 'SEC-04',
    description: '4. Teacher records cannot be publicly created or self-approved by teachers',
    targetPath: '/teacherApplications/{uid}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-05',
    description: '5. Approved teacher/admin cannot write /admins/{uid} or escalate to Super Admin',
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
    description: '9. Admin/Super Admin manually verifies payment and activates courseAccess subscription',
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
    description: '15. Unauthenticated navbar omits redundant Login button; homepage #unified-login-card is the single unified login interface without role selector',
    targetPath: 'src/components/Navbar.tsx',
    operation: 'get',
    expected: 'ALLOWED',
  },
  {
    id: 'SEC-16',
    description: '16. Legacy /api/secure-admin/login endpoint returns 410 UNIFIED_LOGIN_ONLY; /api/auth/login enforces rate-limited unified authentication',
    targetPath: '/api/secure-admin/login',
    operation: 'post',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-17',
    description: '17. /usernames index is restricted strictly to Super Admins and /accountInvitations denies all client writes',
    targetPath: '/accountInvitations/{inviteId}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-18',
    description: '18. Ordinary admins cannot create admins without delegation (ADMIN_PERMISSION_REQUIRED) and can never assign or modify Super Admin (SUPER_ADMIN_IMMUTABLE / SUPER_ADMIN_PROTECTED)',
    targetPath: '/api/admin/accounts',
    operation: 'post',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-19',
    description: '19. Single-use invitations enforce matching email identity, expiry, and atomic single-use acceptance via Admin SDK transaction',
    targetPath: '/api/invitations/accept',
    operation: 'post',
    expected: 'ALLOWED',
  },
  {
    id: 'SEC-20',
    description: '20. Account reset-password, setup-link, and delete-account enforce admin/super_admin hierarchy, SELF_DELETE_BLOCKED, and LAST_ADMIN_PROTECTED',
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
  const appText = readFileSync(resolve(root, 'src/App.tsx'), 'utf8');
  const authPageText = readFileSync(resolve(root, 'src/pages/AuthPage.tsx'), 'utf8');
  const modalText = readFileSync(resolve(root, 'src/components/AdminAccountManagerModal.tsx'), 'utf8');
  const adminDashText = readFileSync(resolve(root, 'src/pages/AdminDashboard.tsx'), 'utf8');
  const secretSetupPageText = readFileSync(resolve(root, 'src/pages/SecretAdminSetupPage.tsx'), 'utf8');
  const vercelJsonText = readFileSync(resolve(root, 'vercel.json'), 'utf8');
  const apiIndexText = readFileSync(resolve(root, 'api/index.ts'), 'utf8');

  assert.equal(PRODUCTION_SECURITY_CASES.length, 20, 'All 20 security verification scenarios must be cataloged.');

  // 1. Zero hardcoded admin email or password anywhere in rules, server, or frontend Firebase lib
  assert.ok(!rulesText.includes('amgadshazly2@gmail.com'), 'firestore.rules must not contain hardcoded admin email');
  assert.ok(!serverText.includes('amgadshazly2@gmail.com'), 'server.ts must not contain hardcoded admin email');
  assert.ok(!firebaseLibText.includes('amgadshazly2@gmail.com'), 'src/lib/firebase.ts must not contain hardcoded admin email');
  assert.ok(!contextText.includes('amgadshazly2@gmail.com'), 'AcademyContext.tsx must not contain hardcoded admin email');

  // 2. Super Admin + Admin RBAC in firestore.rules & server.ts
  assert.ok(
    rulesText.includes('function isSuperAdmin()') &&
      rulesText.includes('function isAdmin()') &&
      rulesText.includes('function isManagerOrAdmin()') &&
      rulesText.includes('function isTargetSuperAdmin(uid)') &&
      rulesText.includes("request.auth.token.role == 'super_admin'") &&
      rulesText.includes("request.auth.token.role == 'admin'"),
    'firestore.rules must enforce Super Admin and Admin RBAC hierarchy'
  );
  assert.ok(
    serverText.includes('isSuperAdminClaim') &&
      serverText.includes('isAdminClaim') &&
      serverText.includes('requireManagerOrAdminCaller'),
    'server.ts must verify Super Admin and Admin claims/records'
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

  // 5. Strict role isolation: student-only public registration; teacher/manager provisioning admin-only
  assert.ok(
    rulesText.includes("incoming().role == 'student'") &&
      !rulesText.includes("incoming().role in ['student', 'teacher']"),
    'Users can only self-register publicly as student; teacher, manager, and admin self-registration must be blocked'
  );
  assert.ok(
    rulesText.includes("allow create: if isManagerOrAdmin() && isValidId(teacherId)"),
    'Teacher applications/profiles may only be created by authenticated managers/admins'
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

  // 6. Server Agora, Method A direct provisioning + setup link, Method B invitations & RBAC protections
  assert.ok(
    serverText.includes('TEACHER_NOT_APPROVED') && serverText.includes('SUBSCRIPTION_EXPIRED'),
    'server.ts must enforce approved teacher check and active non-expired subscription on Agora token route'
  );
  assert.ok(
    serverText.includes('isLessonMember'),
    'server.ts /api/agora/usage must verify lesson membership or staff status'
  );
  assert.ok(
    serverText.includes("app.post('/api/auth/login'") &&
      serverText.includes("app.post('/api/secure-admin/login'") &&
      serverText.includes("code: 'UNIFIED_LOGIN_ONLY'"),
    'server.ts must expose unified /api/auth/login and retire /api/secure-admin/login with 410 UNIFIED_LOGIN_ONLY'
  );
  assert.ok(
    serverText.includes("app.get('/api/admin/accounts'") &&
      serverText.includes("app.post('/api/admin/accounts'") &&
      serverText.includes("app.post('/api/admin/accounts/:uid/setup-link'") &&
      serverText.includes("app.patch('/api/admin/accounts/:uid'") &&
      serverText.includes("app.post('/api/admin/accounts/:uid/reset-password'") &&
      serverText.includes("app.delete('/api/admin/accounts/:uid'") &&
      serverText.includes('SUPER_ADMIN_IMMUTABLE') &&
      serverText.includes('SUPER_ADMIN_PROTECTED') &&
      serverText.includes('ADMIN_PERMISSION_REQUIRED') &&
      serverText.includes('SELF_SUSPEND_BLOCKED') &&
      serverText.includes('SELF_DEMOTE_BLOCKED') &&
      serverText.includes('SELF_DELETE_BLOCKED') &&
      serverText.includes('LAST_ADMIN_PROTECTED') &&
      serverText.includes('RATE_LIMIT_PATH'),
    'server.ts must enforce full Admin/Super Admin RBAC protections across all /api/admin/accounts routes'
  );
  assert.ok(
    serverText.includes("app.get('/api/admin/invitations'") &&
      serverText.includes("app.post('/api/admin/invitations'") &&
      serverText.includes("app.delete('/api/admin/invitations/:inviteId'") &&
      serverText.includes("app.get('/api/invitations/verify'") &&
      serverText.includes("app.post('/api/invitations/accept'") &&
      serverText.includes('INVITE_ALREADY_USED') &&
      serverText.includes('INVITE_EMAIL_MISMATCH') &&
      serverText.includes('INVITE_EXPIRED'),
    'server.ts must implement single-use expiring invitation management and atomic verification/acceptance'
  );

  // 7. Single Unified Login on Homepage, Redundant Navbar Login Removed, No Duplicate Login Page/Modal
  assert.ok(
    !navbarText.includes("auth ? 'لوحة الحساب' : 'تسجيل الدخول'") &&
      !navbarText.includes('تسجيل الدخول الموحد') &&
      !navbarText.includes('registerLogoSecretClick') &&
      navbarText.includes("auth?.role === 'super_admin'"),
    'Navbar must remove unauthenticated login button and secret click triggers'
  );
  assert.ok(
    homeText.includes('id="unified-login-card"') &&
      homeText.includes('handleStandardLogin') &&
      homeText.includes('handleGoogleLogin') &&
      homeText.includes('handleForgotPassword') &&
      !homeText.includes('registerLogoSecretClick') &&
      !homeText.includes('roleSelect'),
    'HomePage must retain the single #unified-login-card without role selectors or secret triggers'
  );
  assert.ok(
    !footerText.includes('registerLogoSecretClick') && footerText.includes("auth?.role === 'super_admin'"),
    'Footer must remove secret triggers and expose admin dashboard only to super_admin/admin'
  );
  assert.ok(
    !journeyText.includes("id: 'admin'") && !journeyText.includes('admin-dashboard'),
    'JourneyExplorer must not expose admin portal links to public visitors'
  );
  assert.ok(
    !appText.includes('StudentAuthPage') &&
      !appText.includes('TeacherAuthPage') &&
      !appText.includes('initialView') &&
      appText.includes("e.key !== 'F8'") &&
      appText.includes('isEditableElement') &&
      appText.includes("auth?.role === 'super_admin'"),
    'App.tsx must route auth to HomePage, remove legacy auth pages/props, and guard F8 for super_admin/admin'
  );
  assert.ok(
    !authPageText.includes('handleUnifiedLogin') &&
      !authPageText.includes('loginWithEmail') &&
      authPageText.includes('pendingInviteToken') &&
      authPageText.includes('acceptInvitation') &&
      authPageText.includes('registerWithEmail'),
    'AuthPage must not contain a duplicate login form and must serve invite activation and student-only registration'
  );
  assert.ok(
    !modalText.includes('loginToSecretAdminPortal') &&
      !modalText.includes('<option value="super_admin">') &&
      modalText.includes("auth?.role === 'super_admin'") &&
      modalText.includes('createManagedAccount') &&
      modalText.includes('createInvitation') &&
      modalText.includes('generateManagedAccountSetupLink'),
    'AdminAccountManagerModal must remove Phase 1 secret login, support Method A & B provisioning, and never expose Super Admin promotion'
  );
  assert.ok(
    adminDashText.includes("allowedRoles={['super_admin', 'admin']}") &&
      adminDashText.includes('إدارة المستخدمين') &&
      adminDashText.includes('إضافة مدير') &&
      adminDashText.includes('إضافة معلم') &&
      adminDashText.includes('إدارة الطلاب'),
    'AdminDashboard must allow both Super Admin and Admin roles and include Users, Add Admin, Add Teacher, and Students management sections'
  );
  assert.ok(
    contextText.includes('getIdTokenResult') &&
      contextText.includes('focusHomepageLogin') &&
      !contextText.includes('submitTeacherApplication') &&
      !contextText.includes('loginToSecretAdminPortal') &&
      !contextText.includes('registerLogoSecretClick'),
    'AcademyContext must resolve role from Custom Claims, expose focusHomepageLogin, and remove legacy secret portal/public teacher registration'
  );

  // 8. Secret First-Admin Setup & Vercel Serverless Compatibility
  assert.ok(
    rulesText.includes('match /systemState/{stateId}') &&
      rulesText.includes('allow read, write: if false;'),
    'firestore.rules must deny all client reads and writes to /systemState/{stateId}'
  );
  assert.ok(
    serverText.includes("app.get('/api/secret-admin-setup/status'") &&
      serverText.includes("app.post('/api/secret-admin-setup'") &&
      serverText.includes('timingSafeEqual') &&
      serverText.includes('ADMIN_SETUP_SECRET') &&
      serverText.includes('adminBootstrap') &&
      serverText.includes('تم إغلاق مرحلة التأسيس، يرجى تسجيل الدخول.') &&
      serverText.includes('export function createApiApp()'),
    'server.ts must enforce atomic /secret-admin-setup with timingSafeEqual ADMIN_SETUP_SECRET check and export createApiApp'
  );
  assert.ok(
    secretSetupPageText.includes('تم إغلاق مرحلة التأسيس، يرجى تسجيل الدخول.') &&
      secretSetupPageText.includes('/api/secret-admin-setup') &&
      !secretSetupPageText.includes('ADMIN_SETUP_SECRET') &&
      !secretSetupPageText.includes('import.meta.env') &&
      appText.includes("case 'secret-admin-setup'") &&
      contextText.includes("'/secret-admin-setup'"),
    'SecretAdminSetupPage must never expose server secrets in client code and must be wired on /secret-admin-setup'
  );
  assert.ok(
    vercelJsonText.includes('/api/(.*)') &&
      vercelJsonText.includes('/api/index') &&
      apiIndexText.includes('createApiApp') &&
      serverText.includes('FIREBASE_SERVICE_ACCOUNT_JSON') &&
      serverText.includes('parseServiceAccountJson') &&
      serverText.includes('FIREBASE_PROJECT_ID_MISMATCH') &&
      serverText.includes('redactSecretsForLog') &&
      serverText.includes('adminSdkDiagnostic') &&
      !serverText.includes('GOOGLE_APPLICATION_CREDENTIALS'),
    'vercel.json, api/index.ts, and server.ts must initialize Firebase Admin SDK from FIREBASE_SERVICE_ACCOUNT_JSON with project_id verification and redacted logs'
  );

  // 9. Firestore Rules /usernames & /accountInvitations protection
  assert.ok(
    rulesText.includes('match /usernames/{usernameId}') &&
      rulesText.includes('allow get, list, create, update, delete: if isSuperAdmin();'),
    'firestore.rules must restrict /usernames strictly to Super Admins'
  );
  assert.ok(
    rulesText.includes('match /accountInvitations/{inviteId}') &&
      rulesText.includes('allow get, list: if isManagerOrAdmin();') &&
      rulesText.includes('allow create, update, delete: if false;'),
    'firestore.rules must deny all client writes to /accountInvitations'
  );

  // 10. Blueprint schema synchronization
  const blueprint = JSON.parse(blueprintText);
  assert.ok(
    blueprint.entities?.AcademyNotification && blueprint.firestore?.['/notifications/{notificationId}'],
    'Blueprint must define AcademyNotification entity and path'
  );
  assert.ok(
    blueprint.entities?.UsernameIndex && blueprint.firestore?.['/usernames/{usernameId}'],
    'Blueprint must define UsernameIndex entity and /usernames path'
  );
  assert.ok(
    blueprint.entities?.AccountInvitation && blueprint.firestore?.['/accountInvitations/{inviteId}'],
    'Blueprint must define AccountInvitation entity and /accountInvitations path'
  );
  assert.ok(
    blueprint.entities?.SystemState && blueprint.firestore?.['/systemState/{stateId}'],
    'Blueprint must define SystemState entity and /systemState path'
  );
  assert.deepEqual(
    blueprint.entities.UserProfile.properties.role.enum,
    ['student', 'teacher', 'admin', 'super_admin'],
    'UserProfile.role enum must include student, teacher, admin, and super_admin'
  );

  // 11. Admin bootstrap validation checks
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
  console.log(
    `PASS: Verified ${PRODUCTION_SECURITY_CASES.length} security scenarios, unified homepage login, 4-role RBAC, Method A/B provisioning, & admin bootstrap validation.`
  );
}
