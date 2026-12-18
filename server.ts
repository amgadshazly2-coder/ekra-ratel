import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import agoraTokenPkg from 'agora-token';
import {
  formatAuthErrorArabic,
  generateInviteToken,
  getAppBaseUrl,
  getPublicSupabaseConfig,
  getSupabaseAdmin,
  getSupabaseServerDiagnostics,
  isSupabaseAdminConfigured,
  isValidEmail,
  isValidUuid,
  normalizeAccountStatus,
  normalizeProfileRow,
  requireApprovedTeacher,
  requireApprovedUser,
  sanitizeText,
  sendAuthError,
  sha256Hex,
  type ServerAccountStatus,
} from './server/supabaseAdmin';

const { RtcTokenBuilder, RtcRole } = agoraTokenPkg as unknown as {
  RtcTokenBuilder: {
    buildTokenWithUserAccount: (
      appId: string,
      appCertificate: string,
      channelName: string,
      account: string | number,
      role: number,
      tokenExpire: number,
      privilegeExpire: number
    ) => string;
  };
  RtcRole: {
    PUBLISHER: number;
    SUBSCRIBER: number;
  };
};

const __currentFile =
  typeof __filename === 'string' && __filename
    ? __filename
    : typeof import.meta !== 'undefined' && typeof import.meta.url === 'string' && import.meta.url
    ? fileURLToPath(import.meta.url)
    : path.join(process.cwd(), 'server.ts');
const __currentDir =
  typeof __dirname === 'string' && __dirname ? __dirname : path.dirname(__currentFile);

const AGORA_FREE_TIER_CAP = 10000;
const USAGE_LEDGER_PATH = '/tmp/iqra_agora_usage.json';

function isValidSafeId(value: string): boolean {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(value);
}

function sanitizeChannelName(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return cleaned.length >= 3 ? cleaned : `iqra_${Date.now()}`;
}

interface UsageMonthLedger {
  usedMinutes: number;
  sessionsCount: number;
  updatedAt: string;
}

type UsageLedgerStore = Record<string, UsageMonthLedger>;

function getCurrentMonthKey(): string {
  return new Date().toISOString().slice(0, 7);
}

function readLocalUsageStore(): UsageLedgerStore {
  try {
    if (fs.existsSync(USAGE_LEDGER_PATH)) {
      return JSON.parse(fs.readFileSync(USAGE_LEDGER_PATH, 'utf-8')) as UsageLedgerStore;
    }
  } catch {
    // ignore corrupt/empty store
  }
  return {};
}

function writeLocalUsageStore(store: UsageLedgerStore): void {
  try {
    fs.writeFileSync(USAGE_LEDGER_PATH, JSON.stringify(store, null, 2), 'utf-8');
  } catch {
    // non-fatal on ephemeral fs
  }
}

async function getAgoraUsageReport(): Promise<{
  monthKey: string;
  usedMinutes: number;
  monthlyLimitMinutes: number;
  freeTierCap: number;
  remainingMinutes: number;
  alertThresholdPercent: number;
  hardStopEnabled: boolean;
  usagePercent: number;
  sessionsCount: number;
}> {
  const monthKey = getCurrentMonthKey();
  const store = readLocalUsageStore();
  let usedMinutes = Math.max(0, Math.round(store[monthKey]?.usedMinutes ?? 0));
  let sessionsCount = Math.max(0, Math.round(store[monthKey]?.sessionsCount ?? 0));

  const envLimitRaw = Number(process.env.AGORA_MONTHLY_LIMIT_MINUTES || 9500);
  let monthlyLimitMinutes = Number.isFinite(envLimitRaw)
    ? Math.max(100, Math.min(AGORA_FREE_TIER_CAP, Math.round(envLimitRaw)))
    : 9500;

  const admin = getSupabaseAdmin();
  if (admin) {
    try {
      const { data } = await admin
        .from('agora_usage')
        .select('*')
        .eq('month_key', monthKey)
        .maybeSingle();
      if (data) {
        usedMinutes = Math.max(usedMinutes, Number(data.used_minutes) || 0);
        sessionsCount = Math.max(sessionsCount, Number(data.total_sessions_count) || 0);
        if (Number(data.monthly_limit_minutes) > 0) {
          monthlyLimitMinutes = Math.min(AGORA_FREE_TIER_CAP, Number(data.monthly_limit_minutes));
        }
      }
    } catch {
      // keep local ledger fallback
    }
  }

  const remainingMinutes = Math.max(0, monthlyLimitMinutes - usedMinutes);
  const usagePercent = Math.min(100, Math.round((usedMinutes / monthlyLimitMinutes) * 100));

  return {
    monthKey,
    usedMinutes,
    monthlyLimitMinutes,
    freeTierCap: AGORA_FREE_TIER_CAP,
    remainingMinutes,
    alertThresholdPercent: 80,
    hardStopEnabled: true,
    usagePercent,
    sessionsCount,
  };
}

const VALID_COURSES = new Set(['noor-albayan', 'tuhfat-alatfal', 'tajweed-correction']);
const COURSE_DEFAULT_LESSONS: Record<string, { totalLessons: number; priceEgp: number }> = {
  'noor-albayan': { totalLessons: 10, priceEgp: 250 },
  'tuhfat-alatfal': { totalLessons: 10, priceEgp: 250 },
  'tajweed-correction': { totalLessons: 8, priceEgp: 250 },
};

export function createApiApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  // --------------------------------------------------------------------------
  // Public Supabase runtime config (NEVER exposes service role key)
  // --------------------------------------------------------------------------
  app.get('/api/supabase/config', (_req, res) => {
    const cfg = getPublicSupabaseConfig();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      configured: cfg.configured,
      url: cfg.url,
      anonKey: cfg.anonKey,
      missing: cfg.missing,
    });
  });

  // --------------------------------------------------------------------------
  // Regular Student Registration (always role='student', status='pending')
  // --------------------------------------------------------------------------
  app.post('/api/auth/register-student', async (req, res) => {
    try {
      const admin = getSupabaseAdmin();
      if (!admin) {
        res.status(503).json({
          code: 'SUPABASE_NOT_CONFIGURED',
          message: 'خدمة التسجيل غير متاحة حالياً لأن إعدادات Supabase غير مكتملة.',
        });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const fullName = sanitizeText(body.fullName, 120);
      const email = sanitizeText(body.email, 180).toLowerCase();
      const phone = sanitizeText(body.phone, 40);
      const ageGroup = sanitizeText(body.ageGroup, 60);
      const learningLevel = sanitizeText(body.learningLevel, 80);
      const password = typeof body.password === 'string' ? body.password : '';
      const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

      if (fullName.length < 3) {
        res.status(400).json({ code: 'INVALID_NAME', message: 'يرجى إدخال الاسم الكامل (3 أحرف على الأقل).' });
        return;
      }
      if (!isValidEmail(email)) {
        res.status(400).json({ code: 'INVALID_EMAIL', message: 'صيغة البريد الإلكتروني غير صحيحة.' });
        return;
      }
      if (phone.length < 8) {
        res.status(400).json({ code: 'INVALID_PHONE', message: 'يرجى إدخال رقم هاتف صحيح.' });
        return;
      }
      if (password.length < 8) {
        res.status(400).json({ code: 'WEAK_PASSWORD', message: 'كلمة المرور يجب أن تكون 8 أحرف على الأقل.' });
        return;
      }
      if (password !== confirmPassword) {
        res.status(400).json({ code: 'PASSWORD_MISMATCH', message: 'كلمتا المرور غير متطابقتين.' });
        return;
      }

      // Check duplicate profile email first
      const { data: existingProfile } = await admin
        .from('profiles')
        .select('id')
        .eq('email', email)
        .maybeSingle();

      if (existingProfile) {
        res.status(409).json({
          code: 'EMAIL_EXISTS',
          message: 'هذا البريد الإلكتروني مسجل مسبقاً في المنصة.',
        });
        return;
      }

      // Create Supabase Auth user (server-side confirms email so status review flow works smoothly)
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: fullName,
        },
      });

      if (createError || !created.user) {
        res.status(400).json({
          code: 'SIGNUP_FAILED',
          message: formatAuthErrorArabic(createError?.message || ''),
        });
        return;
      }

      const userId = created.user.id;

      // Force authoritative role='student' and account_status='pending' server-side
      const { error: profileError } = await admin.from('profiles').insert({
        id: userId,
        email,
        full_name: fullName,
        phone,
        age_group: ageGroup,
        learning_level: learningLevel,
        role: 'student',
        account_status: 'pending',
      });

      if (profileError) {
        // Roll back auth user so no orphan auth row remains
        await admin.auth.admin.deleteUser(userId).catch(() => {});
        res.status(500).json({
          code: 'PROFILE_CREATE_FAILED',
          message: 'تعذر حفظ ملف الطالب في قاعدة البيانات.',
        });
        return;
      }

      // Notify all approved teachers about the new pending student
      const { data: teachers } = await admin
        .from('profiles')
        .select('id')
        .ilike('role', 'teacher')
        .ilike('account_status', 'approved');

      if (teachers && teachers.length > 0) {
        await admin.from('notifications').insert(
          teachers.map((t) => ({
            user_id: t.id,
            title: 'طلب تسجيل طالب جديد',
            body: `تقدّم الطالب «${fullName}» بطلب تسجيل جديد وهو بانتظار المراجعة والموافقة.`,
            type: 'student_registration',
            link_route: 'teacher-dashboard',
          }))
        );
      }

      await admin.from('audit_logs').insert({
        actor_id: userId,
        action: 'student_registered_pending',
        target_type: 'profile',
        target_id: userId,
        details: { email, full_name: fullName },
      });

      res.status(201).json({
        success: true,
        status: 'pending',
        message: 'تم إنشاء حسابك بنجاح. حسابك الآن قيد المراجعة، وسيتم تفعيل حسابك بعد موافقة المدرس.',
      });
    } catch {
      res.status(500).json({
        code: 'REGISTER_STUDENT_ERROR',
        message: 'حدث خطأ أثناء إنشاء حساب الطالب. يرجى المحاولة مجدداً.',
      });
    }
  });

  // --------------------------------------------------------------------------
  // Verify Teacher Invitation Token (public read of non-sensitive invite metadata)
  // --------------------------------------------------------------------------
  app.get('/api/invitations/verify', async (req, res) => {
    try {
      const rawToken = sanitizeText(req.query.token, 200);
      if (!rawToken || rawToken.length < 16) {
        res.status(400).json({
          valid: false,
          code: 'INVALID_INVITE_TOKEN',
          message: 'رابط الدعوة غير صالح أو مفقود.',
        });
        return;
      }

      const admin = getSupabaseAdmin();
      if (!admin) {
        res.status(503).json({
          valid: false,
          code: 'SUPABASE_NOT_CONFIGURED',
          message: 'خدمة التحقق من الدعوات غير متاحة حالياً لأن إعدادات Supabase غير مكتملة.',
        });
        return;
      }

      const tokenHash = sha256Hex(rawToken);
      const { data: invite, error } = await admin
        .from('teacher_invitations')
        .select('id, email, invited_name, status, expires_at, used_at')
        .eq('token_hash', tokenHash)
        .maybeSingle();

      if (error || !invite) {
        res.status(404).json({
          valid: false,
          code: 'INVITE_NOT_FOUND',
          message: 'رابط الدعوة غير موجود أو غير صحيح.',
        });
        return;
      }

      if (invite.status === 'accepted' || invite.used_at) {
        res.status(410).json({
          valid: false,
          code: 'INVITE_USED',
          message: 'تم استخدام رابط الدعوة هذا مسبقاً ولا يمكن إعادة استخدامه.',
        });
        return;
      }

      if (invite.status === 'revoked') {
        res.status(410).json({
          valid: false,
          code: 'INVITE_REVOKED',
          message: 'تم إلغاء رابط الدعوة هذا من قِبَل أحد المدرسين.',
        });
        return;
      }

      if (new Date(invite.expires_at).getTime() <= Date.now()) {
        await admin
          .from('teacher_invitations')
          .update({ status: 'expired' })
          .eq('id', invite.id);
        res.status(410).json({
          valid: false,
          code: 'INVITE_EXPIRED',
          message: 'انتهت صلاحية رابط الدعوة. يرجى طلب دعوة جديدة.',
        });
        return;
      }

      res.json({
        valid: true,
        invitation: {
          email: invite.email,
          invitedName: invite.invited_name,
          expiresAt: invite.expires_at,
        },
      });
    } catch {
      res.status(500).json({
        valid: false,
        code: 'INVITE_VERIFY_ERROR',
        message: 'تعذر التحقق من رابط الدعوة في الوقت الحالي.',
      });
    }
  });

  // --------------------------------------------------------------------------
  // Invite-only Teacher Registration (single-use, email-bound, atomic consume)
  // --------------------------------------------------------------------------
  app.post('/api/auth/register-teacher', async (req, res) => {
    try {
      const admin = getSupabaseAdmin();
      if (!admin) {
        res.status(503).json({
          code: 'SUPABASE_NOT_CONFIGURED',
          message: 'خدمة التسجيل غير متاحة حالياً لأن إعدادات Supabase غير مكتملة.',
        });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const rawToken = sanitizeText(body.inviteToken, 200);
      const fullName = sanitizeText(body.fullName, 120);
      const email = sanitizeText(body.email, 180).toLowerCase();
      const phone = sanitizeText(body.phone, 40);
      const specialization = sanitizeText(body.specialization, 180);
      const bio = sanitizeText(body.bio, 600);
      const password = typeof body.password === 'string' ? body.password : '';
      const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

      if (!rawToken || rawToken.length < 16) {
        res.status(400).json({
          code: 'INVITE_REQUIRED',
          message: 'التسجيل كمدرس يتطلب رابط دعوة صالح وصادر من مدرس معتمد.',
        });
        return;
      }
      if (fullName.length < 3) {
        res.status(400).json({ code: 'INVALID_NAME', message: 'يرجى إدخال الاسم الكامل.' });
        return;
      }
      if (!isValidEmail(email)) {
        res.status(400).json({ code: 'INVALID_EMAIL', message: 'صيغة البريد الإلكتروني غير صحيحة.' });
        return;
      }
      if (password.length < 8) {
        res.status(400).json({ code: 'WEAK_PASSWORD', message: 'كلمة المرور يجب أن تكون 8 أحرف على الأقل.' });
        return;
      }
      if (password !== confirmPassword) {
        res.status(400).json({ code: 'PASSWORD_MISMATCH', message: 'كلمتا المرور غير متطابقتين.' });
        return;
      }

      const tokenHash = sha256Hex(rawToken);
      const nowIso = new Date().toISOString();

      // Fetch and validate invitation first
      const { data: invite } = await admin
        .from('teacher_invitations')
        .select('*')
        .eq('token_hash', tokenHash)
        .maybeSingle();

      if (!invite || invite.status !== 'pending' || invite.used_at) {
        res.status(400).json({
          code: 'INVALID_OR_USED_INVITE',
          message: 'رابط الدعوة غير صالح أو تم استخدامه مسبقاً.',
        });
        return;
      }

      if (new Date(invite.expires_at).getTime() <= Date.now()) {
        await admin.from('teacher_invitations').update({ status: 'expired' }).eq('id', invite.id);
        res.status(410).json({
          code: 'INVITE_EXPIRED',
          message: 'انتهت صلاحية رابط الدعوة. يرجى طلب دعوة جديدة.',
        });
        return;
      }

      if (String(invite.email).toLowerCase() !== email) {
        res.status(403).json({
          code: 'INVITE_EMAIL_MISMATCH',
          message: 'البريد الإلكتروني لا يطابق البريد المرتبط بهذه الدعوة.',
        });
        return;
      }

      // Atomically claim the single-use invitation BEFORE creating the user
      const { data: claimed, error: claimError } = await admin
        .from('teacher_invitations')
        .update({
          status: 'accepted',
          used_at: nowIso,
        })
        .eq('id', invite.id)
        .eq('status', 'pending')
        .is('used_at', null)
        .gt('expires_at', nowIso)
        .select('id, invited_by')
        .maybeSingle();

      if (claimError || !claimed) {
        res.status(409).json({
          code: 'INVITE_ALREADY_CONSUMED',
          message: 'تم استخدام رابط الدعوة هذا بالفعل.',
        });
        return;
      }

      // Create Supabase Auth user
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName },
      });

      if (createError || !created.user) {
        // Release invite if Auth creation failed
        await admin
          .from('teacher_invitations')
          .update({ status: 'pending', used_at: null })
          .eq('id', invite.id);

        res.status(400).json({
          code: 'TEACHER_SIGNUP_FAILED',
          message: formatAuthErrorArabic(createError?.message || ''),
        });
        return;
      }

      const teacherId = created.user.id;

      // Force authoritative role='teacher', account_status='approved'
      const { error: profileError } = await admin.from('profiles').insert({
        id: teacherId,
        email,
        full_name: fullName,
        phone,
        specialization,
        bio,
        role: 'teacher',
        account_status: 'approved',
        approved_by: claimed.invited_by || null,
        approved_at: nowIso,
      });

      if (profileError) {
        await admin.auth.admin.deleteUser(teacherId).catch(() => {});
        await admin
          .from('teacher_invitations')
          .update({ status: 'pending', used_at: null })
          .eq('id', invite.id);

        res.status(500).json({
          code: 'TEACHER_PROFILE_FAILED',
          message: 'تعذر حفظ ملف المدرس في قاعدة البيانات.',
        });
        return;
      }

      await admin
        .from('teacher_invitations')
        .update({ used_by: teacherId })
        .eq('id', invite.id);

      await admin.from('audit_logs').insert({
        actor_id: teacherId,
        action: 'teacher_registered_via_invite',
        target_type: 'teacher_invitation',
        target_id: invite.id,
        details: { email, invited_by: claimed.invited_by },
      });

      res.status(201).json({
        success: true,
        message: 'تم إنشاء وتفعيل حساب المدرس بنجاح. يمكنك الآن تسجيل الدخول.',
      });
    } catch {
      res.status(500).json({
        code: 'REGISTER_TEACHER_ERROR',
        message: 'حدث خطأ أثناء إنشاء حساب المدرس. يرجى المحاولة مجدداً.',
      });
    }
  });

  // --------------------------------------------------------------------------
  // Teacher: Student Requests & Approval Workflow
  // --------------------------------------------------------------------------
  app.get('/api/teacher/student-requests', async (req, res) => {
    const auth = await requireApprovedTeacher(req);
    if (!auth.ok) {
      sendAuthError(res, auth);
      return;
    }

    const { data, error } = await auth.admin
      .from('profiles')
      .select(
        'id, email, full_name, phone, age_group, learning_level, role, account_status, approved_by, approved_at, rejection_reason, created_at, updated_at'
      )
      .ilike('role', 'student')
      .order('created_at', { ascending: false });

    if (error) {
      res.status(500).json({ code: 'LOAD_STUDENTS_FAILED', message: 'تعذر تحميل قائمة الطلاب.' });
      return;
    }

    const students = (data || [])
      .map((row) => normalizeProfileRow(row))
      .filter((row): row is NonNullable<typeof row> => Boolean(row));

    res.json({ students });
  });

  app.post('/api/teacher/students/:studentId/decision', async (req, res) => {
    const auth = await requireApprovedTeacher(req);
    if (!auth.ok) {
      sendAuthError(res, auth);
      return;
    }

    const studentId = sanitizeText(req.params.studentId, 64);
    if (!isValidUuid(studentId)) {
      res.status(400).json({ code: 'INVALID_STUDENT_ID', message: 'معرّف الطالب غير صالح.' });
      return;
    }

    const body = (req.body || {}) as { action?: unknown; note?: unknown };
    const action = sanitizeText(body.action, 20);
    const note = sanitizeText(body.note, 500);

    const statusMap: Record<string, ServerAccountStatus> = {
      approve: 'approved',
      reject: 'rejected',
      suspend: 'suspended',
      reactivate: 'approved',
    };
    const nextStatus = statusMap[action];
    if (!nextStatus) {
      res.status(400).json({ code: 'INVALID_ACTION', message: 'الإجراء المطلوب غير صالح.' });
      return;
    }

    const { data: student, error: fetchError } = await auth.admin
      .from('profiles')
      .select('*')
      .eq('id', studentId)
      .ilike('role', 'student')
      .maybeSingle();

    if (fetchError || !student) {
      res.status(404).json({ code: 'STUDENT_NOT_FOUND', message: 'لم يتم العثور على حساب الطالب.' });
      return;
    }

    const previousStatus = normalizeAccountStatus(student.account_status);
    if (previousStatus === nextStatus) {
      res.status(409).json({
        code: 'STATUS_ALREADY_SET',
        message: 'حالة حساب الطالب محدّثة بالفعل لهذه القيمة.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const updatePayload: Record<string, unknown> = {
      account_status: nextStatus,
      updated_at: nowIso,
    };

    if (nextStatus === 'approved') {
      updatePayload.approved_by = auth.caller.userId;
      updatePayload.approved_at = nowIso;
      updatePayload.rejection_reason = '';
    } else if (nextStatus === 'rejected' || nextStatus === 'suspended') {
      updatePayload.rejection_reason = note;
    }

    const { error: updateError } = await auth.admin
      .from('profiles')
      .update(updatePayload)
      .eq('id', studentId);

    if (updateError) {
      res.status(500).json({ code: 'UPDATE_STATUS_FAILED', message: 'تعذر تحديث حالة حساب الطالب.' });
      return;
    }

    if (nextStatus === 'approved') {
      await auth.admin.from('teacher_student_relationships').upsert(
        {
          teacher_id: auth.caller.userId,
          student_id: studentId,
          status: 'active',
          notes: note,
        },
        { onConflict: 'teacher_id,student_id' }
      );
    }

    await auth.admin.from('student_approval_logs').insert({
      student_id: studentId,
      decided_by: auth.caller.userId,
      previous_status: previousStatus,
      new_status: nextStatus,
      note,
    });

    const notificationCopy: Record<ServerAccountStatus, { title: string; body: string }> = {
      approved: {
        title: 'تم تفعيل حسابك بنجاح',
        body: 'وافق المدرس على طلب تسجيلك في أكاديمية اقرأ ورتّل. يمكنك الآن الدخول إلى لوحة الطالب.',
      },
      rejected: {
        title: 'تحديث حول طلب التسجيل',
        body: note
          ? `لم تتم الموافقة على طلب التسجيل حالياً. السبب: ${note}`
          : 'لم تتم الموافقة على طلب التسجيل في الوقت الحالي. يمكنك التواصل معنا للمزيد من التفاصيل.',
      },
      suspended: {
        title: 'تم إيقاف الحساب مؤقتاً',
        body: note
          ? `تم تعليق حسابك مؤقتاً. الملاحظة: ${note}`
          : 'تم تعليق حسابك مؤقتاً. يرجى التواصل مع المدرس.',
      },
      pending: {
        title: 'الحساب قيد المراجعة',
        body: 'حسابك قيد المراجعة من قِبَل المدرس.',
      },
    };

    await auth.admin.from('notifications').insert({
      user_id: studentId,
      title: notificationCopy[nextStatus].title,
      body: notificationCopy[nextStatus].body,
      type: `account_${nextStatus}`,
      link_route: nextStatus === 'approved' ? 'student-dashboard' : 'home',
    });

    await auth.admin.from('audit_logs').insert({
      actor_id: auth.caller.userId,
      action: `student_${action}`,
      target_type: 'profile',
      target_id: studentId,
      details: { previous_status: previousStatus, new_status: nextStatus, note },
    });

    res.json({
      success: true,
      studentId,
      previousStatus,
      newStatus: nextStatus,
    });
  });

  // --------------------------------------------------------------------------
  // Teacher: Single-use Invitations Management
  // --------------------------------------------------------------------------
  app.get('/api/teacher/invitations', async (req, res) => {
    const auth = await requireApprovedTeacher(req);
    if (!auth.ok) {
      sendAuthError(res, auth);
      return;
    }

    const { data, error } = await auth.admin
      .from('teacher_invitations')
      .select('id, email, invited_name, invited_by, status, expires_at, used_at, used_by, created_at')
      .order('created_at', { ascending: false });

    if (error) {
      res.status(500).json({ code: 'LOAD_INVITES_FAILED', message: 'تعذر تحميل قائمة الدعوات.' });
      return;
    }

    res.json({ invitations: data || [] });
  });

  app.post('/api/teacher/invitations', async (req, res) => {
    const auth = await requireApprovedTeacher(req);
    if (!auth.ok) {
      sendAuthError(res, auth);
      return;
    }

    const body = (req.body || {}) as {
      email?: unknown;
      invitedName?: unknown;
      expiresInDays?: unknown;
    };
    const email = sanitizeText(body.email, 180).toLowerCase();
    const invitedName = sanitizeText(body.invitedName, 120);
    const rawDays = Number(body.expiresInDays ?? 7);
    const expiresInDays = Number.isFinite(rawDays) ? Math.max(1, Math.min(30, Math.round(rawDays))) : 7;

    if (!isValidEmail(email)) {
      res.status(400).json({ code: 'INVALID_EMAIL', message: 'صيغة البريد الإلكتروني غير صحيحة.' });
      return;
    }

    // Check if an account with this email already exists
    const { data: existingProfile } = await auth.admin
      .from('profiles')
      .select('id, role')
      .eq('email', email)
      .maybeSingle();

    if (existingProfile) {
      res.status(409).json({
        code: 'EMAIL_ALREADY_REGISTERED',
        message: 'هذا البريد الإلكتروني مرتبط بحساب مسجل بالفعل في المنصة.',
      });
      return;
    }

    // Revoke any previous pending invitations for the same email
    await auth.admin
      .from('teacher_invitations')
      .update({ status: 'revoked' })
      .eq('email', email)
      .eq('status', 'pending');

    const rawToken = generateInviteToken();
    const tokenHash = sha256Hex(rawToken);
    const expiresAt = new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000).toISOString();

    const { data: inserted, error } = await auth.admin
      .from('teacher_invitations')
      .insert({
        email,
        invited_name: invitedName,
        token_hash: tokenHash,
        invited_by: auth.caller.userId,
        status: 'pending',
        expires_at: expiresAt,
      })
      .select('id, email, invited_name, invited_by, status, expires_at, created_at')
      .single();

    if (error || !inserted) {
      res.status(500).json({ code: 'CREATE_INVITE_FAILED', message: 'تعذر إنشاء دعوة المدرس.' });
      return;
    }

    const baseUrl = getAppBaseUrl(req);
    const inviteUrl = `${baseUrl}/teacher-register?invite=${encodeURIComponent(rawToken)}`;

    await auth.admin.from('audit_logs').insert({
      actor_id: auth.caller.userId,
      action: 'teacher_invitation_created',
      target_type: 'teacher_invitation',
      target_id: inserted.id,
      details: { email, expires_at: expiresAt },
    });

    res.status(201).json({
      invitation: inserted,
      inviteUrl,
      message: 'تم إنشاء رابط الدعوة بنجاح. يُستخدم هذا الرابط لمرة واحدة فقط ومرتبط بالبريد المدخل.',
    });
  });

  app.delete('/api/teacher/invitations/:id', async (req, res) => {
    const auth = await requireApprovedTeacher(req);
    if (!auth.ok) {
      sendAuthError(res, auth);
      return;
    }

    const id = sanitizeText(req.params.id, 64);
    if (!isValidUuid(id)) {
      res.status(400).json({ code: 'INVALID_ID', message: 'معرّف الدعوة غير صالح.' });
      return;
    }

    const { error } = await auth.admin
      .from('teacher_invitations')
      .update({ status: 'revoked' })
      .eq('id', id)
      .eq('status', 'pending');

    if (error) {
      res.status(500).json({ code: 'REVOKE_INVITE_FAILED', message: 'تعذر إلغاء الدعوة.' });
      return;
    }

    await auth.admin.from('audit_logs').insert({
      actor_id: auth.caller.userId,
      action: 'teacher_invitation_revoked',
      target_type: 'teacher_invitation',
      target_id: id,
      details: {},
    });

    res.json({ success: true });
  });

  // --------------------------------------------------------------------------
  // Enrollments (Approved Student creates; Approved Teacher approves/manages)
  // --------------------------------------------------------------------------
  app.post('/api/enrollments', async (req, res) => {
    const auth = await requireApprovedUser(req);
    if (!auth.ok) {
      sendAuthError(res, auth);
      return;
    }

    if (auth.caller.profile.role !== 'student') {
      res.status(403).json({
        code: 'STUDENT_ONLY',
        message: 'تقديم طلبات الالتحاق متاح للطلاب المعتمدين فقط.',
      });
      return;
    }

    const body = (req.body || {}) as {
      courseId?: unknown;
      preferredTime?: unknown;
      preferredDays?: unknown;
      levelNote?: unknown;
    };
    const courseId = sanitizeText(body.courseId, 60);
    if (!VALID_COURSES.has(courseId)) {
      res.status(400).json({ code: 'INVALID_COURSE', message: 'الدورة المختارة غير صالحة.' });
      return;
    }

    const courseMeta = COURSE_DEFAULT_LESSONS[courseId];
    const preferredTime = sanitizeText(body.preferredTime, 100);
    const preferredDays = Array.isArray(body.preferredDays)
      ? body.preferredDays.map((d) => sanitizeText(d, 30)).filter(Boolean).slice(0, 7)
      : [];
    const levelNote = sanitizeText(body.levelNote, 600);

    const { data: enrollment, error } = await auth.admin
      .from('enrollments')
      .insert({
        student_id: auth.caller.userId,
        course_id: courseId,
        preferred_time: preferredTime,
        preferred_days: preferredDays,
        level_note: levelNote,
        status: 'pending',
        total_lessons: courseMeta.totalLessons,
        remaining_lessons: courseMeta.totalLessons,
        price_egp: courseMeta.priceEgp,
        payment_status: 'unpaid',
      })
      .select('*')
      .single();

    if (error || !enrollment) {
      res.status(500).json({ code: 'ENROLLMENT_FAILED', message: 'تعذر إرسال طلب الالتحاق.' });
      return;
    }

    const { data: teachers } = await auth.admin
      .from('profiles')
      .select('id')
      .ilike('role', 'teacher')
      .ilike('account_status', 'approved');

    if (teachers && teachers.length > 0) {
      await auth.admin.from('notifications').insert(
        teachers.map((t) => ({
          user_id: t.id,
          title: 'طلب التحاق بدورة جديدة',
          body: `أرسل الطالب «${auth.caller.profile.full_name}» طلب التحاق جديد.`,
          type: 'enrollment_request',
          link_route: 'teacher-dashboard',
        }))
      );
    }

    res.status(201).json({ enrollment });
  });

  app.post('/api/teacher/enrollments/:id/approve', async (req, res) => {
    const auth = await requireApprovedTeacher(req);
    if (!auth.ok) {
      sendAuthError(res, auth);
      return;
    }

    const enrollmentId = sanitizeText(req.params.id, 64);
    if (!isValidUuid(enrollmentId)) {
      res.status(400).json({ code: 'INVALID_ID', message: 'معرّف الطلب غير صالح.' });
      return;
    }

    const body = (req.body || {}) as {
      teacherId?: unknown;
      amountPaidEgp?: unknown;
      paymentMethod?: unknown;
      referenceNote?: unknown;
      firstLessonDate?: unknown;
      firstLessonTime?: unknown;
      adminNote?: unknown;
    };

    const { data: enrollment, error: fetchError } = await auth.admin
      .from('enrollments')
      .select('*')
      .eq('id', enrollmentId)
      .maybeSingle();

    if (fetchError || !enrollment) {
      res.status(404).json({ code: 'ENROLLMENT_NOT_FOUND', message: 'لم يتم العثور على طلب الالتحاق.' });
      return;
    }

    const assignedTeacherId =
      typeof body.teacherId === 'string' && isValidUuid(body.teacherId)
        ? body.teacherId
        : auth.caller.userId;

    const amountPaid = Math.max(0, Math.round(Number(body.amountPaidEgp) || 0));
    const totalPrice = Number(enrollment.price_egp) || 250;
    const paymentStatus =
      amountPaid >= totalPrice ? 'paid' : amountPaid > 0 ? 'partially_paid' : enrollment.payment_status;
    const nowIso = new Date().toISOString();

    const { error: updErr } = await auth.admin
      .from('enrollments')
      .update({
        status: 'approved',
        teacher_id: assignedTeacherId,
        payment_status: paymentStatus,
        admin_note: sanitizeText(body.adminNote, 500),
        approved_by: auth.caller.userId,
        approved_at: nowIso,
      })
      .eq('id', enrollmentId);

    if (updErr) {
      res.status(500).json({ code: 'APPROVE_ENROLLMENT_FAILED', message: 'تعذر اعتماد طلب الالتحاق.' });
      return;
    }

    // Grant active course access
    await auth.admin.from('course_access').upsert(
      {
        student_id: enrollment.student_id,
        course_id: enrollment.course_id,
        enrollment_id: enrollmentId,
        access_status: 'active',
        granted_by: auth.caller.userId,
        granted_at: nowIso,
      },
      { onConflict: 'student_id,course_id' }
    );

    // Ensure teacher-student relationship
    await auth.admin.from('teacher_student_relationships').upsert(
      {
        teacher_id: assignedTeacherId,
        student_id: enrollment.student_id,
        status: 'active',
      },
      { onConflict: 'teacher_id,student_id' }
    );

    if (amountPaid > 0) {
      await auth.admin.from('manual_payments').insert({
        enrollment_id: enrollmentId,
        student_id: enrollment.student_id,
        amount_egp: amountPaid,
        currency: 'EGP',
        payment_method: sanitizeText(body.paymentMethod, 60) || 'bank_or_wallet',
        reference_note: sanitizeText(body.referenceNote, 300),
        recorded_by: auth.caller.userId,
        paid_at: nowIso,
      });
    }

    const firstLessonDate = sanitizeText(body.firstLessonDate, 60);
    const firstLessonTime = sanitizeText(body.firstLessonTime, 60);
    if (firstLessonDate && firstLessonTime) {
      const channelName = sanitizeChannelName(`iqra_${enrollmentId.slice(0, 8)}_${Date.now().toString(36)}`);
      await auth.admin.from('lessons').insert({
        enrollment_id: enrollmentId,
        course_id: enrollment.course_id,
        teacher_id: assignedTeacherId,
        student_id: enrollment.student_id,
        student_ids: [enrollment.student_id],
        lesson_type: 'one_to_one',
        agora_channel: channelName,
        lesson_title: 'الحصة التقييمية الأولى',
        lesson_number: 1,
        date_label: firstLessonDate,
        time_label: firstLessonTime,
        status: 'scheduled',
        attendance_status: 'pending',
        duration_minutes: 45,
      });
    }

    await auth.admin.from('notifications').insert({
      user_id: enrollment.student_id,
      title: 'تم اعتماد اشتراكك في الدورة',
      body: 'أصبح بإمكانك الآن الوصول إلى محتوى الدورة المحمي ومتابعة جدول حصصك من لوحة الطالب.',
      type: 'enrollment_approved',
      link_route: 'student-dashboard',
    });

    res.json({ success: true });
  });

  app.post('/api/teacher/enrollments/:id/status', async (req, res) => {
    const auth = await requireApprovedTeacher(req);
    if (!auth.ok) {
      sendAuthError(res, auth);
      return;
    }

    const enrollmentId = sanitizeText(req.params.id, 64);
    if (!isValidUuid(enrollmentId)) {
      res.status(400).json({ code: 'INVALID_ID', message: 'معرّف الطلب غير صالح.' });
      return;
    }

    const body = (req.body || {}) as { status?: unknown; note?: unknown };
    const nextStatus = sanitizeText(body.status, 20);
    if (!['rejected', 'suspended', 'completed'].includes(nextStatus)) {
      res.status(400).json({ code: 'INVALID_STATUS', message: 'الحالة المطلوبة غير صالحة.' });
      return;
    }

    const { data: enrollment } = await auth.admin
      .from('enrollments')
      .select('student_id, course_id')
      .eq('id', enrollmentId)
      .maybeSingle();

    if (!enrollment) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'لم يتم العثور على الاشتراك.' });
      return;
    }

    await auth.admin
      .from('enrollments')
      .update({
        status: nextStatus,
        admin_note: sanitizeText(body.note, 500),
      })
      .eq('id', enrollmentId);

    if (nextStatus === 'suspended' || nextStatus === 'rejected') {
      await auth.admin
        .from('course_access')
        .update({ access_status: 'suspended' })
        .eq('student_id', enrollment.student_id)
        .eq('course_id', enrollment.course_id);
    }

    res.json({ success: true });
  });

  // --------------------------------------------------------------------------
  // Lessons Create & Complete (atomic lesson decrement)
  // --------------------------------------------------------------------------
  app.post('/api/teacher/lessons', async (req, res) => {
    const auth = await requireApprovedTeacher(req);
    if (!auth.ok) {
      sendAuthError(res, auth);
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const courseId = sanitizeText(body.courseId, 60);
    const lessonTitle = sanitizeText(body.lessonTitle, 160);
    const dateLabel = sanitizeText(body.dateLabel, 60);
    const timeLabel = sanitizeText(body.timeLabel, 60);
    const lessonType = body.lessonType === 'group' ? 'group' : 'one_to_one';
    const enrollmentId =
      typeof body.enrollmentId === 'string' && isValidUuid(body.enrollmentId)
        ? body.enrollmentId
        : null;
    const rawStudentIds = Array.isArray(body.studentIds)
      ? body.studentIds.filter((s): s is string => typeof s === 'string' && isValidUuid(s))
      : [];
    const primaryStudentId =
      typeof body.studentId === 'string' && isValidUuid(body.studentId)
        ? body.studentId
        : rawStudentIds[0] || null;
    const studentIds = primaryStudentId
      ? Array.from(new Set([primaryStudentId, ...rawStudentIds]))
      : rawStudentIds;

    if (!VALID_COURSES.has(courseId) || !lessonTitle || !dateLabel || !timeLabel || studentIds.length === 0) {
      res.status(400).json({ code: 'INVALID_LESSON', message: 'يرجى استكمال بيانات الحصة واختيار طالب واحد على الأقل.' });
      return;
    }

    const channelName = sanitizeChannelName(`iqra_${Date.now().toString(36)}_${courseId.slice(0, 6)}`);

    const { data: lesson, error } = await auth.admin
      .from('lessons')
      .insert({
        enrollment_id: enrollmentId,
        course_id: courseId,
        teacher_id: auth.caller.userId,
        student_id: primaryStudentId,
        student_ids: studentIds,
        lesson_type: lessonType,
        agora_channel: channelName,
        lesson_title: lessonTitle,
        lesson_number: Math.max(1, Math.round(Number(body.lessonNumber) || 1)),
        date_label: dateLabel,
        time_label: timeLabel,
        status: 'scheduled',
        attendance_status: 'pending',
        duration_minutes: Math.max(15, Math.min(180, Math.round(Number(body.durationMinutes) || 45))),
      })
      .select('*')
      .single();

    if (error || !lesson) {
      res.status(500).json({ code: 'CREATE_LESSON_FAILED', message: 'تعذر جدولة الحصة.' });
      return;
    }

    await auth.admin.from('notifications').insert(
      studentIds.map((sid) => ({
        user_id: sid,
        title: 'تمت جدولة حصة جديدة',
        body: `${lessonTitle} — ${dateLabel} الساعة ${timeLabel}`,
        type: 'lesson_scheduled',
        link_route: 'student-dashboard',
      }))
    );

    res.status(201).json({ lesson });
  });

  app.post('/api/teacher/lessons/:id/complete', async (req, res) => {
    const auth = await requireApprovedTeacher(req);
    if (!auth.ok) {
      sendAuthError(res, auth);
      return;
    }

    const lessonId = sanitizeText(req.params.id, 64);
    if (!isValidUuid(lessonId)) {
      res.status(400).json({ code: 'INVALID_ID', message: 'معرّف الحصة غير صالح.' });
      return;
    }

    const body = (req.body || {}) as {
      attendanceStatus?: unknown;
      tajweedNote?: unknown;
      nextAssignment?: unknown;
      evaluationScore?: unknown;
    };
    const attendanceStatus = body.attendanceStatus === 'absent' ? 'absent' : 'present';

    const { data: lesson } = await auth.admin
      .from('lessons')
      .select('*')
      .eq('id', lessonId)
      .maybeSingle();

    if (!lesson) {
      res.status(404).json({ code: 'LESSON_NOT_FOUND', message: 'لم يتم العثور على الحصة.' });
      return;
    }

    const wasAlreadyCompleted = lesson.status === 'completed';

    await auth.admin
      .from('lessons')
      .update({
        status: 'completed',
        attendance_status: attendanceStatus,
        ended_at: new Date().toISOString(),
        tajweed_note: sanitizeText(body.tajweedNote, 1000),
        next_assignment: sanitizeText(body.nextAssignment, 600),
        evaluation_score: sanitizeText(body.evaluationScore, 40),
      })
      .eq('id', lessonId);

    if (!wasAlreadyCompleted && attendanceStatus === 'present' && lesson.enrollment_id) {
      const { data: enroll } = await auth.admin
        .from('enrollments')
        .select('remaining_lessons')
        .eq('id', lesson.enrollment_id)
        .maybeSingle();
      if (enroll) {
        const nextRemaining = Math.max(0, Number(enroll.remaining_lessons) - 1);
        await auth.admin
          .from('enrollments')
          .update({
            remaining_lessons: nextRemaining,
            status: nextRemaining === 0 ? 'completed' : 'approved',
          })
          .eq('id', lesson.enrollment_id);
      }
    }

    res.json({ success: true });
  });

  // --------------------------------------------------------------------------
  // Public Contact Inquiries
  // --------------------------------------------------------------------------
  app.post('/api/inquiries', async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const senderName = sanitizeText(body.senderName, 120);
      const senderEmail = sanitizeText(body.senderEmail, 180).toLowerCase();
      const senderPhone = sanitizeText(body.senderPhone, 40);
      const subject = sanitizeText(body.subject, 160);
      const message = sanitizeText(body.message, 2000);

      if (senderName.length < 2 || !isValidEmail(senderEmail) || message.length < 5) {
        res.status(400).json({
          code: 'INVALID_INQUIRY',
          message: 'يرجى إدخال الاسم والبريد الإلكتروني الصحيح ونص الرسالة.',
        });
        return;
      }

      const admin = getSupabaseAdmin();
      if (!admin) {
        res.status(503).json({
          code: 'SUPABASE_NOT_CONFIGURED',
          message: 'تعذر حفظ الرسالة حالياً لأن إعدادات قاعدة البيانات غير مكتملة.',
        });
        return;
      }

      const { error } = await admin.from('contact_inquiries').insert({
        sender_name: senderName,
        sender_email: senderEmail,
        sender_phone: senderPhone,
        subject,
        message,
        status: 'new',
      });

      if (error) {
        res.status(500).json({ code: 'INQUIRY_SAVE_FAILED', message: 'تعذر إرسال الرسالة.' });
        return;
      }

      res.status(201).json({ success: true, message: 'تم استلام رسالتك بنجاح وسنتواصل معك قريباً.' });
    } catch {
      res.status(500).json({ code: 'INQUIRY_ERROR', message: 'حدث خطأ أثناء إرسال الرسالة.' });
    }
  });

  // --------------------------------------------------------------------------
  // Agora Video Classroom Endpoints (mechanics preserved; Supabase Auth verified)
  // --------------------------------------------------------------------------
  app.get('/api/agora/status', async (_req, res) => {
    try {
      const appId = (process.env.AGORA_APP_ID || '').trim();
      const appCert = (process.env.AGORA_APP_CERTIFICATE || '').trim();
      const configured = Boolean(appId && appCert);
      const usage = await getAgoraUsageReport();

      res.json({
        configured,
        usage,
      });
    } catch (err) {
      res.status(500).json({
        code: 'AGORA_STATUS_ERROR',
        message: err instanceof Error ? err.message : 'تعذر التحقق من حالة البث.',
      });
    }
  });

  app.post('/api/agora/token', async (req, res) => {
    try {
      const body = (req.body || {}) as {
        lessonId?: unknown;
        streamKind?: unknown;
        channelName?: unknown;
        participantId?: unknown;
        roleInLesson?: unknown;
        lessonType?: unknown;
      };
      const lessonId = typeof body.lessonId === 'string' ? body.lessonId.trim() : '';
      const streamKind = body.streamKind === 'screen' ? 'screen' : 'main';

      if (!isValidSafeId(lessonId)) {
        res.status(400).json({ code: 'INVALID_LESSON_ID', message: 'معرّف الحصة غير صالح.' });
        return;
      }

      // Enforce Supabase Auth verification whenever Supabase is configured
      let verifiedRole: 'teacher' | 'student' =
        body.roleInLesson === 'teacher' ? 'teacher' : 'student';
      let participantBase =
        typeof body.participantId === 'string' && isValidSafeId(body.participantId.trim())
          ? body.participantId.trim()
          : `guest_${Date.now()}`;
      let resolvedChannel =
        typeof body.channelName === 'string' && body.channelName.trim()
          ? body.channelName.trim()
          : `iqra_${lessonId}`;
      let lessonType: 'one_to_one' | 'group' = body.lessonType === 'group' ? 'group' : 'one_to_one';

      if (isSupabaseAdminConfigured()) {
        const auth = await requireApprovedUser(req);
        if (!auth.ok) {
          sendAuthError(res, auth);
          return;
        }
        verifiedRole = auth.caller.profile.role;
        participantBase = auth.caller.userId;

        if (isValidUuid(lessonId)) {
          const { data: lesson } = await auth.admin
            .from('lessons')
            .select('id, teacher_id, student_id, student_ids, agora_channel, lesson_type')
            .eq('id', lessonId)
            .maybeSingle();

          if (!lesson) {
            res.status(404).json({ code: 'LESSON_NOT_FOUND', message: 'لم يتم العثور على الحصة المطلوبة.' });
            return;
          }

          const studentList = Array.isArray(lesson.student_ids) ? (lesson.student_ids as string[]) : [];
          const isAuthorized =
            verifiedRole === 'teacher' ||
            lesson.student_id === auth.caller.userId ||
            studentList.includes(auth.caller.userId);

          if (!isAuthorized) {
            res.status(403).json({
              code: 'LESSON_ACCESS_DENIED',
              message: 'غير مصرح لك بدخول هذه الحلقة.',
            });
            return;
          }

          if (lesson.agora_channel) resolvedChannel = lesson.agora_channel;
          if (lesson.lesson_type === 'group') lessonType = 'group';
        }
      }

      const usage = await getAgoraUsageReport();
      if (usage.hardStopEnabled && usage.usedMinutes >= usage.monthlyLimitMinutes) {
        res.status(429).json({
          code: 'AGORA_QUOTA_EXCEEDED',
          message: 'تم بلوغ الحد الشهري المجاني المحدد لدقائق البث المرئي (10,000 دقيقة).',
          usage,
        });
        return;
      }

      const appId = (process.env.AGORA_APP_ID || '').trim();
      const appCertificate = (process.env.AGORA_APP_CERTIFICATE || '').trim();
      if (!appId || !appCertificate) {
        res.status(503).json({
          code: 'AGORA_NOT_CONFIGURED',
          message:
            'بيانات Agora App ID و App Certificate غير مضافة في متغيرات البيئة على الخادم بعد.',
          usage,
        });
        return;
      }

      const channelName = sanitizeChannelName(resolvedChannel);
      const rtcAccount = streamKind === 'screen' ? `${participantBase}__screen` : participantBase;

      const ttlSeconds = 3600;
      const token = RtcTokenBuilder.buildTokenWithUserAccount(
        appId,
        appCertificate,
        channelName,
        rtcAccount,
        RtcRole.PUBLISHER,
        ttlSeconds,
        ttlSeconds
      );

      res.json({
        token,
        appId,
        channelName,
        rtcAccount,
        lessonType,
        roleInLesson: verifiedRole,
        expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
        usage,
      });
    } catch (err) {
      res.status(500).json({
        code: 'TOKEN_ISSUE_FAILED',
        message: err instanceof Error ? err.message : 'تعذر إصدار رمز البث الآمن.',
      });
    }
  });

  app.post('/api/agora/usage', async (req, res) => {
    try {
      if (isSupabaseAdminConfigured()) {
        const auth = await requireApprovedUser(req);
        if (!auth.ok) {
          sendAuthError(res, auth);
          return;
        }
      }

      const body = (req.body || {}) as {
        lessonId?: unknown;
        minutesDelta?: unknown;
        sessionEnded?: unknown;
      };
      const lessonId = typeof body.lessonId === 'string' ? body.lessonId.trim() : '';
      const rawDelta = Number(body.minutesDelta);

      if (!isValidSafeId(lessonId) || !Number.isFinite(rawDelta) || rawDelta < 0 || rawDelta > 300) {
        res.status(400).json({ code: 'INVALID_USAGE_REPORT', message: 'بيانات استهلاك الدقائق غير صالحة.' });
        return;
      }

      const monthKey = getCurrentMonthKey();
      const store = readLocalUsageStore();
      const current = store[monthKey] ?? {
        usedMinutes: 0,
        sessionsCount: 0,
        updatedAt: new Date().toISOString(),
      };
      const minutesToAdd = Math.max(0, Math.min(300, Math.round(rawDelta)));
      const nextUsed = current.usedMinutes + minutesToAdd;
      const nextSessions = current.sessionsCount + (body.sessionEnded === true ? 1 : 0);

      store[monthKey] = {
        usedMinutes: nextUsed,
        sessionsCount: nextSessions,
        updatedAt: new Date().toISOString(),
      };
      writeLocalUsageStore(store);

      const admin = getSupabaseAdmin();
      if (admin) {
        const { data: existing } = await admin
          .from('agora_usage')
          .select('used_minutes, total_sessions_count')
          .eq('month_key', monthKey)
          .maybeSingle();

        await admin.from('agora_usage').upsert({
          month_key: monthKey,
          used_minutes: (Number(existing?.used_minutes) || 0) + minutesToAdd,
          total_sessions_count:
            (Number(existing?.total_sessions_count) || 0) + (body.sessionEnded === true ? 1 : 0),
          updated_at: new Date().toISOString(),
        });
      }

      const usage = await getAgoraUsageReport();
      res.json({ usage });
    } catch (err) {
      res.status(500).json({
        code: 'USAGE_LOG_ERROR',
        message: err instanceof Error ? err.message : 'تعذر تحديث عداد الدقائق.',
      });
    }
  });

  return app;
}

export async function startServer(): Promise<void> {
  const app = createApiApp();

  if (process.env.NODE_ENV !== 'production' && !process.env.VERCEL) {
    const vitePkgName = ['vi', 'te'].join('');
    const { createServer: createViteServer } = (await import(vitePkgName)) as typeof import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__currentDir, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const diag = getSupabaseServerDiagnostics();
  if (!diag.publicConfigured || !diag.adminConfigured) {
    const missingNames = Array.from(new Set([...diag.missingPublic, ...diag.missingAdmin]));
    console.warn(
      `[supabase] Incomplete environment configuration. Missing/invalid: ${missingNames.join(', ')}`
    );
  } else {
    console.log(`[supabase] Configuration verified (public key type: ${diag.keyType}).`);
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Iqra Wa Rattil server listening on http://0.0.0.0:${port}`);
  });
}

const isDirectEntrypoint =
  typeof process !== 'undefined' &&
  !process.env.VERCEL &&
  typeof import.meta !== 'undefined' &&
  typeof import.meta.url === 'string' &&
  Boolean(import.meta.url) &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectEntrypoint) {
  void startServer();
}
