import React, { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { ROLE_JOURNEYS } from '../data/academyData';
import { useAcademy } from '../context/AcademyContext';
import { UserRole } from '../types/academy';

export const JourneyExplorer: React.FC = () => {
  const [activeRole, setActiveRole] = useState<UserRole>('student');
  const { navigate } = useAcademy();

  const currentJourney = ROLE_JOURNEYS.find((j) => j.role === activeRole) ?? ROLE_JOURNEYS[0];

  const handleAction = () => {
    if (activeRole === 'student') navigate('student-auth');
    else if (activeRole === 'teacher') navigate('teacher-auth');
    else navigate('admin-dashboard');
  };

  const actionLabel =
    activeRole === 'student'
      ? 'ابدأ رحلة الطالب وسجّل الآن'
      : activeRole === 'teacher'
      ? 'قدّم طلب الانضمام كمعلم'
      : 'استعرض لوحة الإدارة والتنسيق';

  return (
    <section className="py-16 sm:py-20 border-t border-[#E2D9C5]" aria-labelledby="journeys-heading">
      <div className="max-w-[1280px] mx-auto px-5 sm:px-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
          <div className="max-w-2xl space-y-3">
            <p className="text-sm font-medium text-[#B88E44]">خارطة التجربة التعليمية الكاملة</p>
            <h2 id="journeys-heading" className="font-display text-3xl sm:text-4xl font-bold text-[#18201C]">
              من التسجيل حتى حضور الحصة الأولى
            </h2>
            <p className="text-base leading-7 text-[#4B5851]">
              صُمِّمت رحلة كل من الطالب والمعلم والإدارة بخطوات واضحة مترابطة، تمنع التشتت وتضمن انطلاق الحلقة الأولى في موعدها بدقة.
            </p>
          </div>

          <div
            className="inline-flex items-center gap-1 p-1 bg-[#F3EDE0] border border-[#E2D9C5] rounded-xl self-start lg:self-auto"
            role="tablist"
            aria-label="اختيار مسار المستخدم"
          >
            {(
              [
                { id: 'student', label: 'رحلة الطالب' },
                { id: 'teacher', label: 'رحلة المعلم' },
                { id: 'admin', label: 'رحلة الإدارة' },
              ] as { id: UserRole; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeRole === tab.id}
                onClick={() => setActiveRole(tab.id)}
                className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeRole === tab.id
                    ? 'bg-[#0D4A38] text-[#FAF7F0] shadow-sm'
                    : 'text-[#4B5851] hover:text-[#18201C]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 sm:p-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 mb-8 border-b border-[#E2D9C5]">
            <div>
              <h3 className="font-display text-2xl font-bold text-[#0D4A38]">{currentJourney.roleTitle}</h3>
              <p className="text-sm text-[#4B5851] mt-1.5 leading-6">{currentJourney.summary}</p>
            </div>
            <button
              type="button"
              onClick={handleAction}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start md:self-auto"
            >
              <span>{actionLabel}</span>
              <ArrowLeft className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-5 gap-6">
            {currentJourney.steps.map((step) => (
              <div
                key={step.stepNumber}
                className="flex flex-col justify-between p-5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-[#4B5851] mb-3 pb-2.5 border-b border-[#E2D9C5]">
                    <span className="font-bold text-[#B88E44] tabular-nums">{step.stepNumber}. المرحلة</span>
                    <span className="tabular-nums">{step.durationHint}</span>
                  </div>
                  <h4 className="font-sans text-base font-semibold text-[#18201C] mb-2 leading-6">
                    {step.title}
                  </h4>
                  <p className="text-sm text-[#4B5851] leading-6 mb-3">{step.actorAction}</p>
                </div>
                <p className="text-xs text-[#0D4A38] font-medium pt-3 border-t border-[#E2D9C5]/80 leading-5">
                  النتيجة: {step.systemOutcome}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};
