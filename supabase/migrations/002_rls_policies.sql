-- ============================================================================
-- «اقرأ ورتّل» — Row Level Security (RLS) Policies
-- Migration 002: Strict least-privilege access for 'teacher' and 'student'
-- ============================================================================

-- Helper functions (SECURITY DEFINER with pinned search_path)
create or replace function public.is_approved_teacher()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and lower(btrim(role)) = 'teacher'
      and lower(btrim(account_status)) = 'approved'
  );
$$;

create or replace function public.is_approved_student()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and lower(btrim(role)) = 'student'
      and lower(btrim(account_status)) = 'approved'
  );
$$;

-- Enable RLS on ALL 20 tables
alter table public.profiles enable row level security;
alter table public.teacher_student_relationships enable row level security;
alter table public.teacher_invitations enable row level security;
alter table public.student_approval_logs enable row level security;
alter table public.courses enable row level security;
alter table public.course_materials enable row level security;
alter table public.enrollments enable row level security;
alter table public.course_access enable row level security;
alter table public.lessons enable row level security;
alter table public.lesson_participants enable row level security;
alter table public.lesson_attendance enable row level security;
alter table public.manual_payments enable row level security;
alter table public.contact_inquiries enable row level security;
alter table public.notifications enable row level security;
alter table public.quran_progress enable row level security;
alter table public.quran_state enable row level security;
alter table public.quran_bookmarks enable row level security;
alter table public.quran_revisions enable row level security;
alter table public.agora_usage enable row level security;
alter table public.audit_logs enable row level security;

-- ----------------------------------------------------------------------------
-- 1. profiles
-- ----------------------------------------------------------------------------
drop policy if exists "profiles_select_self" on public.profiles;
create policy "profiles_select_self" on public.profiles
  for select using (id = auth.uid());

drop policy if exists "profiles_select_teacher" on public.profiles;
create policy "profiles_select_teacher" on public.profiles
  for select using (public.is_approved_teacher());

drop policy if exists "profiles_select_assigned_teacher_for_student" on public.profiles;
create policy "profiles_select_assigned_teacher_for_student" on public.profiles
  for select using (
    public.is_approved_student()
    and lower(btrim(role)) = 'teacher'
    and lower(btrim(account_status)) = 'approved'
    and exists (
      select 1 from public.teacher_student_relationships r
      where r.teacher_id = profiles.id
        and r.student_id = auth.uid()
        and r.status = 'active'
    )
  );

-- Privileged fields are additionally protected by trigger prevent_profile_privilege_escalation
drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self" on public.profiles
  for update using (id = auth.uid())
  with check (id = auth.uid());

-- ----------------------------------------------------------------------------
-- 2. teacher_student_relationships
-- ----------------------------------------------------------------------------
drop policy if exists "tsr_select_teacher" on public.teacher_student_relationships;
create policy "tsr_select_teacher" on public.teacher_student_relationships
  for select using (public.is_approved_teacher());

drop policy if exists "tsr_select_student_own" on public.teacher_student_relationships;
create policy "tsr_select_student_own" on public.teacher_student_relationships
  for select using (public.is_approved_student() and student_id = auth.uid());

drop policy if exists "tsr_manage_teacher" on public.teacher_student_relationships;
create policy "tsr_manage_teacher" on public.teacher_student_relationships
  for all using (public.is_approved_teacher())
  with check (public.is_approved_teacher());

-- ----------------------------------------------------------------------------
-- 3. teacher_invitations (read/revoke only by approved teachers; tokens hashed)
-- ----------------------------------------------------------------------------
drop policy if exists "teacher_inv_select_teacher" on public.teacher_invitations;
create policy "teacher_inv_select_teacher" on public.teacher_invitations
  for select using (public.is_approved_teacher());

drop policy if exists "teacher_inv_update_teacher" on public.teacher_invitations;
create policy "teacher_inv_update_teacher" on public.teacher_invitations
  for update using (public.is_approved_teacher())
  with check (public.is_approved_teacher());

-- ----------------------------------------------------------------------------
-- 4. student_approval_logs
-- ----------------------------------------------------------------------------
drop policy if exists "sal_select_teacher" on public.student_approval_logs;
create policy "sal_select_teacher" on public.student_approval_logs
  for select using (public.is_approved_teacher());

-- ----------------------------------------------------------------------------
-- 5. courses (public catalog read; approved teachers can update)
-- ----------------------------------------------------------------------------
drop policy if exists "courses_public_read" on public.courses;
create policy "courses_public_read" on public.courses
  for select using (true);

drop policy if exists "courses_manage_teacher" on public.courses;
create policy "courses_manage_teacher" on public.courses
  for all using (public.is_approved_teacher())
  with check (public.is_approved_teacher());

-- ----------------------------------------------------------------------------
-- 6. course_materials (protected: approved teachers OR actively enrolled students)
-- ----------------------------------------------------------------------------
drop policy if exists "materials_select_teacher" on public.course_materials;
create policy "materials_select_teacher" on public.course_materials
  for select using (public.is_approved_teacher());

drop policy if exists "materials_select_enrolled_student" on public.course_materials;
create policy "materials_select_enrolled_student" on public.course_materials
  for select using (
    published = true
    and public.is_approved_student()
    and exists (
      select 1 from public.course_access ca
      where ca.student_id = auth.uid()
        and ca.course_id = course_materials.course_id
        and ca.access_status = 'active'
        and (ca.expires_at is null or ca.expires_at > timezone('utc', now()))
    )
  );

drop policy if exists "materials_manage_teacher" on public.course_materials;
create policy "materials_manage_teacher" on public.course_materials
  for all using (public.is_approved_teacher())
  with check (public.is_approved_teacher());

-- ----------------------------------------------------------------------------
-- 7. enrollments
-- ----------------------------------------------------------------------------
drop policy if exists "enrollments_select_teacher" on public.enrollments;
create policy "enrollments_select_teacher" on public.enrollments
  for select using (public.is_approved_teacher());

drop policy if exists "enrollments_select_student_own" on public.enrollments;
create policy "enrollments_select_student_own" on public.enrollments
  for select using (public.is_approved_student() and student_id = auth.uid());

drop policy if exists "enrollments_insert_student_own" on public.enrollments;
create policy "enrollments_insert_student_own" on public.enrollments
  for insert with check (
    public.is_approved_student()
    and student_id = auth.uid()
    and status = 'pending'
    and payment_status = 'unpaid'
  );

drop policy if exists "enrollments_manage_teacher" on public.enrollments;
create policy "enrollments_manage_teacher" on public.enrollments
  for update using (public.is_approved_teacher())
  with check (public.is_approved_teacher());

-- ----------------------------------------------------------------------------
-- 8. course_access
-- ----------------------------------------------------------------------------
drop policy if exists "course_access_select_teacher" on public.course_access;
create policy "course_access_select_teacher" on public.course_access
  for select using (public.is_approved_teacher());

drop policy if exists "course_access_select_student_own" on public.course_access;
create policy "course_access_select_student_own" on public.course_access
  for select using (public.is_approved_student() and student_id = auth.uid());

drop policy if exists "course_access_manage_teacher" on public.course_access;
create policy "course_access_manage_teacher" on public.course_access
  for all using (public.is_approved_teacher())
  with check (public.is_approved_teacher());

-- ----------------------------------------------------------------------------
-- 9. lessons
-- ----------------------------------------------------------------------------
drop policy if exists "lessons_select_teacher" on public.lessons;
create policy "lessons_select_teacher" on public.lessons
  for select using (public.is_approved_teacher());

drop policy if exists "lessons_select_student_own" on public.lessons;
create policy "lessons_select_student_own" on public.lessons
  for select using (
    public.is_approved_student()
    and (student_id = auth.uid() or auth.uid() = any(student_ids))
  );

drop policy if exists "lessons_manage_teacher" on public.lessons;
create policy "lessons_manage_teacher" on public.lessons
  for all using (public.is_approved_teacher())
  with check (public.is_approved_teacher());

-- ----------------------------------------------------------------------------
-- 10. lesson_participants
-- ----------------------------------------------------------------------------
drop policy if exists "participants_select_authorized" on public.lesson_participants;
create policy "participants_select_authorized" on public.lesson_participants
  for select using (
    public.is_approved_teacher()
    or (
      public.is_approved_student()
      and exists (
        select 1 from public.lessons l
        where l.id = lesson_participants.lesson_id
          and (l.student_id = auth.uid() or auth.uid() = any(l.student_ids))
      )
    )
  );

drop policy if exists "participants_upsert_self" on public.lesson_participants;
create policy "participants_upsert_self" on public.lesson_participants
  for insert with check (
    user_id = auth.uid()
    and (
      (public.is_approved_teacher() and role = 'teacher')
      or (
        public.is_approved_student()
        and role = 'student'
        and exists (
          select 1 from public.lessons l
          where l.id = lesson_participants.lesson_id
            and (l.student_id = auth.uid() or auth.uid() = any(l.student_ids))
        )
      )
    )
  );

drop policy if exists "participants_update_self" on public.lesson_participants;
create policy "participants_update_self" on public.lesson_participants
  for update using (user_id = auth.uid() or public.is_approved_teacher())
  with check (user_id = auth.uid() or public.is_approved_teacher());

-- ----------------------------------------------------------------------------
-- 11. lesson_attendance
-- ----------------------------------------------------------------------------
drop policy if exists "attendance_select_teacher" on public.lesson_attendance;
create policy "attendance_select_teacher" on public.lesson_attendance
  for select using (public.is_approved_teacher());

drop policy if exists "attendance_select_student_own" on public.lesson_attendance;
create policy "attendance_select_student_own" on public.lesson_attendance
  for select using (public.is_approved_student() and student_id = auth.uid());

drop policy if exists "attendance_manage_teacher" on public.lesson_attendance;
create policy "attendance_manage_teacher" on public.lesson_attendance
  for all using (public.is_approved_teacher())
  with check (public.is_approved_teacher());

-- ----------------------------------------------------------------------------
-- 12. manual_payments
-- ----------------------------------------------------------------------------
drop policy if exists "payments_select_teacher" on public.manual_payments;
create policy "payments_select_teacher" on public.manual_payments
  for select using (public.is_approved_teacher());

drop policy if exists "payments_select_student_own" on public.manual_payments;
create policy "payments_select_student_own" on public.manual_payments
  for select using (public.is_approved_student() and student_id = auth.uid());

drop policy if exists "payments_insert_teacher" on public.manual_payments;
create policy "payments_insert_teacher" on public.manual_payments
  for insert with check (public.is_approved_teacher());

-- ----------------------------------------------------------------------------
-- 13. contact_inquiries (public insert, teachers manage)
-- ----------------------------------------------------------------------------
drop policy if exists "inquiries_insert_public" on public.contact_inquiries;
create policy "inquiries_insert_public" on public.contact_inquiries
  for insert with check (true);

drop policy if exists "inquiries_manage_teacher" on public.contact_inquiries;
create policy "inquiries_manage_teacher" on public.contact_inquiries
  for all using (public.is_approved_teacher())
  with check (public.is_approved_teacher());

-- ----------------------------------------------------------------------------
-- 14. notifications
-- ----------------------------------------------------------------------------
drop policy if exists "notifications_select_own" on public.notifications;
create policy "notifications_select_own" on public.notifications
  for select using (user_id = auth.uid());

drop policy if exists "notifications_update_own" on public.notifications;
create policy "notifications_update_own" on public.notifications
  for update using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "notifications_insert_teacher" on public.notifications;
create policy "notifications_insert_teacher" on public.notifications
  for insert with check (public.is_approved_teacher());

-- ----------------------------------------------------------------------------
-- 15–18. Quran tables (approved user owns their own rows only)
-- ----------------------------------------------------------------------------
drop policy if exists "quran_progress_own" on public.quran_progress;
create policy "quran_progress_own" on public.quran_progress
  for all using (user_id = auth.uid() and (public.is_approved_student() or public.is_approved_teacher()))
  with check (user_id = auth.uid() and (public.is_approved_student() or public.is_approved_teacher()));

drop policy if exists "quran_state_own" on public.quran_state;
create policy "quran_state_own" on public.quran_state
  for all using (user_id = auth.uid() and (public.is_approved_student() or public.is_approved_teacher()))
  with check (user_id = auth.uid() and (public.is_approved_student() or public.is_approved_teacher()));

drop policy if exists "quran_bookmarks_own" on public.quran_bookmarks;
create policy "quran_bookmarks_own" on public.quran_bookmarks
  for all using (user_id = auth.uid() and (public.is_approved_student() or public.is_approved_teacher()))
  with check (user_id = auth.uid() and (public.is_approved_student() or public.is_approved_teacher()));

drop policy if exists "quran_revisions_own" on public.quran_revisions;
create policy "quran_revisions_own" on public.quran_revisions
  for all using (user_id = auth.uid() and (public.is_approved_student() or public.is_approved_teacher()))
  with check (user_id = auth.uid() and (public.is_approved_student() or public.is_approved_teacher()));

-- ----------------------------------------------------------------------------
-- 19. agora_usage (approved teachers can read; server service_role writes)
-- ----------------------------------------------------------------------------
drop policy if exists "agora_usage_select_teacher" on public.agora_usage;
create policy "agora_usage_select_teacher" on public.agora_usage
  for select using (public.is_approved_teacher());

-- ----------------------------------------------------------------------------
-- 20. audit_logs (approved teachers can read; server service_role writes)
-- ----------------------------------------------------------------------------
drop policy if exists "audit_logs_select_teacher" on public.audit_logs;
create policy "audit_logs_select_teacher" on public.audit_logs
  for select using (public.is_approved_teacher());
