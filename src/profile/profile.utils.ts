import { Prisma } from '@prisma/client';

export const MAX_SKILLS = 20;
export const MAX_SKILL_LENGTH = 30;
export const MAX_PINS = 6;
/** Uploads are shrunk in the browser first, so this only stops abuse */
export const MAX_AVATAR_BYTES = 512 * 1024;
/** The heatmap covers 53 weeks so the first column is always complete */
export const ACTIVITY_DAYS = 371;

/** Trims, drops blanks and case-insensitive duplicates, keeps the order */
export function normalizeSkills(skills: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of skills) {
    const skill = raw.trim().replace(/\s+/g, ' ');
    const key = skill.toLowerCase();
    if (!skill || seen.has(key)) continue;
    seen.add(key);
    result.push(skill);
  }
  return result.slice(0, MAX_SKILLS);
}

/** Reads the skills JSON column defensively: anything odd becomes [] */
export function readSkills(value: Prisma.JsonValue | null): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

/**
 * Detects the image type from the file's first bytes rather than trusting the
 * upload's declared type. Returns null for anything but PNG, JPEG or WebP.
 */
export function detectImageType(data: Buffer): string | null {
  if (
    data.length > 8 &&
    data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  ) {
    return 'image/png';
  }
  if (
    data.length > 3 &&
    data[0] === 0xff &&
    data[1] === 0xd8 &&
    data[2] === 0xff
  ) {
    return 'image/jpeg';
  }
  if (
    data.length > 12 &&
    data.toString('ascii', 0, 4) === 'RIFF' &&
    data.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

/** YYYY-MM-DD of a date in UTC */
export function toUtcDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** The first moment of the activity window ending today (UTC) */
export function activityStart(now: Date): Date {
  const start = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  start.setUTCDate(start.getUTCDate() - (ACTIVITY_DAYS - 1));
  return start;
}

/** Public path of an uploaded avatar; the version busts browser caches */
export function avatarPath(userId: number, updatedAt: Date): string {
  return `/v1/user/${userId}/avatar?v=${updatedAt.getTime()}`;
}
