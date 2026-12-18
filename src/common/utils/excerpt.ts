/** Characters kept in a list item's text excerpt. */
export const EXCERPT_LENGTH = 200;

/** Lines of code kept in a snippet card's preview. */
export const CODE_PREVIEW_LINES = 8;

/** Average reading speed used for an article's reading time. */
const WORDS_PER_MINUTE = 220;

/**
 * Turns markdown into a one-line plain-text excerpt of at most `length`
 * characters, cut on a word boundary and ending with an ellipsis when cut.
 */
export function makeExcerpt(
  markdown: string | null | undefined,
  length: number = EXCERPT_LENGTH,
): string {
  const text = (markdown ?? '')
    .replace(/```[\s\S]*?```/g, ' ') // fenced code blocks
    .replace(/`([^`]*)`/g, '$1') // inline code
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ') // images
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1') // links keep their text
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '') // headings, quotes, lists
    .replace(/[*_~]+/g, '') // emphasis
    .replace(/\s+/g, ' ')
    .trim();

  if (text.length <= length) return text;
  const cut = text.slice(0, length);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > length * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

/** Minutes needed to read the text, at least 1. */
export function readingMinutes(text: string | null | undefined): number {
  const words = (text ?? '').trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}

const FENCE = /^\s*(```|~~~)[ \t]*([\w#+.-]*)[^\n]*\n([\s\S]*?)\n?[ \t]*\1\s*$/;

/**
 * Snippets can be saved as plain code or wrapped in a markdown code fence.
 * Returns the first lines of bare code and the fence's language, so a card
 * can show a preview without the whole file.
 */
export function makeCodePreview(
  raw: string | null | undefined,
  lines: number = CODE_PREVIEW_LINES,
): { preview: string; language: string | null } {
  const text = (raw ?? '').replace(/\r\n/g, '\n');
  const match = text.match(FENCE);
  const code = match ? match[3] : text.replace(/\n+$/, '');
  const preview = code
    .split('\n')
    .slice(0, lines)
    .map((line) => (line.length > 160 ? line.slice(0, 160) : line))
    .join('\n');
  return { preview, language: match?.[2] || null };
}
