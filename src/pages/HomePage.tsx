import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  Clock,
  Compass,
  Lock,
  LogIn,
  LogOut,
  Mail,
  PlaySquare,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  ABOUT_GEOMETRY_IMAGE,
  COURSES,
  HERO_IMAGE,
  LESSON_ETIQUETTE,
} from '../data/academyData';
import { useAcademy } from '../context/AcademyContext';
import { CourseId, UserRole } from '../types/academy';
import {
  AcademyArchEmblem,
  GeometricCornerPattern,
  GeometricDivider,
  ResilientImage,
  RubElHizbIcon,
} from '../components/GeometricOrnament';
import { JourneyExplorer } from '../components/JourneyExplorer';
import { FaqAccordion } from '../components/FaqAccordion';

interface GoldParticle {
  id: number;
  left: string;
  top: string;
  size: number;
  duration: string;
  delay: string;
  dx: string;
}

const GOLD_PARTICLES: GoldParticle[] = [
  { id: 1, left: '12%', top: '68%', size: 3, duration: '13s', delay: '0s', dx: '14px' },
  { id: 2, left: '18%', top: '42%', size: 4, duration: '16s', delay: '1.8s', dx: '-10px' },
  { id: 3, left: '24%', top: '74%', size: 3, duration: '12s', delay: '3.2s', dx: '16px' },
  { id: 4, left: '29%', top: '52%', size: 2, duration: '15s', delay: '0.6s', dx: '8px' },
  { id: 5, left: '34%', top: '36%', size: 4, duration: '17s', delay: '2.4s', dx: '-14px' },
  { id: 6, left: '39%', top: '78%', size: 3, duration: '14s', delay: '4.1s', dx: '12px' },
  { id: 7, left: '44%', top: '58%', size: 2, duration: '11s', delay: '1.2s', dx: '-8px' },
  { id: 8, left: '49%', top: '29%', size: 3, duration: '18s', delay: '3.5s', dx: '10px' },
  { id: 9, left: '53%', top: '72%', size: 4, duration: '15s', delay: '0.9s', dx: '-12px' },
  { id: 10, left: '58%', top: '46%', size: 2, duration: '13s', delay: '2.9s', dx: '15px' },
  { id: 11, left: '63%', top: '62%', size: 3, duration: '16s', delay: '5.0s', dx: '-11px' },
  { id: 12, left: '68%', top: '34%', size: 3, duration: '14s', delay: '1.5s', dx: '9px' },
  { id: 13, left: '72%', top: '75%', size: 2, duration: '12s', delay: '3.8s', dx: '13px' },
  { id: 14, left: '78%', top: '48%', size: 4, duration: '19s', delay: '0.4s', dx: '-15px' },
  { id: 15, left: '84%', top: '64%', size: 3, duration: '14s', delay: '2.1s', dx: '11px' },
  { id: 16, left: '89%', top: '38%', size: 3, duration: '16s', delay: '4.4s', dx: '-9px' },
  { id: 17, left: '21%', top: '24%', size: 2, duration: '15s', delay: '6.0s', dx: '12px' },
  { id: 18, left: '46%', top: '41%', size: 3, duration: '13s', delay: '5.2s', dx: '-10px' },
];

const FEATURED_COURSE_CARDS: {
  id: CourseId;
  shortTitle: string;
  tagline: string;
  priceBadge: string;
}[] = [
  {
    id: 'noor-albayan',
    shortTitle: 'نور البيان',
    tagline: 'القاعدة الميسرة لتعليم القراءة',
    priceBadge: '250 جنيه للدورة كاملة – 10 حصص',
  },
  {
    id: 'tuhfat-alatfal',
    shortTitle: 'تحفة الأطفال',
    tagline: 'تعليم القرآن للأطفال',
    priceBadge: '250 جنيه للدورة كاملة – 10 حصص',
  },
  {
    id: 'tajweed-correction',
    shortTitle: 'تصحيح التجويد',
    tagline: 'تصحيح التلاوة وإتقان التجويد',
    priceBadge: '250 جنيه شهريًا',
  },
];

export const HomePage: React.FC = () => {
  const {
    navigate,
    openEnrollmentDrawer,
    firebaseUser,
    auth,
    loginWithEmail,
    signInWithGoogle,
    resetPassword,
    logout,
    refreshAuthUser,
  } = useAcademy();

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [loginInfo, setLoginInfo] = useState('');
  const [parallaxOffset, setParallaxOffset] = useState({ x: 0, y: 0 });
  const rafRef = useRef<number | null>(null);

  const courseById = useMemo(() => {
    return new Map(COURSES.map((c) => [c.id, c]));
  }, []);

  const handleStageMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * -10;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * -8;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      setParallaxOffset({ x: nx, y: ny });
    });
  };

  const handleStageMouseLeave = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    setParallaxOffset({ x: 0, y: 0 });
  };

  const routeAfterLogin = (role: UserRole) => {
    if (role === 'super_admin' || role === 'admin') navigate('admin-dashboard');
    else if (role === 'teacher') navigate('teacher-dashboard');
    else navigate('student-dashboard');
  };

  const handleStandardLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginEmail.trim() || !loginPassword) {
      setLoginError('يرجى إدخال اسم المستخدم أو البريد الإلكتروني وكلمة المرور.');
      return;
    }
    setLoginError('');
    setLoginInfo('');
    setLoginLoading(true);
    try {
      const session = await loginWithEmail(loginEmail.trim(), loginPassword);
      routeAfterLogin(session.role);
    } catch (err) {
      setLoginError(
        err instanceof Error
          ? err.message
          : 'البريد الإلكتروني أو كلمة المرور غير صحيحة أو الحساب غير مفعّل.'
      );
    } finally {
      setLoginLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setLoginError('');
    setLoginInfo('');
    setGoogleLoading(true);
    try {
      const session = await signInWithGoogle();
      routeAfterLogin(session.role);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'تعذر تسجيل الدخول عبر Google.');
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!loginEmail.trim() || !loginEmail.includes('@')) {
      setLoginError('اكتب بريدك الإلكتروني أولاً ثم اضغط استعادة كلمة المرور.');
      return;
    }
    setLoginError('');
    setLoginInfo('');
    setResetLoading(true);
    try {
      await resetPassword(loginEmail.trim());
      setLoginInfo('تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني.');
    } catch {
      setLoginError('تعذر إرسال رابط استعادة كلمة المرور؛ تأكد من صحة البريد الإلكتروني.');
    } finally {
      setResetLoading(false);
    }
  };

  const getActiveDashboard = () => {
    if (auth?.role === 'super_admin' || auth?.role === 'admin') return 'admin-dashboard' as const;
    if (auth?.role === 'teacher') return 'teacher-dashboard' as const;
    return 'student-dashboard' as const;
  };

  return (
    <div>
      {/* Full-Viewport Animated Islamic Courtyard Hero + Login Panel + Featured Courses */}
      <section
        onMouseMove={handleStageMouseMove}
        onMouseLeave={handleStageMouseLeave}
        className="relative overflow-hidden bg-[#062218] text-[#FAF7F0] min-h-[calc(100vh)] flex flex-col justify-between"
      >
        {/* Layer 1–5: Layered Animated Cinematic Backdrop */}
        <div className="absolute inset-0 pointer-events-none select-none" aria-hidden="true">
          {/* Parallax + gentle slow ambient drift of courtyard scene */}
          <div
            className="absolute inset-[-1.5%] transition-transform duration-300 ease-out"
            style={{
              transform: `translate3d(${parallaxOffset.x}px, ${parallaxOffset.y}px, 0)`,
            }}
          >
            <img
              src={HERO_IMAGE}
              alt=""
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center animate-cinematic-drift"
            />
          </div>

          {/* Directional Dark Emerald Atmospheric Scrim keeping left mosque/Quran luminous */}
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(270deg, rgba(6, 36, 25, 0.90) 0%, rgba(7, 41, 29, 0.72) 42%, rgba(7, 41, 29, 0.34) 72%, rgba(5, 29, 20, 0.14) 100%)',
            }}
          />

          {/* Top & Bottom Edge Vignette for Navbar & Foreground Blend */}
          <div
            className="absolute inset-x-0 top-0 h-32"
            style={{
              background:
                'linear-gradient(180deg, rgba(4, 24, 17, 0.85) 0%, rgba(4, 24, 17, 0.35) 55%, transparent 100%)',
            }}
          />
          <div
            className="absolute inset-x-0 bottom-0 h-44"
            style={{
              background:
                'linear-gradient(0deg, rgba(5, 27, 19, 0.86) 0%, rgba(5, 27, 19, 0.38) 52%, transparent 100%)',
            }}
          />

          {/* Soft Golden Sunlight Ray Streaming from Left Arch toward Center */}
          <div
            className="absolute -top-12 -left-16 w-[62%] h-[95%] animate-sun-beam"
            style={{
              background:
                'radial-gradient(ellipse at 24% 38%, rgba(255, 214, 130, 0.28) 0%, rgba(244, 190, 92, 0.10) 42%, transparent 72%)',
            }}
          />

          {/* Flickering Warm Lantern Glow Halos (aligned with hanging & floor lanterns) */}
          <div
            className="absolute top-[11%] left-[19%] w-36 h-36 rounded-full animate-lantern-flicker"
            style={{
              background:
                'radial-gradient(circle, rgba(255, 216, 128, 0.42) 0%, rgba(242, 180, 74, 0.12) 48%, transparent 74%)',
            }}
          />
          <div
            className="absolute top-[18%] left-[47%] w-28 h-28 rounded-full animate-lantern-flicker"
            style={{
              animationDelay: '1.6s',
              background:
                'radial-gradient(circle, rgba(255, 214, 124, 0.35) 0%, rgba(242, 180, 74, 0.10) 48%, transparent 74%)',
            }}
          />
          <div
            className="absolute top-[16%] right-[14%] w-32 h-32 rounded-full animate-lantern-flicker"
            style={{
              animationDelay: '2.9s',
              background:
                'radial-gradient(circle, rgba(255, 214, 124, 0.34) 0%, rgba(242, 180, 74, 0.09) 48%, transparent 74%)',
            }}
          />
          <div
            className="absolute bottom-[24%] left-[8%] w-48 h-48 rounded-full animate-lantern-flicker"
            style={{
              animationDelay: '0.8s',
              background:
                'radial-gradient(circle, rgba(255, 206, 110, 0.45) 0%, rgba(235, 166, 62, 0.14) 50%, transparent 76%)',
            }}
          />

          {/* Subtle Golden Floor Reflection Shimmer */}
          <div
            className="hidden sm:block absolute bottom-10 left-[8%] right-[18%] h-24 animate-floor-shimmer"
            style={{
              background:
                'radial-gradient(ellipse at 35% 60%, rgba(255, 218, 138, 0.24) 0%, rgba(220, 178, 92, 0.07) 52%, transparent 78%)',
            }}
          />

          {/* Floating Golden Light Motes */}
          {GOLD_PARTICLES.map((mote) => (
            <span
              key={mote.id}
              className="absolute rounded-full bg-[#FDE49F] animate-gold-mote"
              style={
                {
                  left: mote.left,
                  top: mote.top,
                  width: `${mote.size}px`,
                  height: `${mote.size}px`,
                  boxShadow: '0 0 8px rgba(253, 228, 159, 0.85)',
                  '--mote-dur': mote.duration,
                  '--mote-delay': mote.delay,
                  '--mote-dx': mote.dx,
                } as React.CSSProperties
              }
            />
          ))}
        </div>

        {/* Interactive Foreground Stage */}
        <div className="relative z-10 max-w-[1400px] w-full mx-auto px-4 sm:px-8 pt-24 sm:pt-24 lg:pt-26 pb-6 sm:pb-8 flex-1 flex flex-col justify-between gap-6">
          {/* Upper Split: Cream Login Panel (Right in RTL) + Center Hero Typography */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-5 items-center my-auto pt-2">
            {/* RIGHT COLUMN IN RTL: Cream Arch-Crested Login Card */}
            <div className="lg:col-span-4 xl:col-span-4 order-2 lg:order-1 flex justify-center lg:justify-start">
              <div
                id="unified-login-card"
                tabIndex={-1}
                className="relative w-full max-w-[395px] bg-[#FBF6EC]/96 backdrop-blur-md text-[#1B2821] border border-[#DFC99B] rounded-[24px] shadow-[0_24px_64px_rgba(0,0,0,0.5),0_0_32px_rgba(220,178,94,0.16)] px-5 sm:px-7 pt-9 pb-6 focus:outline-none"
              >
                {/* Decorative Inner Subtle Border */}
                <div
                  className="pointer-events-none absolute inset-1.5 rounded-[19px] border border-[#DFC99B]/45"
                  aria-hidden="true"
                />

                {/* Top Islamic Pointed Arch Crest Tab */}
                <div
                  className="absolute -top-7 left-1/2 -translate-x-1/2 w-[70px] h-[54px] bg-[#FBF6EC] border-t border-x border-[#DFC99B] rounded-t-[35px] flex items-center justify-center shadow-[0_-8px_20px_rgba(0,0,0,0.18)]"
                  aria-hidden="true"
                >
                  <AcademyArchEmblem className="w-10 h-10" />
                </div>

                {firebaseUser && firebaseUser.emailVerified && auth ? (
                  <div className="relative space-y-4 text-center py-2">
                    <h2 className="font-display text-2xl font-bold text-[#17241D]">
                      أهلاً بك، {auth.name}
                    </h2>
                    <p className="text-xs sm:text-sm text-[#56645C]">
                      الحساب المفعّل:{' '}
                      <strong className="text-[#0D4A38]">
                        {auth.role === 'super_admin'
                          ? 'المدير العام للأكاديمية'
                          : auth.role === 'admin'
                            ? 'مدير الأكاديمية'
                            : auth.role === 'teacher'
                              ? 'معلم قرآن كريم'
                              : 'طالب بالأكاديمية'}
                      </strong>
                      {auth.accountStatus === 'pending'
                        ? ' · بانتظار موافقة الإدارة'
                        : auth.accountStatus === 'suspended'
                          ? ' · موقوف مؤقتاً'
                          : ''}
                    </p>
                    {auth.mustChangePassword && (
                      <div className="p-2.5 rounded-xl bg-[#FDF5E4] border border-[#B88E44]/50 text-[11px] leading-5 text-[#7A5618] font-medium">
                        تنبيه أمني: يجب تغيير كلمة المرور المؤقتة فور فتح لوحة التحكم قبل استئناف العمل.
                      </div>
                    )}
                    <div className="space-y-2.5 pt-2">
                      <button
                        type="button"
                        onClick={() => navigate(getActiveDashboard())}
                        className="w-full py-2.5 px-5 rounded-full bg-[#0B4A35] hover:bg-[#083628] text-[#FAF7F0] text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                      >
                        <span>
                          {auth.mustChangePassword
                            ? 'تغيير كلمة المرور والدخول إلى لوحة التحكم'
                            : 'الانتقال إلى لوحة التحكم'}
                        </span>
                        <ArrowLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('quran')}
                        className="w-full py-2.5 px-5 rounded-full bg-[#F2E9D5] hover:bg-[#E7DABF] text-[#0D4A38] border border-[#DFC99B] text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                      >
                        <BookOpen className="w-4 h-4" />
                        <span>فتح المصحف التفاعلي</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void logout()}
                        className="w-full py-2 px-4 rounded-full text-xs font-semibold text-[#8F2D2D] hover:bg-[#F3EDE0] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>تسجيل الخروج</span>
                      </button>
                    </div>
                  </div>
                ) : firebaseUser && !firebaseUser.emailVerified ? (
                  <div className="relative space-y-4 text-center py-2">
                    <h2 className="font-display text-2xl font-bold text-[#17241D]">
                      بانتظار تفعيل البريد الإلكتروني
                    </h2>
                    <p className="text-xs leading-6 text-[#56645C]">
                      يرجى تأكيد الرابط المرسل إلى <strong dir="ltr">{firebaseUser.email}</strong> ثم الضغط على تحديث.
                    </p>
                    <div className="space-y-2.5">
                      <button
                        type="button"
                        onClick={() => void refreshAuthUser()}
                        className="w-full py-2.5 px-5 rounded-full bg-[#0B4A35] hover:bg-[#083628] text-[#FAF7F0] text-sm font-bold cursor-pointer"
                      >
                        تحديث حالة التفعيل
                      </button>
                      <button
                        type="button"
                        onClick={() => void logout()}
                        className="w-full py-2 px-4 rounded-full text-xs font-semibold text-[#8F2D2D] hover:bg-[#F3EDE0] cursor-pointer"
                      >
                        تسجيل الخروج
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="relative">
                    <div className="text-center space-y-1">
                      <h2 className="font-display text-[26px] font-bold text-[#18261F] leading-tight">
                        مرحباً بك في اقرأ ورتّل
                      </h2>
                      <p className="text-xs sm:text-[13px] text-[#5B6860]">
                        سجل دخولك للبدء في رحلتك مع القرآن
                      </p>
                    </div>

                    <form onSubmit={handleStandardLogin} className="mt-5 space-y-3">
                      <div className="relative">
                        <Mail className="w-4 h-4 text-[#7D857E] absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          required
                          autoComplete="username"
                          aria-label="اسم المستخدم أو البريد الإلكتروني"
                          value={loginEmail}
                          onChange={(e) => setLoginEmail(e.target.value)}
                          placeholder="اسم المستخدم أو البريد الإلكتروني"
                          className="w-full bg-white border border-[#E3D6BA] focus:border-[#0B4A35] focus:outline-none rounded-full py-2.5 pr-11 pl-4 text-sm text-[#18201C] placeholder:text-[#7D857E] shadow-inner"
                        />
                      </div>

                      <div className="relative">
                        <Lock className="w-4 h-4 text-[#7D857E] absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="password"
                          required
                          autoComplete="current-password"
                          aria-label="كلمة المرور"
                          value={loginPassword}
                          onChange={(e) => setLoginPassword(e.target.value)}
                          placeholder="كلمة المرور"
                          className="w-full bg-white border border-[#E3D6BA] focus:border-[#0B4A35] focus:outline-none rounded-full py-2.5 pr-11 pl-4 text-sm text-[#18201C] placeholder:text-[#7D857E] shadow-inner"
                        />
                      </div>

                      <div className="flex justify-end px-1">
                        <button
                          type="button"
                          disabled={resetLoading}
                          onClick={() => void handleForgotPassword()}
                          className="text-[11px] font-semibold text-[#0D4A38] hover:text-[#B6822A] hover:underline cursor-pointer disabled:opacity-50"
                        >
                          {resetLoading ? 'جاري الإرسال...' : 'نسيت كلمة المرور؟'}
                        </button>
                      </div>

                      <button
                        type="submit"
                        disabled={loginLoading || googleLoading}
                        className="w-full py-2.5 px-5 rounded-full bg-[#0B4A35] hover:bg-[#083628] text-[#FAF7F0] text-sm font-bold flex items-center justify-center gap-2 shadow-[0_6px_16px_rgba(11,74,53,0.28)] transition-colors cursor-pointer disabled:opacity-60 min-h-[44px]"
                      >
                        <LogIn className="w-4 h-4 shrink-0" />
                        <span>{loginLoading ? 'جاري تسجيل الدخول...' : 'تسجيل الدخول'}</span>
                      </button>
                    </form>

                    {/* Divider "أو" */}
                    <div className="flex items-center gap-3 my-3.5" aria-hidden="true">
                      <div className="h-px flex-1 bg-[#DDD0B5]" />
                      <span className="text-xs font-semibold text-[#6F6A5F]">أو</span>
                      <div className="h-px flex-1 bg-[#DDD0B5]" />
                    </div>

                    {/* Google Sign-In matching Cream Panel Aesthetic */}
                    <button
                      type="button"
                      disabled={loginLoading || googleLoading}
                      onClick={() => void handleGoogleLogin()}
                      className="w-full py-2.5 px-4 rounded-full bg-[#F2E9D5] hover:bg-[#E7DABF] text-[#0D4A38] border border-[#DFC99B] text-sm font-bold flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer disabled:opacity-60 min-h-[44px]"
                    >
                      <span>{googleLoading ? 'جاري الاتصال بـ Google...' : 'الدخول السريع بحساب Google'}</span>
                    </button>

                    {loginInfo && (
                      <div
                        role="status"
                        className="mt-3 p-2.5 rounded-xl bg-[#EEF7F1] border border-[#B8DEC5] text-[11px] leading-5 text-[#0D4A38] text-center"
                      >
                        {loginInfo}
                      </div>
                    )}

                    {loginError && (
                      <div
                        role="alert"
                        className="mt-3 p-2.5 rounded-xl bg-[#FDF2F2] border border-[#E7B5B5] text-[11px] leading-5 text-[#8A2424] text-center"
                      >
                        {loginError}
                      </div>
                    )}

                    <div className="mt-4 text-center space-y-1.5">
                      <p className="text-xs sm:text-[13px] text-[#56645C]">
                        طالب جديد وليس لديك حساب؟{' '}
                        <button
                          type="button"
                          onClick={() => navigate('register')}
                          className="font-bold text-[#B6822A] hover:text-[#8E621A] underline-offset-2 hover:underline cursor-pointer"
                        >
                          سجل الآن
                        </button>
                      </p>
                      <p className="text-[11px] text-[#7A7B72]">
                        تسجيل دخول موحد للطلاب والمعلمين والإدارة
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* CENTER-LEFT IN RTL: Calligraphic Hero Title + Subtitles + 4 Gold Arched Icons */}
            <div className="lg:col-span-8 xl:col-span-8 order-1 lg:order-2 flex flex-col items-center justify-center text-center lg:pl-20 xl:pl-44 space-y-4">
              <div className="space-y-2.5 animate-fade-up">
                <h1
                  className="font-display text-[clamp(3.3rem,6.5vw,5.6rem)] font-bold leading-[1.06] gold-gradient-text select-none"
                  style={{
                    filter: 'drop-shadow(0 8px 26px rgba(0, 0, 0, 0.65))',
                  }}
                >
                  اقرأ وَرَتِّل
                </h1>

                <p className="text-lg sm:text-2xl lg:text-[26px] font-bold text-[#FAF7F0] drop-shadow-sm">
                  أكاديمية متخصصة في تعليم القرآن الكريم
                </p>

                <p className="text-base sm:text-xl font-medium text-[#ECCD88]">
                  تعلم .. احفظ .. وارتقِ بروحك
                </p>
              </div>

              {/* Thin Gold Ornamental Divider */}
              <div
                className="w-full max-w-[440px] flex items-center justify-center gap-3 py-1 animate-fade-up-delay-1"
                aria-hidden="true"
              >
                <div className="h-px flex-1 bg-gradient-to-l from-[#DFB664]/80 to-transparent" />
                <RubElHizbIcon className="w-4 h-4 text-[#DFB664]" />
                <div className="h-px flex-1 bg-gradient-to-r from-[#DFB664]/80 to-transparent" />
              </div>

              {/* 4 Gold Arched-Icon Trust Features matching Reference Row */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-5 w-full max-w-[660px] pt-1 animate-fade-up-delay-2">
                <div className="flex flex-col items-center text-center gap-2 px-1">
                  <span className="w-12 h-12 rounded-t-[20px] rounded-b-lg border border-[#DFB664]/65 bg-[#093224]/70 flex items-center justify-center text-[#F2D48E] shadow-inner">
                    <ShieldCheck className="w-6 h-6" />
                  </span>
                  <span className="text-xs sm:text-[13px] font-semibold text-[#FAF7F0] leading-5">
                    بيئة تعليمية آمنة وموثوقة
                  </span>
                </div>

                <div className="flex flex-col items-center text-center gap-2 px-1">
                  <span className="w-12 h-12 rounded-t-[20px] rounded-b-lg border border-[#DFB664]/65 bg-[#093224]/70 flex items-center justify-center text-[#F2D48E] shadow-inner">
                    <Users className="w-6 h-6" />
                  </span>
                  <span className="text-xs sm:text-[13px] font-semibold text-[#FAF7F0] leading-5">
                    معلمون متخصصون ومؤهلون
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => navigate('quran')}
                  className="group flex flex-col items-center text-center gap-2 px-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#E7C374]"
                >
                  <span className="w-12 h-12 rounded-t-[20px] rounded-b-lg border border-[#DFB664]/65 bg-[#093224]/70 group-hover:border-[#F5DC9C] group-hover:bg-[#0D4A38] flex items-center justify-center text-[#F2D48E] shadow-inner transition-colors">
                    <BookOpen className="w-6 h-6" />
                  </span>
                  <span className="text-xs sm:text-[13px] font-semibold text-[#FAF7F0] group-hover:text-[#F2D48E] leading-5 transition-colors">
                    المصحف الشريف مع التكرار
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => navigate(auth ? getActiveDashboard() : 'courses')}
                  className="group flex flex-col items-center text-center gap-2 px-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#E7C374]"
                >
                  <span className="w-12 h-12 rounded-t-[20px] rounded-b-lg border border-[#DFB664]/65 bg-[#093224]/70 group-hover:border-[#F5DC9C] group-hover:bg-[#0D4A38] flex items-center justify-center text-[#F2D48E] shadow-inner transition-colors">
                    <PlaySquare className="w-6 h-6" />
                  </span>
                  <span className="text-xs sm:text-[13px] font-semibold text-[#FAF7F0] group-hover:text-[#F2D48E] leading-5 transition-colors">
                    دروس تفاعلية عبر الفيديو
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* BOTTOM FOREGROUND CREAM PANEL: "دوراتنا المميزة" */}
          <div className="w-full max-w-[1220px] mx-auto bg-[#F7F0E2]/96 backdrop-blur-md text-[#1B2821] border border-[#DFC99B] rounded-[22px] shadow-[0_24px_64px_rgba(0,0,0,0.48)] px-4 sm:px-6 pt-4 pb-5">
            {/* Centered Header with flanking gold ornamental lines */}
            <div className="flex items-center justify-center gap-3 sm:gap-5">
              <div className="h-px flex-1 max-w-[200px] bg-gradient-to-l from-[#B88E44]/75 to-transparent" />
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rotate-45 bg-[#B88E44]" aria-hidden="true" />
                <h2 className="font-display text-xl sm:text-2xl font-bold text-[#1B2821] whitespace-nowrap">
                  دوراتنا المميزة
                </h2>
                <span className="w-2 h-2 rotate-45 bg-[#B88E44]" aria-hidden="true" />
              </div>
              <div className="h-px flex-1 max-w-[200px] bg-gradient-to-r from-[#B88E44]/75 to-transparent" />
            </div>

            {/* 3 Horizontal Cream Course Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 sm:gap-4 mt-4">
              {FEATURED_COURSE_CARDS.map((card) => {
                const fullCourse = courseById.get(card.id);
                if (!fullCourse) return null;
                return (
                  <article
                    key={card.id}
                    className="bg-[#FCF8EE] border border-[#E5D7B9] hover:border-[#C59845] rounded-2xl p-2.5 flex items-center gap-3 shadow-sm transition-all"
                  >
                    {/* Right-side Course Image Thumbnail (RTL start) */}
                    <button
                      type="button"
                      onClick={() => navigate('course-detail', card.id)}
                      className="w-24 h-24 sm:w-28 sm:h-24 rounded-xl overflow-hidden shrink-0 border border-[#E5D7B9] bg-[#F3EDE0] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#0D4A38]"
                      aria-label={`عرض تفاصيل دورة ${card.shortTitle}`}
                    >
                      <ResilientImage
                        src={fullCourse.image}
                        alt={card.shortTitle}
                        fallbackTitle={card.shortTitle}
                        className="w-full h-full object-cover"
                      />
                    </button>

                    {/* Left-side Course Title, Description, Green Price CTA */}
                    <div className="flex-1 min-w-0 flex flex-col justify-between gap-2 py-0.5 text-right">
                      <div>
                        <button
                          type="button"
                          onClick={() => navigate('course-detail', card.id)}
                          className="font-display text-lg sm:text-xl font-bold text-[#18261F] hover:text-[#0D4A38] transition-colors cursor-pointer text-right block truncate w-full"
                        >
                          {card.shortTitle}
                        </button>
                        <p className="text-xs text-[#54625A] truncate mt-0.5">{card.tagline}</p>
                      </div>

                      <button
                        type="button"
                        onClick={() => openEnrollmentDrawer(card.id)}
                        className="w-full inline-flex items-center justify-between gap-1.5 px-3 py-1.5 rounded-full bg-[#0B4A35] hover:bg-[#083628] text-[#FAF7F0] text-[11px] sm:text-xs font-bold transition-colors cursor-pointer shadow-sm min-h-[36px]"
                      >
                        <span className="truncate tabular-nums">{card.priceBadge}</span>
                        <span className="w-5 h-5 rounded-full bg-[#DFB664] text-[#14251C] flex items-center justify-center shrink-0">
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Complete UX Journeys Section */}
      <JourneyExplorer />

      {/* Methodology & Lesson Etiquette */}
      <section className="py-16 sm:py-20 bg-[#F3EDE0]/55 border-t border-[#E2D9C5]">
        <div className="max-w-[1280px] mx-auto px-5 sm:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-5">
              <div className="aspect-[4/3] rounded-2xl overflow-hidden border border-[#E2D9C5] bg-[#FAF7F0]">
                <ResilientImage
                  src={ABOUT_GEOMETRY_IMAGE}
                  alt="زخرفة هندسية إسلامية خشبية مطعمة بالنحاس والأخضر الزمردي"
                  fallbackTitle="منهجية اقرأ ورتّل"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

            <div className="lg:col-span-7 space-y-6">
              <div className="space-y-3">
                <p className="text-sm font-medium text-[#B88E44]">ضوابط الحلقة القرآنية</p>
                <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#18201C]">
                  تعليم يقوم على التدرج والأدب والوضوح
                </h2>
                <p className="text-base leading-7 text-[#4B5851]">
                  نلتزم في أكاديمية اقرأ ورتّل بضوابط تعليمية واقعية تحفظ للقرآن وقاره وللطالب وقته؛ فلا وعود مبالغة ولا شعارات، بل حصة منظمة وتقييم صادق لكل تقدم.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {LESSON_ETIQUETTE.map((rule, idx) => (
                  <div
                    key={idx}
                    className="p-4 bg-[#FFFDF9] border border-[#E2D9C5] rounded-xl space-y-1.5"
                  >
                    <span className="text-xs font-semibold text-[#B88E44] tabular-nums">
                      0{idx + 1}. من آداب الحصة
                    </span>
                    <p className="text-sm leading-6 text-[#18201C]">{rule}</p>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={() => navigate('about')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] transition-colors cursor-pointer"
                >
                  <Compass className="w-4 h-4" />
                  <span>اقرأ المزيد عن منهج الأكاديمية</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('courses')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 border border-[#E2D9C5] bg-[#FFFDF9] text-[#18201C] text-sm font-medium rounded-lg hover:bg-[#F3EDE0] transition-colors cursor-pointer"
                >
                  <span>استكشف الدورات المتاحة</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Quran Interactive Tool Invitation + FAQs */}
      <section id="faq-section" className="py-16 sm:py-20 border-t border-[#E2D9C5] scroll-mt-20">
        <div className="max-w-[1280px] mx-auto px-5 sm:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
            <div className="lg:col-span-5 space-y-6">
              <div className="p-7 bg-[#0D4A38] text-[#FAF7F0] rounded-2xl relative overflow-hidden">
                <GeometricCornerPattern className="w-44 h-44 text-[#D4B475] absolute -top-10 -left-10" />
                <div className="relative space-y-4">
                  <p className="text-xs font-medium text-[#D4B475]">قسم المصحف والمراجعة الذاتية</p>
                  <h2 className="font-display text-3xl font-bold leading-snug">
                    اقرأ السور وتدرّب على التسميع وإخفاء الآيات
                  </h2>
                  <p className="text-sm leading-7 text-[#FAF7F0]/85">
                    يضم المصحف الشريف كاملاً (١١٤ سورة و٦٢٣٦ آية) بالرسم العثماني، مع تلاوة صوتية لأشهر القراء ونظام تكرار ومراجعة الحفظ.
                  </p>
                  <div className="pt-2 space-y-2 text-xs text-[#FAF7F0]/80">
                    <div className="flex items-center gap-2">
                      <Clock className="w-4 h-4 text-[#D4B475]" />
                      <span>مزامنة فورية لتقدم الحفظ والختمات مع لوحة الطالب</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('quran')}
                    className="mt-2 inline-flex items-center gap-2 px-5 py-2.5 bg-[#FAF7F0] text-[#0D4A38] text-sm font-semibold rounded-lg hover:bg-[#F3EDE0] transition-colors cursor-pointer"
                  >
                    <span>افتح المصحف وقسم الحفظ</span>
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 space-y-6">
              <div>
                <p className="text-sm font-medium text-[#B88E44]">إجابات واضحة قبل التسجيل</p>
                <h2 className="font-display text-3xl font-bold text-[#18201C] mt-1">
                  الأسئلة الشائعة
                </h2>
              </div>
              <FaqAccordion />
            </div>
          </div>
        </div>
      </section>

      <GeometricDivider className="max-w-[1280px] mx-auto px-5 sm:px-8" />

      {/* Closing Call to Action */}
      <section className="pb-16 sm:pb-20">
        <div className="max-w-[1280px] mx-auto px-5 sm:px-8">
          <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-8 sm:p-12 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
            <div className="space-y-3 max-w-2xl">
              <h2 className="font-display text-3xl font-bold text-[#0D4A38]">
                هل أنت مستعد لحجز حصتك التقييمية الأولى؟
              </h2>
              <p className="text-base leading-7 text-[#4B5851]">
                سجّل بياناتك في بوابة الطالب أو تواصل مباشرة عبر الواتساب لتحديد الموعد المناسب دون الحاجة لأي بطاقة بنكية.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => navigate('register')}
                className="px-6 py-3 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                تسجيل طالب جديد
              </button>
              <button
                type="button"
                onClick={() => navigate('contact')}
                className="px-6 py-3 bg-[#FAF7F0] border border-[#E2D9C5] text-[#18201C] text-sm font-medium rounded-lg hover:bg-[#F3EDE0] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                تواصل معنا
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
