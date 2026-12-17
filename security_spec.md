# Security Specification — أكاديمية اقرأ ورتّل (Production)

## 1. Data Invariants & RBAC Laws
1. **Unified Login, Role Hierarchy & No Self-Assigned Privilege**:
   - All users (`student`, `teacher`, `manager`, and preserved Super Admin `admin`) authenticate exclusively through the single unified login interface on the homepage. Role is resolved strictly from verified Firebase Custom Claims and trusted Firestore records—never from email text/domain, form fields, URL parameters, or `localStorage`.
   - `/admins/{adminId}` (Super Admin registry) is writable only by a verified Super Admin (`request.auth.token.superAdmin == true || request.auth.token.admin == true || request.auth.token.role == 'admin' || exists(/admins/{uid})`) or the CLI bootstrap (`scripts/bootstrap-admin.ts`). Ordinary `manager` accounts cannot create, modify, suspend, or delete Super Admin accounts and can never assign `admin`/`superAdmin` privileges.
   - Public registration in `/users/{uid}` MUST set `role == 'student'` and `accountStatus == 'pending'`. Public registration of `teacher`, `manager`, or `admin` is strictly prohibited.
   - Only Super Admins or explicitly authorized managers (`canManageManagers == true`) may create or invite ordinary `manager` accounts; ordinary managers may create/invite `teacher` accounts and manage students, courses, groups, enrollments, schedules, attendance, and authorized payment records.
2. **Direct Provisioning & Single-Use Expiring Invitations**:
   - Direct creation of `teacher` / authorized `manager` accounts runs exclusively on the trusted backend (`firebase-admin`) and supports secure Firebase password setup links (`generatePasswordResetLink`).
   - `/accountInvitations/{inviteId}` stores only SHA-256 hashes of cryptographically random single-use tokens (`tokenHash`), target `email`, `role` (`teacher` or `manager`), `expiresAt`, and `status` (`pending | accepted | revoked | expired`). Direct client writes are denied (`allow write: if false`). Acceptance runs atomically in a server transaction after verifying the caller's verified email matches the invited email.
3. **Enrollment & Per-Course Subscription Isolation**:
   - Creating `/enrollments/{id}` enforces `status == 'pending_review'`, `paymentStatus == 'unpaid'`, `lessonsCompleted == 0`, `assignedTeacherId == ''`, `accessActive == false`, no pre-set `subscriptionStartAt`/`subscriptionExpiresAt`, and exact course quotas (`10` for `noor-albayan` and `tuhfat-alatfal`, `8` for monthly `tajweed-correction`), and rejects any suspended user.
   - Authoritative per-course access is tracked in `/courseAccess/{studentId}__{courseId}` (writable by Admins/Managers; teachers may only decrement `remainingLessons` by `1` during lesson completion for their assigned active student, transitioning `status` to `'expired'` only when `remainingLessons` reaches `0`).
   - Subscribing to one course (e.g. `noor-albayan`) NEVER unlocks another course (`tuhfat-alatfal` or `tajweed-correction`).
   - Protected `/courses/{courseId}/materials/{materialId}` documents require `isManagerOrAdmin()`, `isApprovedTeacherForCourse(uid, courseId)`, or `hasActiveCourseAccess(uid, courseId)`.
4. **PII Isolation & Atomic Batch Registration**:
   - Emails, phones, and learning levels inside `/users/{uid}/private/{infoId}` are readable only by the owner or an authorized Manager/Super Admin (with Super Admin private info restricted from ordinary managers).
   - Creating `/users/{uid}` and `/users/{uid}/private/info` in the same atomic `writeBatch` uses `existsAfter(/users/$(userId))`.
5. **Immutable Audit Trail, Notifications & Manual Payments**:
   - `/auditLogs/{id}` and `/payments/{id}` can only be created by verified Managers/Super Admins (or trusted backend Admin SDK) and can never be updated or deleted. No online payment gateway exists.
   - `/notifications/{id}` enforces recipient isolation (`isManagerOrAdmin()` for admin alerts; `recipientUid == request.auth.uid` for personal alerts), and non-admins can only create admin-bound notifications for their own `enrollment_request` verified via `existsAfter()`.
6. **Lesson Terminal Lock & Video Room Security**:
   - Pending or suspended users cannot read `/lessons/{id}` or join `/lessons/{id}/participants/*`.
   - Students can only join `/lessons/{id}/participants/*` when `hasActiveCourseAccess(uid, courseId)` holds.
   - Once a lesson reaches `status == 'completed'`, teachers cannot alter it; only a Manager/Super Admin can override.
7. **Server-Side Verification (`POST /api/agora/token` & `/api/agora/usage`)**:
   - Verifies Firebase ID token (`email_verified == true`) and Custom Claims / `/admins/{uid}`, checks `/users/{uid}.accountStatus == 'approved'`, checks teacher approval (`/teacherApplications/{uid}.status == 'approved'`), checks student's `/enrollments/{enrollmentId}` and `/courseAccess/{uid}__{courseId}`, enforces `monthlyLimitMinutes <= 10000`, and keeps `AGORA_APP_CERTIFICATE` strictly server-side.
8. **Strict Timestamps**:
   - All `createdAt` / `updatedAt` / `startedAt` / `endedAt` / `reviewedAt` fields must equal `request.time` on client writes.
9. **Private Quran Memorization & Bookmarks**:
   - General 114-Surah Quran reading is public. Memorization progress, reading state, bookmarks, and revision logs under `/users/{uid}` are strictly readable and writable only by the owner (`request.auth.uid == uid`) or a Manager/Super Admin.
10. **Zero Demo / Test Artifacts**:
    - No demo accounts, demo bypasses, or hardcoded credentials exist in production rules, backend, or frontend.

## 2. Adversarial Payloads Matrix (Must All Return PERMISSION_DENIED)
1. **Privilege Escalation on Public Signup**: `POST /users/{uid}` with `{ role: "teacher" | "manager" | "admin", accountStatus: "approved" }` -> Rejected.
2. **Student Self-Approval Bypass**: `POST /users/{uid}` with `{ role: "student", accountStatus: "approved" }` or `PATCH /users/{uid}` setting `accountStatus: "approved"` -> Rejected.
3. **Self-Creation of Admin Marker**: `POST /admins/{uid}` by student, teacher, or ordinary manager -> Rejected.
4. **Ordinary Manager Escalation / Privileged Account Tampering**: Ordinary manager attempting to assign `admin`/`superAdmin`, create a manager without `canManageManagers`, or modify/delete a Super Admin -> Rejected (`403`).
5. **Invitation Replay / Expired / Wrong-Email Acceptance**: Reusing a consumed invitation token, using an expired token, or accepting with an unverified or mismatched email -> Rejected (`400`/`403`/`409`/`410`).
6. **Student Self-Assignment & Free Quota Bypass**: `POST /enrollments/{id}` with `paymentStatus: "paid_manual"` or `remainingLessons: 99`, or `POST /courseAccess/{uid}__{courseId}` by non-admin/non-manager -> Rejected.
7. **Cross-Course Content Access**: Student with active `noor-albayan` subscription attempting `GET /courses/tuhfat-alatfal/materials/*` -> Rejected.
8. **Expired / Suspended Subscription Access**: Student whose `courseAccess` has `expiresAt <= request.time` or `status == 'suspended'` or `remainingLessons == 0` reading `/courses/{courseId}/materials/*` or joining `/lessons/{id}/participants/{uid}` -> Rejected.
9. **Pending Student Blocked from Classroom & Materials**: Student with `users/{uid}.accountStatus == 'pending'` attempting to read `/lessons` or `/courses/{courseId}/materials/*` -> Rejected.
10. **Ghost Field Injection (Shadow Update)**: `PATCH /users/{uid}` with `{ displayName: "Ali", isAdmin: true }` or `{ canManageManagers: true }` -> Rejected.
11. **Unverified User / Claim Spoofing**: `email_verified == false` or forged notification/enrollment -> Rejected.
12. **Cross-User PII & Quran Data Read**: Student A calling `GET /users/{studentB}/private/info` or `/users/{studentB}/quranBookmarks/*` -> Rejected.
13. **Post-Completion Grade Tampering**: Teacher updating `/lessons/{id}` when `existing().status == 'completed'` -> Rejected.
14. **Agora Free-Tier Quota Bypass**: Non-admin/non-manager user raising `monthlyLimitMinutes > 10000` or lowering `usedMinutes` in `/agoraUsage/{monthKey}` -> Rejected.

