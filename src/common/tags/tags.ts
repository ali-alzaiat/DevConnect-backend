import { Prisma } from '@prisma/client';

/** Most tags one article or snippet can carry */
export const MAX_TAGS_PER_ITEM = 10;
/** Articles carry fewer tags so each one still means something */
export const MAX_TAGS_PER_ARTICLE = 4;
/** Longest tag name, in characters */
export const MAX_TAG_LENGTH = 32;

/**
 * Turns a tag as typed into the stored name, so "#React ", "react" and
 * "React" all point at one tag page: no leading "#", lower case, spaces
 * become dashes, cut to MAX_TAG_LENGTH.
 */
export function normalizeTag(name: string): string {
  return name
    .trim()
    .replace(/^#+/, '')
    .toLowerCase()
    .replace(/\s+/g, '-')
    .slice(0, MAX_TAG_LENGTH);
}

/** Normalizes a tag list, dropping blanks and duplicates, keeping order */
export function normalizeTags(
  names: string[],
  max: number = MAX_TAGS_PER_ITEM,
): string[] {
  const seen = new Set<string>();
  for (const name of names) {
    const tag = normalizeTag(name);
    if (tag) seen.add(tag);
  }
  return [...seen].slice(0, max);
}

/** Links an item to these tags, creating tags that don't exist yet */
export function connectOrCreateTags(
  names: string[],
  max: number = MAX_TAGS_PER_ITEM,
): Prisma.TagCreateOrConnectWithoutArticlesInput[] {
  return normalizeTags(names, max).map((name) => ({
    where: { name },
    create: { name },
  }));
}
