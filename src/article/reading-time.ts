/** Average adult reading speed for technical prose, in words per minute */
export const WORDS_PER_MINUTE = 220;
/** Code is read more slowly than prose, so each code word counts for more */
const CODE_WORD_WEIGHT = 1.5;
/** Seconds a reader spends on each image */
const SECONDS_PER_IMAGE = 10;

function countWords(text: string): number {
  return text.match(/[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu)?.length ?? 0;
}

/**
 * Estimated minutes to read a Markdown article, at least 1. Prose is counted
 * at WORDS_PER_MINUTE, fenced code at a slower pace, and images add a few
 * seconds each. Markdown syntax, link targets and HTML tags are ignored.
 */
export function readingTimeMinutes(markdown: string): number {
  let codeWords = 0;
  const withoutCode = markdown.replace(
    /```[^\n]*\n([\s\S]*?)(```|$)/g,
    (_, code: string) => {
      codeWords += countWords(code);
      return ' ';
    },
  );

  let images = 0;
  const prose = withoutCode
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, (_, alt: string) => {
      images += 1;
      return ` ${alt} `;
    })
    // Keep link text, drop the address
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ');

  const seconds =
    ((countWords(prose) + codeWords * CODE_WORD_WEIGHT) / WORDS_PER_MINUTE) *
      60 +
    images * SECONDS_PER_IMAGE;
  return Math.max(1, Math.round(seconds / 60));
}
