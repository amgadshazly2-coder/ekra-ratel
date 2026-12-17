# Security Specification — أكاديمية اقرأ ورتّل (Production)

## 1. Data Invariants & 4-Role Granular RBAC Laws
1. **Canonical `/users/{uid}` Schema & Zero Passwords in Firestore**:
   - Every account document in `/users/{uid}` is keyed by the real Firebase Auth `uid` and stores `{ uid, name, username?, email, role, active, mustChangePassword, permissions, accountStatus, createdAt, updatedAt }`.
   - Passwords are NEVER stored in Firestore. Initial and temporary passwords are handled solely in Firebase Authentication.
   - Server-only SHA-256 uniqueness indexes `/usernames/{sha256}` and `/userEmails/{sha256}` deny all client reads and writes (`allow read, write: if false;`), preventing duplicate usernames or emails via atomic Admin SDK transactions.
2. **Independent Server-Only First Super Admin Initialization**:
   - Public web forms and homepage loads NEVER trigger Super Admin creation.
   - `/secret-admin-setup` is permanently retired (GET status returns `{ retired: true }`; `POST /api/secret-admin-setup` returns `410 GONE`).
   - The first `super_admin` (`Amgad Shazly`, `amgadshazly1@gmail.com`, `amgadshazly1`) is provisioned once via `scripts/init-super-admin.ts` (`npm run init:super-admin`) or `POST /api/internal/init-super-admin` guarded by `SYSTEM_INIT_SECRET` (`crypto.timingSafeEqual`). Initial password comes strictly from `process.env.SUPER_ADMIN_INITIAL_PASSWORD` and `mustChangePassword` starts `true`, sealed atomically in `/systemState/superAdminInit`.
3. **Mandatory First-Login Password Change & Unified Login**:
   - All roles sign in exclusively through `#unified-login-card` (`email + password`, `username + password` via `POST /api/auth/login`, or Google Sign-In).
   - Accounts with `active: false` or `accountStatus: 'suspended'` are denied access on both `/api/auth/login` and client route gates.
   - Accounts with `mustChangePassword: true` are blocked by `ProtectedRouteGate` until they complete `POST /api/auth/complete-password-change`, which verifies their current password, updates Firebase Auth password, clears `mustChangePassword` in custom claims and Firestore, and revokes old refresh tokens.
4. **Strict 4-Role Hierarchy & Granular Admin Permissions**:
   - **Public Registration**: `/users/{uid}` client creation strictly requires `role == 'student'`, `active == true`, `mustChangePassword == false`, `permissions == []`, and `accountStatus == 'pending'`.
   - **Super Admin Exclusivity**: Only a verified `super_admin` (`token.role == 'super_admin'` AND active `/users/{uid}.role == 'super_admin'`) may create, edit, suspend, reset password, invite, or delete `admin` accounts or assign granular permissions (`manage_students`, `manage_teachers`, `manage_courses`, `manage_enrollments`, `manage_payments`, `manage_schedule`, `manage_inquiries`, `manage_accounts`, `view_audit`, `manage_settings`).
   - **Ordinary Admin**: Restricted strictly to sections and server endpoints authorized by their `permissions` array; cannot modify `admin` or `super_admin` accounts (`403 SUPER_ADMIN_ONLY` / `SUPER_ADMIN_PROTECTED`).
   - **Teacher & Student Isolation**: Teachers only access assigned enrollments, students, and courses; students only access their own data and active, non-expired `courseAccess` materials.
5. **Single-Use Invitations, Enrollments, Video Rooms & Audit Trail**:
   - `/accountInvitations/{inviteId}` stores only SHA-256 `tokenHash` (`allow write: if false`). Acceptance runs atomically via `/api/invitations/accept`.
   - `/auditLogs/{id}` and `/payments/{id}` are append-only (`allow update, delete: if false`).
   - `/api/agora/token` verifies Firebase ID token, active status, teacher approval or active per-course subscription, and enforces the 10,000-minute monthly cap.
