import React from 'react';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { ABOUT_GEOMETRY_IMAGE, LESSON_ETIQUETTE } from '../data/academyData';
import { useAcademy } from '../context/AcademyContext';
import { JourneyExplorer } from '../components/JourneyExplorer';
import { GeometricDivider, ResilientImage, RubElHizbIcon } from '../components/GeometricOrnament';

export const AboutPage: React.FC = () => {
  const { navigate } = useAcademy();

  const principles = [
    {
      number: '01',
      title: 'التلقي المباشر قبل الكمّ',
      description:
        'نُقدّم ضبط المخرج وصحة النطق في كل آية على سرعة الختم أو كثرة الصفحات، لأن القرآن الكريم يُؤخذ بالمشافهة والتكرار المنضبط.',
    },
    {
      number: '02',
      title: 'مسارات تناسب كل مستوى',
      description:
        'فصلنا بين مسار التأسيس (نور البيان)، ومسار التأصيل النظري والتطبيقي (تحفة الأطفال)، ومسار المتابعة المستمرة (تصحيح التلاوة) ليجد كل دارس موضعه الصحيح.',
    },
    {
      number: '03',
      title: 'الشفافية الإدارية والمالية',
      description:
        'توضيح كامل لعدد الحصص ومدتها ورسومها منذ اللحظة الأولى، مع تنسيق شخصي لموعد الحصة الأولى قبل أي التزام مالي.',
    },
  ];

  return (
    <div>
      <section className="py-12 sm:py-16 border-b border-[#E2D9C5]">
        <div className="max-w-[1280px] mx-auto px-5 sm:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7 space-y-5">
              <div className="flex items-center gap-2 text-sm text-[#B88E44] font-medium">
                <RubElHizbIcon className="w-4 h-4" />
                <span>عن أكاديمية اقرأ ورتّل</span>
              </div>
              <h1 className="font-display text-4xl sm:text-5xl font-bold text-[#18201C] leading-tight">
                منصة تعليمية تخدم كتاب الله بهدوءٍ ومنهجيةٍ راسخة
              </h1>
              <p className="text-base sm:text-lg leading-8 text-[#4B5851]">
                أُنشئت أكاديمية «اقرأ ورتّل» لتوفير تجربة تعلّم قرآنية رصينة عن بُعد، تجمع بين وضوح المنهج التأسيسي في القراءة العربية والتجويد، وبين المتابعة الفردية التي تحفظ للطالب إتقانه وتدرجه.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => navigate('courses')}
                  className="inline-flex items-center gap-2 px-5 py-3 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] cursor-pointer"
                >
                  <span>استعرض البرامج التعليمية</span>
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => navigate('student-auth')}
                  className="px-5 py-3 bg-[#FFFDF9] border border-[#E2D9C5] text-[#18201C] text-sm font-medium rounded-lg hover:bg-[#F3EDE0] cursor-pointer"
                >
                  ابدأ رحلة التسجيل
                </button>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="aspect-[4/3] rounded-2xl overflow-hidden border border-[#E2D9C5] bg-[#F3EDE0]">
                <ResilientImage
                  src={ABOUT_GEOMETRY_IMAGE}
                  alt="الحرفية الهندسية الإسلامية في الخشب والنحاس"
                  fallbackTitle="اقرأ ورتّل"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="py-16 bg-[#F3EDE0]/50">
        <div className="max-w-[1280px] mx-auto px-5 sm:px-8">
          <div className="max-w-2xl mb-10 space-y-2">
            <p className="text-sm font-medium text-[#B88E44]">ركائز العمل الأكاديمي</p>
            <h2 className="font-display text-3xl font-bold text-[#18201C]">كيف نُدير العملية التعليمية؟</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {principles.map((p) => (
              <div key={p.number} className="p-6 bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl space-y-3">
                <span className="text-sm font-bold text-[#B88E44] tabular-nums">{p.number}.</span>
                <h3 className="font-display text-2xl font-bold text-[#0D4A38]">{p.title}</h3>
                <p className="text-sm leading-7 text-[#4B5851]">{p.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Complete UX Journeys */}
      <JourneyExplorer />

      <GeometricDivider className="max-w-[1280px] mx-auto px-5 sm:px-8" />

      <section className="pb-16">
        <div className="max-w-[1280px] mx-auto px-5 sm:px-8">
          <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 sm:p-10">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              <div className="lg:col-span-5 space-y-3">
                <p className="text-sm font-medium text-[#B88E44]">ميثاق الحصة الأولى وما بعدها</p>
                <h2 className="font-display text-3xl font-bold text-[#18201C]">
                  معلومات الحصص وآداب التعلم
                </h2>
                <p className="text-sm leading-7 text-[#4B5851]">
                  تستغرق كل حصة 45 دقيقة كاملة، ويُخصَّص اللقاء الأول لتقييم النطق وتحديد نقطة الانطلاق دون تكليف الطالب بمقرر فوق طاقته.
                </p>
              </div>

              <div className="lg:col-span-7 space-y-3">
                {LESSON_ETIQUETTE.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex items-start gap-3 p-4 bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl"
                  >
                    <CheckCircle2 className="w-5 h-5 text-[#0D4A38] shrink-0 mt-0.5" />
                    <p className="text-sm leading-6 text-[#18201C]">{item}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
