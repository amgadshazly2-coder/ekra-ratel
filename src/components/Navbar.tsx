import React, { useEffect, useState } from 'react';
import { Menu, User, X } from 'lucide-react';
import { useAcademy } from '../context/AcademyContext';
import { PageRoute } from '../types/academy';
import { AcademyArchEmblem } from './GeometricOrnament';

export const Navbar: React.FC = () => {
  const { route, navigate, profile, focusLoginCard } = useAcademy();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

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
    fn();
  };

  const handleRouteNav = (target: PageRoute) => {
    setMobileMenuOpen(false);
    navigate(target);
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
          onClick={() => handleRouteNav('home')}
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

        {/* Left Zone (RTL end): Login / Account button matching reference + Mobile menu toggle */}
        <div className="flex items-center gap-2.5 shrink-0">
          {profile ? (
            <button
              type="button"
              onClick={() =>
                navigate(profile.role === 'teacher' ? 'teacher-dashboard' : 'student-dashboard')
              }
              className="hidden sm:inline-flex items-center gap-2 px-4 py-2 rounded-full bg-gradient-to-b from-[#F5DC9C] to-[#D9B160] text-[#14251C] text-xs font-bold shadow-md hover:brightness-105 transition cursor-pointer"
            >
              <User className="w-3.5 h-3.5" />
              <span>{profile.role === 'teacher' ? 'لوحة المدرس' : 'لوحة الطالب'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={focusLoginCard}
              className="hidden sm:inline-flex items-center gap-2 px-5 py-2 rounded-full bg-gradient-to-b from-[#F5DC9C] to-[#D9B160] text-[#14251C] text-xs font-bold shadow-md hover:brightness-105 transition cursor-pointer"
            >
              <span>تسجيل الدخول</span>
              <User className="w-3.5 h-3.5" />
            </button>
          )}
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
