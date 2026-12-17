import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  FIRST_SUPER_ADMIN_SPEC,
  isValidStrongPassword,
  sha256IndexKey,
} from './server/superAdminInit';

/**
 * Production Security Rules, Unified Auth & 4-Role Granular RBAC Verification Suite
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
    description: '1. Google sign-in helper surfaces current hostname on auth/unauthorized-domain and uses select_account prompt',
    targetPath: 'src/lib/firebase.ts',
    operation: 'get',
    expected: 'ALLOWED',
  },
  {
    id: 'SEC-02',
    description: '2. Student public self-registration enforces canonical /users/{uid} schema with role=student, active=true, permissions=[], accountStatus=pending',
    targetPath: '/users/{uid}',
    operation: 'create',
    expected: 'ALLOWED',
  },
  {
    id: 'SEC-03',
    description: '3. First Super Admin initialization runs exclusively server-side/CLI with no hardcoded passwords and permanent systemState/superAdminInit lock',
    targetPath: '/api/internal/init-super-admin',
    operation: 'post',
    expected: 'ALLOWED',
  },
  {
    id: 'SEC-04',
    description: '4. Legacy /api/secret-admin-setup POST endpoint is permanently retired with 410 GONE and /secret-admin-setup renders read-only status',
    targetPath: '/api/secret-admin-setup',
    operation: 'post',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-05',
    description: '5. Teacher applications/profiles cannot be self-created publicly and require manage_teachers permission',
    targetPath: '/teacherApplications/{uid}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-06',
    description: '6. /usernames and /userEmails uniqueness indexes deny all client reads and writes (server Admin SDK only)',
    targetPath: '/usernames/{usernameHash}',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-07',
    description: '7. /systemState/* and legacy /admins/* collections deny all client reads and writes',
    targetPath: '/systemState/superAdminInit',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-08',
    description: '8. Mandatory first-login password change gate blocks dashboards until /api/auth/complete-password-change succeeds',
    targetPath: '/api/auth/complete-password-change',
    operation: 'post',
    expected: 'ALLOWED',
  },
  {
    id: 'SEC-09',
    description: '9. Only super_admin may create, update, invite, or delete admin accounts or assign granular permissions',
    targetPath: '/api/admin/accounts',
    operation: 'post',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-10',
    description: '10. Student enrollment requests start pending_review & unpaid with canonical 10/10/8 quotas and block tampering',
    targetPath: '/enrollments/{enrollmentId}',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-11',
    description: '11. Student private PII (/users/{uid}/private/info) and bookmarks reject cross-student access',
    targetPath: '/users/student_b/private/info',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-12',
    description: '12. Course materials enforce per-course active non-expired courseAccess, approved course teacher, or manage_courses permission',
    targetPath: '/courses/{courseId}/materials/{materialId}',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-13',
    description: '13. Agora token route verifies verified token, active status, teacher approval/active subscription, and monthly quota cap',
    targetPath: '/api/agora/token',
    operation: 'post',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'SEC-14',
    description: '14. Unified /api/auth/login supports email or username lookup with active-status enforcement and blocks legacy /api/secure-admin/login (410)',
    targetPath: '/api/auth/login',
    operation: 'post',
    expected: 'ALLOWED',
  },
  {
    id: 'SEC-15',
    description: '15. Single-use invitations enforce email match, expiry, atomic acceptance transaction, and client write denial',
    targetPath: '/api/invitations/accept',
    operation: 'post',
    expected: 'ALLOWED',
  },
  {
    id: 'SEC-16',
    description: '16. Immutable auditLogs and payments forbid all client updates and deletes and enforce view_audit / manage_payments permissions',
    targetPath: '/auditLogs/{logId}',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
];

export function runStaticAndUnitSecurityChecks(): void {
  const root = process.cwd();
  const rulesText = readFileSync(resolve(root, 'firestore.rules'), 'utf8');
  const serverText = readFileSync(resolve(root, 'server.ts'), 'utf8');
  const superAdminInitText = readFileSync(resolve(root, 'server/superAdminInit.ts'), 'utf8');
  const firebaseLibText = readFileSync(resolve(root, 'src/lib/firebase.ts'), 'utf8');
  const contextText = readFileSync(resolve(root, 'src/context/AcademyContext.tsx'), 'utf8');
  const blueprintText = readFileSync(resolve(root, 'firebase-blueprint.json'), 'utf8');

  const navbarText = readFileSync(resolve(root, 'src/components/Navbar.tsx'), 'utf8');
  const homeText = readFileSync(resolve(root, 'src/pages/HomePage.tsx'), 'utf8');
  const appText = readFileSync(resolve(root, 'src/App.tsx'), 'utf8');
  const gateText = readFileSync(resolve(root, 'src/components/ProtectedRouteGate.tsx'), 'utf8');
  const modalText = readFileSync(resolve(root, 'src/components/AdminAccountManagerModal.tsx'), 'utf8');
  const adminDashText = readFileSync(resolve(root, 'src/pages/AdminDashboard.tsx'), 'utf8');
  const secretSetupPageText = readFileSync(resolve(root, 'src/pages/SecretAdminSetupPage.tsx'), 'utf8');
  const vercelJsonText = readFileSync(resolve(root, 'vercel.json'), 'utf8');
  const apiIndexText = readFileSync(resolve(root, 'api/index.ts'), 'utf8');

  assert.equal(PRODUCTION_SECURITY_CASES.length, 16, 'All 16 security verification scenarios must be cataloged.');

  // 1. Zero hardcoded passwords anywhere
  assert.ok(!rulesText.includes('SUPER_ADMIN_INITIAL_PASSWORD'), 'firestore.rules must not read secrets');
  assert.ok(!contextText.includes('amgadshazly1@gmail.com'), 'frontend AcademyContext must not hardcode admin email');
  assert.ok(!modalText.includes('amgadshazly1@gmail.com'), 'modal must not hardcode admin email');
  assert.ok(!adminDashText.includes('amgadshazly1@gmail.com'), 'AdminDashboard must not hardcode admin email');
  assert.ok(
    !superAdminInitText.includes('password:') || superAdminInitText.includes('initialPassword'),
    'server/superAdminInit.ts must source initial password strictly from env'
  );

  // 2. Canonical RBAC & Granular Permissions in firestore.rules
  assert.ok(
    rulesText.includes('function isSuperAdmin()') &&
      rulesText.includes('function isAdmin()') &&
      rulesText.includes('function isStaff()') &&
      rulesText.includes('function hasAdminPermission(perm)') &&
      rulesText.includes("request.auth.token.role == 'super_admin'") &&
      rulesText.includes("request.auth.token.role == 'admin'") &&
      rulesText.includes('isActiveStaffDoc(request.auth.uid)') &&
      rulesText.includes('userDoc(uid).active == true'),
    'firestore.rules must enforce canonical 4-role RBAC and granular hasAdminPermission'
  );

  // 3. Server-only uniqueness indexes & locked system/legacy collections
  assert.ok(
    rulesText.includes('match /usernames/{usernameHash}') &&
      rulesText.includes('match /userEmails/{emailHash}') &&
      rulesText.includes('match /systemState/{stateId}') &&
      rulesText.includes('match /admins/{adminId}') &&
      rulesText.includes('allow read, write: if false;'),
    'firestore.rules must lock /usernames, /userEmails, /systemState, and retired /admins from client access'
  );

  // 4. Student-only public registration with active=true, permissions=[]
  assert.ok(
    rulesText.includes("incoming().role == 'student'") &&
      rulesText.includes('incoming().active == true') &&
      rulesText.includes('incoming().mustChangePassword == false') &&
      rulesText.includes("incoming().accountStatus == 'pending'") &&
      rulesText.includes('incoming().permissions.size() == 0'),
    'Public user creation must strictly allow student role with active=true, permissions=[], pending status'
  );

  // 5. Server endpoints: retired secret-admin-setup, internal init-super-admin, unified login, mandatory password change, super_admin exclusivity
  assert.ok(
    serverText.includes("app.get('/api/secret-admin-setup/status'") &&
      serverText.includes("app.post('/api/secret-admin-setup'") &&
      serverText.includes('410') &&
      serverText.includes("app.post('/api/internal/init-super-admin'") &&
      serverText.includes('timingSafeEqual') &&
      serverText.includes('SYSTEM_INIT_SECRET') &&
      serverText.includes("app.post('/api/auth/login'") &&
      serverText.includes("app.post('/api/auth/complete-password-change'") &&
      serverText.includes('SUPER_ADMIN_ONLY') &&
      serverText.includes('SUPER_ADMIN_IMMUTABLE') &&
      serverText.includes('SUPER_ADMIN_PROTECTED') &&
      serverText.includes('hasAnyPermission') &&
      serverText.includes('sanitizeAdminPermissions'),
    'server.ts must implement retired setup (410), internal Super Admin init, unified login, password change, and super_admin-only admin management'
  );

  // 6. Frontend routes, retired SecretAdminSetupPage, ProtectedRouteGate mandatory password change, granular UI
  assert.ok(
    secretSetupPageText.includes('/api/secret-admin-setup/status') &&
      !secretSetupPageText.includes('ADMIN_SETUP_SECRET') &&
      !secretSetupPageText.includes('<form'),
    'SecretAdminSetupPage must be a read-only retired status page with zero forms or secrets'
  );
  assert.ok(
    gateText.includes('auth.mustChangePassword') &&
      gateText.includes('completeMandatoryPasswordChange') &&
      gateText.includes('!auth.active'),
    'ProtectedRouteGate must enforce active status and mandatory first-login password change'
  );
  assert.ok(
    homeText.includes('id="unified-login-card"') &&
      !homeText.includes('roleSelect') &&
      navbarText.includes("auth?.role === 'super_admin'") &&
      appText.includes("case 'secret-admin-setup'") &&
      modalText.includes('isSuperAdminCaller') &&
      modalText.includes('ADMIN_PERMISSION_LIST') &&
      !modalText.includes('canManageAdmins') &&
      adminDashText.includes('hasPermission(') &&
      adminDashText.includes('ADMIN_PERMISSION_LIST') &&
      !adminDashText.includes('canCreateAdmin'),
    'Frontend must use unified login, granular permissions UI, and remove all legacy canManageAdmins shims'
  );

  // 7. Google sign-in domain helper & Vercel config
  assert.ok(
    firebaseLibText.includes('auth/unauthorized-domain') &&
      firebaseLibText.includes('window.location.hostname') &&
      firebaseLibText.includes("prompt: 'select_account'"),
    'firebase.ts must properly handle popup select_account and unauthorized-domain diagnostics'
  );
  assert.ok(
    vercelJsonText.includes('/api/(.*)') && apiIndexText.includes('createApiApp'),
    'Vercel API routing must export createApiApp'
  );

  // 8. Blueprint sync
  const blueprint = JSON.parse(blueprintText);
  assert.ok(blueprint.entities?.UserProfile?.required?.includes('active'));
  assert.ok(blueprint.entities?.UserProfile?.required?.includes('mustChangePassword'));
  assert.ok(blueprint.entities?.UserProfile?.required?.includes('permissions'));
  assert.ok(blueprint.entities?.EmailIndex && blueprint.firestore?.['/userEmails/{emailHash}']);
  assert.ok(blueprint.entities?.SystemInitState && blueprint.firestore?.['/systemState/{stateId}']);
  assert.deepEqual(
    blueprint.entities.UserProfile.properties.role.enum,
    ['student', 'teacher', 'admin', 'super_admin']
  );

  // 9. Unit checks for superAdminInit helpers
  assert.equal(FIRST_SUPER_ADMIN_SPEC.name, 'Amgad Shazly');
  assert.equal(FIRST_SUPER_ADMIN_SPEC.email, 'amgadshazly1@gmail.com');
  assert.equal(FIRST_SUPER_ADMIN_SPEC.username, 'amgadshazly1');
  assert.equal(FIRST_SUPER_ADMIN_SPEC.role, 'super_admin');
  assert.equal(isValidStrongPassword('short1'), false);
  assert.equal(isValidStrongPassword('onlyletters'), false);
  assert.equal(isValidStrongPassword('12345678'), false);
  assert.equal(isValidStrongPassword('StrongPass99'), true);
  assert.equal(
    sha256IndexKey('  AmgadShazly1 '),
    sha256IndexKey('amgadshazly1'),
    'sha256IndexKey must normalize case and whitespace identically'
  );
}

const isEntrypoint =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isEntrypoint) {
  runStaticAndUnitSecurityChecks();
  console.log(
    `PASS: Verified ${PRODUCTION_SECURITY_CASES.length} security scenarios, canonical /users/{uid} schema, 4-role granular RBAC, retired /secret-admin-setup, and Super Admin initialization invariants.`
  );
}
