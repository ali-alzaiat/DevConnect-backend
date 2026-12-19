import { WORDS_PER_MINUTE, readingTimeMinutes } from './reading-time';

const words = (n: number) => Array.from({ length: n }, () => 'word').join(' ');

describe('readingTimeMinutes', () => {
  it('is at least one minute', () => {
    expect(readingTimeMinutes('')).toBe(1);
    expect(readingTimeMinutes('Hello there')).toBe(1);
  });

  it('counts prose at the reading speed', () => {
    expect(readingTimeMinutes(words(WORDS_PER_MINUTE * 5))).toBe(5);
  });

  it('ignores markdown syntax and link addresses', () => {
    const text = `# Title\n\n**${words(WORDS_PER_MINUTE * 2)}** [link](https://example.com/a/very/long/path/with/many/parts)`;
    expect(readingTimeMinutes(text)).toBe(2);
  });

  it('counts code more slowly than prose', () => {
    const code = '```ts\n' + words(WORDS_PER_MINUTE * 2) + '\n```';
    expect(readingTimeMinutes(code)).toBe(3);
  });

  it('adds time for images', () => {
    const images = Array.from(
      { length: 12 },
      (_, i) => `![](/img/${i}.png)`,
    ).join('\n');
    expect(readingTimeMinutes(images)).toBe(2);
  });
});
