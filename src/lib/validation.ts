import { CourseId } from '../types/academy';

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

export function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned.slice(0, 128);
}

export function isValidFirestoreId(id: string): boolean {
  return id.length >= 1 && id.length <= 128 && VALID_ID_REGEX.test(id);
}

export function clampString(value: string, minLen: number, maxLen: number, fallback = ''): string {
  const trimmed = value.trim().slice(0, maxLen);
  if (trimmed.length < minLen) return fallback;
  return trimmed;
}

export function getCourseQuota(courseId: CourseId): {
  totalLessons: number;
  priceEgp: number;
  billingType: 'per_10_lessons' | 'monthly';
} {
  if (courseId === 'noor-albayan') {
    return { totalLessons: 10, priceEgp: 250, billingType: 'per_10_lessons' };
  }
  if (courseId === 'tuhfat-alatfal') {
    return { totalLessons: 10, priceEgp: 250, billingType: 'per_10_lessons' };
  }
  return { totalLessons: 8, priceEgp: 250, billingType: 'monthly' };
}
