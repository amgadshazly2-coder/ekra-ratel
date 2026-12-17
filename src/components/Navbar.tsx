import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Menu, User, X } from 'lucide-react';
import { useAcademy } from '../context/AcademyContext';
import { PageRoute } from '../types/academy';
import { AcademyArchEmblem } from './GeometricOrnament';

export const Navbar: React.FC = () => {
  const { route, navigate, auth, logout, registerLogoSecretClick } = useAcademy();
  const [portalMenuOpen, setPortalMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setPortalMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 36);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const isHome = route === 'home';

  const scrollToSection = (id: string) => {
    const runScroll = () => {
      const el = document.getElementById(id);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    };
    if (!isHome) {
      navigate('home');
      setTimeout(runScroll, 140);
    } else {
      runScroll();
    }
  };

  const navItems: { label: string; id: string; action: () => void; active: boolean }[] = [
    {
      label: 'الرئيسية',
      id: 'home',
      action: () => {
        navigate('home');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      },
      active: route === 'home',
    },
    {
      label: 'عن الأكاديمية',
      id: 'about',
      action: () => navigate('about'),
      active: route === 'about',
    },
    {
      label: 'الدورات',
      id: 'courses',
      action: () => navigate('courses'),
      active: route === 'courses' || route === 'course-detail',
    },
    {
      label: 'الأسئلة الشائعة',
      id: 'faq',
      action: () => scrollToSection('faq-section'),
      active: false,
    },
    {
      label: 'تواصل معنا',
      id: 'contact',
      action: () => navigate('contact'),
      active: route === 'contact',
    },
  ];

  const handleNavAction = (fn: () => void) => {
    setMobileMenuOpen(false);
    setPortalMenuOpen(false);
    fn();
  };

  const handleRouteNav = (target: PageRoute) => {
    setMobileMenuOpen(false);
    setPortalMenuOpen(false);
    navigate(target);
  };

  const getDashboardRoute = (): PageRoute => {
    if (!auth) return 'auth';
    if (auth.role === 'teacher') return 'teacher-dashboard';
    if (auth.role === 'admin') return 'admin-dashboard';
    return 'student-dashboard';
  };

  const headerPositionClass = isHome
    ? scrolled
      ? 'fixed top-0 inset-x-0 z-40 bg-[#062218]/94 backdrop-blur-md border-b border-[#D4B475]/25 shadow-lg transition-colors duration-300'
      : 'fixed top-0 inset-x-0 z-40 bg-gradient-to-b from-[#041B13]/90 via-[#041B13]/45 to-transparent transition-colors duration-300'
    : 'sticky top-0 z-40 bg-[#07261C] text-[#FAF7F0] border-b border-[#D4B475]/25 shadow-sm';

  return (
    <header className={headerPositionClass}>
      <div className="max-w-[1400px] mx-auto px-4 sm:px-8 h-16 sm:h-[72px] flex items-center justify-between gap-4 lg:gap-8">
        {/* Right Zone (RTL start): Brand emblem & title matching reference image */}
        <button
          type="button"
          onClick={() => {
            registerLogoSecretClick();
            handleRouteNav('home');
          }}
          className="inline-flex items-center gap-2.5 text-right whitespace-nowrap shrink-0 cursor-pointer touch-manipulation select-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#E7C374]"
        >
          <AcademyArchEmblem className="w-10 h-10 sm:w-11 sm:h-11 shrink-0 drop-shadow-md" />
          <div className="leading-tight">
            <span className="block font-display text-xl sm:text-2xl font-bold gold-gradient-text tracking-tight">
              اقرأ ورتّل
            </span>
            <span className="block text-[10px] sm:text-[11px] font-medium text-[#E4C788]/90">
              أكاديمية القرآن الكريم
            </span>
          </div>
        </button>

        {/* Center Zone: Exact 5 navigation links from reference */}
        <nav
          className="hidden lg:flex items-center gap-7 text-sm font-medium text-[#FAF7F0]/92"
          aria-label="التنقل الرئيسي"
        >
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavAction(item.action)}
              className={`whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#E7C374] ${
                item.active
                  ? 'text-[#F2D48E] border-[#DFB664] font-semibold'
                  : 'border-transparent text-[#FAF7F0]/90 hover:text-[#F2D48E] hover:border-[#DFB664]/50'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Left Zone (RTL end): Gold pill Login / Account button */}
        <div className="flex items-center gap-2.5 shrink-0" ref={menuRef}>
          <div className="relative">
            <button
              type="button"
              onClick={() => setPortalMenuOpen((prev) => !prev)}
              aria-expanded={portalMenuOpen}
              className="inline-flex items-center gap-2 px-4 sm:px-5 py-2 text-xs sm:text-sm font-bold text-[#14251C] bg-gradient-to-b from-[#F3D68F] to-[#C89942] hover:from-[#F7DF9F] hover:to-[#D5A74E] rounded-full shadow-[0_6px_18px_rgba(212,180,117,0.32)] border border-[#FAE5A8]/60 transition-all whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F3D68F]"
            >
              <User className="w-4 h-4 shrink-0" />
              <span>{auth ? 'لوحة الحساب' : 'تسجيل الدخول'}</span>
              <ChevronDown className="w-3.5 h-3.5 opacity-80" />
            </button>

            {portalMenuOpen && (
              <div className="absolute left-0 mt-2.5 w-64 bg-[#FFFDF9] text-[#18201C] border border-[#DFC99B] rounded-2xl shadow-2xl py-2 z-50 text-right">
                {auth && (
                  <div className="px-4 py-2.5 border-b border-[#E2D9C5] mb-1">
                    <p className="text-xs text-[#4B5851]">
                      مسجل الدخول ({auth.role === 'admin' ? 'إدارة' : auth.role === 'teacher' ? 'معلم' : 'طالب'})
                    </p>
                    <p className="text-sm font-semibold text-[#0D4A38] truncate">{auth.name}</p>
                    <button
                      type="button"
                      onClick={() => handleRouteNav(getDashboardRoute())}
                      className="mt-2 w-full text-center py-1.5 px-3 text-xs font-medium bg-[#0D4A38] text-[#FAF7F0] rounded-lg hover:bg-[#083628] cursor-pointer"
                    >
                      فتح لوحة التحكم
                    </button>
                  </div>
                )}

                <div className="px-3 py-1 text-xs font-medium text-[#4B5851]">الحساب والتسجيل</div>
                <button
                  type="button"
                  onClick={() => handleRouteNav('auth')}
                  className="w-full text-right px-4 py-2 text-sm text-[#18201C] hover:bg-[#F3EDE0] transition-colors cursor-pointer"
                >
                  تسجيل الدخول الموحد
                </button>
                <button
                  type="button"
                  onClick={() => handleRouteNav('register')}
                  className="w-full text-right px-4 py-2 text-sm text-[#18201C] hover:bg-[#F3EDE0] transition-colors cursor-pointer"
                >
                  تسجيل طالب جديد
                </button>
                <button
                  type="button"
                  onClick={() => handleRouteNav('quran')}
                  className="w-full text-right px-4 py-2 text-sm text-[#0D4A38] font-semibold hover:bg-[#F3EDE0] transition-colors cursor-pointer"
                >
                  المصحف التفاعلي والحفظ
                </button>

                <div className="my-1.5 border-t border-[#E2D9C5]" />
                <div className="px-3 py-1 text-xs font-medium text-[#4B5851]">لوحات التحكم المحمية</div>
                <button
                  type="button"
                  onClick={() => handleRouteNav('student-dashboard')}
                  className="w-full text-right px-4 py-2 text-sm text-[#18201C] hover:bg-[#F3EDE0] transition-colors cursor-pointer"
                >
                  لوحة الطالب
                </button>
                <button
                  type="button"
                  onClick={() => handleRouteNav('teacher-dashboard')}
                  className="w-full text-right px-4 py-2 text-sm text-[#18201C] hover:bg-[#F3EDE0] transition-colors cursor-pointer"
                >
                  لوحة المعلم
                </button>
                {auth?.role === 'admin' && (
                  <button
                    type="button"
                    onClick={() => handleRouteNav('admin-dashboard')}
                    className="w-full text-right px-4 py-2 text-sm text-[#18201C] hover:bg-[#F3EDE0] transition-colors cursor-pointer"
                  >
                    لوحة الإدارة
                  </button>
                )}

                {auth && (
                  <>
                    <div className="my-1.5 border-t border-[#E2D9C5]" />
                    <button
                      type="button"
                      onClick={() => {
                        setPortalMenuOpen(false);
                        void logout();
                      }}
                      className="w-full text-right px-4 py-2 text-sm text-[#8F2D2D] hover:bg-[#F3EDE0] transition-colors cursor-pointer"
                    >
                      تسجيل الخروج
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="lg:hidden p-2 rounded-lg text-[#F3D68F] hover:bg-[#FAF7F0]/10 cursor-pointer min-w-[44px] min-h-[44px] flex items-center justify-center"
            aria-label={mobileMenuOpen ? 'إغلاق القائمة' : 'فتح القائمة'}
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <div className="lg:hidden bg-[#062319]/98 backdrop-blur-md border-t border-b border-[#D4B475]/25 px-5 py-4 space-y-1 text-[#FAF7F0]">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavAction(item.action)}
              className={`block w-full text-right py-2.5 px-3 rounded-lg text-sm font-medium cursor-pointer ${
                item.active
                  ? 'bg-[#D4B475] text-[#14251C] font-bold'
                  : 'text-[#FAF7F0] hover:bg-[#0D4A38]'
              }`}
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => handleRouteNav('quran')}
            className={`block w-full text-right py-2.5 px-3 rounded-lg text-sm font-medium cursor-pointer ${
              route === 'quran'
                ? 'bg-[#D4B475] text-[#14251C] font-bold'
                : 'text-[#E7C374] hover:bg-[#0D4A38]'
            }`}
          >
            المصحف التفاعلي والحفظ
          </button>
        </div>
      )}
    </header>
  );
};
