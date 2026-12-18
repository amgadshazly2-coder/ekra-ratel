import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  LayoutDashboard,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  RotateCcw,
  Search,
  Square,
  Volume2,
} from 'lucide-react';
import {
  QURAN_JUZ_INDEX,
  QURAN_RECITERS,
  QURAN_SURAH_META,
  QURAN_TOTAL_JUZ,
  QURAN_TOTAL_PAGES,
  QURAN_TOTAL_SURAHS,
} from '../data/quranCatalog';
import { QURAN_SURAHS as TAJWEED_REFERENCE_SURAHS } from '../data/quranData';
import { useAcademy } from '../context/AcademyContext';
import { RubElHizbIcon } from '../components/GeometricOrnament';
import { QuranDashboardTab } from '../components/quran/QuranDashboardTab';
import {
  computeQuranStats,
  findFirstAyahOnPage,
  getAyahAudioUrls,
  getReciterById,
  loadFullQuranDataset,
  toArabicIndic,
} from '../lib/quranClient';
import {
  FullQuranDataset,
  FullQuranSurah,
  FullQuranVerse,
  MemorizationStatus,
  QuranLoopMode,
} from '../types/academy';

function normalizeArabicForSearch(text: string): string {
  return text
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/^سوره\s+/g, '')
    .trim()
    .toLowerCase();
}

export const QuranReaderPage: React.FC = () => {
  const {
    surahProgress,
    quranState,
    quranBookmarks,
    updateSurahProgress,
    updateQuranState,
    toggleAyahMemorized,
    toggleAyahRevision,
    addQuranBookmark,
    removeQuranBookmark,
    logQuranRevision,
  } = useAcademy();

  const [dataset, setDataset] = useState<FullQuranDataset | null>(null);
  const [loadingQuran, setLoadingQuran] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string>('');

  // Main section tabs
  const [activeTab, setActiveTab] = useState<'read' | 'memorize' | 'dashboard'>('read');
  const [sidebarTab, setSidebarTab] = useState<'surahs' | 'juz' | 'pages'>('surahs');
  const [surahSearch, setSurahSearch] = useState<string>('');
  const [pageJumpInput, setPageJumpInput] = useState<string>(String(quranState.lastPage || 1));

  // Reading view states
  const [selectedSurahNum, setSelectedSurahNum] = useState<number>(quranState.lastSurah || 1);
  const [activeAyahNum, setActiveAyahNum] = useState<number>(quranState.lastAyah || 1);
  const [focusMode, setFocusMode] = useState<boolean>(false);
  const [fontScale, setFontScale] = useState<'md' | 'lg' | 'xl' | '2xl'>('lg');
  const [showTajweedHints, setShowTajweedHints] = useState<boolean>(true);

  // Memorization states
  const [memSubMode, setMemSubMode] = useState<'single' | 'list'>('single');
  const [singleRevealed, setSingleRevealed] = useState<boolean>(false);
  const [revealedListMap, setRevealedListMap] = useState<Record<number, boolean>>({});
  const [actionToast, setActionToast] = useState<string>('');

  // Audio & repetition states (synced with quranState)
  const [reciterId, setReciterId] = useState<string>(quranState.reciterId || 'ar.alafasy');
  const [repeatCount, setRepeatCount] = useState<number>(quranState.repeatCount || 3);
  const [pauseSeconds, setPauseSeconds] = useState<number>(quranState.pauseSeconds ?? 2);
  const [loopMode, setLoopMode] = useState<QuranLoopMode>(quranState.loopMode || 'single');
  const [rangeStart, setRangeStart] = useState<number>(quranState.rangeStart || 1);
  const [rangeEnd, setRangeEnd] = useState<number>(quranState.rangeEnd || 7);
  const [autoAdvanceNextVerse, setAutoAdvanceNextVerse] = useState<boolean>(true);

  // Live Audio Player Status
  const [playbackStatus, setPlaybackStatus] = useState<
    'idle' | 'loading' | 'playing' | 'paused' | 'waiting_pause'
  >('idle');
  const [currentRepeatIndex, setCurrentRepeatIndex] = useState<number>(1);
  const [pauseRemainingSec, setPauseRemainingSec] = useState<number>(0);
  const [audioError, setAudioError] = useState<string>('');

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const pauseTimerRef = useRef<number | null>(null);
  const pauseIntervalRef = useRef<number | null>(null);
  const playbackGenRef = useRef<number>(0);
  const verseElementRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const positionSaveTimerRef = useRef<number | null>(null);
  const initializedFromSavedRef = useRef<boolean>(false);

  // Load 114-surah verified Uthmani dataset
  const fetchDataset = useCallback(async () => {
    setLoadingQuran(true);
    setLoadError('');
    try {
      const data = await loadFullQuranDataset();
      setDataset(data);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'تعذر تحميل بيانات المصحف الشريف.');
    } finally {
      setLoadingQuran(false);
    }
  }, []);

  useEffect(() => {
    void fetchDataset();
  }, [fetchDataset]);

  // Sync saved preferences once when loaded from local storage
  useEffect(() => {
    if (!initializedFromSavedRef.current && quranState.lastSurah) {
      setSelectedSurahNum(quranState.lastSurah);
      setActiveAyahNum(quranState.lastAyah || 1);
      setReciterId(quranState.reciterId || 'ar.alafasy');
      setRepeatCount(quranState.repeatCount || 3);
      setPauseSeconds(quranState.pauseSeconds ?? 2);
      setLoopMode(quranState.loopMode || 'single');
      setRangeStart(quranState.rangeStart || 1);
      setRangeEnd(quranState.rangeEnd || 7);
      setPageJumpInput(String(quranState.lastPage || 1));
      initializedFromSavedRef.current = true;
    }
  }, [quranState]);

  const currentSurah: FullQuranSurah | null = useMemo(() => {
    if (!dataset) return null;
    return dataset.surahs.find((s) => s.number === selectedSurahNum) ?? dataset.surahs[0];
  }, [dataset, selectedSurahNum]);

  const currentAyah: FullQuranVerse | null = useMemo(() => {
    if (!currentSurah) return null;
    return (
      currentSurah.ayahs.find((a) => a.numberInSurah === activeAyahNum) ?? currentSurah.ayahs[0]
    );
  }, [currentSurah, activeAyahNum]);

  const currentProgress = surahProgress[selectedSurahNum] ?? {
    status: 'not_started' as MemorizationStatus,
    repetitions: 0,
    memorizedAyahs: [],
    revisionAyahs: [],
  };

  const stats = useMemo(() => computeQuranStats(surahProgress), [surahProgress]);

  const tajweedMapForCurrentSurah = useMemo(() => {
    const refSurah = TAJWEED_REFERENCE_SURAHS.find((s) => s.number === selectedSurahNum);
    const map = new Map<number, { rule: string; detail: string }[]>();
    if (refSurah) {
      refSurah.ayahs.forEach((a) => {
        if (a.tajweedHints && a.tajweedHints.length > 0) {
          map.set(a.number, a.tajweedHints);
        }
      });
    }
    return map;
  }, [selectedSurahNum]);

  const filteredSurahs = useMemo(() => {
    const q = normalizeArabicForSearch(surahSearch);
    if (!q) return QURAN_SURAH_META;
    return QURAN_SURAH_META.filter(
      (s) =>
        normalizeArabicForSearch(s.name).includes(q) ||
        s.englishName.toLowerCase().includes(q) ||
        String(s.number) === q
    );
  }, [surahSearch]);

  const showToast = (msg: string) => {
    setActionToast(msg);
    setTimeout(() => setActionToast(''), 2600);
  };

  const clearTimers = () => {
    if (pauseTimerRef.current !== null) {
      window.clearTimeout(pauseTimerRef.current);
      pauseTimerRef.current = null;
    }
    if (pauseIntervalRef.current !== null) {
      window.clearInterval(pauseIntervalRef.current);
      pauseIntervalRef.current = null;
    }
  };

  const stopAudio = useCallback(() => {
    playbackGenRef.current += 1;
    clearTimers();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.oncanplay = null;
      audioRef.current.src = '';
    }
    setPlaybackStatus('idle');
    setCurrentRepeatIndex(1);
    setPauseRemainingSec(0);
  }, []);

  useEffect(() => {
    return () => {
      playbackGenRef.current += 1;
      clearTimers();
      if (positionSaveTimerRef.current !== null) {
        window.clearTimeout(positionSaveTimerRef.current);
      }
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
      }
    };
  }, []);

  // Debounced position saver
  const scheduleSaveReadingPosition = useCallback(
    (surahNum: number, ayahNum: number, pageNum: number, juzNum: number) => {
      if (positionSaveTimerRef.current !== null) {
        window.clearTimeout(positionSaveTimerRef.current);
      }
      positionSaveTimerRef.current = window.setTimeout(() => {
        void updateQuranState({
          lastSurah: surahNum,
          lastAyah: ayahNum,
          lastPage: pageNum,
          lastJuz: juzNum,
        });
      }, 1200);
    },
    [updateQuranState]
  );

  const selectSurah = useCallback(
    (surahNum: number, startAyah = 1, shouldStopAudio = true) => {
      if (shouldStopAudio) stopAudio();
      const meta = QURAN_SURAH_META.find((s) => s.number === surahNum) ?? QURAN_SURAH_META[0];
      const clampedAyah = Math.max(1, Math.min(meta.ayahCount, startAyah));
      setSelectedSurahNum(surahNum);
      setActiveAyahNum(clampedAyah);
      setRangeStart(1);
      setRangeEnd(Math.min(meta.ayahCount, 10));
      setSingleRevealed(false);
      setRevealedListMap({});
      setPageJumpInput(String(meta.startPage));
      scheduleSaveReadingPosition(surahNum, clampedAyah, meta.startPage, meta.startJuz);
    },
    [stopAudio, scheduleSaveReadingPosition]
  );

  // Refs holding latest playback configuration so recursive onended always reads current user controls
  const playbackConfigRef = useRef({
    reciterId,
    repeatCount,
    pauseSeconds,
    loopMode,
    rangeStart,
    rangeEnd,
    autoAdvanceNextVerse,
    selectedSurahNum,
  });

  useEffect(() => {
    playbackConfigRef.current = {
      reciterId,
      repeatCount,
      pauseSeconds,
      loopMode,
      rangeStart,
      rangeEnd,
      autoAdvanceNextVerse,
      selectedSurahNum,
    };
  }, [
    reciterId,
    repeatCount,
    pauseSeconds,
    loopMode,
    rangeStart,
    rangeEnd,
    autoAdvanceNextVerse,
    selectedSurahNum,
  ]);

  const startVersePlayback = useCallback(
    (surahObj: FullQuranSurah, ayahNumInSurah: number, repeatStep: number, genId: number) => {
      if (playbackGenRef.current !== genId) return;

      const ayah = surahObj.ayahs.find((a) => a.numberInSurah === ayahNumInSurah);
      if (!ayah) {
        stopAudio();
        return;
      }

      clearTimers();
      setAudioError('');
      setActiveAyahNum(ayahNumInSurah);
      setCurrentRepeatIndex(repeatStep);
      setPlaybackStatus('loading');
      setSingleRevealed(false);

      // Smoothly scroll highlighted verse into view
      const el = verseElementRefs.current[ayahNumInSurah];
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }

      scheduleSaveReadingPosition(surahObj.number, ayahNumInSurah, ayah.page, ayah.juz);

      const reciter = getReciterById(playbackConfigRef.current.reciterId);
      const urls = getAyahAudioUrls(reciter, ayah.number);
      let urlIndex = 0;

      if (!audioRef.current) {
        audioRef.current = new Audio();
      }
      const audio = audioRef.current;

      const handleNextStep = () => {
        if (playbackGenRef.current !== genId) return;
        const cfg = playbackConfigRef.current;
        const totalReps = Math.max(1, Math.min(50, cfg.repeatCount));
        const waitSec = Math.max(0, Math.min(15, cfg.pauseSeconds));

        const scheduleAdvance = (targetAyahNum: number, nextRepStep: number) => {
          if (waitSec <= 0) {
            startVersePlayback(surahObj, targetAyahNum, nextRepStep, genId);
            return;
          }
          setPlaybackStatus('waiting_pause');
          setPauseRemainingSec(waitSec);
          let rem = waitSec;
          pauseIntervalRef.current = window.setInterval(() => {
            rem -= 1;
            setPauseRemainingSec(Math.max(0, rem));
          }, 1000);
          pauseTimerRef.current = window.setTimeout(() => {
            clearTimers();
            startVersePlayback(surahObj, targetAyahNum, nextRepStep, genId);
          }, waitSec * 1000);
        };

        // 1. More repetitions remaining for THIS verse?
        if (repeatStep < totalReps) {
          scheduleAdvance(ayahNumInSurah, repeatStep + 1);
          return;
        }

        // 2. Verse repetitions finished! Decide next verse based on loopMode
        if (cfg.loopMode === 'single') {
          if (cfg.autoAdvanceNextVerse && ayahNumInSurah < surahObj.ayahCount) {
            scheduleAdvance(ayahNumInSurah + 1, 1);
          } else {
            stopAudio();
          }
          return;
        }

        if (cfg.loopMode === 'range') {
          const rStart = Math.max(1, Math.min(surahObj.ayahCount, cfg.rangeStart));
          const rEnd = Math.max(rStart, Math.min(surahObj.ayahCount, cfg.rangeEnd));
          if (ayahNumInSurah < rEnd) {
            scheduleAdvance(ayahNumInSurah + 1, 1);
          } else {
            // Loop back to start of selected range automatically
            scheduleAdvance(rStart, 1);
          }
          return;
        }

        // loopMode === 'surah'
        if (ayahNumInSurah < surahObj.ayahCount) {
          scheduleAdvance(ayahNumInSurah + 1, 1);
        } else {
          // Completed entire surah recitation
          stopAudio();
          void updateSurahProgress(surahObj.number, {
            repetitions: (surahProgress[surahObj.number]?.repetitions ?? 0) + 1,
            status:
              surahProgress[surahObj.number]?.status === 'memorized'
                ? 'memorized'
                : 'in_progress',
          });
        }
      };

      const tryLoadUrl = () => {
        if (playbackGenRef.current !== genId) return;
        audio.src = urls[urlIndex];
        audio.load();
        audio.oncanplay = () => {
          if (playbackGenRef.current !== genId) return;
          setPlaybackStatus('playing');
        };
        audio.onended = () => {
          handleNextStep();
        };
        audio.onerror = () => {
          if (playbackGenRef.current !== genId) return;
          if (urlIndex + 1 < urls.length) {
            urlIndex += 1;
            tryLoadUrl();
          } else {
            setAudioError(
              'تعذر تشغيل الملف الصوتي للآية. تأكد من اتصالك بالإنترنت أو جرّب قارئاً آخر.'
            );
            setPlaybackStatus('idle');
          }
        };
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch((err) => {
            if (playbackGenRef.current !== genId) return;
            if (err?.name === 'AbortError') return;
            if (urlIndex + 1 < urls.length) {
              urlIndex += 1;
              tryLoadUrl();
            } else {
              setAudioError('اضغط تشغيل مرة أخرى لبدء التلاوة الصوتية.');
              setPlaybackStatus('idle');
            }
          });
        }
      };

      tryLoadUrl();
    },
    [scheduleSaveReadingPosition, stopAudio, surahProgress, updateSurahProgress]
  );

  const handlePlayFromAyah = (ayahNumberInSurah?: number) => {
    if (!currentSurah) return;
    if (playbackStatus === 'paused' && !ayahNumberInSurah && audioRef.current) {
      audioRef.current
        .play()
        .then(() => setPlaybackStatus('playing'))
        .catch(() => {
          const gen = playbackGenRef.current + 1;
          playbackGenRef.current = gen;
          startVersePlayback(currentSurah, activeAyahNum, currentRepeatIndex, gen);
        });
      return;
    }

    const startAyah =
      ayahNumberInSurah ??
      (loopMode === 'range'
        ? Math.max(1, Math.min(currentSurah.ayahCount, rangeStart))
        : activeAyahNum);

    const gen = playbackGenRef.current + 1;
    playbackGenRef.current = gen;
    startVersePlayback(currentSurah, startAyah, 1, gen);
  };

  const handlePauseAudio = () => {
    clearTimers();
    if (audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
      setPlaybackStatus('paused');
    } else if (playbackStatus === 'waiting_pause') {
      setPlaybackStatus('paused');
    }
  };

  const handleJumpToPage = (pageNum: number) => {
    if (!dataset) return;
    const clamped = Math.max(1, Math.min(QURAN_TOTAL_PAGES, Math.round(pageNum)));
    setPageJumpInput(String(clamped));
    const found = findFirstAyahOnPage(dataset, clamped);
    if (found) {
      selectSurah(found.surahNumber, found.ayahNumberInSurah);
    }
  };

  const handleJumpToJuz = (juzNum: number) => {
    const meta = QURAN_JUZ_INDEX.find((j) => j.juz === juzNum);
    if (meta) {
      selectSurah(meta.startSurah, meta.startAyah);
    }
  };

  const handleJumpFromDashboard = (
    surahNumber: number,
    ayahNumberInSurah = 1,
    targetMode: 'read' | 'memorize' = 'read'
  ) => {
    setActiveTab(targetMode);
    selectSurah(surahNumber, ayahNumberInSurah);
  };

  const handleBookmarkAyah = async (ayah: FullQuranVerse) => {
    if (!currentSurah) return;
    const existing = quranBookmarks.find(
      (b) => b.surahNumber === currentSurah.number && b.ayahNumberInSurah === ayah.numberInSurah
    );
    if (existing) {
      await removeQuranBookmark(existing.id);
      showToast('تمت إزالة الإشارة المرجعية.');
    } else {
      await addQuranBookmark({
        surahNumber: currentSurah.number,
        ayahNumberInSurah: ayah.numberInSurah,
        page: ayah.page,
        juz: ayah.juz,
        label: `${currentSurah.name} · الآية ${toArabicIndic(ayah.numberInSurah)}`,
      });
      showToast('تم حفظ الإشارة المرجعية.');
    }
  };

  const persistAudioPreferences = (patch: {
    reciterId?: string;
    repeatCount?: number;
    pauseSeconds?: number;
    loopMode?: QuranLoopMode;
    rangeStart?: number;
    rangeEnd?: number;
  }) => {
    if (patch.reciterId !== undefined) setReciterId(patch.reciterId);
    if (patch.repeatCount !== undefined) setRepeatCount(patch.repeatCount);
    if (patch.pauseSeconds !== undefined) setPauseSeconds(patch.pauseSeconds);
    if (patch.loopMode !== undefined) setLoopMode(patch.loopMode);
    if (patch.rangeStart !== undefined) setRangeStart(patch.rangeStart);
    if (patch.rangeEnd !== undefined) setRangeEnd(patch.rangeEnd);
    void updateQuranState(patch);
  };

  const ayahTextSize =
    fontScale === '2xl'
      ? 'text-3xl sm:text-4xl leading-[2.5]'
      : fontScale === 'xl'
      ? 'text-2xl sm:text-3xl leading-[2.35]'
      : fontScale === 'lg'
      ? 'text-xl sm:text-2xl leading-[2.2]'
      : 'text-lg sm:text-xl leading-[2.05]';

  return (
    <div className="py-8 sm:py-12">
      <div className="max-w-[1320px] mx-auto px-4 sm:px-8 space-y-6">
        {/* Page Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-5 border-b border-[#E2D9C5]">
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex items-center gap-2 text-sm font-medium text-[#B88E44]">
              <RubElHizbIcon className="w-4 h-4" />
              <span>المصحف الشريف المرتل · ١١٤ سورة · ٦٢٣٦ آية بالرسم العثماني</span>
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#18201C]">
              القرآن الكريم والتسميع الذاتي
            </h1>
          </div>

          {/* Section Switcher + KPI summary */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center gap-1 p-1 bg-[#F3EDE0] border border-[#E2D9C5] rounded-xl">
              <button
                type="button"
                onClick={() => setActiveTab('read')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
                  activeTab === 'read'
                    ? 'bg-[#0D4A38] text-[#FAF7F0]'
                    : 'text-[#4B5851] hover:text-[#18201C]'
                }`}
              >
                <BookOpen className="w-4 h-4" />
                <span>المصحف والقراءة</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('memorize')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
                  activeTab === 'memorize'
                    ? 'bg-[#0D4A38] text-[#FAF7F0]'
                    : 'text-[#4B5851] hover:text-[#18201C]'
                }`}
              >
                <EyeOff className="w-4 h-4" />
                <span>التسميع والحفظ</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('dashboard')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
                  activeTab === 'dashboard'
                    ? 'bg-[#0D4A38] text-[#FAF7F0]'
                    : 'text-[#4B5851] hover:text-[#18201C]'
                }`}
              >
                <LayoutDashboard className="w-4 h-4" />
                <span>لوحة الحفظ ({stats.memorizedPercent}%)</span>
              </button>
            </div>
          </div>
        </div>

        {actionToast && (
          <div className="p-3 bg-[#FFFDF9] border border-[#0D4A38]/40 rounded-xl flex items-center gap-2 text-xs sm:text-sm text-[#0D4A38] font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{actionToast}</span>
          </div>
        )}

        {activeTab === 'dashboard' ? (
          <QuranDashboardTab onJumpToPosition={handleJumpFromDashboard} />
        ) : loadingQuran ? (
          <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-12 text-center space-y-3">
            <div className="w-8 h-8 border-2 border-[#0D4A38] border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-sm font-semibold text-[#0D4A38]">
              جاري تحميل المصحف الشريف كاملاً بالرسم العثماني (٦٢٣٦ آية)...
            </p>
          </div>
        ) : loadError || !currentSurah || !currentAyah ? (
          <div className="bg-[#FFFDF9] border border-[#8F2D2D] rounded-2xl p-10 text-center space-y-4">
            <AlertCircle className="w-8 h-8 text-[#8F2D2D] mx-auto" />
            <p className="text-sm font-semibold text-[#8F2D2D]">
              {loadError || 'تعذر تهيئة بيانات المصحف.'}
            </p>
            <button
              type="button"
              onClick={() => void fetchDataset()}
              className="px-5 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] cursor-pointer"
            >
              إعادة المحاولة
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Navigation Sidebar (hidden in Focus / Distraction-Free Mode) */}
            {!focusMode && (
              <aside className="lg:col-span-4 xl:col-span-3 bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-4 space-y-3">
                {/* Sidebar Sub-Tabs: Surah / Juz / Page */}
                <div className="grid grid-cols-3 gap-1 p-1 bg-[#F3EDE0] border border-[#E2D9C5] rounded-xl text-xs">
                  {(
                    [
                      { id: 'surahs', label: `السور (${QURAN_TOTAL_SURAHS})` },
                      { id: 'juz', label: `الأجزاء (${QURAN_TOTAL_JUZ})` },
                      { id: 'pages', label: `الصفحات (${QURAN_TOTAL_PAGES})` },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSidebarTab(t.id)}
                      className={`py-2 px-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                        sidebarTab === t.id
                          ? 'bg-[#0D4A38] text-[#FAF7F0]'
                          : 'text-[#4B5851] hover:text-[#18201C]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {sidebarTab === 'surahs' && (
                  <>
                    <div className="relative">
                      <Search className="w-4 h-4 text-[#4B5851] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={surahSearch}
                        onChange={(e) => setSurahSearch(e.target.value)}
                        placeholder="ابحث باسم السورة أو رقمها..."
                        className="w-full pr-9 pl-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl text-xs sm:text-sm"
                      />
                    </div>
                    <div className="space-y-1 max-h-[540px] overflow-y-auto pl-1">
                      {filteredSurahs.map((s) => {
                        const isSelected = s.number === currentSurah.number;
                        const p = surahProgress[s.number];
                        const memCount = p?.memorizedAyahs?.length ?? 0;
                        return (
                          <button
                            key={s.number}
                            type="button"
                            onClick={() => selectSurah(s.number)}
                            className={`w-full text-right px-3 py-2.5 rounded-xl flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-[#0D4A38] text-[#FAF7F0]'
                                : 'hover:bg-[#F3EDE0] text-[#18201C]'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className={`text-xs font-bold tabular-nums w-7 text-center shrink-0 ${
                                  isSelected ? 'text-[#D4B475]' : 'text-[#B88E44]'
                                }`}
                              >
                                {s.number}
                              </span>
                              <div className="truncate">
                                <span className="font-display text-lg font-bold block truncate">
                                  {s.name}
                                </span>
                                <span
                                  className={`text-[11px] tabular-nums ${
                                    isSelected ? 'text-[#FAF7F0]/75' : 'text-[#4B5851]'
                                  }`}
                                >
                                  {s.revelationType} · {s.ayahCount} آية · ص {s.startPage}
                                </span>
                              </div>
                            </div>
                            {p?.status === 'memorized' ? (
                              <CheckCircle2
                                className={`w-4 h-4 shrink-0 ${
                                  isSelected ? 'text-[#D4B475]' : 'text-[#0D4A38]'
                                }`}
                                aria-label="سورة محفوظة"
                              />
                            ) : memCount > 0 ? (
                              <span
                                className={`text-[11px] font-semibold tabular-nums shrink-0 ${
                                  isSelected ? 'text-[#D4B475]' : 'text-[#B88E44]'
                                }`}
                              >
                                {memCount}/{s.ayahCount}
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}

                {sidebarTab === 'juz' && (
                  <div className="grid grid-cols-2 gap-2 max-h-[560px] overflow-y-auto pl-1">
                    {QURAN_JUZ_INDEX.map((j) => {
                      const active = currentAyah.juz === j.juz;
                      return (
                        <button
                          key={j.juz}
                          type="button"
                          onClick={() => handleJumpToJuz(j.juz)}
                          className={`p-2.5 rounded-xl border text-right transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#0D4A38] text-[#FAF7F0] border-[#0D4A38]'
                              : 'bg-[#FAF7F0] border-[#E2D9C5] hover:bg-[#F3EDE0] text-[#18201C]'
                          }`}
                        >
                          <p className="text-xs font-bold tabular-nums">
                            الجزء {toArabicIndic(j.juz)}
                          </p>
                          <p
                            className={`text-[11px] truncate ${
                              active ? 'text-[#FAF7F0]/80' : 'text-[#4B5851]'
                            }`}
                          >
                            {j.startSurahName} ({toArabicIndic(j.startAyah)})
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}

                {sidebarTab === 'pages' && (
                  <div className="space-y-3">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleJumpToPage(Number(pageJumpInput) || 1);
                      }}
                      className="flex items-center gap-2"
                    >
                      <input
                        type="number"
                        min={1}
                        max={QURAN_TOTAL_PAGES}
                        value={pageJumpInput}
                        onChange={(e) => setPageJumpInput(e.target.value)}
                        className="flex-1 px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm tabular-nums"
                        placeholder="رقم الصفحة (1-604)"
                      />
                      <button
                        type="submit"
                        className="px-4 py-2 bg-[#0D4A38] text-[#FAF7F0] text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        انتقال
                      </button>
                    </form>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => handleJumpToPage(Math.max(1, currentAyah.page - 1))}
                        className="flex-1 py-2 border border-[#E2D9C5] rounded-lg bg-[#FAF7F0] hover:bg-[#F3EDE0] cursor-pointer"
                      >
                        الصفحة السابقة
                      </button>
                      <span className="font-bold text-[#0D4A38] tabular-nums px-2">
                        ص {currentAyah.page}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleJumpToPage(Math.min(QURAN_TOTAL_PAGES, currentAyah.page + 1))
                        }
                        className="flex-1 py-2 border border-[#E2D9C5] rounded-lg bg-[#FAF7F0] hover:bg-[#F3EDE0] cursor-pointer"
                      >
                        الصفحة التالية
                      </button>
                    </div>
                    <div className="grid grid-cols-5 gap-1.5 max-h-[420px] overflow-y-auto pl-1">
                      {Array.from({ length: QURAN_TOTAL_PAGES }, (_, idx) => idx + 1).map((pg) => (
                        <button
                          key={pg}
                          type="button"
                          onClick={() => handleJumpToPage(pg)}
                          className={`py-1.5 rounded-lg text-xs font-medium tabular-nums cursor-pointer ${
                            currentAyah.page === pg
                              ? 'bg-[#0D4A38] text-[#FAF7F0]'
                              : 'bg-[#FAF7F0] border border-[#E2D9C5] hover:bg-[#F3EDE0] text-[#18201C]'
                          }`}
                        >
                          {pg}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </aside>
            )}

            {/* Main Mushaf, Audio Recitation, Repetition & Memorization Workspace */}
            <div className={focusMode ? 'lg:col-span-12 space-y-5' : 'lg:col-span-8 xl:col-span-9 space-y-5'}>
              {/* Audio Recitation + Verse Repetition Studio */}
              <section className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Volume2 className="w-4 h-4 text-[#0D4A38]" />
                    <span className="text-xs font-bold text-[#0D4A38]">المقرئ:</span>
                    <select
                      value={reciterId}
                      onChange={(e) => persistAudioPreferences({ reciterId: e.target.value })}
                      className="px-3 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl text-xs sm:text-sm font-medium text-[#18201C]"
                    >
                      {QURAN_RECITERS.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} ({r.style})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Playback Transport Controls */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        handlePlayFromAyah(Math.max(1, activeAyahNum - 1))
                      }
                      aria-label="الآية السابقة"
                      className="p-2.5 border border-[#E2D9C5] bg-[#FAF7F0] rounded-xl text-[#18201C] hover:bg-[#F3EDE0] cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>

                    {playbackStatus === 'playing' || playbackStatus === 'loading' || playbackStatus === 'waiting_pause' ? (
                      <button
                        type="button"
                        onClick={handlePauseAudio}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#B88E44] text-[#FAF7F0] text-xs sm:text-sm font-semibold rounded-xl hover:opacity-95 cursor-pointer"
                      >
                        <Pause className="w-4 h-4" />
                        <span>إيقاف مؤقت</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handlePlayFromAyah()}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-xs sm:text-sm font-semibold rounded-xl hover:bg-[#083628] cursor-pointer"
                      >
                        <Play className="w-4 h-4" />
                        <span>{playbackStatus === 'paused' ? 'استئناف التلاوة' : 'تشغيل التلاوة'}</span>
                      </button>
                    )}

                    {playbackStatus !== 'idle' && (
                      <button
                        type="button"
                        onClick={stopAudio}
                        aria-label="إيقاف"
                        className="inline-flex items-center gap-1 px-3 py-2.5 border border-[#E2D9C5] bg-[#FAF7F0] text-[#8F2D2D] text-xs font-semibold rounded-xl hover:bg-[#F3EDE0] cursor-pointer"
                      >
                        <Square className="w-3.5 h-3.5" />
                        <span>إيقاف</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        handlePlayFromAyah(Math.min(currentSurah.ayahCount, activeAyahNum + 1))
                      }
                      aria-label="الآية التالية"
                      className="p-2.5 border border-[#E2D9C5] bg-[#FAF7F0] rounded-xl text-[#18201C] hover:bg-[#F3EDE0] cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Live Playback Status Bar */}
                {playbackStatus !== 'idle' && (
                  <div className="px-3.5 py-2.5 bg-[#EEF5F1] border border-[#0D4A38]/30 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#0D4A38]">
                    <span>
                      {playbackStatus === 'loading'
                        ? `جاري تحميل الآية ${toArabicIndic(activeAyahNum)}...`
                        : playbackStatus === 'waiting_pause'
                        ? `سكتة للمراجعة (${pauseRemainingSec} ثانية) قبل التكرار التالي...`
                        : playbackStatus === 'paused'
                        ? `متوقف مؤقتاً عند الآية ${toArabicIndic(activeAyahNum)}`
                        : `يتلو الآن: ${currentSurah.name} — الآية ${toArabicIndic(activeAyahNum)}`}
                    </span>
                    <span className="tabular-nums text-[#B88E44]">
                      التكرار {toArabicIndic(currentRepeatIndex)} من {toArabicIndic(repeatCount)}
                    </span>
                  </div>
                )}

                {audioError && (
                  <p className="text-xs text-[#8F2D2D] font-medium">{audioError}</p>
                )}

                {/* Repetition System Controls */}
                <div className="pt-3 border-t border-[#E2D9C5] grid grid-cols-1 md:grid-cols-12 gap-4 items-end text-xs">
                  {/* Loop Mode */}
                  <div className="md:col-span-4 space-y-1.5">
                    <span className="font-semibold text-[#4B5851] flex items-center gap-1">
                      <Repeat className="w-3.5 h-3.5 text-[#0D4A38]" />
                      نطاق التكرار:
                    </span>
                    <div className="grid grid-cols-3 gap-1 p-1 bg-[#FAF7F0] border border-[#E2D9C5] rounded-xl">
                      {(
                        [
                          { id: 'single', label: 'آية واحدة' },
                          { id: 'range', label: 'نطاق آيات' },
                          { id: 'surah', label: 'السورة كاملة' },
                        ] as { id: QuranLoopMode; label: string }[]
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => persistAudioPreferences({ loopMode: m.id })}
                          className={`py-1.5 rounded-lg font-medium cursor-pointer ${
                            loopMode === m.id
                              ? 'bg-[#0D4A38] text-[#FAF7F0]'
                              : 'text-[#4B5851] hover:text-[#18201C]'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Preset Repeat Counts + Custom Input */}
                  <div className="md:col-span-4 space-y-1.5">
                    <span className="font-semibold text-[#4B5851] block">تكرار كل آية:</span>
                    <div className="flex items-center gap-1.5">
                      {[1, 3, 5, 10].map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => persistAudioPreferences({ repeatCount: cnt })}
                          className={`px-2.5 py-2 rounded-lg border font-bold tabular-nums cursor-pointer ${
                            repeatCount === cnt
                              ? 'bg-[#0D4A38] text-[#FAF7F0] border-[#0D4A38]'
                              : 'bg-[#FAF7F0] border-[#E2D9C5] text-[#18201C]'
                          }`}
                        >
                          {toArabicIndic(cnt)}×
                        </button>
                      ))}
                      <input
                        type="number"
                        min={1}
                        max={50}
                        aria-label="عدد تكرار مخصص"
                        value={repeatCount}
                        onChange={(e) =>
                          persistAudioPreferences({
                            repeatCount: Math.max(1, Math.min(50, Number(e.target.value) || 1)),
                          })
                        }
                        className="w-16 px-2 py-2 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-center font-bold tabular-nums"
                      />
                    </div>
                  </div>

                  {/* Pause Duration */}
                  <div className="md:col-span-4 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#4B5851]">
                        مهلة السكتة بين التكرارات:
                      </span>
                      <span className="font-bold text-[#0D4A38] tabular-nums">
                        {pauseSeconds} ثانية
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={15}
                      value={pauseSeconds}
                      onChange={(e) =>
                        persistAudioPreferences({ pauseSeconds: Number(e.target.value) })
                      }
                      className="w-full accent-[#0D4A38] cursor-pointer"
                    />
                  </div>
                </div>

                {/* Range Inputs or Auto-Advance toggle */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
                  {loopMode === 'range' ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[#0D4A38]">تحديد النطاق:</span>
                      <label className="inline-flex items-center gap-1.5">
                        <span>من الآية</span>
                        <input
                          type="number"
                          min={1}
                          max={currentSurah.ayahCount}
                          value={rangeStart}
                          onChange={(e) =>
                            persistAudioPreferences({
                              rangeStart: Math.max(
                                1,
                                Math.min(currentSurah.ayahCount, Number(e.target.value) || 1)
                              ),
                            })
                          }
                          className="w-16 px-2 py-1 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg tabular-nums text-center"
                        />
                      </label>
                      <label className="inline-flex items-center gap-1.5">
                        <span>إلى الآية</span>
                        <input
                          type="number"
                          min={rangeStart}
                          max={currentSurah.ayahCount}
                          value={rangeEnd}
                          onChange={(e) =>
                            persistAudioPreferences({
                              rangeEnd: Math.max(
                                rangeStart,
                                Math.min(currentSurah.ayahCount, Number(e.target.value) || rangeStart)
                              ),
                            })
                          }
                          className="w-16 px-2 py-1 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg tabular-nums text-center"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => handlePlayFromAyah(rangeStart)}
                        className="px-3 py-1 bg-[#0D4A38] text-[#FAF7F0] rounded-lg font-semibold cursor-pointer"
                      >
                        تشغيل النطاق الآن
                      </button>
                    </div>
                  ) : loopMode === 'single' ? (
                    <label className="inline-flex items-center gap-2 cursor-pointer text-[#18201C] font-medium">
                      <input
                        type="checkbox"
                        checked={autoAdvanceNextVerse}
                        onChange={(e) => setAutoAdvanceNextVerse(e.target.checked)}
                        className="accent-[#0D4A38]"
                      />
                      <span>الانتقال تلقائياً للآية التالية بعد إتمام التكرارات</span>
                    </label>
                  ) : (
                    <span className="text-[#4B5851]">
                      يتلو السورة كاملة مع تكرار كل آية {toArabicIndic(repeatCount)} مرات.
                    </span>
                  )}

                  {/* Font Scale & Focus Mode Toggle */}
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex items-center gap-1 p-1 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg">
                      {(
                        [
                          { id: 'md', label: 'عادي' },
                          { id: 'lg', label: 'كبير' },
                          { id: 'xl', label: 'أكبر' },
                          { id: '2xl', label: 'مُكبّر' },
                        ] as const
                      ).map((sz) => (
                        <button
                          key={sz.id}
                          type="button"
                          onClick={() => setFontScale(sz.id)}
                          className={`px-2 py-1 rounded cursor-pointer ${
                            fontScale === sz.id
                              ? 'bg-[#0D4A38] text-[#FAF7F0]'
                              : 'text-[#4B5851] hover:text-[#18201C]'
                          }`}
                        >
                          {sz.label}
                        </button>
                      ))}
                    </div>

                    {tajweedMapForCurrentSurah.size > 0 && activeTab === 'read' && (
                      <button
                        type="button"
                        onClick={() => setShowTajweedHints((p) => !p)}
                        className={`px-2.5 py-1.5 rounded-lg border font-medium cursor-pointer ${
                          showTajweedHints
                            ? 'bg-[#F3EDE0] border-[#B88E44] text-[#0D4A38]'
                            : 'bg-[#FAF7F0] border-[#E2D9C5] text-[#4B5851]'
                        }`}
                      >
                        {showTajweedHints ? 'إخفاء أحكام التجويد' : 'أحكام التجويد'}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setFocusMode((f) => !f)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border font-medium cursor-pointer ${
                        focusMode
                          ? 'bg-[#0D4A38] text-[#FAF7F0] border-[#0D4A38]'
                          : 'bg-[#FAF7F0] border-[#E2D9C5] text-[#18201C]'
                      }`}
                    >
                      {focusMode ? (
                        <>
                          <Minimize2 className="w-3.5 h-3.5" />
                          <span>إظهار الفهرس</span>
                        </>
                      ) : (
                        <>
                          <Maximize2 className="w-3.5 h-3.5" />
                          <span>قراءة بدون تشتيت</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </section>

              {/* Mushaf Frame */}
              <article className="bg-[#FFFDF9] border-2 border-[#E2D9C5] rounded-2xl p-5 sm:p-9 space-y-6">
                {/* Surah Ornamental Header */}
                <div className="text-center pb-5 border-b border-[#E2D9C5] space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs text-[#4B5851]">
                    <button
                      type="button"
                      disabled={currentSurah.number <= 1}
                      onClick={() => selectSurah(currentSurah.number - 1)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#E2D9C5] rounded-lg bg-[#FAF7F0] disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                      <span>السورة السابقة</span>
                    </button>

                    <div className="inline-flex items-center gap-2 text-[#B88E44] font-semibold">
                      <RubElHizbIcon className="w-4 h-4" />
                      <span className="tabular-nums">
                        {currentSurah.revelationType} · {toArabicIndic(currentSurah.ayahCount)} آية · الجزء {toArabicIndic(currentAyah.juz)} · صفحة {toArabicIndic(currentAyah.page)}
                      </span>
                      <RubElHizbIcon className="w-4 h-4" />
                    </div>

                    <button
                      type="button"
                      disabled={currentSurah.number >= 114}
                      onClick={() => selectSurah(currentSurah.number + 1)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#E2D9C5] rounded-lg bg-[#FAF7F0] disabled:opacity-40 cursor-pointer"
                    >
                      <span>السورة التالية</span>
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#0D4A38] pt-1">
                    {currentSurah.name}
                  </h2>

                  {currentSurah.number !== 1 && currentSurah.number !== 9 && (
                    <p className="font-quran text-2xl sm:text-3xl text-[#18201C] pt-2">
                      بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ
                    </p>
                  )}
                </div>

                {/* MODE 1: DISTRACTION-FREE READING WITH PER-VERSE ACTIONS */}
                {activeTab === 'read' && (
                  <div className="space-y-3">
                    {currentSurah.ayahs.map((ayah) => {
                      const isPlayingHere =
                        playbackStatus !== 'idle' && activeAyahNum === ayah.numberInSurah;
                      const isSelected = activeAyahNum === ayah.numberInSurah;
                      const isMemorized = currentProgress.memorizedAyahs?.includes(
                        ayah.numberInSurah
                      );
                      const isRevision = currentProgress.revisionAyahs?.includes(
                        ayah.numberInSurah
                      );
                      const isBookmarked = quranBookmarks.some(
                        (b) =>
                          b.surahNumber === currentSurah.number &&
                          b.ayahNumberInSurah === ayah.numberInSurah
                      );
                      const hints = tajweedMapForCurrentSurah.get(ayah.numberInSurah);

                      return (
                        <div
                          key={ayah.numberInSurah}
                          ref={(el) => {
                            verseElementRefs.current[ayah.numberInSurah] = el;
                          }}
                          onClick={() => {
                            setActiveAyahNum(ayah.numberInSurah);
                            scheduleSaveReadingPosition(
                              currentSurah.number,
                              ayah.numberInSurah,
                              ayah.page,
                              ayah.juz
                            );
                          }}
                          className={`p-4 sm:p-5 rounded-xl border transition-colors ${
                            isPlayingHere
                              ? 'bg-[#EEF5F1] border-[#0D4A38] shadow-sm'
                              : isSelected
                              ? 'bg-[#F3EDE0]/70 border-[#B88E44]'
                              : 'bg-[#FAF7F0] border-[#E2D9C5] hover:border-[#B88E44]/60'
                          }`}
                        >
                          <p className={`font-quran text-[#18201C] ${ayahTextSize}`}>
                            {ayah.text}{' '}
                            <span className="text-[#B88E44] text-xl mx-1 select-none font-display">
                              ﴿{toArabicIndic(ayah.numberInSurah)}﴾
                            </span>
                          </p>

                          <div className="mt-3 pt-2.5 border-t border-[#E2D9C5]/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="text-[#4B5851] tabular-nums">
                              آية {toArabicIndic(ayah.numberInSurah)} · ص {ayah.page} · جزء {ayah.juz}
                            </span>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handlePlayFromAyah(ayah.numberInSurah);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FFFDF9] border border-[#E2D9C5] text-[#0D4A38] font-medium hover:bg-[#F3EDE0] cursor-pointer"
                              >
                                <Play className="w-3 h-3" />
                                <span>استماع</span>
                              </button>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void toggleAyahMemorized(
                                    currentSurah.number,
                                    ayah.numberInSurah,
                                    currentSurah.ayahCount
                                  );
                                }}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-medium cursor-pointer ${
                                  isMemorized
                                    ? 'bg-[#0D4A38] text-[#FAF7F0] border-[#0D4A38]'
                                    : 'bg-[#FFFDF9] border-[#E2D9C5] text-[#4B5851] hover:text-[#0D4A38]'
                                }`}
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                <span>{isMemorized ? 'محفوظة' : 'تم الحفظ'}</span>
                              </button>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void toggleAyahRevision(currentSurah.number, ayah.numberInSurah);
                                }}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-medium cursor-pointer ${
                                  isRevision
                                    ? 'bg-[#B88E44] text-[#FAF7F0] border-[#B88E44]'
                                    : 'bg-[#FFFDF9] border-[#E2D9C5] text-[#4B5851] hover:text-[#B88E44]'
                                }`}
                              >
                                <RefreshCw className="w-3 h-3" />
                                <span>{isRevision ? 'للمراجعة ✓' : 'مراجعة'}</span>
                              </button>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleBookmarkAyah(ayah);
                                }}
                                aria-label="حفظ إشارة مرجعية"
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-medium cursor-pointer ${
                                  isBookmarked
                                    ? 'bg-[#F3EDE0] border-[#B88E44] text-[#0D4A38]'
                                    : 'bg-[#FFFDF9] border-[#E2D9C5] text-[#4B5851]'
                                }`}
                              >
                                <Bookmark className="w-3 h-3" />
                                <span>{isBookmarked ? 'محفوظة' : 'إشارة'}</span>
                              </button>
                            </div>
                          </div>

                          {showTajweedHints && hints && hints.length > 0 && (
                            <div className="mt-2.5 pt-2 border-t border-[#E2D9C5] flex flex-wrap gap-x-5 gap-y-1 text-xs">
                              {hints.map((hint, idx) => (
                                <div key={idx} className="text-[#4B5851]">
                                  <span className="font-semibold text-[#0D4A38]">{hint.rule}: </span>
                                  <span>{hint.detail}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* MODE 2: DEDICATED MEMORIZATION INTERFACE */}
                {activeTab === 'memorize' && (
                  <div className="space-y-5">
                    <div className="p-3.5 bg-[#F3EDE0] border border-[#E2D9C5] rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
                      <div className="inline-flex items-center gap-1 p-1 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg">
                        <button
                          type="button"
                          onClick={() => setMemSubMode('single')}
                          className={`px-3 py-1.5 rounded-md font-semibold cursor-pointer ${
                            memSubMode === 'single'
                              ? 'bg-[#0D4A38] text-[#FAF7F0]'
                              : 'text-[#4B5851]'
                          }`}
                        >
                          آية واحدة بتركيز
                        </button>
                        <button
                          type="button"
                          onClick={() => setMemSubMode('list')}
                          className={`px-3 py-1.5 rounded-md font-semibold cursor-pointer ${
                            memSubMode === 'list'
                              ? 'bg-[#0D4A38] text-[#FAF7F0]'
                              : 'text-[#4B5851]'
                          }`}
                        >
                          اختبار السورة كاملة
                        </button>
                      </div>

                      {memSubMode === 'list' ? (
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              const openAll: Record<number, boolean> = {};
                              currentSurah.ayahs.forEach((a) => {
                                openAll[a.numberInSurah] = true;
                              });
                              setRevealedListMap(openAll);
                            }}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#0D4A38] hover:underline cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                            <span>إظهار الكل</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setRevealedListMap({})}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#4B5851] hover:underline cursor-pointer"
                          >
                            <EyeOff className="w-4 h-4" />
                            <span>إخفاء الكل</span>
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-[#0D4A38] font-semibold tabular-nums">
                          الآية {toArabicIndic(currentAyah.numberInSurah)} من{' '}
                          {toArabicIndic(currentSurah.ayahCount)}
                        </span>
                      )}
                    </div>

                    {memSubMode === 'single' ? (
                      <div className="p-6 sm:p-10 bg-[#FAF7F0] border border-[#E2D9C5] rounded-2xl space-y-6 text-center">
                        <div className="flex items-center justify-between text-xs text-[#4B5851]">
                          <button
                            type="button"
                            disabled={currentAyah.numberInSurah <= 1}
                            onClick={() => {
                              setSingleRevealed(false);
                              setActiveAyahNum((prev) => Math.max(1, prev - 1));
                            }}
                            className="inline-flex items-center gap-1 px-3 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg disabled:opacity-40 cursor-pointer"
                          >
                            <ChevronRight className="w-4 h-4" />
                            <span>الآية السابقة</span>
                          </button>

                          <span className="font-bold text-[#B88E44] tabular-nums">
                            الآية رقم {toArabicIndic(currentAyah.numberInSurah)}
                          </span>

                          <button
                            type="button"
                            disabled={currentAyah.numberInSurah >= currentSurah.ayahCount}
                            onClick={() => {
                              setSingleRevealed(false);
                              setActiveAyahNum((prev) =>
                                Math.min(currentSurah.ayahCount, prev + 1)
                              );
                            }}
                            className="inline-flex items-center gap-1 px-3 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg disabled:opacity-40 cursor-pointer"
                          >
                            <span>الآية التالية</span>
                            <ChevronLeft className="w-4 h-4" />
                          </button>
                        </div>

                        {singleRevealed ? (
                          <div className="py-6 space-y-4">
                            <p className={`font-quran text-[#18201C] ${ayahTextSize}`}>
                              {currentAyah.text}{' '}
                              <span className="text-[#B88E44] text-2xl mx-1 font-display">
                                ﴿{toArabicIndic(currentAyah.numberInSurah)}﴾
                              </span>
                            </p>
                          </div>
                        ) : (
                          <div className="py-12 space-y-4">
                            <EyeOff className="w-10 h-10 text-[#B88E44] mx-auto" />
                            <p className="text-sm sm:text-base text-[#4B5851]">
                              نص الآية {toArabicIndic(currentAyah.numberInSurah)} مخفي لتسمّعها غيباً
                              أو تستمع لتلاوتها بالتكرار.
                            </p>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                          <button
                            type="button"
                            onClick={() => setSingleRevealed((r) => !r)}
                            className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-semibold rounded-xl hover:bg-[#083628] cursor-pointer"
                          >
                            {singleRevealed ? (
                              <>
                                <EyeOff className="w-4 h-4" />
                                <span>إخفاء النص</span>
                              </>
                            ) : (
                              <>
                                <Eye className="w-4 h-4" />
                                <span>إظهار الآية للتحقق</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => handlePlayFromAyah(currentAyah.numberInSurah)}
                            className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#FFFDF9] border border-[#E2D9C5] text-[#0D4A38] text-sm font-semibold rounded-xl hover:bg-[#F3EDE0] cursor-pointer"
                          >
                            <Play className="w-4 h-4" />
                            <span>تلاوة وتكرار</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              void toggleAyahMemorized(
                                currentSurah.number,
                                currentAyah.numberInSurah,
                                currentSurah.ayahCount
                              )
                            }
                            className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border text-sm font-semibold cursor-pointer ${
                              currentProgress.memorizedAyahs?.includes(currentAyah.numberInSurah)
                                ? 'bg-[#0D4A38] text-[#FAF7F0] border-[#0D4A38]'
                                : 'bg-[#FFFDF9] border-[#E2D9C5] text-[#18201C]'
                            }`}
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>
                              {currentProgress.memorizedAyahs?.includes(currentAyah.numberInSurah)
                                ? 'تم حفظ الآية ✓'
                                : 'تحديد كمحفوظة'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              void toggleAyahRevision(
                                currentSurah.number,
                                currentAyah.numberInSurah
                              )
                            }
                            className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border text-sm font-semibold cursor-pointer ${
                              currentProgress.revisionAyahs?.includes(currentAyah.numberInSurah)
                                ? 'bg-[#B88E44] text-[#FAF7F0] border-[#B88E44]'
                                : 'bg-[#FFFDF9] border-[#E2D9C5] text-[#4B5851]'
                            }`}
                          >
                            <RefreshCw className="w-4 h-4" />
                            <span>للمراجعة</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              void logQuranRevision({
                                surahNumber: currentSurah.number,
                                fromAyah: currentAyah.numberInSurah,
                                toAyah: currentAyah.numberInSurah,
                                quality: 'excellent',
                                notes: 'تسميع فردي عبر وضع التركيز',
                              });
                              showToast('تم تسجيل الآية في سجل المراجعة وهدف اليوم.');
                            }}
                            className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#FFFDF9] border border-[#E2D9C5] text-[#0D4A38] text-xs font-semibold rounded-xl hover:bg-[#F3EDE0] cursor-pointer"
                          >
                            <span>توثيق في السجل</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {currentSurah.ayahs.map((ayah) => {
                          const revealed = Boolean(revealedListMap[ayah.numberInSurah]);
                          const isMem = currentProgress.memorizedAyahs?.includes(
                            ayah.numberInSurah
                          );
                          return (
                            <div
                              key={ayah.numberInSurah}
                              onClick={() =>
                                setRevealedListMap((prev) => ({
                                  ...prev,
                                  [ayah.numberInSurah]: !prev[ayah.numberInSurah],
                                }))
                              }
                              className={`p-4 rounded-xl border cursor-pointer transition-colors ${
                                revealed
                                  ? 'bg-[#FAF7F0] border-[#E2D9C5]'
                                  : 'bg-[#F3EDE0] border-[#E2D9C5] hover:border-[#0D4A38]/40'
                              }`}
                            >
                              {!revealed ? (
                                <div className="py-2 flex items-center justify-between gap-3 text-sm text-[#4B5851]">
                                  <span>
                                    الآية رقم {toArabicIndic(ayah.numberInSurah)} مخفية للتسميع —
                                    اضغط للكشف
                                  </span>
                                  <Eye className="w-4 h-4 text-[#0D4A38] shrink-0" />
                                </div>
                              ) : (
                                <p className={`font-quran text-[#18201C] ${ayahTextSize}`}>
                                  {ayah.text}{' '}
                                  <span className="text-[#B88E44] text-xl mx-1 font-display">
                                    ﴿{toArabicIndic(ayah.numberInSurah)}﴾
                                  </span>
                                </p>
                              )}

                              <div
                                onClick={(e) => e.stopPropagation()}
                                className="mt-2 pt-2 border-t border-[#E2D9C5]/60 flex items-center justify-between gap-2 text-xs"
                              >
                                <button
                                  type="button"
                                  onClick={() => handlePlayFromAyah(ayah.numberInSurah)}
                                  className="text-[#0D4A38] font-semibold hover:underline cursor-pointer"
                                >
                                  استماع وتكرار
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void toggleAyahMemorized(
                                      currentSurah.number,
                                      ayah.numberInSurah,
                                      currentSurah.ayahCount
                                    )
                                  }
                                  className={`font-semibold cursor-pointer ${
                                    isMem ? 'text-[#0D4A38]' : 'text-[#4B5851]'
                                  }`}
                                >
                                  {isMem ? '✓ محفوظة' : 'اعتماد حفظ الآية'}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Bottom Surah Progress & Repetition Bar */}
                <div className="pt-5 border-t border-[#E2D9C5] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void updateSurahProgress(currentSurah.number, {
                          repetitions: currentProgress.repetitions + 1,
                          status:
                            currentProgress.status === 'not_started'
                              ? 'in_progress'
                              : currentProgress.status,
                        })
                      }
                      className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-xs sm:text-sm font-medium rounded-xl hover:bg-[#083628] cursor-pointer"
                    >
                      <span>
                        تسجيل قراءة السورة (<span className="tabular-nums">{currentProgress.repetitions}</span>)
                      </span>
                    </button>
                    {currentProgress.repetitions > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          void updateSurahProgress(currentSurah.number, { repetitions: 0 })
                        }
                        aria-label="تصفير العداد"
                        className="p-2.5 border border-[#E2D9C5] rounded-xl text-[#4B5851] hover:bg-[#F3EDE0] cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <div className="inline-flex items-center gap-1 p-1 bg-[#F3EDE0] border border-[#E2D9C5] rounded-xl">
                    {(
                      [
                        { id: 'not_started', label: 'لم يبدأ' },
                        { id: 'in_progress', label: 'قيد الحفظ' },
                        { id: 'memorized', label: 'تم حفظ السورة' },
                      ] as { id: MemorizationStatus; label: string }[]
                    ).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() =>
                          void updateSurahProgress(currentSurah.number, { status: st.id })
                        }
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                          currentProgress.status === st.id
                            ? 'bg-[#0D4A38] text-[#FAF7F0]'
                            : 'text-[#4B5851] hover:text-[#18201C]'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>
              </article>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
