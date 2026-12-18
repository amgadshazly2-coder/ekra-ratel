import React from 'react';
import { useAcademy } from '../context/AcademyContext';
import { RubElHizbIcon } from './GeometricOrnament';

export const Footer: React.FC = () => {
  const { navigate, openEnrollmentDrawer } = useAcademy();

  return (
    <footer className="bg-[#0D4A38] text-[#FAF7F0] border-t border-[#083628]">
      <div className="max-w-[1280px] mx-auto px-5 sm:px-8 py-14">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-12 border-b border-[#FAF7F0]/15">
          <div className="md:col-span-4 space-y-4">
            <div className="inline-flex items-center gap-3 select-none">
              <RubElHizbIcon className="w-6 h-6 text-[#D4B475]" />
              <span className="font-display text-2xl font-bold text-[#FAF7F0]">اقرأ ورتّل</span>
            </div>
            <p className="text-sm leading-7 text-[#FAF7F0]/80 max-w-sm">
              أكاديمية متخصصة في تعليم القرآن الكريم بالتلقي المتدرج، تجمع بين منهج نور البيان، وشرح تحفة الأطفال، وحلقات تصحيح التلاوة والتجويد التطبيقي.
            </p>
            <p className="text-xs text-[#D4B475]">
              مواعيد العمل الإداري: السبت إلى الخميس · ٩ صباحاً – ٩ مساءً بتوقيت القاهرة
            </p>
          </div>

          <div className="md:col-span-2 space-y-3">
            <h3 className="font-sans text-sm font-semibold text-[#D4B475]">الأقسام الرئيسية</h3>
            <ul className="space-y-2.5 text-sm text-[#FAF7F0]/85">
              <li>
                <button type="button" onClick={() => navigate('home')} className="hover:text-[#D4B475] cursor-pointer">
                  الرئيسية
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('about')} className="hover:text-[#D4B475] cursor-pointer">
                  عن الأكاديمية
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('courses')} className="hover:text-[#D4B475] cursor-pointer">
                  الدورات والمناهج
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('quran')} className="hover:text-[#D4B475] cursor-pointer">
                  المصحف التفاعلي والحفظ
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('contact')} className="hover:text-[#D4B475] cursor-pointer">
                  تواصل معنا والأسئلة
                </button>
              </li>
            </ul>
          </div>

          <div className="md:col-span-3 space-y-3">
            <h3 className="font-sans text-sm font-semibold text-[#D4B475]">البرامج والالتحاق</h3>
            <ul className="space-y-2.5 text-sm text-[#FAF7F0]/85">
              <li>
                <button
                  type="button"
                  onClick={() => navigate('course-detail', 'noor-albayan')}
                  className="hover:text-[#D4B475] cursor-pointer"
                >
                  دورة نور البيان في التأسيس
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('course-detail', 'tuhfat-alatfal')}
                  className="hover:text-[#D4B475] cursor-pointer"
                >
                  شرح متن تحفة الأطفال
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('course-detail', 'tajweed-correction')}
                  className="hover:text-[#D4B475] cursor-pointer"
                >
                  حلقات تصحيح التلاوة والتجويد
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('register')}
                  className="hover:text-[#D4B475] cursor-pointer"
                >
                  تسجيل طالب جديد
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => openEnrollmentDrawer('noor-albayan')}
                  className="hover:text-[#D4B475] cursor-pointer"
                >
                  تقديم طلب الالتحاق بدورة
                </button>
              </li>
            </ul>
          </div>

          <div className="md:col-span-3 space-y-3">
            <h3 className="font-sans text-sm font-semibold text-[#D4B475]">الدعم والتواصل المباشر</h3>
            <p className="text-sm leading-6 text-[#FAF7F0]/80">
              للاستفسار عن تحديد المستوى أو تنسيق موعد الحصة الأولى:
            </p>
            <a
              href="https://wa.me/201272118488"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#FAF7F0] text-[#0D4A38] text-sm font-semibold hover:bg-[#F3EDE0] transition-colors"
            >
              <span>تواصل عبر واتساب</span>
              <span className="tabular-nums text-xs" dir="ltr">+20 127 211 8488</span>
            </a>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#FAF7F0]/70">
          <p>أكاديمية اقرأ ورتّل لتعليم القرآن الكريم والتجويد — جميع الحقوق محفوظة {new Date().getFullYear()}</p>
          <p>تعليم قرآني متدرج بالتلقي والمشافهة</p>
        </div>
      </div>
    </footer>
  );
};
