import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  Calendar,
  CheckCircle2,
  Flame,
  History,
  Play,
  RefreshCw,
  Target,
  Trash2,
} from 'lucide-react';
import {
  QURAN_SURAH_META,
  QURAN_TOTAL_AYAHS,
  QURAN_TOTAL_SURAHS,
} from '../../data/quranCatalog';
import { useAcademy } from '../../context/AcademyContext';
import { computeQuranStats, toArabicIndic } from '../../lib/quranClient';
import { QuranRevisionQuality } from '../../types/academy';

interface QuranDashboardTabProps {
  onJumpToPosition: (
    surahNumber: number,
    ayahNumberInSurah?: number,
    targetMode?: 'read' | 'memorize'
  ) => void;
}

const QUALITY_LABELS: Record<QuranRevisionQuality, string> = {
  excellent: 'متقن ممتاز',
  good: 'جيد',
  needs_review: 'يحتاج إعادة تثبيت',
};

export const QuranDashboardTab: React.FC<QuranDashboardTabProps> = ({ onJumpToPosition }) => {
  const {
    surahProgress,
    quranState,
    quranBookmarks,
    quranRevisions,
    quranSyncMode,
    updateQuranState,
    removeQuranBookmark,
    logQuranRevision,
  } = useAcademy();

  const stats = useMemo(() => computeQuranStats(surahProgress), [surahProgress]);

  const [goalInput, setGoalInput] = useState<number>(quranState.targetVersesPerDay);
  const [goalSavedMsg, setGoalSavedMsg] = useState('');

  // Quick revision log form
  const [revSurah, setRevSurah] = useState<number>(quranState.lastSurah || 1);
  const [revFromAyah, setRevFromAyah] = useState<number>(1);
  const [revToAyah, setRevToAyah] = useState<number>(7);
  const [revQuality, setRevQuality] = useState<QuranRevisionQuality>('excellent');
  const [revNotes, setRevNotes] = useState('');
  const [revSavedMsg, setRevSavedMsg] = useState('');

  const lastSurahMeta =
    QURAN_SURAH_META.find((s) => s.number === quranState.lastSurah) ?? QURAN_SURAH_META[0];

  const todayStr = new Date().toISOString().slice(0, 10);
  const todayCompleted = quranState.lastGoalDate === todayStr ? quranState.completedToday : 0;
  const goalPct = Math.min(
    100,
    Math.round((todayCompleted / Math.max(1, quranState.targetVersesPerDay)) * 100)
  );

  // Build last 14 days activity calendar
  const last14Days = useMemo(() => {
    const days: { date: string; label: string; active: boolean }[] = [];
    for (let i = 13; i >= 0; i -= 1) {
      const d = new Date(Date.now() - i * 86400000);
      const iso = d.toISOString().slice(0, 10);
      days.push({
        date: iso,
        label: iso.slice(5),
        active: quranState.activeDates.includes(iso),
      });
    }
    return days;
  }, [quranState.activeDates]);

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const safeTarget = Math.max(1, Math.min(500, Math.round(Number(goalInput) || 5)));
    await updateQuranState({ targetVersesPerDay: safeTarget });
    setGoalSavedMsg('تم تحديث هدف الحفظ اليومي.');
    setTimeout(() => setGoalSavedMsg(''), 3000);
  };

  const handleLogRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    const meta = QURAN_SURAH_META.find((s) => s.number === revSurah) ?? QURAN_SURAH_META[0];
    const safeFrom = Math.max(1, Math.min(meta.ayahCount, revFromAyah));
    const safeTo = Math.max(safeFrom, Math.min(meta.ayahCount, revToAyah));
    await logQuranRevision({
      surahNumber: revSurah,
      fromAyah: safeFrom,
      toAyah: safeTo,
      quality: revQuality,
      notes: revNotes.trim(),
    });
    setRevNotes('');
    setRevSavedMsg('تم توثيق جلسة المراجعة وإضافتها للسجل.');
    setTimeout(() => setRevSavedMsg(''), 3500);
  };

  return (
    <div className="space-y-8">
      {/* Sync status notice */}
      <div className="p-4 bg-[#F3EDE0] border border-[#E2D9C5] rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <p className="text-sm font-bold text-[#0D4A38]">
            {quranSyncMode === 'cloud'
              ? 'مزامنة سحابية تلقائية مع حسابك في Supabase'
              : 'حفظ تلقائي لتقدمك على هذا المتصفح'}
          </p>
          <p className="text-xs text-[#4B5851]">
            {quranSyncMode === 'cloud'
              ? 'تُحفظ الإشارات المرجعية والآيات المحفوظة وسجل المراجعة وآخر موضع قراءة تلقائياً في حسابك.'
              : 'تُحفظ الإشارات المرجعية والآيات المحفوظة وسجل المراجعة وآخر موضع قراءة تلقائياً على جهازك.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            onJumpToPosition(quranState.lastSurah, quranState.lastAyah, 'read')
          }
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-xs sm:text-sm font-semibold rounded-xl hover:bg-[#083628] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Play className="w-4 h-4" />
          <span>متابعة القراءة ({lastSurahMeta.name})</span>
        </button>
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl space-y-2">
          <div className="flex items-center justify-between text-xs text-[#4B5851]">
            <span>نسبة الحفظ الإجمالية</span>
            <CheckCircle2 className="w-4 h-4 text-[#0D4A38]" />
          </div>
          <p className="text-3xl font-bold text-[#0D4A38] tabular-nums">
            {stats.memorizedPercent}%
          </p>
          <div className="h-2 bg-[#F3EDE0] rounded-full overflow-hidden">
            <div
              className="h-full bg-[#0D4A38] transition-all"
              style={{ width: `${Math.max(stats.memorizedPercent > 0 ? 2 : 0, stats.memorizedPercent)}%` }}
            />
          </div>
          <p className="text-xs text-[#4B5851] tabular-nums">
            {stats.memorizedAyahsCount} من أصل {QURAN_TOTAL_AYAHS} آية
          </p>
        </div>

        <div className="p-5 bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl space-y-2">
          <div className="flex items-center justify-between text-xs text-[#4B5851]">
            <span>السور المكتملة حفظاً</span>
            <BookOpen className="w-4 h-4 text-[#B88E44]" />
          </div>
          <p className="text-3xl font-bold text-[#0D4A38] tabular-nums">
            {stats.memorizedSurahsCount} <span className="text-sm font-normal text-[#4B5851]">/ {QURAN_TOTAL_SURAHS}</span>
          </p>
          <p className="text-xs text-[#4B5851]">
            آخر موضع: {lastSurahMeta.name} · آية {toArabicIndic(quranState.lastAyah)}
          </p>
        </div>

        <div className="p-5 bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl space-y-2">
          <div className="flex items-center justify-between text-xs text-[#4B5851]">
            <span>آيات بانتظار المراجعة</span>
            <RefreshCw className="w-4 h-4 text-[#B88E44]" />
          </div>
          <p className="text-3xl font-bold text-[#B88E44] tabular-nums">
            {stats.revisionAyahsCount}
          </p>
          <p className="text-xs text-[#4B5851] tabular-nums">
            جلسات المراجعة المسجلة: {quranRevisions.length}
          </p>
        </div>

        <div className="p-5 bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl space-y-2">
          <div className="flex items-center justify-between text-xs text-[#4B5851]">
            <span>هدف اليوم وسلسلة الانتظام</span>
            <Flame className="w-4 h-4 text-[#B88E44]" />
          </div>
          <p className="text-3xl font-bold text-[#0D4A38] tabular-nums">
            {todayCompleted} <span className="text-sm font-normal text-[#4B5851]">/ {quranState.targetVersesPerDay} آيات</span>
          </p>
          <p className="text-xs text-[#B88E44] font-semibold tabular-nums">
            السلسلة المستمرة: {quranState.streakDays} يوم
          </p>
        </div>
      </div>

      {/* Last Position + Daily Goal & 14-day Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-[#0D4A38]">
            <Target className="w-5 h-5" />
            <h2 className="font-display text-2xl font-bold">آخر موضع والهدف اليومي</h2>
          </div>

          <div className="p-4 bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#B88E44]">آخر موضع للقراءة</span>
              <span className="text-xs text-[#4B5851] tabular-nums">
                صفحة {quranState.lastPage} · جزء {quranState.lastJuz}
              </span>
            </div>
            <p className="font-display text-2xl font-bold text-[#0D4A38]">
              {lastSurahMeta.name} — الآية {toArabicIndic(quranState.lastAyah)}
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => onJumpToPosition(quranState.lastSurah, quranState.lastAyah, 'read')}
                className="px-3.5 py-2 bg-[#0D4A38] text-[#FAF7F0] text-xs font-semibold rounded-lg hover:bg-[#083628] cursor-pointer"
              >
                القراءة من هذا الموضع
              </button>
              <button
                type="button"
                onClick={() => onJumpToPosition(quranState.lastSurah, quranState.lastAyah, 'memorize')}
                className="px-3.5 py-2 border border-[#E2D9C5] bg-[#FFFDF9] text-[#0D4A38] text-xs font-semibold rounded-lg hover:bg-[#F3EDE0] cursor-pointer"
              >
                التسميع من هذه الآية
              </button>
            </div>
          </div>

          <form onSubmit={handleSaveGoal} className="space-y-3 pt-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#18201C]">تقدم اليوم ({goalPct}%)</span>
              <span className="text-[#4B5851] tabular-nums">
                {todayCompleted} من {quranState.targetVersesPerDay} آيات
              </span>
            </div>
            <div className="h-2.5 bg-[#F3EDE0] rounded-full overflow-hidden">
              <div className="h-full bg-[#B88E44] transition-all" style={{ width: `${goalPct}%` }} />
            </div>

            <div className="flex items-end gap-3 pt-2">
              <div className="flex-1">
                <label className="block text-xs font-medium text-[#4B5851] mb-1">
                  عدد الآيات المستهدف يومياً
                </label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={goalInput}
                  onChange={(e) => setGoalInput(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm tabular-nums"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 bg-[#0D4A38] text-[#FAF7F0] text-xs font-semibold rounded-lg hover:bg-[#083628] cursor-pointer"
              >
                حفظ الهدف
              </button>
            </div>
            {goalSavedMsg && <p className="text-xs text-[#0D4A38] font-medium">{goalSavedMsg}</p>}
          </form>

          <div className="pt-3 border-t border-[#E2D9C5] space-y-2">
            <div className="flex items-center justify-between text-xs text-[#4B5851]">
              <span className="inline-flex items-center gap-1 font-medium text-[#18201C]">
                <Calendar className="w-3.5 h-3.5 text-[#0D4A38]" />
                نشاط القراءة والتسميع (آخر ١٤ يوماً)
              </span>
              <span className="tabular-nums">{quranState.activeDates.length} أيام مسجلة</span>
            </div>
            <div className="grid grid-cols-14 gap-1">
              {last14Days.map((day) => (
                <div
                  key={day.date}
                  title={day.date}
                  className={`h-6 rounded ${
                    day.active ? 'bg-[#0D4A38]' : 'bg-[#F3EDE0] border border-[#E2D9C5]'
                  }`}
                />
              ))}
            </div>
          </div>
        </section>

        {/* Bookmarks & Pending Revisions */}
        <section className="lg:col-span-7 space-y-6">
          <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#0D4A38]">
                <Bookmark className="w-5 h-5" />
                <h2 className="font-display text-2xl font-bold">الإشارات المرجعية المحفوظة</h2>
              </div>
              <span className="text-xs text-[#4B5851] tabular-nums">{quranBookmarks.length}</span>
            </div>

            {quranBookmarks.length === 0 ? (
              <p className="text-sm text-[#4B5851] py-4">
                لم تضف إشارات مرجعية بعد. اضغط على أيقونة الإشارة بجانب أي آية أثناء القراءة لحفظها هنا.
              </p>
            ) : (
              <div className="divide-y divide-[#E2D9C5] max-h-64 overflow-y-auto">
                {quranBookmarks.map((bm) => {
                  const meta = QURAN_SURAH_META.find((s) => s.number === bm.surahNumber);
                  return (
                    <div
                      key={bm.id}
                      className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                    >
                      <button
                        type="button"
                        onClick={() => onJumpToPosition(bm.surahNumber, bm.ayahNumberInSurah, 'read')}
                        className="text-right flex-1 hover:text-[#0D4A38] cursor-pointer"
                      >
                        <p className="text-sm font-bold text-[#18201C]">{bm.label}</p>
                        <p className="text-xs text-[#4B5851] tabular-nums">
                          {meta?.name} · آية {toArabicIndic(bm.ayahNumberInSurah)} · صفحة {bm.page} · جزء {bm.juz}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => void removeQuranBookmark(bm.id)}
                        aria-label="حذف الإشارة المرجعية"
                        className="p-2 text-[#8F2D2D] hover:bg-[#FAF7F0] rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#B88E44]">
                <RefreshCw className="w-5 h-5" />
                <h2 className="font-display text-2xl font-bold text-[#18201C]">آيات محددة للمراجعة</h2>
              </div>
              <span className="text-xs text-[#4B5851] tabular-nums">{stats.revisionItems.length}</span>
            </div>

            {stats.revisionItems.length === 0 ? (
              <p className="text-sm text-[#4B5851]">
                لا توجد آيات مؤشرة للمراجعة حالياً. يمكنك تحديد أي آية للمراجعة من وضع القراءة أو التسميع.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2 max-h-48 overflow-y-auto">
                {stats.revisionItems.map((item) => (
                  <button
                    key={`${item.surahNumber}_${item.ayahNumberInSurah}`}
                    type="button"
                    onClick={() =>
                      onJumpToPosition(item.surahNumber, item.ayahNumberInSurah, 'memorize')
                    }
                    className="px-3 py-1.5 bg-[#FAF7F0] border border-[#E2D9C5] hover:border-[#0D4A38] rounded-lg text-xs font-medium text-[#18201C] cursor-pointer"
                  >
                    {item.surahName} · آية {toArabicIndic(item.ayahNumberInSurah)}
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Memorized Surahs & Revision History Log */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-2xl font-bold text-[#18201C]">السور المكتملة حفظاً</h2>
            <span className="text-xs font-semibold text-[#0D4A38] tabular-nums">
              {stats.memorizedSurahsList.length} سورة
            </span>
          </div>
          {stats.memorizedSurahsList.length === 0 ? (
            <p className="text-sm text-[#4B5851]">
              لم تُعتمد سورة كمكتملة الحفظ بعد. أتمّ حفظ آيات أي سورة أو اضغط «تم الحفظ» على السورة.
            </p>
          ) : (
            <div className="divide-y divide-[#E2D9C5] max-h-72 overflow-y-auto">
              {stats.memorizedSurahsList.map((s) => (
                <div key={s.surahNumber} className="py-3 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onJumpToPosition(s.surahNumber, 1, 'memorize')}
                    className="text-right hover:text-[#0D4A38] cursor-pointer"
                  >
                    <p className="font-display text-xl font-bold text-[#18201C]">{s.name}</p>
                    <p className="text-xs text-[#4B5851] tabular-nums">
                      {s.ayahCount} آيات · {s.repetitions} تكرار
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => onJumpToPosition(s.surahNumber, 1, 'memorize')}
                    className="px-3 py-1.5 bg-[#F3EDE0] text-[#0D4A38] text-xs font-semibold rounded-lg hover:bg-[#E2D9C5] cursor-pointer"
                  >
                    مراجعة
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="lg:col-span-7 bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 space-y-5">
          <div className="flex items-center gap-2 text-[#0D4A38]">
            <History className="w-5 h-5" />
            <h2 className="font-display text-2xl font-bold">سجل المراجعة والتسميع</h2>
          </div>

          <form onSubmit={handleLogRevision} className="p-4 bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl space-y-3">
            <p className="text-xs font-bold text-[#0D4A38]">توثيق ورد مراجعة جديد</p>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-[#4B5851] mb-1">السورة</label>
                <select
                  value={revSurah}
                  onChange={(e) => {
                    const num = Number(e.target.value);
                    const meta = QURAN_SURAH_META.find((s) => s.number === num);
                    setRevSurah(num);
                    setRevFromAyah(1);
                    setRevToAyah(Math.min(meta?.ayahCount ?? 7, 10));
                  }}
                  className="w-full px-3 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-xs"
                >
                  {QURAN_SURAH_META.map((s) => (
                    <option key={s.number} value={s.number}>
                      {s.number}. {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#4B5851] mb-1">من آية</label>
                <input
                  type="number"
                  min={1}
                  max={286}
                  value={revFromAyah}
                  onChange={(e) => setRevFromAyah(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#4B5851] mb-1">إلى آية</label>
                <input
                  type="number"
                  min={1}
                  max={286}
                  value={revToAyah}
                  onChange={(e) => setRevToAyah(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-xs tabular-nums"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#4B5851] mb-1">مستوى الإتقان</label>
                <select
                  value={revQuality}
                  onChange={(e) => setRevQuality(e.target.value as QuranRevisionQuality)}
                  className="w-full px-3 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-xs"
                >
                  <option value="excellent">متقن ممتاز</option>
                  <option value="good">جيد</option>
                  <option value="needs_review">يحتاج إعادة تثبيت</option>
                </select>
              </div>
              <div className="sm:col-span-2 flex items-end gap-2">
                <input
                  type="text"
                  maxLength={300}
                  value={revNotes}
                  onChange={(e) => setRevNotes(e.target.value)}
                  placeholder="ملاحظة اختيارية عن المتشابهات أو التجويد"
                  className="flex-1 px-3 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-xs"
                />
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#0D4A38] text-[#FAF7F0] text-xs font-semibold rounded-lg hover:bg-[#083628] whitespace-nowrap cursor-pointer"
                >
                  حفظ المراجعة
                </button>
              </div>
            </div>
            {revSavedMsg && <p className="text-xs text-[#0D4A38] font-medium">{revSavedMsg}</p>}
          </form>

          {quranRevisions.length === 0 ? (
            <p className="text-sm text-[#4B5851]">لم تُسجل جلسات مراجعة بعد.</p>
          ) : (
            <div className="divide-y divide-[#E2D9C5] max-h-60 overflow-y-auto">
              {quranRevisions.map((rev) => {
                const meta = QURAN_SURAH_META.find((s) => s.number === rev.surahNumber);
                return (
                  <div key={rev.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-[#18201C]">
                        {meta?.name ?? `سورة ${rev.surahNumber}`} · الآيات {toArabicIndic(rev.fromAyah)}–{toArabicIndic(rev.toAyah)}
                      </p>
                      {rev.notes && <p className="text-xs text-[#4B5851]">{rev.notes}</p>}
                    </div>
                    <div className="flex items-center gap-3 text-xs shrink-0">
                      <span
                        className={`font-semibold ${
                          rev.quality === 'excellent'
                            ? 'text-[#0D4A38]'
                            : rev.quality === 'good'
                            ? 'text-[#B88E44]'
                            : 'text-[#8F2D2D]'
                        }`}
                      >
                        {QUALITY_LABELS[rev.quality]}
                      </span>
                      <span className="text-[#4B5851] tabular-nums">{rev.reviewedAt}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
