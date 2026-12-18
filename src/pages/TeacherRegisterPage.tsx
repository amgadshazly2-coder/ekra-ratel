import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Loader2,
  Lock,
  Mail,
  Phone,
  ShieldAlert,
  User,
} from 'lucide-react';
import { useAcademy } from '../context/AcademyContext';
import { AcademyArchEmblem } from '../components/GeometricOrnament';

export const TeacherRegisterPage: React.FC = () => {
  const { verifyTeacherInvite, registerTeacherWithInvite, navigate, focusLoginCard } = useAcademy();

  const [inviteToken] = useState(() => {
    if (typeof window === 'undefined') return '';
    const params = new URLSearchParams(window.location.search);
    return (params.get('invite') || '').trim();
  });

  const [checking, setChecking] = useState(true);
  const [inviteValid, setInviteValid] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const [invitedEmail, setInvitedEmail] = useState('');
  const [expiresAt, setExpiresAt] = useState('');

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [specialization, setSpecialization] = useState('');
  const [bio, setBio] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    let active = true;
    const check = async () => {
      if (!inviteToken) {
        setInviteValid(false);
        setInviteError('التسجيل كمدرس متاح فقط عبر رابط دعوة رسمي صادر من مدرس معتمد.');
        setChecking(false);
        return;
      }
      const res = await verifyTeacherInvite(inviteToken);
      if (!active) return;
      if (!res.valid || !res.invitation) {
        setInviteValid(false);
        setInviteError(res.error || 'رابط الدعوة غير صالح أو منتهي الصلاحية.');
      } else {
        setInviteValid(true);
        setInvitedEmail(res.invitation.email);
        setFullName(res.invitation.invitedName || '');
        setExpiresAt(res.invitation.expiresAt);
      }
      setChecking(false);
    };
    void check();
    return () => {
      active = false;
    };
  }, [inviteToken, verifyTeacherInvite]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');

    if (password.length < 8) {
      setSubmitError('كلمة المرور يجب أن تكون 8 أحرف على الأقل.');
      return;
    }
    if (password !== confirmPassword) {
      setSubmitError('كلمتا المرور غير متطابقتين.');
      return;
    }

    setSubmitting(true);
    const res = await registerTeacherWithInvite({
      inviteToken,
      fullName: fullName.trim(),
      email: invitedEmail,
      phone: phone.trim(),
      specialization: specialization.trim(),
      bio: bio.trim(),
      password,
      confirmPassword,
    });
    setSubmitting(false);

    if (!res.ok) {
      setSubmitError(res.error || 'تعذر إنشاء حساب المدرس.');
      return;
    }

    setSuccessMsg(res.message || 'تم إنشاء وتفعيل حساب المدرس بنجاح. يمكنك الآن تسجيل الدخول.');
  };

  return (
    <div className="min-h-[80vh] bg-[#FAF7F0] py-12 sm:py-16 px-4 sm:px-8">
      <div className="max-w-xl mx-auto">
        <button
          type="button"
          onClick={() => navigate('home')}
          className="inline-flex items-center gap-2 text-sm text-[#0D4A38] hover:text-[#083628] mb-6 cursor-pointer"
        >
          <ArrowRight className="w-4 h-4" />
          <span>العودة إلى الصفحة الرئيسية</span>
        </button>

        <div className="bg-[#FFFDF9] border border-[#DFC99B] rounded-2xl shadow-sm p-6 sm:p-9 space-y-6">
          <div className="text-center space-y-2">
            <div className="w-14 h-14 mx-auto">
              <AcademyArchEmblem className="w-14 h-14" />
            </div>
            <h1 className="font-display text-3xl font-bold text-[#0D4A38]">
              تفعيل حساب مدرّس بدعوة رسمية
            </h1>
            <p className="text-sm text-[#4B5851]">
              هذه الصفحة مخصصة فقط للمدرسين الحاصلين على رابط دعوة صالح لمرة واحدة.
            </p>
          </div>

          {checking ? (
            <div className="py-12 text-center space-y-3">
              <Loader2 className="w-8 h-8 animate-spin text-[#0D4A38] mx-auto" />
              <p className="text-sm text-[#4B5851]">جارٍ التحقق من صلاحية رابط الدعوة...</p>
            </div>
          ) : !inviteValid ? (
            <div className="text-center space-y-4 py-6">
              <div className="w-16 h-16 rounded-full bg-[#FDF0F0] text-[#A33333] flex items-center justify-center mx-auto">
                <ShieldAlert className="w-8 h-8" />
              </div>
              <p className="text-sm leading-7 text-[#8B2525] font-medium">{inviteError}</p>
              <button
                type="button"
                onClick={() => navigate('home')}
                className="px-6 py-2.5 rounded-lg bg-[#0D4A38] text-[#FAF7F0] text-sm font-semibold hover:bg-[#083628] cursor-pointer"
              >
                العودة إلى الرئيسية
              </button>
            </div>
          ) : successMsg ? (
            <div className="text-center space-y-5 py-4">
              <div className="w-16 h-16 rounded-full bg-[#E9F5EE] text-[#0D4A38] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <div className="bg-[#F3FAF6] border border-[#BBDAC8] rounded-xl p-5 text-sm leading-7 text-[#0D4A38] font-medium">
                {successMsg}
              </div>
              <button
                type="button"
                onClick={focusLoginCard}
                className="px-6 py-2.5 rounded-lg bg-[#0D4A38] text-[#FAF7F0] text-sm font-semibold hover:bg-[#083628] cursor-pointer"
              >
                تسجيل الدخول إلى لوحة المدرس
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {expiresAt && (
                <div className="p-3 rounded-xl bg-[#F3FAF6] border border-[#C6DFCF] text-xs text-[#0D4A38]">
                  تم التحقق من الدعوة بنجاح. صالحة حتى:{' '}
                  <span className="font-semibold">
                    {new Date(expiresAt).toLocaleDateString('ar-EG')}
                  </span>
                </div>
              )}

              {submitError && (
                <div className="p-3.5 rounded-xl bg-[#FDF0F0] border border-[#E5B8B8] text-sm text-[#8B2525]">
                  {submitError}
                </div>
              )}

              <div>
                <label className="block text-sm font-semibold text-[#18201C] mb-1.5">
                  البريد الإلكتروني المرتبط بالدعوة
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#6B7670] absolute right-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    readOnly
                    dir="ltr"
                    value={invitedEmail}
                    className="w-full pr-10 pl-4 py-2.5 rounded-xl border border-[#DFD5C0] bg-[#F3EDE0]/60 text-sm text-left text-[#4B5851] cursor-not-allowed"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-[#18201C] mb-1.5">
                    الاسم الكامل *
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[#6B7670] absolute right-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full pr-10 pl-4 py-2.5 rounded-xl border border-[#DFD5C0] bg-white text-sm focus:outline-none focus:border-[#0D4A38]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-[#18201C] mb-1.5">
                    رقم الهاتف / واتساب
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-[#6B7670] absolute right-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      dir="ltr"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+20 1xxxxxxxxx"
                      className="w-full pr-10 pl-4 py-2.5 rounded-xl border border-[#DFD5C0] bg-white text-sm text-left focus:outline-none focus:border-[#0D4A38]"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-[#18201C] mb-1.5">
                  التخصص / الإجازة (اختياري)
                </label>
                <input
                  type="text"
                  value={specialization}
                  onChange={(e) => setSpecialization(e.target.value)}
                  placeholder="مثال: تجويد وتصحيح تلاوة، نور البيان، تحفة الأطفال"
                  className="w-full px-4 py-2.5 rounded-xl border border-[#DFD5C0] bg-white text-sm focus:outline-none focus:border-[#0D4A38]"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-[#18201C] mb-1.5">
                  نبذة مختصرة (اختياري)
                </label>
                <textarea
                  rows={2}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-[#DFD5C0] bg-white text-sm focus:outline-none focus:border-[#0D4A38]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-[#18201C] mb-1.5">
                    كلمة المرور *
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#6B7670] absolute right-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full pr-10 pl-4 py-2.5 rounded-xl border border-[#DFD5C0] bg-white text-sm focus:outline-none focus:border-[#0D4A38]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-[#18201C] mb-1.5">
                    تأكيد كلمة المرور *
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#6B7670] absolute right-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full pr-10 pl-4 py-2.5 rounded-xl border border-[#DFD5C0] bg-white text-sm focus:outline-none focus:border-[#0D4A38]"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-xl bg-[#0D4A38] hover:bg-[#083628] disabled:opacity-60 text-[#FAF7F0] text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer min-h-[46px]"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{submitting ? 'جارٍ تفعيل الحساب...' : 'تفعيل حساب المدرس'}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
