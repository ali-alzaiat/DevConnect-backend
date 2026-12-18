/**
 * Turns what a person typed into a MySQL boolean-mode full-text query.
 *
 * Every word must appear (`+`) and may be the start of a longer word (`*`),
 * so "nest guard" finds "NestJS guards". Words InnoDB never indexes (shorter
 * than `innodb_ft_min_token_size`, 3 by default, or on its stopword list) are
 * dropped, because requiring them would match nothing. Operators the person
 * typed are stripped, so the input can never break the query syntax.
 */

/** InnoDB's default `innodb_ft_min_token_size` */
export const MIN_TERM_LENGTH = 3;

/** More words than this add little and slow the query down */
export const MAX_TERMS = 8;

/** InnoDB's default full-text stopword list (INFORMATION_SCHEMA.INNODB_FT_DEFAULT_STOPWORD) */
const INNODB_STOPWORDS = new Set([
  'a',
  'about',
  'an',
  'are',
  'as',
  'at',
  'be',
  'by',
  'com',
  'de',
  'en',
  'for',
  'from',
  'how',
  'i',
  'in',
  'is',
  'it',
  'la',
  'of',
  'on',
  'or',
  'that',
  'the',
  'this',
  'to',
  'was',
  'what',
  'when',
  'where',
  'who',
  'will',
  'with',
  'und',
  'www',
]);

export interface FullTextQuery {
  /** The string to pass to `AGAINST (... IN BOOLEAN MODE)` */
  booleanQuery: string;
  /** The words that made it into the query */
  terms: string[];
}

/**
 * Returns `null` when nothing searchable is left (for example "js" or "to"),
 * so callers can fall back to a plain `contains` search.
 */
export function toFullTextQuery(input?: string | null): FullTextQuery | null {
  if (!input) return null;
  const words = input.toLowerCase().match(/[\p{L}\p{N}_]+/gu) ?? [];
  const terms = [...new Set(words)]
    .filter((w) => w.length >= MIN_TERM_LENGTH && !INNODB_STOPWORDS.has(w))
    .slice(0, MAX_TERMS);
  if (terms.length === 0) return null;
  return {
    booleanQuery: terms.map((t) => `+${t}*`).join(' '),
    terms,
  };
}

/** Escapes `%`, `_` and `\` so a string can be used literally in a LIKE pattern */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}
