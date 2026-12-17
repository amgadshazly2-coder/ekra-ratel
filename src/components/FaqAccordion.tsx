import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { FAQS } from '../data/academyData';

export const FaqAccordion: React.FC = () => {
  const [openId, setOpenId] = useState<string>(FAQS[0].id);

  return (
    <div className="divide-y divide-[#E2D9C5] border-y border-[#E2D9C5]">
      {FAQS.map((item) => {
        const isOpen = openId === item.id;
        return (
          <div key={item.id} className="py-5">
            <button
              type="button"
              onClick={() => setOpenId(isOpen ? '' : item.id)}
              aria-expanded={isOpen}
              className="w-full flex items-center justify-between gap-4 text-right cursor-pointer group"
            >
              <div className="space-y-1">
                <span className="text-xs text-[#B88E44] font-medium block">{item.category}</span>
                <span className="text-base sm:text-lg font-semibold text-[#18201C] group-hover:text-[#0D4A38] transition-colors block">
                  {item.question}
                </span>
              </div>
              <ChevronDown
                className={`w-5 h-5 text-[#4B5851] shrink-0 transition-transform duration-200 ${
                  isOpen ? 'rotate-180 text-[#0D4A38]' : ''
                }`}
              />
            </button>
            {isOpen && (
              <p className="mt-3 text-sm sm:text-base leading-7 text-[#4B5851] pl-8">
                {item.answer}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
};
