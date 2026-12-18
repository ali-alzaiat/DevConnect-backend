import { escapeLike, toFullTextQuery } from './full-text-query';

describe('toFullTextQuery', () => {
  it('requires every word and matches word starts', () => {
    expect(toFullTextQuery('Nest guard')).toEqual({
      booleanQuery: '+nest* +guard*',
      terms: ['nest', 'guard'],
    });
  });

  it('strips boolean operators so input cannot change the query syntax', () => {
    expect(
      toFullTextQuery('-react +"hooks" (state)* ~x <y> @3')?.booleanQuery,
    ).toBe('+react* +hooks* +state*');
  });

  it('drops words too short to be indexed and InnoDB stopwords', () => {
    expect(toFullTextQuery('how to use the js api')?.terms).toEqual([
      'use',
      'api',
    ]);
  });

  it('returns null when no indexable word is left', () => {
    expect(toFullTextQuery('js')).toBeNull();
    expect(toFullTextQuery('the')).toBeNull();
    expect(toFullTextQuery('  ')).toBeNull();
    expect(toFullTextQuery(undefined)).toBeNull();
    expect(toFullTextQuery('c++')).toBeNull();
  });

  it('keeps letters from any language and removes duplicates', () => {
    expect(toFullTextQuery('Café café مرحبا')?.terms).toEqual([
      'café',
      'مرحبا',
    ]);
  });

  it('caps the number of words', () => {
    const q = 'one two three four five six seven eight nine ten eleven';
    expect(toFullTextQuery(q)?.terms).toHaveLength(8);
  });
});

describe('escapeLike', () => {
  it('escapes LIKE wildcards', () => {
    expect(escapeLike('50%_off\\')).toBe('50\\%\\_off\\\\');
  });
});
