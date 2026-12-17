import { QURAN_RECITERS, QURAN_SURAH_META, QuranReciter } from '../data/quranCatalog';
import { FullQuranDataset, SurahProgress } from '../types/academy';

let cachedDatasetPromise: Promise<FullQuranDataset> | null = null;
let cachedDataset: FullQuranDataset | null = null;

export async function loadFullQuranDataset(): Promise<FullQuranDataset> {
  if (cachedDataset) return cachedDataset;
  if (!cachedDatasetPromise) {
    cachedDatasetPromise = fetch('/data/quran-uthmani.json', { cache: 'force-cache' })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`تعذر تحميل المصحف الشريف (${res.status})`);
        }
        const json = (await res.json()) as FullQuranDataset;
        if (!json || !Array.isArray(json.surahs) || json.surahs.length !== 114) {
          throw new Error('بيانات المصحف غير مكتملة.');
        }
        cachedDataset = json;
        return json;
      })
      .catch((err) => {
        cachedDatasetPromise = null;
        throw err;
      });
  }
  return cachedDatasetPromise;
}

export function toArabicIndic(num: number): string {
  const digits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return String(num)
    .split('')
    .map((d) => digits[Number(d)] ?? d)
    .join('');
}

export function getReciterById(id: string): QuranReciter {
  return QURAN_RECITERS.find((r) => r.id === id) ?? QURAN_RECITERS[0];
}

export function getAyahAudioUrls(reciter: QuranReciter, globalAyahNumber: number): string[] {
  const primary = `https://cdn.islamic.network/quran/audio/${reciter.bitrate}/${reciter.id}/${globalAyahNumber}.mp3`;
  const secondary = `https://cdn.islamic.network/quran/audio/64/${reciter.id}/${globalAyahNumber}.mp3`;
  const tertiary = `https://cdn.alquran.cloud/media/audio/ayah/${reciter.id}/${globalAyahNumber}`;
  return Array.from(new Set([primary, secondary, tertiary]));
}

export function findFirstAyahOnPage(
  dataset: FullQuranDataset,
  pageNumber: number
): { surahNumber: number; ayahNumberInSurah: number } | null {
  const clamped = Math.max(1, Math.min(604, pageNumber));
  for (const surah of dataset.surahs) {
    const match = surah.ayahs.find((a) => a.page === clamped);
    if (match) {
      return { surahNumber: surah.number, ayahNumberInSurah: match.numberInSurah };
    }
  }
  return null;
}

export interface ComputedQuranStats {
  memorizedSurahsCount: number;
  memorizedAyahsCount: number;
  memorizedPercent: number;
  revisionAyahsCount: number;
  memorizedSurahsList: {
    surahNumber: number;
    name: string;
    ayahCount: number;
    repetitions: number;
  }[];
  revisionItems: {
    surahNumber: number;
    surahName: string;
    ayahNumberInSurah: number;
  }[];
}

export function computeQuranStats(
  surahProgress: Record<number, SurahProgress>
): ComputedQuranStats {
  let memorizedSurahsCount = 0;
  let memorizedAyahsCount = 0;
  let revisionAyahsCount = 0;
  const memorizedSurahsList: ComputedQuranStats['memorizedSurahsList'] = [];
  const revisionItems: ComputedQuranStats['revisionItems'] = [];

  for (const meta of QURAN_SURAH_META) {
    const prog = surahProgress[meta.number];
    if (!prog) continue;

    if (prog.status === 'memorized') {
      memorizedSurahsCount += 1;
      memorizedSurahsList.push({
        surahNumber: meta.number,
        name: meta.name,
        ayahCount: meta.ayahCount,
        repetitions: prog.repetitions ?? 0,
      });
      const recordedCount = prog.memorizedAyahs?.length ?? 0;
      memorizedAyahsCount += Math.max(recordedCount, meta.ayahCount);
    } else if (Array.isArray(prog.memorizedAyahs) && prog.memorizedAyahs.length > 0) {
      memorizedAyahsCount += Math.min(meta.ayahCount, prog.memorizedAyahs.length);
    }

    if (Array.isArray(prog.revisionAyahs) && prog.revisionAyahs.length > 0) {
      revisionAyahsCount += prog.revisionAyahs.length;
      for (const ayahNum of prog.revisionAyahs) {
        revisionItems.push({
          surahNumber: meta.number,
          surahName: meta.name,
          ayahNumberInSurah: ayahNum,
        });
      }
    }
  }

  const clampedAyahs = Math.min(6236, memorizedAyahsCount);
  const memorizedPercent = Number(((clampedAyahs / 6236) * 100).toFixed(1));

  return {
    memorizedSurahsCount,
    memorizedAyahsCount: clampedAyahs,
    memorizedPercent,
    revisionAyahsCount,
    memorizedSurahsList,
    revisionItems,
  };
}
