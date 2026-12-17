# Security Specification — أكاديمية اقرأ ورتّل

## 1. Data Invariants & RBAC Laws
1. **No Self-Assigned Admin**: `/admins/{adminId}` is only writable by an existing verified admin (`amgadshazly2@gmail.com` or an existing `/admins/{uid}` holder). Standard users can only create `/users/{uid}` with `role` in `['student', 'teacher']`.
2. **Teacher Pending Approval**: A user creating a `/teacherApplications/{uid}` document must set `status == 'pending_interview'` and cannot modify `status`. Only an Admin can change `status` to `'approved'`.
3. **Enrollment Business Rules & Quota Integrity**: Creating `/enrollments/{id}` enforces `status == 'pending_review'`, `paymentStatus == 'unpaid'`, `lessonsCompleted == 0`, `assignedTeacherId == ''`, and exact lesson quota: `10` for `noor-albayan` and `tuhfat-alatfal`, `8` for monthly `tajweed-correction`.
4. **PII Isolation**: Emails, phones, and learning levels inside `/users/{uid}/private/{infoId}` are readable only by the owner or an Admin.
5. **Immutable Audit Trail & Payments**: `/auditLogs/{id}` and `/payments/{id}` can only be created by verified Admins and can never be updated or deleted.
6. **Lesson Terminal Lock & Channel Isolation**: Only the assigned teacher, authorized students (`studentId` or in `studentIds`), and Admins can read `/lessons/{id}`, `/lessons/{id}/participants/*`, or `/lessons/{id}/attendance/*`. Once a lesson reaches `status == 'completed'`, teachers cannot alter it; only an Admin can override.
7. **Server-Side Agora Token & Free-Tier Cap**: `/api/agora/token` verifies Firebase ID token (`email_verified == true`), authorizes against `/lessons/{id}` via caller Bearer identity, enforces `monthlyLimitMinutes <= 10000`, and keeps `AGORA_APP_CERTIFICATE` strictly server-side.
8. **Strict Timestamps**: All `createdAt` / `updatedAt` / `startedAt` / `endedAt` / `reviewedAt` fields must equal `request.time`.
9. **Private Quran Memorization & Bookmarks**: `/users/{uid}/quranProgress`, `/users/{uid}/quranState`, `/users/{uid}/quranBookmarks`, and `/users/{uid}/quranRevisions` are strictly readable and writable only by the owner (`request.auth.uid == uid`) or an Admin, with bounded field sizes and strict `uid` ownership checks.
10. **Demo Account Isolation**: Demo accounts (`student@iqraarattil.com`, `teacher@iqraarattil.com`) can never become admins, cannot access `/admins`, `/auditLogs`, `/payments`, or `/inquiries`, cannot mutate `/agoraUsage`, and are isolated via `isDemo == true` so production users and demo users never cross-read each other's records.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Admin Privilege Escalation on Signup**: `POST /users/{uid}` with `{ role: "admin", accountStatus: "approved" }` -> Rejected (`role` must be `'student'` or `'teacher'`).
2. **Self-Creation of Admin Marker**: `POST /admins/{uid}` by non-admin user -> Rejected (`isAdmin()` required).
3. **Teacher Self-Approval**: `PATCH /teacherApplications/{uid}` by teacher updating `{ status: "approved" }` -> Rejected.
4. **Student Self-Assignment & Free Quota Bypass**: `POST /enrollments/{id}` with `{ status: "approved_assigned", paymentStatus: "paid_manual", remainingLessons: 99 }` -> Rejected.
5. **Ghost Field Injection (Shadow Update)**: `PATCH /users/{uid}` with `{ displayName: "Ali", isAdmin: true }` -> Rejected (`keys().hasOnly(...)` + `affectedKeys().hasOnly(...)`).
6. **Email Spoofing Without Verification**: Request with `email == "amgadshazly2@gmail.com"` and `email_verified == false` -> Rejected (`isVerifiedUser()` requires `email_verified == true`).
7. **Cross-User PII & Quran Data Read**: Student A calling `GET /users/{studentB}/private/info` or `/users/{studentB}/quranBookmarks/*` -> Rejected.
8. **Unscoped List Query Scraping**: Student calling `list` on `/enrollments` or `/lessons` without scoping -> Rejected.
9. **Post-Completion Grade Tampering**: Teacher updating `/lessons/{id}` when `existing().status == 'completed'` -> Rejected.
10. **Unauthorized Classroom Entry & Fake Self-Attendance**: Unenrolled user joining `/lessons/{id}/participants/{uid}`, or enrolled student marking self `attendance` as `'present'` -> Rejected.
11. **Agora Free-Tier Quota Bypass**: Non-admin user updating `monthlyLimitMinutes` in `/agoraUsage/{monthKey}` or lowering `usedMinutes` -> Rejected.
12. **Client Timestamp Forgery & ID Poisoning**: Document ID > 128 chars or containing invalid symbols (`../../bad`), or `createdAt != request.time` -> Rejected.
13. **Demo Isolation Breach**: Demo user reading non-demo `/enrollments/{id}` or `/lessons/{id}`, or attempting to write `/admins/{uid}` or `/payments/{id}` -> Rejected.
