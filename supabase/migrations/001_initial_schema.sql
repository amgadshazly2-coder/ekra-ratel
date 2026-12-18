-- ============================================================================
-- «اقرأ ورتّل» — Supabase PostgreSQL Initial Schema
-- Migration 001: Tables, Constraints, Indexes, and Security Triggers
-- Only two authoritative roles exist: 'teacher' and 'student'.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- Utility trigger: keep updated_at current
-- ----------------------------------------------------------------------------
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 1. profiles (authoritative role & account_status source)
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null,
  phone text not null default '',
  age_group text not null default '',
  learning_level text not null default '',
  role text not null default 'student' check (role in ('teacher', 'student')),
  account_status text not null default 'pending'
    check (account_status in ('pending', 'approved', 'rejected', 'suspended')),
  specialization text not null default '',
  bio text not null default '',
  availability text[] not null default '{}'::text[],
  approved_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz,
  rejection_reason text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_profiles_role_status on public.profiles (role, account_status);
create index if not exists idx_profiles_created_at on public.profiles (created_at desc);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.handle_updated_at();

-- Prevent client-side privilege escalation on INSERT
create or replace function public.enforce_profile_insert_defaults()
returns trigger
language plpgsql
as $$
declare
  jwt_role text := coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), '');
begin
  if jwt_role <> 'service_role' then
    new.role := 'student';
    new.account_status := 'pending';
    new.approved_by := null;
    new.approved_at := null;
    new.rejection_reason := '';
  end if;
  new.email := lower(trim(new.email));
  return new;
end;
$$;

drop trigger if exists trg_profiles_insert_defaults on public.profiles;
create trigger trg_profiles_insert_defaults
  before insert on public.profiles
  for each row execute function public.enforce_profile_insert_defaults();

-- Prevent client-side privilege escalation on UPDATE
create or replace function public.prevent_profile_privilege_escalation()
returns trigger
language plpgsql
as $$
declare
  jwt_role text := coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), '');
begin
  if jwt_role <> 'service_role' then
    if new.id <> old.id
      or new.email <> old.email
      or new.role <> old.role
      or new.account_status <> old.account_status
      or new.approved_by is distinct from old.approved_by
      or new.approved_at is distinct from old.approved_at
      or new.rejection_reason <> old.rejection_reason
    then
      raise exception 'Forbidden: privileged profile fields can only be modified by the server.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_prevent_escalation on public.profiles;
create trigger trg_profiles_prevent_escalation
  before update on public.profiles
  for each row execute function public.prevent_profile_privilege_escalation();

-- ----------------------------------------------------------------------------
-- 2. teacher_student_relationships
-- ----------------------------------------------------------------------------
create table if not exists public.teacher_student_relationships (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'paused', 'ended')),
  notes text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (teacher_id, student_id)
);

create index if not exists idx_tsr_teacher on public.teacher_student_relationships (teacher_id);
create index if not exists idx_tsr_student on public.teacher_student_relationships (student_id);

drop trigger if exists trg_tsr_updated_at on public.teacher_student_relationships;
create trigger trg_tsr_updated_at
  before update on public.teacher_student_relationships
  for each row execute function public.handle_updated_at();

-- ----------------------------------------------------------------------------
-- 3. teacher_invitations (hashed single-use invite tokens)
-- ----------------------------------------------------------------------------
create table if not exists public.teacher_invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  invited_name text not null default '',
  token_hash text not null unique,
  invited_by uuid references public.profiles(id) on delete set null,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'revoked', 'expired')),
  expires_at timestamptz not null,
  used_at timestamptz,
  used_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_teacher_inv_email on public.teacher_invitations (lower(email));
create index if not exists idx_teacher_inv_status on public.teacher_invitations (status, expires_at);

drop trigger if exists trg_teacher_inv_updated_at on public.teacher_invitations;
create trigger trg_teacher_inv_updated_at
  before update on public.teacher_invitations
  for each row execute function public.handle_updated_at();

-- ----------------------------------------------------------------------------
-- 4. student_approval_logs
-- ----------------------------------------------------------------------------
create table if not exists public.student_approval_logs (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  decided_by uuid references public.profiles(id) on delete set null,
  previous_status text not null check (previous_status in ('pending', 'approved', 'rejected', 'suspended')),
  new_status text not null check (new_status in ('pending', 'approved', 'rejected', 'suspended')),
  note text not null default '',
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_sal_student on public.student_approval_logs (student_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 5. courses
-- ----------------------------------------------------------------------------
create table if not exists public.courses (
  id text primary key check (id in ('noor-albayan', 'tuhfat-alatfal', 'tajweed-correction')),
  title text not null,
  subtitle text not null default '',
  category text not null check (category in ('foundation', 'tajweed-text', 'recitation')),
  category_label text not null default '',
  price_egp integer not null check (price_egp >= 0),
  billing_label text not null default '',
  billing_type text not null check (billing_type in ('per_10_lessons', 'monthly')),
  total_lessons integer not null check (total_lessons > 0),
  lessons_count_text text not null default '',
  lesson_duration_minutes integer not null default 45 check (lesson_duration_minutes > 0),
  active boolean not null default true,
  target_audience text not null default '',
  image text not null default '',
  summary text not null default '',
  prerequisites text not null default '',
  outcomes jsonb not null default '[]'::jsonb,
  syllabus jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_courses_updated_at on public.courses;
create trigger trg_courses_updated_at
  before update on public.courses
  for each row execute function public.handle_updated_at();

-- ----------------------------------------------------------------------------
-- 6. course_materials (protected content metadata + Storage path)
-- ----------------------------------------------------------------------------
create table if not exists public.course_materials (
  id uuid primary key default gen_random_uuid(),
  course_id text not null references public.courses(id) on delete cascade,
  title text not null,
  lesson_order integer not null default 1 check (lesson_order > 0),
  material_type text not null default 'lesson_guide'
    check (material_type in ('lesson_guide', 'pdf_resource', 'audio_drill', 'assignment', 'quran_track')),
  summary text not null default '',
  content_url text not null default '',
  storage_path text not null default '',
  published boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_materials_course on public.course_materials (course_id, lesson_order);

drop trigger if exists trg_materials_updated_at on public.course_materials;
create trigger trg_materials_updated_at
  before update on public.course_materials
  for each row execute function public.handle_updated_at();

-- ----------------------------------------------------------------------------
-- 7. enrollments
-- ----------------------------------------------------------------------------
create table if not exists public.enrollments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  course_id text not null references public.courses(id) on delete restrict,
  teacher_id uuid references public.profiles(id) on delete set null,
  preferred_time text not null default '',
  preferred_days text[] not null default '{}'::text[],
  level_note text not null default '',
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'suspended', 'completed')),
  total_lessons integer not null default 10 check (total_lessons > 0),
  remaining_lessons integer not null default 10 check (remaining_lessons >= 0),
  price_egp integer not null default 250 check (price_egp >= 0),
  payment_status text not null default 'unpaid'
    check (payment_status in ('unpaid', 'partially_paid', 'paid')),
  admin_note text not null default '',
  approved_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_enrollments_student on public.enrollments (student_id, created_at desc);
create index if not exists idx_enrollments_teacher on public.enrollments (teacher_id, status);
create index if not exists idx_enrollments_status on public.enrollments (status);

drop trigger if exists trg_enrollments_updated_at on public.enrollments;
create trigger trg_enrollments_updated_at
  before update on public.enrollments
  for each row execute function public.handle_updated_at();

-- ----------------------------------------------------------------------------
-- 8. course_access
-- ----------------------------------------------------------------------------
create table if not exists public.course_access (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  course_id text not null references public.courses(id) on delete cascade,
  enrollment_id uuid references public.enrollments(id) on delete set null,
  access_status text not null default 'active'
    check (access_status in ('active', 'suspended', 'expired')),
  granted_by uuid references public.profiles(id) on delete set null,
  granted_at timestamptz not null default timezone('utc', now()),
  expires_at timestamptz,
  unique (student_id, course_id)
);

create index if not exists idx_course_access_student on public.course_access (student_id, access_status);

-- ----------------------------------------------------------------------------
-- 9. lessons
-- ----------------------------------------------------------------------------
create table if not exists public.lessons (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid references public.enrollments(id) on delete set null,
  course_id text not null references public.courses(id) on delete restrict,
  teacher_id uuid not null references public.profiles(id) on delete restrict,
  student_id uuid references public.profiles(id) on delete set null,
  student_ids uuid[] not null default '{}'::uuid[],
  lesson_type text not null default 'one_to_one' check (lesson_type in ('one_to_one', 'group')),
  agora_channel text not null default '',
  lesson_title text not null,
  lesson_number integer not null default 1 check (lesson_number > 0),
  date_label text not null,
  time_label text not null,
  scheduled_for timestamptz,
  status text not null default 'scheduled'
    check (status in ('scheduled', 'in_progress', 'completed', 'cancelled')),
  attendance_status text not null default 'pending'
    check (attendance_status in ('pending', 'present', 'absent')),
  started_at timestamptz,
  ended_at timestamptz,
  duration_minutes integer not null default 45 check (duration_minutes >= 0),
  tajweed_note text not null default '',
  next_assignment text not null default '',
  evaluation_score text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_lessons_teacher on public.lessons (teacher_id, status);
create index if not exists idx_lessons_student on public.lessons (student_id, status);
create index if not exists idx_lessons_student_ids on public.lessons using gin (student_ids);

drop trigger if exists trg_lessons_updated_at on public.lessons;
create trigger trg_lessons_updated_at
  before update on public.lessons
  for each row execute function public.handle_updated_at();

-- ----------------------------------------------------------------------------
-- 10. lesson_participants (live Agora room presence)
-- ----------------------------------------------------------------------------
create table if not exists public.lesson_participants (
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  display_name text not null,
  role text not null check (role in ('teacher', 'student')),
  state text not null default 'waiting' check (state in ('waiting', 'in_room', 'left')),
  audio_enabled boolean not null default true,
  video_enabled boolean not null default true,
  screen_sharing boolean not null default false,
  joined_at timestamptz,
  updated_at timestamptz not null default timezone('utc', now()),
  primary key (lesson_id, user_id)
);

drop trigger if exists trg_lesson_participants_updated_at on public.lesson_participants;
create trigger trg_lesson_participants_updated_at
  before update on public.lesson_participants
  for each row execute function public.handle_updated_at();

-- ----------------------------------------------------------------------------
-- 11. lesson_attendance
-- ----------------------------------------------------------------------------
create table if not exists public.lesson_attendance (
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  student_name text not null,
  enrollment_id uuid references public.enrollments(id) on delete set null,
  status text not null default 'waiting'
    check (status in ('waiting', 'joined', 'present', 'absent')),
  duration_minutes integer not null default 0 check (duration_minutes >= 0),
  teacher_note text not null default '',
  recorded_by uuid references public.profiles(id) on delete set null,
  joined_at timestamptz,
  left_at timestamptz,
  updated_at timestamptz not null default timezone('utc', now()),
  primary key (lesson_id, student_id)
);

drop trigger if exists trg_lesson_attendance_updated_at on public.lesson_attendance;
create trigger trg_lesson_attendance_updated_at
  before update on public.lesson_attendance
  for each row execute function public.handle_updated_at();

-- ----------------------------------------------------------------------------
-- 12. manual_payments
-- ----------------------------------------------------------------------------
create table if not exists public.manual_payments (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.enrollments(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  amount_egp integer not null check (amount_egp > 0),
  currency text not null default 'EGP',
  payment_method text not null default 'bank_or_wallet',
  reference_note text not null default '',
  recorded_by uuid references public.profiles(id) on delete set null,
  paid_at timestamptz not null default timezone('utc', now()),
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_payments_enrollment on public.manual_payments (enrollment_id);
create index if not exists idx_payments_student on public.manual_payments (student_id);

-- ----------------------------------------------------------------------------
-- 13. contact_inquiries
-- ----------------------------------------------------------------------------
create table if not exists public.contact_inquiries (
  id uuid primary key default gen_random_uuid(),
  sender_name text not null,
  sender_email text not null,
  sender_phone text not null default '',
  subject text not null default '',
  message text not null,
  status text not null default 'new' check (status in ('new', 'read', 'replied', 'archived')),
  handled_by uuid references public.profiles(id) on delete set null,
  reply_note text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_inquiries_status on public.contact_inquiries (status, created_at desc);

drop trigger if exists trg_inquiries_updated_at on public.contact_inquiries;
create trigger trg_inquiries_updated_at
  before update on public.contact_inquiries
  for each row execute function public.handle_updated_at();

-- ----------------------------------------------------------------------------
-- 14. notifications
-- ----------------------------------------------------------------------------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text not null,
  type text not null default 'general',
  is_read boolean not null default false,
  link_route text not null default '',
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_notifications_user on public.notifications (user_id, is_read, created_at desc);

-- ----------------------------------------------------------------------------
-- 15–18. Quran reading & memorization sync tables
-- ----------------------------------------------------------------------------
create table if not exists public.quran_progress (
  user_id uuid not null references public.profiles(id) on delete cascade,
  surah_number integer not null check (surah_number between 1 and 114),
  status text not null default 'not_started'
    check (status in ('not_started', 'in_progress', 'memorized')),
  repetitions integer not null default 0 check (repetitions >= 0),
  memorized_ayahs integer[] not null default '{}'::integer[],
  revision_ayahs integer[] not null default '{}'::integer[],
  last_practiced timestamptz,
  updated_at timestamptz not null default timezone('utc', now()),
  primary key (user_id, surah_number)
);

drop trigger if exists trg_quran_progress_updated_at on public.quran_progress;
create trigger trg_quran_progress_updated_at
  before update on public.quran_progress
  for each row execute function public.handle_updated_at();

create table if not exists public.quran_state (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  last_surah integer not null default 1 check (last_surah between 1 and 114),
  last_ayah integer not null default 1 check (last_ayah >= 1),
  last_page integer not null default 1 check (last_page between 1 and 604),
  last_juz integer not null default 1 check (last_juz between 1 and 30),
  reciter_id text not null default 'ar.alafasy',
  repeat_count integer not null default 1 check (repeat_count >= 1),
  pause_seconds integer not null default 1 check (pause_seconds >= 0),
  loop_mode text not null default 'single' check (loop_mode in ('single', 'range', 'surah')),
  range_start integer not null default 1 check (range_start >= 1),
  range_end integer not null default 1 check (range_end >= 1),
  target_verses_per_day integer not null default 5 check (target_verses_per_day >= 1),
  completed_today integer not null default 0 check (completed_today >= 0),
  last_goal_date text not null default '',
  streak_days integer not null default 0 check (streak_days >= 0),
  active_dates text[] not null default '{}'::text[],
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_quran_state_updated_at on public.quran_state;
create trigger trg_quran_state_updated_at
  before update on public.quran_state
  for each row execute function public.handle_updated_at();

create table if not exists public.quran_bookmarks (
  id text not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  surah_number integer not null check (surah_number between 1 and 114),
  ayah_number_in_surah integer not null check (ayah_number_in_surah >= 1),
  page integer not null check (page between 1 and 604),
  juz integer not null check (juz between 1 and 30),
  label text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  primary key (user_id, id)
);

create table if not exists public.quran_revisions (
  id text not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  surah_number integer not null check (surah_number between 1 and 114),
  from_ayah integer not null check (from_ayah >= 1),
  to_ayah integer not null check (to_ayah >= 1),
  quality text not null check (quality in ('excellent', 'good', 'needs_review')),
  notes text not null default '',
  reviewed_at timestamptz not null default timezone('utc', now()),
  primary key (user_id, id)
);

-- ----------------------------------------------------------------------------
-- 19. agora_usage (server-managed monthly free-tier quota ledger)
-- ----------------------------------------------------------------------------
create table if not exists public.agora_usage (
  month_key text primary key,
  used_minutes integer not null default 0 check (used_minutes >= 0),
  monthly_limit_minutes integer not null default 9500 check (monthly_limit_minutes > 0),
  total_sessions_count integer not null default 0 check (total_sessions_count >= 0),
  alert_threshold_percent integer not null default 80,
  hard_stop_enabled boolean not null default true,
  updated_at timestamptz not null default timezone('utc', now())
);

-- ----------------------------------------------------------------------------
-- 20. audit_logs (server-side security audit trail)
-- ----------------------------------------------------------------------------
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  target_type text not null default '',
  target_id text not null default '',
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_audit_logs_created on public.audit_logs (created_at desc);

-- ----------------------------------------------------------------------------
-- Enable Supabase Realtime on live classroom tables
-- ----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.lessons;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.lesson_participants;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.lesson_attendance;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.notifications;
    exception when duplicate_object then null;
    end;
  end if;
end $$;
