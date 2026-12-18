import React, { useState } from 'react';
import { ArrowRight, BookOpen, Check, Clock, FileText, Lock, Unlock, Users } from 'lucide-react';
import { COURSES } from '../data/academyData';
import { isCourseAccessCurrentlyValid, useAcademy } from '../context/AcademyContext';
import { ResilientImage, RubElHizbIcon } from '../components/GeometricOrnament';
import { Course, CourseMaterialKind } from '../types/academy';

export const CoursesPage: React.FC = () => {
  const { navigate, openEnrollmentDrawer } = useAcademy();
  const [filter, setFilter] = useState<'all' | Course['category']>('all');

  const filteredCourses =
    filter === 'all' ? COURSES : COURSES.filter((course) => course.category === filter);

  return (
    <div className="py-12 sm:py-16">
      <div className="max-w-[1280px] mx-auto px-5 sm:px-8 space-y-12">
        {/* Header & Filter */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-[#E2D9C5] pb-8">
          <div className="space-y-3 max-w-2xl">
            <div className="flex items-center gap-2 text-sm font-medium text-[#B88E44]">
              <RubElHizbIcon className="w-4 h-4" />
              <span>البرامج الدراسية والرسوم</span>
            </div>
            <h1 className="font-display text-4xl font-bold text-[#18201C]">
              دورات أكاديمية اقرأ ورتّل
            </h1>
            <p className="text-base leading-7 text-[#4B5851]">
              اختر المسار المناسب لمستواك الحالي. التسجيل مفتوح دون بوابات دفع إلكتروني؛ حيث نؤكد الموعد أولاً مع المعلم المختص.
            </p>
          </div>

          <div
            className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#F3EDE0] border border-[#E2D9C5] rounded-xl self-start lg:self-auto"
            role="tablist"
            aria-label="تصفية الدورات"
          >
            {[
              { id: 'all', label: 'جميع الدورات' },
              { id: 'foundation', label: 'نور البيان' },
              { id: 'tajweed-text', label: 'تحفة الأطفال' },
              { id: 'recitation', label: 'تصحيح التلاوة' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={filter === tab.id}
                onClick={() => setFilter(tab.id as typeof filter)}
                className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filter === tab.id
                    ? 'bg-[#0D4A38] text-[#FAF7F0]'
                    : 'text-[#4B5851] hover:text-[#18201C]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Courses Grid */}
        <div className="space-y-8">
          {filteredCourses.map((course, idx) => (
            <article
              key={course.id}
              className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch"
            >
              <div className="lg:col-span-5 bg-[#F3EDE0] border-b lg:border-b-0 lg:border-l border-[#E2D9C5]">
                <ResilientImage
                  src={course.image}
                  alt={course.title}
                  fallbackTitle={course.title}
                  className="w-full h-full min-h-[260px] object-cover"
                />
              </div>

              <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-6">
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#4B5851]">
                    <span className="font-semibold text-[#B88E44] tabular-nums">0{idx + 1}</span>
                    <span aria-hidden="true">·</span>
                    <span>{course.categoryLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{course.lessonsCountText}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{course.lessonDurationMinutes} دقيقة للحصة</span>
                  </div>

                  <h2 className="font-display text-3xl font-bold text-[#18201C]">{course.title}</h2>
                  <p className="text-sm sm:text-base leading-7 text-[#4B5851]">{course.summary}</p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                    {course.outcomes.map((out, oIdx) => (
                      <div key={oIdx} className="flex items-start gap-2 text-sm text-[#18201C]">
                        <Check className="w-4 h-4 text-[#0D4A38] shrink-0 mt-1" />
                        <span>{out}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-5 border-t border-[#E2D9C5] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <span className="text-2xl font-bold text-[#0D4A38] tabular-nums">
                      {course.priceEgp} ج.م
                    </span>
                    <span className="text-sm text-[#4B5851] mr-2">{course.billingLabel}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => navigate('course-detail', course.id)}
                      className="px-4 py-2.5 text-sm font-medium border border-[#E2D9C5] text-[#18201C] rounded-lg hover:bg-[#F3EDE0] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      عرض المنهج التفصيلي
                    </button>
                    <button
                      type="button"
                      onClick={() => openEnrollmentDrawer(course.id)}
                      className="px-5 py-2.5 text-sm font-medium bg-[#0D4A38] text-[#FAF7F0] rounded-lg hover:bg-[#083628] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      طلب الالتحاق بالدورة
                    </button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>

        {/* Comparison Table */}
        <section className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 sm:p-8 space-y-6">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#18201C]">مقارنة سريعة بين الدورات</h2>
            <p className="text-sm text-[#4B5851] mt-1">
              مقارنة واضحة تساعدك في اختيار نقطة البداية الأنسب
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#E2D9C5] text-[#4B5851]">
                  <th className="py-3 px-4 font-semibold">الدورة</th>
                  <th className="py-3 px-4 font-semibold">الهدف الأساسي</th>
                  <th className="py-3 px-4 font-semibold">نظام الحصص</th>
                  <th className="py-3 px-4 font-semibold">مدة الحصة</th>
                  <th className="py-3 px-4 font-semibold">الرسوم</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2D9C5]">
                {COURSES.map((c) => (
                  <tr key={c.id} className="hover:bg-[#FAF7F0]">
                    <td className="py-3.5 px-4 font-semibold text-[#0D4A38]">{c.title}</td>
                    <td className="py-3.5 px-4 text-[#4B5851]">{c.subtitle}</td>
                    <td className="py-3.5 px-4 tabular-nums">{c.lessonsCountText}</td>
                    <td className="py-3.5 px-4 tabular-nums">{c.lessonDurationMinutes} دقيقة</td>
                    <td className="py-3.5 px-4 font-bold text-[#18201C] tabular-nums">
                      {c.priceEgp} ج.م ({c.billingLabel})
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
};

const MATERIAL_KIND_LABELS: Record<CourseMaterialKind, string> = {
  lesson_guide: 'دليل الحصة والمنهج',
  audio_drill: 'تدريب وتوجيه صوتي',
  assignment: 'واجب وتدريب عملي',
  quran_track: 'ورد ومقاطع قرآنية',
};

export const CourseDetailPage: React.FC = () => {
  const {
    selectedCourseId,
    navigate,
    focusHomepageLogin,
    openEnrollmentDrawer,
    auth,
    myTeacherApp,
    courseAccessGrants,
    courseMaterials,
  } = useAcademy();
  const course = COURSES.find((c) => c.id === selectedCourseId) ?? COURSES[0];

  const isAdmin = auth?.role === 'super_admin' || auth?.role === 'admin';
  const isEntitledTeacher =
    auth?.role === 'teacher' &&
    auth?.accountStatus === 'approved' &&
    myTeacherApp?.status === 'approved' &&
    Array.isArray(myTeacherApp.specialties) &&
    myTeacherApp.specialties.includes(course.id);
  const myGrant = courseAccessGrants.find((g) => g.courseId === course.id);
  const isEntitledStudent =
    auth?.role === 'student' &&
    auth?.accountStatus === 'approved' &&
    isCourseAccessCurrentlyValid(myGrant);
  const hasProtectedAccess = Boolean(isAdmin || isEntitledTeacher || isEntitledStudent);
  const materials = courseMaterials[course.id] ?? [];

  return (
    <div className="py-12 sm:py-16">
      <div className="max-w-[1280px] mx-auto px-5 sm:px-8 space-y-10">
        <button
          type="button"
          onClick={() => navigate('courses')}
          className="inline-flex items-center gap-2 text-sm font-medium text-[#4B5851] hover:text-[#0D4A38] cursor-pointer"
        >
          <ArrowRight className="w-4 h-4" />
          <span>العودة إلى جميع الدورات</span>
        </button>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-7 space-y-5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#4B5851]">
              <span className="font-semibold text-[#B88E44]">{course.categoryLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{course.lessonsCountText}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{course.lessonDurationMinutes} دقيقة لكل حصة</span>
            </div>

            <h1 className="font-display text-4xl font-bold text-[#18201C]">{course.title}</h1>
            <p className="text-lg text-[#0D4A38] font-medium">{course.subtitle}</p>
            <p className="text-base leading-8 text-[#4B5851]">{course.summary}</p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div className="p-4 bg-[#FFFDF9] border border-[#E2D9C5] rounded-xl space-y-1">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#B88E44]">
                  <Users className="w-4 h-4" />
                  <span>الفئة المستهدفة</span>
                </div>
                <p className="text-sm text-[#18201C] leading-6">{course.targetAudience}</p>
              </div>

              <div className="p-4 bg-[#FFFDF9] border border-[#E2D9C5] rounded-xl space-y-1">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#B88E44]">
                  <BookOpen className="w-4 h-4" />
                  <span>المتطلب السابق</span>
                </div>
                <p className="text-sm text-[#18201C] leading-6">{course.prerequisites}</p>
              </div>
            </div>

            <div className="p-6 bg-[#FAF7F0] border border-[#E2D9C5] rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-xs text-[#4B5851]">قيمة الاشتراك</p>
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-bold text-[#0D4A38] tabular-nums">{course.priceEgp} ج.م</span>
                  <span className="text-sm text-[#4B5851]">{course.billingLabel}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => openEnrollmentDrawer(course.id)}
                className="px-6 py-3 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                تقديم طلب الالتحاق بهذه الدورة
              </button>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="h-full min-h-[300px] rounded-2xl overflow-hidden border border-[#E2D9C5] bg-[#F3EDE0]">
              <ResilientImage
                src={course.image}
                alt={course.title}
                fallbackTitle={course.title}
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>

        {/* Syllabus & Outcomes */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-4">
          <div className="lg:col-span-7 bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 sm:p-8 space-y-6">
            <h2 className="font-display text-2xl font-bold text-[#18201C]">الخطة الدراسية ومحاور المنهج</h2>
            <div className="divide-y divide-[#E2D9C5]">
              {course.syllabus.map((mod) => (
                <div key={mod.moduleNumber} className="py-4 first:pt-0 last:pb-0 space-y-1.5">
                  <div className="flex items-center gap-2 text-sm font-bold text-[#0D4A38]">
                    <span className="text-[#B88E44] tabular-nums">{mod.moduleNumber}.</span>
                    <span>{mod.title}</span>
                  </div>
                  <p className="text-sm leading-7 text-[#4B5851]">{mod.topics}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 space-y-6">
            <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 sm:p-8 space-y-4">
              <h2 className="font-display text-2xl font-bold text-[#18201C]">مخرجات الدورة</h2>
              <ul className="space-y-3">
                {course.outcomes.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 text-sm leading-6 text-[#18201C]">
                    <Check className="w-4 h-4 text-[#0D4A38] shrink-0 mt-1" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="bg-[#F3EDE0] border border-[#E2D9C5] rounded-2xl p-6 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0D4A38]">
                <Clock className="w-4 h-4" />
                <span>ماذا يحدث بعد إرسال طلبك؟</span>
              </div>
              <p className="text-sm leading-6 text-[#4B5851]">
                تراجع الإدارة طلبك، وبعد تأكيد السداد اليدوي وإسناد المعلم يُفعَّل حسابك ومحتوى هذه الدورة وحصصها المباشرة في لوحة الطالب.
              </p>
            </div>
          </div>
        </div>

        {/* Protected Course Materials (Strict Per-Course Isolation) */}
        <section className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 sm:p-8 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E2D9C5]">
            <div className="flex items-center gap-2.5">
              {hasProtectedAccess ? (
                <Unlock className="w-5 h-5 text-[#0D4A38]" />
              ) : (
                <Lock className="w-5 h-5 text-[#B88E44]" />
              )}
              <div>
                <h2 className="font-display text-2xl font-bold text-[#18201C]">
                  المواد التعليمية المحمية للدورة
                </h2>
                <p className="text-xs text-[#4B5851]">
                  محتوى خاص بدورة «{course.title}» فقط ولا يُتاح إلا للمشتركين المفعَّلين في هذه الدورة
                </p>
              </div>
            </div>

            {hasProtectedAccess && myGrant && (
              <span className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#EEF5F1] text-[#0D4A38] border border-[#0D4A38]/30 tabular-nums self-start sm:self-center">
                اشتراك مفعّل · المتبقي {myGrant.remainingLessons} حصص
                {myGrant.expiresAt ? ` · حتى ${myGrant.expiresAt}` : ''}
              </span>
            )}
          </div>

          {!hasProtectedAccess ? (
            <div className="p-6 bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl text-center space-y-3">
              <Lock className="w-8 h-8 text-[#B88E44] mx-auto" />
              <p className="text-sm font-bold text-[#18201C]">
                {!auth
                  ? `المحتوى مغلق — سجّل الدخول واشترك في دورة «${course.title}» للوصول`
                  : auth.role === 'teacher'
                  ? 'هذه المواد متاحة فقط للمعلمين المعتمدين في تخصص هذه الدورة'
                  : auth.accountStatus !== 'approved'
                  ? 'حسابك قيد مراجعة الإدارة — يُفتح المحتوى بعد اعتماد الحساب وتفعيل اشتراك هذه الدورة'
                  : myGrant?.status === 'suspended'
                  ? 'تم إيقاف اشتراكك في هذه الدورة مؤقتاً من قِبل الإدارة'
                  : myGrant?.status === 'expired'
                  ? 'انتهت صلاحية اشتراكك في هذه الدورة — تواصل مع الإدارة للتجديد'
                  : myGrant && myGrant.remainingLessons <= 0
                  ? 'انتهى رصيد الحصص المتاح لهذه الدورة — يرجى تجديد الاشتراك اليدوي'
                  : `الاشتراك في دورة أخرى لا يفتح هذا المحتوى — يلزم اشتراك مفعّل في دورة «${course.title}»`}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => openEnrollmentDrawer(course.id)}
                  className="px-5 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-xs font-semibold rounded-lg hover:bg-[#083628] cursor-pointer"
                >
                  تقديم طلب التحاق بهذه الدورة
                </button>
                {!auth && (
                  <button
                    type="button"
                    onClick={focusHomepageLogin}
                    className="px-5 py-2.5 border border-[#E2D9C5] bg-[#FFFDF9] text-[#18201C] text-xs font-medium rounded-lg hover:bg-[#F3EDE0] cursor-pointer"
                  >
                    تسجيل الدخول
                  </button>
                )}
              </div>
            </div>
          ) : materials.length === 0 ? (
            <p className="text-sm text-[#4B5851] py-4">
              لم تنشر الإدارة أو المعلم مواد إضافية لهذه الدورة بعد. يمكنك متابعة دروسك المباشرة من لوحة التحكم.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {materials.map((mat) => (
                <div
                  key={mat.id}
                  className="p-5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#B88E44]">
                      <FileText className="w-3.5 h-3.5" />
                      <span>
                        الدرس {mat.lessonOrder} · {MATERIAL_KIND_LABELS[mat.materialType]}
                      </span>
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-[#0D4A38]">{mat.title}</h3>
                  <p className="text-sm leading-7 text-[#4B5851]">{mat.summary}</p>
                  {mat.resourceUrl && /^https:\/\//i.test(mat.resourceUrl) && (
                    <a
                      href={mat.resourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block text-xs font-semibold text-[#0D4A38] underline"
                    >
                      فتح المرفق التعليمي
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
