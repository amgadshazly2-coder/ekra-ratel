import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, Loader2, Lock, Mail, Phone, User } from 'lucide-react';
import { useAcademy } from '../context/AcademyContext';
import { AcademyArchEmblem } from '../components/GeometricOrnament';

export const RegisterPage: React.FC = () => {
  const { registerStudent, navigate, focusLoginCard } = useAcademy();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [ageGroup, setAgeGroup] = useState('كبار (18 سنة فأكثر)');
  const [learningLevel, setLearningLevel] = useState('مبتدئ في القراءة بالتشكيل');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (fullName.trim().length < 3) {
      setErrorMsg('يرجى إدخال الاسم الكامل (3 أحرف على الأقل).');
      return;
    }
    if (password.length < 8) {
      setErrorMsg('كلمة المرور يجب أن تكون 8 أحرف على الأقل.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('كلمتا المرور غير متطابقتين.');
      return;
    }

    setSubmitting(true);
    const result = await registerStudent({
      fullName: fullName.trim(),
      email: email.trim().toLowerCase(),
      password,
      confirmPassword,
      phone: phone.trim(),
      ageGroup,
      learningLevel,
    });
    setSubmitting(false);

    if (!result.ok) {
      setErrorMsg(result.error || 'تعذر إنشاء الحساب.');
      return;
    }

    setSuccessMsg(
      result.message ||
        'تم إنشاء حسابك بنجاح. حسابك الآن قيد المراجعة، وسيتم تفعيل حسابك بعد موافقة المدرس.'
    );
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
              تسجيل حساب طالب جديد
            </h1>
            <p className="text-sm text-[#4B5851] leading-6">
              أدخل بياناتك الحقيقية لإنشاء حساب طالب. سيظل الحساب قيد المراجعة حتى تتم الموافقة عليه من أحد المدرسين المعتمدين.
            </p>
          </div>

          {successMsg ? (
            <div className="space-y-5 text-center py-4">
              <div className="w-16 h-16 rounded-full bg-[#E9F5EE] text-[#0D4A38] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <div className="bg-[#F3FAF6] border border-[#BBDAC8] rounded-xl p-5 text-sm leading-7 text-[#0D4A38] font-medium">
                {successMsg}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={focusLoginCard}
                  className="px-6 py-2.5 rounded-lg bg-[#0D4A38] text-[#FAF7F0] text-sm font-semibold hover:bg-[#083628] cursor-pointer"
                >
                  الانتقال لتسجيل الدخول
                </button>
                <button
                  type="button"
                  onClick={() => navigate('quran')}
                  className="px-6 py-2.5 rounded-lg border border-[#E2D9C5] bg-white text-[#18201C] text-sm font-medium hover:bg-[#F3EDE0] cursor-pointer"
                >
                  تصفح المصحف الشريف
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {errorMsg && (
                <div className="p-3.5 rounded-xl bg-[#FDF0F0] border border-[#E5B8B8] text-sm text-[#8B2525]">
                  {errorMsg}
                </div>
              )}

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
                    placeholder="أدخل اسمك الثلاثي أو الرباعي"
                    className="w-full pr-10 pl-4 py-2.5 rounded-xl border border-[#DFD5C0] bg-white text-sm focus:outline-none focus:border-[#0D4A38]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-[#18201C] mb-1.5">
                    البريد الإلكتروني *
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#6B7670] absolute right-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      dir="ltr"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full pr-10 pl-4 py-2.5 rounded-xl border border-[#DFD5C0] bg-white text-sm text-left focus:outline-none focus:border-[#0D4A38]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-[#18201C] mb-1.5">
                    رقم الهاتف / واتساب *
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-[#6B7670] absolute right-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      required
                      dir="ltr"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+20 1xxxxxxxxx"
                      className="w-full pr-10 pl-4 py-2.5 rounded-xl border border-[#DFD5C0] bg-white text-sm text-left focus:outline-none focus:border-[#0D4A38]"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-[#18201C] mb-1.5">
                    الفئة العمرية (اختياري)
                  </label>
                  <select
                    value={ageGroup}
                    onChange={(e) => setAgeGroup(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#DFD5C0] bg-white text-sm focus:outline-none focus:border-[#0D4A38]"
                  >
                    <option>أطفال (5 – 10 سنوات)</option>
                    <option>ناشئة (11 – 17 سنة)</option>
                    <option>كبار (18 سنة فأكثر)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-[#18201C] mb-1.5">
                    المستوى الحالي (اختياري)
                  </label>
                  <select
                    value={learningLevel}
                    onChange={(e) => setLearningLevel(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#DFD5C0] bg-white text-sm focus:outline-none focus:border-[#0D4A38]"
                  >
                    <option>مبتدئ في القراءة بالتشكيل</option>
                    <option>يقرأ القرآن ويحتاج ضبط التجويد</option>
                    <option>متقن ويرغب في مراجعة وحفظ</option>
                  </select>
                </div>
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
                      placeholder="8 أحرف على الأقل"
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
                      placeholder="أعد كتابة كلمة المرور"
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
                <span>{submitting ? 'جارٍ إنشاء الحساب...' : 'إنشاء حساب الطالب'}</span>
              </button>

              <p className="text-center text-xs text-[#5B6860] pt-1">
                لديك حساب بالفعل؟{' '}
                <button
                  type="button"
                  onClick={focusLoginCard}
                  className="text-[#0D4A38] font-bold hover:underline cursor-pointer"
                >
                  تسجيل الدخول
                </button>
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
