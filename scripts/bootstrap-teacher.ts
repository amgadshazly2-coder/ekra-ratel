import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

/**
 * Safe one-time CLI script to bootstrap the very first approved teacher account.
 * Reads all credentials exclusively from environment variables — zero hardcoded secrets.
 *
 * Usage:
 *   INITIAL_TEACHER_EMAIL=teacher@example.com \
 *   INITIAL_TEACHER_PASSWORD='StrongPasswordHere!' \
 *   INITIAL_TEACHER_NAME='اسم المعلم' \
 *   npx tsx scripts/bootstrap-teacher.ts
 */
async function main() {
  const url = (process.env.SUPABASE_URL || '').trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const email = (process.env.INITIAL_TEACHER_EMAIL || '').trim().toLowerCase();
  const password = process.env.INITIAL_TEACHER_PASSWORD || '';
  const fullName = (process.env.INITIAL_TEACHER_NAME || '').trim();
  const phone = (process.env.INITIAL_TEACHER_PHONE || '').trim();

  if (!url || !serviceKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment.');
  }
  if (!email || !password || !fullName) {
    throw new Error(
      'Missing INITIAL_TEACHER_EMAIL, INITIAL_TEACHER_PASSWORD, or INITIAL_TEACHER_NAME.'
    );
  }
  if (password.length < 8) {
    throw new Error('INITIAL_TEACHER_PASSWORD must be at least 8 characters long.');
  }

  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: created, error: createError } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });

  if (createError) {
    throw new Error(`Failed to create Auth user: ${createError.message}`);
  }

  const userId = created.user?.id;
  if (!userId) {
    throw new Error('Supabase Auth did not return a user ID.');
  }

  const { error: profileError } = await supabase.from('profiles').upsert({
    id: userId,
    email,
    full_name: fullName,
    phone,
    role: 'teacher',
    account_status: 'approved',
    approved_at: new Date().toISOString(),
  });

  if (profileError) {
    throw new Error(`Failed to upsert teacher profile: ${profileError.message}`);
  }

  await supabase.from('audit_logs').insert({
    actor_id: userId,
    action: 'bootstrap_initial_teacher',
    target_type: 'profile',
    target_id: userId,
    details: { email },
  });

  console.log(`Initial approved teacher created successfully: ${email} (${userId})`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
