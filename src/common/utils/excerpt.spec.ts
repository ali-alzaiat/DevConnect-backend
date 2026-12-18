import { makeCodePreview, makeExcerpt, readingMinutes } from './excerpt';

describe('makeExcerpt', () => {
  it('keeps short text as it is', () => {
    expect(makeExcerpt('Hello world')).toBe('Hello world');
  });

  it('strips markdown syntax', () => {
    expect(
      makeExcerpt('# Title\n\nSome **bold** and [a link](http://x.y) `code`'),
    ).toBe('Title Some bold and a link code');
  });

  it('drops fenced code blocks', () => {
    expect(makeExcerpt('Intro\n```ts\nconst a = 1;\n```\nOutro')).toBe(
      'Intro Outro',
    );
  });

  it('cuts long text on a word boundary with an ellipsis', () => {
    const text = 'word '.repeat(100);
    const excerpt = makeExcerpt(text, 50);
    expect(excerpt.length).toBeLessThanOrEqual(51);
    expect(excerpt.endsWith('word…')).toBe(true);
  });

  it('handles null', () => {
    expect(makeExcerpt(null)).toBe('');
  });
});

describe('readingMinutes', () => {
  it('is at least one minute', () => {
    expect(readingMinutes('')).toBe(1);
  });

  it('counts 220 words a minute', () => {
    expect(readingMinutes('word '.repeat(660))).toBe(3);
  });
});

describe('makeCodePreview', () => {
  it('keeps the first lines of plain code', () => {
    const code = Array.from({ length: 20 }, (_, i) => `line ${i}`).join('\n');
    const { preview, language } = makeCodePreview(code, 3);
    expect(preview).toBe('line 0\nline 1\nline 2');
    expect(language).toBeNull();
  });

  it('removes a markdown fence and returns its language', () => {
    const { preview, language } = makeCodePreview(
      '```ts\nconst a = 1;\nconst b = 2;\n```',
    );
    expect(preview).toBe('const a = 1;\nconst b = 2;');
    expect(language).toBe('ts');
  });
});
