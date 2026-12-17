# Security Specification — أكاديمية اقرأ ورتّل (Production)

## 1. Data Invariants & RBAC Laws
1. **No Self-Assigned Admin or Auto-Approval**:
   - `/admins/{adminId}` is only writable by an existing verified admin (`request.auth.token.admin == true || request.auth.token.role == 'admin' || exists(/admins/{uid})`) or the one-time Firebase Admin SDK CLI bootstrap (`scripts/bootstrap-admin.ts`). No admin email or password is ever hardcoded in source code.
   - Both new **student** and **teacher** self-registrations in `/users/{uid}` MUST set `accountStatus == 'pending'` and `role in ['student', 'teacher']`. Neither students nor teachers can set `role == 'admin'` or approve/unsuspend their own accounts.
2. **Teacher Pending Approval**:
   - Creating `/teacherApplications/{uid}` enforces `status == 'pending_interview'` and atomically notifies the administrator in `/notifications/{notificationId}`. Teachers cannot modify `status` or access admin documents or unassigned students.
3. **Enrollment & Per-Course Subscription Isolation**:
   - Creating `/enrollments/{id}` enforces `status == 'pending_review'`, `paymentStatus == 'unpaid'`, `lessonsCompleted == 0`, `assignedTeacherId == ''`, `accessActive == false`, no pre-set `subscriptionStartAt`/`subscriptionExpiresAt`, and exact course quotas (`10` for `noor-albayan` and `tuhfat-alatfal`, `8` for monthly `tajweed-correction`), and rejects any suspended user.
   - Authoritative per-course access is tracked in `/courseAccess/{studentId}__{courseId}` (writable only by Admins; teachers may only decrement `remainingLessons` by `1` during lesson completion for their assigned active student, transitioning `status` to `'expired'` only when `remainingLessons` reaches `0`).
   - Subscribing to one course (e.g. `noor-albayan`) NEVER unlocks another course (`tuhfat-alatfal` or `tajweed-correction`).
   - Protected `/courses/{courseId}/materials/{materialId}` documents require `isAdmin()`, `isApprovedTeacherForCourse(uid, courseId)`, or `hasActiveCourseAccess(uid, courseId)` (`accountStatus == 'approved'`, `status == 'active'`, `paymentStatus == 'paid_manual'`, `remainingLessons > 0`, `startsAt <= request.time`, and `expiresAt == null || expiresAt > request.time`).
4. **PII Isolation & Atomic Batch Registration**:
   - Emails, phones, and learning levels inside `/users/{uid}/private/{infoId}` are readable only by the owner or an Admin.
   - Creating `/users/{uid}` and `/users/{uid}/private/info` in the same atomic `writeBatch` uses `existsAfter(/users/$(userId))` so first-time enrollment/profile creation succeeds cleanly without relaxing ownership checks.
5. **Immutable Audit Trail, Notifications & Manual Payments**:
   - `/auditLogs/{id}` and `/payments/{id}` can only be created by verified Admins and can never be updated or deleted. No online payment gateway exists.
   - `/notifications/{id}` enforces recipient isolation (`isAdmin()` for admin alerts; `recipientUid == request.auth.uid` for personal alerts), and non-admins can only create admin-bound notifications for their own `teacher_application` or `enrollment_request` verified via `existsAfter()`.
6. **Lesson Terminal Lock & Video Room Security**:
   - Pending or suspended users cannot read `/lessons/{id}` or join `/lessons/{id}/participants/*`.
   - Students can only join `/lessons/{id}/participants/*` when `hasActiveCourseAccess(uid, courseId)` holds.
   - Once a lesson reaches `status == 'completed'`, teachers cannot alter it; only an Admin can override.
7. **Server-Side Verification (`POST /api/agora/token` & `/api/agora/usage`)**:
   - Verifies Firebase ID token (`email_verified == true`) and Custom Claims / `/admins/{uid}`, checks `/users/{uid}.accountStatus == 'approved'`, checks teacher approval (`/teacherApplications/{uid}.status == 'approved'`), checks student's `/enrollments/{enrollmentId}` and `/courseAccess/{uid}__{courseId}` (`status == 'active'`, `paymentStatus == 'paid_manual'`, `remainingLessons > 0`, non-expired `expiresAt > now`), enforces `monthlyLimitMinutes <= 10000`, and keeps `AGORA_APP_CERTIFICATE` strictly server-side.
8. **Strict Timestamps**:
   - All `createdAt` / `updatedAt` / `startedAt` / `endedAt` / `reviewedAt` fields must equal `request.time`.
9. **Private Quran Memorization & Bookmarks**:
   - General 114-Surah Quran reading is public. Memorization progress (`/users/{uid}/quranProgress`), reading state (`quranState`), bookmarks (`quranBookmarks`), and revision logs (`quranRevisions`) are strictly readable and writable only by the owner (`request.auth.uid == uid`) or an Admin.
10. **Zero Demo / Test Artifacts**:
    - No demo accounts, demo bypasses, or hardcoded credentials exist in production rules, backend, or frontend.

## 2. Adversarial Payloads Matrix (Must All Return PERMISSION_DENIED)
1. **Admin Privilege Escalation on Signup**: `POST /users/{uid}` with `{ role: "admin", accountStatus: "approved" }` -> Rejected.
2. **Student Self-Approval Bypass**: `POST /users/{uid}` with `{ role: "student", accountStatus: "approved" }` or `PATCH /users/{uid}` setting `accountStatus: "approved"` -> Rejected.
3. **Self-Creation of Admin Marker**: `POST /admins/{uid}` by non-admin -> Rejected.
4. **Teacher Self-Approval**: `PATCH /teacherApplications/{uid}` setting `status: "approved"` -> Rejected.
5. **Student Self-Assignment & Free Quota Bypass**: `POST /enrollments/{id}` with `paymentStatus: "paid_manual"` or `remainingLessons: 99`, or `POST /courseAccess/{uid}__{courseId}` by non-admin -> Rejected.
6. **Cross-Course Content Access**: Student with active `noor-albayan` subscription attempting `GET /courses/tuhfat-alatfal/materials/*` -> Rejected.
7. **Expired / Suspended Subscription Access**: Student whose `courseAccess` has `expiresAt <= request.time` or `status == 'suspended'` or `remainingLessons == 0` reading `/courses/{courseId}/materials/*` or joining `/lessons/{id}/participants/{uid}` -> Rejected.
8. **Pending Student Blocked from Classroom & Materials**: Student with `users/{uid}.accountStatus == 'pending'` attempting to read `/lessons` or `/courses/{courseId}/materials/*` -> Rejected.
9. **Ghost Field Injection (Shadow Update)**: `PATCH /users/{uid}` with `{ displayName: "Ali", isAdmin: true }` -> Rejected.
10. **Unverified User / Claim Spoofing**: `email_verified == false` or forged notification/enrollment -> Rejected.
11. **Cross-User PII & Quran Data Read**: Student A calling `GET /users/{studentB}/private/info` or `/users/{studentB}/quranBookmarks/*` -> Rejected.
12. **Post-Completion Grade Tampering**: Teacher updating `/lessons/{id}` when `existing().status == 'completed'` -> Rejected.
13. **Agora Free-Tier Quota Bypass**: Non-admin user raising `monthlyLimitMinutes > 10000` or lowering `usedMinutes` in `/agoraUsage/{monthKey}` -> Rejected.
14. **Notification Spoofing**: Non-admin reading admin `/notifications` or creating fake `teacher_approved` notifications -> Rejected.
