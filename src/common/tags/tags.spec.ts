import { connectOrCreateTags, normalizeTag, normalizeTags } from './tags';

describe('tags', () => {
  it('normalizes a typed tag', () => {
    expect(normalizeTag('  #React Native ')).toBe('react-native');
    expect(normalizeTag('x'.repeat(40))).toHaveLength(32);
  });

  it('drops blanks and duplicates and keeps order', () => {
    expect(normalizeTags(['Go', ' ', '#go', 'rust', 'GO'])).toEqual([
      'go',
      'rust',
    ]);
  });

  it('keeps at most ten tags', () => {
    const many = Array.from({ length: 12 }, (_, i) => `t${i}`);
    expect(normalizeTags(many)).toHaveLength(10);
  });

  it('builds connectOrCreate entries', () => {
    expect(connectOrCreateTags(['TS'])).toEqual([
      { where: { name: 'ts' }, create: { name: 'ts' } },
    ]);
  });
});

describe('normalizeTags limit', () => {
  it('keeps at most the given number of tags', () => {
    expect(normalizeTags(['a', 'b', 'c', 'd', 'e'], 4)).toEqual([
      'a',
      'b',
      'c',
      'd',
    ]);
  });
});
