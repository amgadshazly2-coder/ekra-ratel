import React from 'react';

export const WhatsAppFloat: React.FC = () => {
  return (
    <a
      href="https://wa.me/201272118488"
      target="_blank"
      rel="noopener noreferrer"
      aria-label="تواصل معنا عبر الواتساب على الرقم 01272118488"
      className="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-40 group inline-flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#25D366]"
    >
      <span className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-[#25D366] hover:bg-[#20BD5A] text-white border-2 border-white shadow-[0_8px_24px_rgba(37,211,102,0.42)] flex items-center justify-center transition-transform duration-200 group-hover:scale-105 shrink-0">
        <svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true" className="w-7 h-7">
          <path d="M16.01 4C9.39 4 4.02 9.37 4.02 15.99c0 2.13.56 4.21 1.62 6.04L4 28l6.14-1.61a11.93 11.93 0 0 0 5.87 1.54h.01c6.62 0 11.99-5.37 11.99-11.99C28.01 9.37 22.63 4 16.01 4Zm6.97 16.92c-.29.83-1.71 1.58-2.37 1.67-.61.09-1.38.13-2.23-.14-.52-.17-1.18-.39-2.03-.76-3.57-1.54-5.9-5.14-6.08-5.38-.18-.24-1.45-1.93-1.45-3.68 0-1.75.92-2.61 1.24-2.97.33-.35.71-.44.95-.44.24 0 .47 0 .68.01.22.01.51-.08.8.61.29.71 1.01 2.46 1.1 2.64.09.18.15.39.03.63-.12.24-.18.39-.35.6-.18.2-.37.46-.53.62-.18.18-.36.37-.15.72.21.35.92 1.52 1.98 2.46 1.36 1.21 2.51 1.59 2.86 1.77.36.18.56.15.77-.09.21-.24.89-1.04 1.12-1.39.24-.35.47-.3.8-.18.33.12 2.08.98 2.43 1.16.36.18.59.26.68.41.09.15.09.85-.2 1.68Z" />
        </svg>
      </span>
      <span className="hidden sm:inline-flex items-center px-3 py-1.5 rounded-lg bg-[#FFFDF9]/95 text-[#18241E] border border-[#E5D7B9] shadow-md text-xs font-bold whitespace-nowrap">
        تواصل معنا عبر الواتساب
      </span>
    </a>
  );
};
