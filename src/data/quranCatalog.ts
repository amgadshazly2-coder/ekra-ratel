export interface QuranSurahMeta {
  number: number;
  name: string;
  englishName: string;
  revelationType: 'مكية' | 'مدنية';
  ayahCount: number;
  startPage: number;
  endPage: number;
  startJuz: number;
}

export interface QuranJuzMeta {
  juz: number;
  startSurah: number;
  startSurahName: string;
  startAyah: number;
  startPage: number;
}

export interface QuranReciter {
  id: string;
  name: string;
  style: string;
  bitrate: 64 | 128;
}

export const QURAN_RECITERS: QuranReciter[] = [
  { id: 'ar.alafasy', name: 'مشاري راشد العفاسي', style: 'مرتل', bitrate: 128 },
  { id: 'ar.husary', name: 'محمود خليل الحصري', style: 'مرتل متقن', bitrate: 128 },
  { id: 'ar.minshawi', name: 'محمد صديق المنشاوي', style: 'مرتل خاشع', bitrate: 128 },
  { id: 'ar.abdulbasitmurattal', name: 'عبد الباسط عبد الصمد', style: 'مرتل', bitrate: 64 },
  { id: 'ar.abdurrahmaansudais', name: 'عبدالرحمن السديس', style: 'مرتل', bitrate: 64 },
  { id: 'ar.mahermuaiqly', name: 'ماهر المعيقلي', style: 'مرتل', bitrate: 128 },
  { id: 'ar.shaatree', name: 'أبو بكر الشاطري', style: 'مرتل', bitrate: 128 },
  { id: 'ar.hudhaify', name: 'علي بن عبدالرحمن الحذيفي', style: 'مرتل', bitrate: 128 },
];

export const QURAN_TOTAL_SURAHS = 114;
export const QURAN_TOTAL_AYAHS = 6236;
export const QURAN_TOTAL_PAGES = 604;
export const QURAN_TOTAL_JUZ = 30;

export const QURAN_SURAH_META: QuranSurahMeta[] = [
  {
    "number": 1,
    "name": "سُورَةُ ٱلْفَاتِحَةِ",
    "englishName": "Al-Faatiha",
    "revelationType": "مكية",
    "ayahCount": 7,
    "startPage": 1,
    "endPage": 1,
    "startJuz": 1
  },
  {
    "number": 2,
    "name": "سُورَةُ البَقَرَةِ",
    "englishName": "Al-Baqara",
    "revelationType": "مدنية",
    "ayahCount": 286,
    "startPage": 2,
    "endPage": 49,
    "startJuz": 1
  },
  {
    "number": 3,
    "name": "سُورَةُ آلِ عِمۡرَانَ",
    "englishName": "Aal-i-Imraan",
    "revelationType": "مدنية",
    "ayahCount": 200,
    "startPage": 50,
    "endPage": 76,
    "startJuz": 3
  },
  {
    "number": 4,
    "name": "سُورَةُ النِّسَاءِ",
    "englishName": "An-Nisaa",
    "revelationType": "مدنية",
    "ayahCount": 176,
    "startPage": 77,
    "endPage": 106,
    "startJuz": 4
  },
  {
    "number": 5,
    "name": "سُورَةُ المَائـِدَةِ",
    "englishName": "Al-Maaida",
    "revelationType": "مدنية",
    "ayahCount": 120,
    "startPage": 106,
    "endPage": 127,
    "startJuz": 6
  },
  {
    "number": 6,
    "name": "سُورَةُ الأَنۡعَامِ",
    "englishName": "Al-An'aam",
    "revelationType": "مكية",
    "ayahCount": 165,
    "startPage": 128,
    "endPage": 150,
    "startJuz": 7
  },
  {
    "number": 7,
    "name": "سُورَةُ الأَعۡرَافِ",
    "englishName": "Al-A'raaf",
    "revelationType": "مكية",
    "ayahCount": 206,
    "startPage": 151,
    "endPage": 176,
    "startJuz": 8
  },
  {
    "number": 8,
    "name": "سُورَةُ الأَنفَالِ",
    "englishName": "Al-Anfaal",
    "revelationType": "مدنية",
    "ayahCount": 75,
    "startPage": 177,
    "endPage": 186,
    "startJuz": 9
  },
  {
    "number": 9,
    "name": "سُورَةُ التَّوۡبَةِ",
    "englishName": "At-Tawba",
    "revelationType": "مدنية",
    "ayahCount": 129,
    "startPage": 187,
    "endPage": 207,
    "startJuz": 10
  },
  {
    "number": 10,
    "name": "سُورَةُ يُونُسَ",
    "englishName": "Yunus",
    "revelationType": "مكية",
    "ayahCount": 109,
    "startPage": 208,
    "endPage": 221,
    "startJuz": 11
  },
  {
    "number": 11,
    "name": "سُورَةُ هُودٍ",
    "englishName": "Hud",
    "revelationType": "مكية",
    "ayahCount": 123,
    "startPage": 221,
    "endPage": 235,
    "startJuz": 11
  },
  {
    "number": 12,
    "name": "سُورَةُ يُوسُفَ",
    "englishName": "Yusuf",
    "revelationType": "مكية",
    "ayahCount": 111,
    "startPage": 235,
    "endPage": 248,
    "startJuz": 12
  },
  {
    "number": 13,
    "name": "سُورَةُ الرَّعۡدِ",
    "englishName": "Ar-Ra'd",
    "revelationType": "مدنية",
    "ayahCount": 43,
    "startPage": 249,
    "endPage": 255,
    "startJuz": 13
  },
  {
    "number": 14,
    "name": "سُورَةُ إِبۡرَاهِيمَ",
    "englishName": "Ibrahim",
    "revelationType": "مكية",
    "ayahCount": 52,
    "startPage": 255,
    "endPage": 261,
    "startJuz": 13
  },
  {
    "number": 15,
    "name": "سُورَةُ الحِجۡرِ",
    "englishName": "Al-Hijr",
    "revelationType": "مكية",
    "ayahCount": 99,
    "startPage": 262,
    "endPage": 267,
    "startJuz": 14
  },
  {
    "number": 16,
    "name": "سُورَةُ النَّحۡلِ",
    "englishName": "An-Nahl",
    "revelationType": "مكية",
    "ayahCount": 128,
    "startPage": 267,
    "endPage": 281,
    "startJuz": 14
  },
  {
    "number": 17,
    "name": "سُورَةُ الإِسۡرَاءِ",
    "englishName": "Al-Israa",
    "revelationType": "مكية",
    "ayahCount": 111,
    "startPage": 282,
    "endPage": 293,
    "startJuz": 15
  },
  {
    "number": 18,
    "name": "سُورَةُ الكَهۡفِ",
    "englishName": "Al-Kahf",
    "revelationType": "مكية",
    "ayahCount": 110,
    "startPage": 293,
    "endPage": 304,
    "startJuz": 15
  },
  {
    "number": 19,
    "name": "سُورَةُ مَرۡيَمَ",
    "englishName": "Maryam",
    "revelationType": "مكية",
    "ayahCount": 98,
    "startPage": 305,
    "endPage": 312,
    "startJuz": 16
  },
  {
    "number": 20,
    "name": "سُورَةُ طه",
    "englishName": "Taa-Haa",
    "revelationType": "مكية",
    "ayahCount": 135,
    "startPage": 312,
    "endPage": 321,
    "startJuz": 16
  },
  {
    "number": 21,
    "name": "سُورَةُ الأَنبِيَاءِ",
    "englishName": "Al-Anbiyaa",
    "revelationType": "مكية",
    "ayahCount": 112,
    "startPage": 322,
    "endPage": 331,
    "startJuz": 17
  },
  {
    "number": 22,
    "name": "سُورَةُ الحَجِّ",
    "englishName": "Al-Hajj",
    "revelationType": "مدنية",
    "ayahCount": 78,
    "startPage": 332,
    "endPage": 341,
    "startJuz": 17
  },
  {
    "number": 23,
    "name": "سُورَةُ المُؤۡمِنُونَ",
    "englishName": "Al-Muminoon",
    "revelationType": "مكية",
    "ayahCount": 118,
    "startPage": 342,
    "endPage": 349,
    "startJuz": 18
  },
  {
    "number": 24,
    "name": "سُورَةُ النُّورِ",
    "englishName": "An-Noor",
    "revelationType": "مدنية",
    "ayahCount": 64,
    "startPage": 350,
    "endPage": 359,
    "startJuz": 18
  },
  {
    "number": 25,
    "name": "سُورَةُ الفُرۡقَانِ",
    "englishName": "Al-Furqaan",
    "revelationType": "مكية",
    "ayahCount": 77,
    "startPage": 359,
    "endPage": 366,
    "startJuz": 18
  },
  {
    "number": 26,
    "name": "سُورَةُ الشُّعَرَاءِ",
    "englishName": "Ash-Shu'araa",
    "revelationType": "مكية",
    "ayahCount": 227,
    "startPage": 367,
    "endPage": 376,
    "startJuz": 19
  },
  {
    "number": 27,
    "name": "سُورَةُ النَّمۡلِ",
    "englishName": "An-Naml",
    "revelationType": "مكية",
    "ayahCount": 93,
    "startPage": 377,
    "endPage": 385,
    "startJuz": 19
  },
  {
    "number": 28,
    "name": "سُورَةُ القَصَصِ",
    "englishName": "Al-Qasas",
    "revelationType": "مكية",
    "ayahCount": 88,
    "startPage": 385,
    "endPage": 396,
    "startJuz": 20
  },
  {
    "number": 29,
    "name": "سُورَةُ العَنكَبُوتِ",
    "englishName": "Al-Ankaboot",
    "revelationType": "مكية",
    "ayahCount": 69,
    "startPage": 396,
    "endPage": 404,
    "startJuz": 20
  },
  {
    "number": 30,
    "name": "سُورَةُ الرُّومِ",
    "englishName": "Ar-Room",
    "revelationType": "مكية",
    "ayahCount": 60,
    "startPage": 404,
    "endPage": 410,
    "startJuz": 21
  },
  {
    "number": 31,
    "name": "سُورَةُ لُقۡمَانَ",
    "englishName": "Luqman",
    "revelationType": "مكية",
    "ayahCount": 34,
    "startPage": 411,
    "endPage": 414,
    "startJuz": 21
  },
  {
    "number": 32,
    "name": "سُورَةُ السَّجۡدَةِ",
    "englishName": "As-Sajda",
    "revelationType": "مكية",
    "ayahCount": 30,
    "startPage": 415,
    "endPage": 417,
    "startJuz": 21
  },
  {
    "number": 33,
    "name": "سُورَةُ الأَحۡزَابِ",
    "englishName": "Al-Ahzaab",
    "revelationType": "مدنية",
    "ayahCount": 73,
    "startPage": 418,
    "endPage": 427,
    "startJuz": 21
  },
  {
    "number": 34,
    "name": "سُورَةُ سَبَإٍ",
    "englishName": "Saba",
    "revelationType": "مكية",
    "ayahCount": 54,
    "startPage": 428,
    "endPage": 434,
    "startJuz": 22
  },
  {
    "number": 35,
    "name": "سُورَةُ فَاطِرٍ",
    "englishName": "Faatir",
    "revelationType": "مكية",
    "ayahCount": 45,
    "startPage": 434,
    "endPage": 440,
    "startJuz": 22
  },
  {
    "number": 36,
    "name": "سُورَةُ يسٓ",
    "englishName": "Yaseen",
    "revelationType": "مكية",
    "ayahCount": 83,
    "startPage": 440,
    "endPage": 445,
    "startJuz": 22
  },
  {
    "number": 37,
    "name": "سُورَةُ الصَّافَّاتِ",
    "englishName": "As-Saaffaat",
    "revelationType": "مكية",
    "ayahCount": 182,
    "startPage": 446,
    "endPage": 452,
    "startJuz": 23
  },
  {
    "number": 38,
    "name": "سُورَةُ صٓ",
    "englishName": "Saad",
    "revelationType": "مكية",
    "ayahCount": 88,
    "startPage": 453,
    "endPage": 458,
    "startJuz": 23
  },
  {
    "number": 39,
    "name": "سُورَةُ الزُّمَرِ",
    "englishName": "Az-Zumar",
    "revelationType": "مكية",
    "ayahCount": 75,
    "startPage": 458,
    "endPage": 467,
    "startJuz": 23
  },
  {
    "number": 40,
    "name": "سُورَةُ غَافِرٍ",
    "englishName": "Ghafir",
    "revelationType": "مكية",
    "ayahCount": 85,
    "startPage": 467,
    "endPage": 476,
    "startJuz": 24
  },
  {
    "number": 41,
    "name": "سُورَةُ فُصِّلَتۡ",
    "englishName": "Fussilat",
    "revelationType": "مكية",
    "ayahCount": 54,
    "startPage": 477,
    "endPage": 482,
    "startJuz": 24
  },
  {
    "number": 42,
    "name": "سُورَةُ الشُّورَىٰ",
    "englishName": "Ash-Shura",
    "revelationType": "مكية",
    "ayahCount": 53,
    "startPage": 483,
    "endPage": 489,
    "startJuz": 25
  },
  {
    "number": 43,
    "name": "سُورَةُ الزُّخۡرُفِ",
    "englishName": "Az-Zukhruf",
    "revelationType": "مكية",
    "ayahCount": 89,
    "startPage": 489,
    "endPage": 495,
    "startJuz": 25
  },
  {
    "number": 44,
    "name": "سُورَةُ الدُّخَانِ",
    "englishName": "Ad-Dukhaan",
    "revelationType": "مكية",
    "ayahCount": 59,
    "startPage": 496,
    "endPage": 498,
    "startJuz": 25
  },
  {
    "number": 45,
    "name": "سُورَةُ الجَاثِيَةِ",
    "englishName": "Al-Jaathiya",
    "revelationType": "مكية",
    "ayahCount": 37,
    "startPage": 499,
    "endPage": 502,
    "startJuz": 25
  },
  {
    "number": 46,
    "name": "سُورَةُ الأَحۡقَافِ",
    "englishName": "Al-Ahqaf",
    "revelationType": "مكية",
    "ayahCount": 35,
    "startPage": 502,
    "endPage": 506,
    "startJuz": 26
  },
  {
    "number": 47,
    "name": "سُورَةُ مُحَمَّدٍ",
    "englishName": "Muhammad",
    "revelationType": "مدنية",
    "ayahCount": 38,
    "startPage": 507,
    "endPage": 510,
    "startJuz": 26
  },
  {
    "number": 48,
    "name": "سُورَةُ الفَتۡحِ",
    "englishName": "Al-Fath",
    "revelationType": "مدنية",
    "ayahCount": 29,
    "startPage": 511,
    "endPage": 515,
    "startJuz": 26
  },
  {
    "number": 49,
    "name": "سُورَةُ الحُجُرَاتِ",
    "englishName": "Al-Hujuraat",
    "revelationType": "مدنية",
    "ayahCount": 18,
    "startPage": 515,
    "endPage": 517,
    "startJuz": 26
  },
  {
    "number": 50,
    "name": "سُورَةُ قٓ",
    "englishName": "Qaaf",
    "revelationType": "مكية",
    "ayahCount": 45,
    "startPage": 518,
    "endPage": 520,
    "startJuz": 26
  },
  {
    "number": 51,
    "name": "سُورَةُ الذَّارِيَاتِ",
    "englishName": "Adh-Dhaariyat",
    "revelationType": "مكية",
    "ayahCount": 60,
    "startPage": 520,
    "endPage": 523,
    "startJuz": 26
  },
  {
    "number": 52,
    "name": "سُورَةُ الطُّورِ",
    "englishName": "At-Tur",
    "revelationType": "مكية",
    "ayahCount": 49,
    "startPage": 523,
    "endPage": 525,
    "startJuz": 27
  },
  {
    "number": 53,
    "name": "سُورَةُ النَّجۡمِ",
    "englishName": "An-Najm",
    "revelationType": "مكية",
    "ayahCount": 62,
    "startPage": 526,
    "endPage": 528,
    "startJuz": 27
  },
  {
    "number": 54,
    "name": "سُورَةُ القَمَرِ",
    "englishName": "Al-Qamar",
    "revelationType": "مكية",
    "ayahCount": 55,
    "startPage": 528,
    "endPage": 531,
    "startJuz": 27
  },
  {
    "number": 55,
    "name": "سُورَةُ الرَّحۡمَٰن",
    "englishName": "Ar-Rahmaan",
    "revelationType": "مدنية",
    "ayahCount": 78,
    "startPage": 531,
    "endPage": 534,
    "startJuz": 27
  },
  {
    "number": 56,
    "name": "سُورَةُ الوَاقِعَةِ",
    "englishName": "Al-Waaqia",
    "revelationType": "مكية",
    "ayahCount": 96,
    "startPage": 534,
    "endPage": 537,
    "startJuz": 27
  },
  {
    "number": 57,
    "name": "سُورَةُ الحَدِيدِ",
    "englishName": "Al-Hadid",
    "revelationType": "مدنية",
    "ayahCount": 29,
    "startPage": 537,
    "endPage": 541,
    "startJuz": 27
  },
  {
    "number": 58,
    "name": "سُورَةُ المُجَادلَةِ",
    "englishName": "Al-Mujaadila",
    "revelationType": "مدنية",
    "ayahCount": 22,
    "startPage": 542,
    "endPage": 545,
    "startJuz": 28
  },
  {
    "number": 59,
    "name": "سُورَةُ الحَشۡرِ",
    "englishName": "Al-Hashr",
    "revelationType": "مدنية",
    "ayahCount": 24,
    "startPage": 545,
    "endPage": 548,
    "startJuz": 28
  },
  {
    "number": 60,
    "name": "سُورَةُ المُمۡتَحنَةِ",
    "englishName": "Al-Mumtahana",
    "revelationType": "مدنية",
    "ayahCount": 13,
    "startPage": 549,
    "endPage": 551,
    "startJuz": 28
  },
  {
    "number": 61,
    "name": "سُورَةُ الصَّفِّ",
    "englishName": "As-Saff",
    "revelationType": "مدنية",
    "ayahCount": 14,
    "startPage": 551,
    "endPage": 552,
    "startJuz": 28
  },
  {
    "number": 62,
    "name": "سُورَةُ الجُمُعَةِ",
    "englishName": "Al-Jumu'a",
    "revelationType": "مدنية",
    "ayahCount": 11,
    "startPage": 553,
    "endPage": 554,
    "startJuz": 28
  },
  {
    "number": 63,
    "name": "سُورَةُ المُنَافِقُونَ",
    "englishName": "Al-Munaafiqoon",
    "revelationType": "مدنية",
    "ayahCount": 11,
    "startPage": 554,
    "endPage": 555,
    "startJuz": 28
  },
  {
    "number": 64,
    "name": "سُورَةُ التَّغَابُنِ",
    "englishName": "At-Taghaabun",
    "revelationType": "مدنية",
    "ayahCount": 18,
    "startPage": 556,
    "endPage": 557,
    "startJuz": 28
  },
  {
    "number": 65,
    "name": "سُورَةُ الطَّلَاقِ",
    "englishName": "At-Talaaq",
    "revelationType": "مدنية",
    "ayahCount": 12,
    "startPage": 558,
    "endPage": 559,
    "startJuz": 28
  },
  {
    "number": 66,
    "name": "سُورَةُ التَّحۡرِيمِ",
    "englishName": "At-Tahrim",
    "revelationType": "مدنية",
    "ayahCount": 12,
    "startPage": 560,
    "endPage": 561,
    "startJuz": 28
  },
  {
    "number": 67,
    "name": "سُورَةُ المُلۡكِ",
    "englishName": "Al-Mulk",
    "revelationType": "مكية",
    "ayahCount": 30,
    "startPage": 562,
    "endPage": 564,
    "startJuz": 29
  },
  {
    "number": 68,
    "name": "سُورَةُ القَلَمِ",
    "englishName": "Al-Qalam",
    "revelationType": "مكية",
    "ayahCount": 52,
    "startPage": 564,
    "endPage": 566,
    "startJuz": 29
  },
  {
    "number": 69,
    "name": "سُورَةُ الحَاقَّةِ",
    "englishName": "Al-Haaqqa",
    "revelationType": "مكية",
    "ayahCount": 52,
    "startPage": 566,
    "endPage": 568,
    "startJuz": 29
  },
  {
    "number": 70,
    "name": "سُورَةُ المَعَارِجِ",
    "englishName": "Al-Ma'aarij",
    "revelationType": "مكية",
    "ayahCount": 44,
    "startPage": 568,
    "endPage": 570,
    "startJuz": 29
  },
  {
    "number": 71,
    "name": "سُورَةُ نُوحٍ",
    "englishName": "Nooh",
    "revelationType": "مكية",
    "ayahCount": 28,
    "startPage": 570,
    "endPage": 571,
    "startJuz": 29
  },
  {
    "number": 72,
    "name": "سُورَةُ الجِنِّ",
    "englishName": "Al-Jinn",
    "revelationType": "مكية",
    "ayahCount": 28,
    "startPage": 572,
    "endPage": 573,
    "startJuz": 29
  },
  {
    "number": 73,
    "name": "سُورَةُ المُزَّمِّلِ",
    "englishName": "Al-Muzzammil",
    "revelationType": "مكية",
    "ayahCount": 20,
    "startPage": 574,
    "endPage": 575,
    "startJuz": 29
  },
  {
    "number": 74,
    "name": "سُورَةُ المُدَّثِّرِ",
    "englishName": "Al-Muddaththir",
    "revelationType": "مكية",
    "ayahCount": 56,
    "startPage": 575,
    "endPage": 577,
    "startJuz": 29
  },
  {
    "number": 75,
    "name": "سُورَةُ القِيَامَةِ",
    "englishName": "Al-Qiyaama",
    "revelationType": "مكية",
    "ayahCount": 40,
    "startPage": 577,
    "endPage": 578,
    "startJuz": 29
  },
  {
    "number": 76,
    "name": "سُورَةُ الإِنسَانِ",
    "englishName": "Al-Insaan",
    "revelationType": "مدنية",
    "ayahCount": 31,
    "startPage": 578,
    "endPage": 580,
    "startJuz": 29
  },
  {
    "number": 77,
    "name": "سُورَةُ المُرۡسَلَاتِ",
    "englishName": "Al-Mursalaat",
    "revelationType": "مكية",
    "ayahCount": 50,
    "startPage": 580,
    "endPage": 581,
    "startJuz": 29
  },
  {
    "number": 78,
    "name": "سُورَةُ النَّبَإِ",
    "englishName": "An-Naba",
    "revelationType": "مكية",
    "ayahCount": 40,
    "startPage": 582,
    "endPage": 583,
    "startJuz": 30
  },
  {
    "number": 79,
    "name": "سُورَةُ النَّازِعَاتِ",
    "englishName": "An-Naazi'aat",
    "revelationType": "مكية",
    "ayahCount": 46,
    "startPage": 583,
    "endPage": 584,
    "startJuz": 30
  },
  {
    "number": 80,
    "name": "سُورَةُ عَبَسَ",
    "englishName": "Abasa",
    "revelationType": "مكية",
    "ayahCount": 42,
    "startPage": 585,
    "endPage": 585,
    "startJuz": 30
  },
  {
    "number": 81,
    "name": "سُورَةُ التَّكۡوِيرِ",
    "englishName": "At-Takwir",
    "revelationType": "مكية",
    "ayahCount": 29,
    "startPage": 586,
    "endPage": 586,
    "startJuz": 30
  },
  {
    "number": 82,
    "name": "سُورَةُ الانفِطَارِ",
    "englishName": "Al-Infitaar",
    "revelationType": "مكية",
    "ayahCount": 19,
    "startPage": 587,
    "endPage": 587,
    "startJuz": 30
  },
  {
    "number": 83,
    "name": "سُورَةُ المُطَفِّفِينَ",
    "englishName": "Al-Mutaffifin",
    "revelationType": "مكية",
    "ayahCount": 36,
    "startPage": 587,
    "endPage": 589,
    "startJuz": 30
  },
  {
    "number": 84,
    "name": "سُورَةُ الانشِقَاقِ",
    "englishName": "Al-Inshiqaaq",
    "revelationType": "مكية",
    "ayahCount": 25,
    "startPage": 589,
    "endPage": 589,
    "startJuz": 30
  },
  {
    "number": 85,
    "name": "سُورَةُ البُرُوجِ",
    "englishName": "Al-Burooj",
    "revelationType": "مكية",
    "ayahCount": 22,
    "startPage": 590,
    "endPage": 590,
    "startJuz": 30
  },
  {
    "number": 86,
    "name": "سُورَةُ الطَّارِقِ",
    "englishName": "At-Taariq",
    "revelationType": "مكية",
    "ayahCount": 17,
    "startPage": 591,
    "endPage": 591,
    "startJuz": 30
  },
  {
    "number": 87,
    "name": "سُورَةُ الأَعۡلَىٰ",
    "englishName": "Al-A'laa",
    "revelationType": "مكية",
    "ayahCount": 19,
    "startPage": 591,
    "endPage": 592,
    "startJuz": 30
  },
  {
    "number": 88,
    "name": "سُورَةُ الغَاشِيَةِ",
    "englishName": "Al-Ghaashiya",
    "revelationType": "مكية",
    "ayahCount": 26,
    "startPage": 592,
    "endPage": 592,
    "startJuz": 30
  },
  {
    "number": 89,
    "name": "سُورَةُ الفَجۡرِ",
    "englishName": "Al-Fajr",
    "revelationType": "مكية",
    "ayahCount": 30,
    "startPage": 593,
    "endPage": 594,
    "startJuz": 30
  },
  {
    "number": 90,
    "name": "سُورَةُ البَلَدِ",
    "englishName": "Al-Balad",
    "revelationType": "مكية",
    "ayahCount": 20,
    "startPage": 594,
    "endPage": 594,
    "startJuz": 30
  },
  {
    "number": 91,
    "name": "سُورَةُ الشَّمۡسِ",
    "englishName": "Ash-Shams",
    "revelationType": "مكية",
    "ayahCount": 15,
    "startPage": 595,
    "endPage": 595,
    "startJuz": 30
  },
  {
    "number": 92,
    "name": "سُورَةُ اللَّيۡلِ",
    "englishName": "Al-Lail",
    "revelationType": "مكية",
    "ayahCount": 21,
    "startPage": 595,
    "endPage": 596,
    "startJuz": 30
  },
  {
    "number": 93,
    "name": "سُورَةُ الضُّحَىٰ",
    "englishName": "Ad-Dhuhaa",
    "revelationType": "مكية",
    "ayahCount": 11,
    "startPage": 596,
    "endPage": 596,
    "startJuz": 30
  },
  {
    "number": 94,
    "name": "سُورَةُ الشَّرۡحِ",
    "englishName": "Ash-Sharh",
    "revelationType": "مكية",
    "ayahCount": 8,
    "startPage": 596,
    "endPage": 596,
    "startJuz": 30
  },
  {
    "number": 95,
    "name": "سُورَةُ التِّينِ",
    "englishName": "At-Tin",
    "revelationType": "مكية",
    "ayahCount": 8,
    "startPage": 597,
    "endPage": 597,
    "startJuz": 30
  },
  {
    "number": 96,
    "name": "سُورَةُ العَلَقِ",
    "englishName": "Al-Alaq",
    "revelationType": "مكية",
    "ayahCount": 19,
    "startPage": 597,
    "endPage": 597,
    "startJuz": 30
  },
  {
    "number": 97,
    "name": "سُورَةُ القَدۡرِ",
    "englishName": "Al-Qadr",
    "revelationType": "مكية",
    "ayahCount": 5,
    "startPage": 598,
    "endPage": 598,
    "startJuz": 30
  },
  {
    "number": 98,
    "name": "سُورَةُ البَيِّنَةِ",
    "englishName": "Al-Bayyina",
    "revelationType": "مدنية",
    "ayahCount": 8,
    "startPage": 598,
    "endPage": 599,
    "startJuz": 30
  },
  {
    "number": 99,
    "name": "سُورَةُ الزَّلۡزَلَةِ",
    "englishName": "Az-Zalzala",
    "revelationType": "مدنية",
    "ayahCount": 8,
    "startPage": 599,
    "endPage": 599,
    "startJuz": 30
  },
  {
    "number": 100,
    "name": "سُورَةُ العَادِيَاتِ",
    "englishName": "Al-Aadiyaat",
    "revelationType": "مكية",
    "ayahCount": 11,
    "startPage": 599,
    "endPage": 600,
    "startJuz": 30
  },
  {
    "number": 101,
    "name": "سُورَةُ القَارِعَةِ",
    "englishName": "Al-Qaari'a",
    "revelationType": "مكية",
    "ayahCount": 11,
    "startPage": 600,
    "endPage": 600,
    "startJuz": 30
  },
  {
    "number": 102,
    "name": "سُورَةُ التَّكَاثُرِ",
    "englishName": "At-Takaathur",
    "revelationType": "مكية",
    "ayahCount": 8,
    "startPage": 600,
    "endPage": 600,
    "startJuz": 30
  },
  {
    "number": 103,
    "name": "سُورَةُ العَصۡرِ",
    "englishName": "Al-Asr",
    "revelationType": "مكية",
    "ayahCount": 3,
    "startPage": 601,
    "endPage": 601,
    "startJuz": 30
  },
  {
    "number": 104,
    "name": "سُورَةُ الهُمَزَةِ",
    "englishName": "Al-Humaza",
    "revelationType": "مكية",
    "ayahCount": 9,
    "startPage": 601,
    "endPage": 601,
    "startJuz": 30
  },
  {
    "number": 105,
    "name": "سُورَةُ الفِيلِ",
    "englishName": "Al-Fil",
    "revelationType": "مكية",
    "ayahCount": 5,
    "startPage": 601,
    "endPage": 601,
    "startJuz": 30
  },
  {
    "number": 106,
    "name": "سُورَةُ قُرَيۡشٍ",
    "englishName": "Quraish",
    "revelationType": "مكية",
    "ayahCount": 4,
    "startPage": 602,
    "endPage": 602,
    "startJuz": 30
  },
  {
    "number": 107,
    "name": "سُورَةُ المَاعُونِ",
    "englishName": "Al-Maa'un",
    "revelationType": "مكية",
    "ayahCount": 7,
    "startPage": 602,
    "endPage": 602,
    "startJuz": 30
  },
  {
    "number": 108,
    "name": "سُورَةُ الكَوۡثَرِ",
    "englishName": "Al-Kawthar",
    "revelationType": "مكية",
    "ayahCount": 3,
    "startPage": 602,
    "endPage": 602,
    "startJuz": 30
  },
  {
    "number": 109,
    "name": "سُورَةُ الكَافِرُونَ",
    "englishName": "Al-Kaafiroon",
    "revelationType": "مكية",
    "ayahCount": 6,
    "startPage": 603,
    "endPage": 603,
    "startJuz": 30
  },
  {
    "number": 110,
    "name": "سُورَةُ النَّصۡرِ",
    "englishName": "An-Nasr",
    "revelationType": "مدنية",
    "ayahCount": 3,
    "startPage": 603,
    "endPage": 603,
    "startJuz": 30
  },
  {
    "number": 111,
    "name": "سُورَةُ المَسَدِ",
    "englishName": "Al-Masad",
    "revelationType": "مكية",
    "ayahCount": 5,
    "startPage": 603,
    "endPage": 603,
    "startJuz": 30
  },
  {
    "number": 112,
    "name": "سُورَةُ الإِخۡلَاصِ",
    "englishName": "Al-Ikhlaas",
    "revelationType": "مكية",
    "ayahCount": 4,
    "startPage": 604,
    "endPage": 604,
    "startJuz": 30
  },
  {
    "number": 113,
    "name": "سُورَةُ الفَلَقِ",
    "englishName": "Al-Falaq",
    "revelationType": "مكية",
    "ayahCount": 5,
    "startPage": 604,
    "endPage": 604,
    "startJuz": 30
  },
  {
    "number": 114,
    "name": "سُورَةُ النَّاسِ",
    "englishName": "An-Naas",
    "revelationType": "مكية",
    "ayahCount": 6,
    "startPage": 604,
    "endPage": 604,
    "startJuz": 30
  }
];

export const QURAN_JUZ_INDEX: QuranJuzMeta[] = [
  {
    "juz": 1,
    "startSurah": 1,
    "startSurahName": "سُورَةُ ٱلْفَاتِحَةِ",
    "startAyah": 1,
    "startPage": 1
  },
  {
    "juz": 2,
    "startSurah": 2,
    "startSurahName": "سُورَةُ البَقَرَةِ",
    "startAyah": 142,
    "startPage": 22
  },
  {
    "juz": 3,
    "startSurah": 2,
    "startSurahName": "سُورَةُ البَقَرَةِ",
    "startAyah": 253,
    "startPage": 42
  },
  {
    "juz": 4,
    "startSurah": 3,
    "startSurahName": "سُورَةُ آلِ عِمۡرَانَ",
    "startAyah": 93,
    "startPage": 62
  },
  {
    "juz": 5,
    "startSurah": 4,
    "startSurahName": "سُورَةُ النِّسَاءِ",
    "startAyah": 24,
    "startPage": 82
  },
  {
    "juz": 6,
    "startSurah": 4,
    "startSurahName": "سُورَةُ النِّسَاءِ",
    "startAyah": 148,
    "startPage": 102
  },
  {
    "juz": 7,
    "startSurah": 5,
    "startSurahName": "سُورَةُ المَائـِدَةِ",
    "startAyah": 82,
    "startPage": 121
  },
  {
    "juz": 8,
    "startSurah": 6,
    "startSurahName": "سُورَةُ الأَنۡعَامِ",
    "startAyah": 111,
    "startPage": 142
  },
  {
    "juz": 9,
    "startSurah": 7,
    "startSurahName": "سُورَةُ الأَعۡرَافِ",
    "startAyah": 88,
    "startPage": 162
  },
  {
    "juz": 10,
    "startSurah": 8,
    "startSurahName": "سُورَةُ الأَنفَالِ",
    "startAyah": 41,
    "startPage": 182
  },
  {
    "juz": 11,
    "startSurah": 9,
    "startSurahName": "سُورَةُ التَّوۡبَةِ",
    "startAyah": 93,
    "startPage": 201
  },
  {
    "juz": 12,
    "startSurah": 11,
    "startSurahName": "سُورَةُ هُودٍ",
    "startAyah": 6,
    "startPage": 222
  },
  {
    "juz": 13,
    "startSurah": 12,
    "startSurahName": "سُورَةُ يُوسُفَ",
    "startAyah": 53,
    "startPage": 242
  },
  {
    "juz": 14,
    "startSurah": 15,
    "startSurahName": "سُورَةُ الحِجۡرِ",
    "startAyah": 1,
    "startPage": 262
  },
  {
    "juz": 15,
    "startSurah": 17,
    "startSurahName": "سُورَةُ الإِسۡرَاءِ",
    "startAyah": 1,
    "startPage": 282
  },
  {
    "juz": 16,
    "startSurah": 18,
    "startSurahName": "سُورَةُ الكَهۡفِ",
    "startAyah": 75,
    "startPage": 302
  },
  {
    "juz": 17,
    "startSurah": 21,
    "startSurahName": "سُورَةُ الأَنبِيَاءِ",
    "startAyah": 1,
    "startPage": 322
  },
  {
    "juz": 18,
    "startSurah": 23,
    "startSurahName": "سُورَةُ المُؤۡمِنُونَ",
    "startAyah": 1,
    "startPage": 342
  },
  {
    "juz": 19,
    "startSurah": 25,
    "startSurahName": "سُورَةُ الفُرۡقَانِ",
    "startAyah": 21,
    "startPage": 362
  },
  {
    "juz": 20,
    "startSurah": 27,
    "startSurahName": "سُورَةُ النَّمۡلِ",
    "startAyah": 56,
    "startPage": 382
  },
  {
    "juz": 21,
    "startSurah": 29,
    "startSurahName": "سُورَةُ العَنكَبُوتِ",
    "startAyah": 46,
    "startPage": 402
  },
  {
    "juz": 22,
    "startSurah": 33,
    "startSurahName": "سُورَةُ الأَحۡزَابِ",
    "startAyah": 31,
    "startPage": 422
  },
  {
    "juz": 23,
    "startSurah": 36,
    "startSurahName": "سُورَةُ يسٓ",
    "startAyah": 28,
    "startPage": 442
  },
  {
    "juz": 24,
    "startSurah": 39,
    "startSurahName": "سُورَةُ الزُّمَرِ",
    "startAyah": 32,
    "startPage": 462
  },
  {
    "juz": 25,
    "startSurah": 41,
    "startSurahName": "سُورَةُ فُصِّلَتۡ",
    "startAyah": 47,
    "startPage": 482
  },
  {
    "juz": 26,
    "startSurah": 46,
    "startSurahName": "سُورَةُ الأَحۡقَافِ",
    "startAyah": 1,
    "startPage": 502
  },
  {
    "juz": 27,
    "startSurah": 51,
    "startSurahName": "سُورَةُ الذَّارِيَاتِ",
    "startAyah": 31,
    "startPage": 522
  },
  {
    "juz": 28,
    "startSurah": 58,
    "startSurahName": "سُورَةُ المُجَادلَةِ",
    "startAyah": 1,
    "startPage": 542
  },
  {
    "juz": 29,
    "startSurah": 67,
    "startSurahName": "سُورَةُ المُلۡكِ",
    "startAyah": 1,
    "startPage": 562
  },
  {
    "juz": 30,
    "startSurah": 78,
    "startSurahName": "سُورَةُ النَّبَإِ",
    "startAyah": 1,
    "startPage": 582
  }
];
