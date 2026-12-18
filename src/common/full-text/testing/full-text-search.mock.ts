import { FullTextSearchService } from '../full-text-search.service';

/**
 * A FullTextSearchService stand-in for unit tests. Every method resolves to
 * `null` (no indexable word) unless a test says otherwise, so services take
 * their plain `contains` path by default.
 */
export function mockFullTextSearch() {
  const mock = {
    rankArticles: jest.fn().mockResolvedValue(null),
    rankSnippets: jest.fn().mockResolvedValue(null),
    rankProjects: jest.fn().mockResolvedValue(null),
    rankUsers: jest.fn().mockResolvedValue(null),
  };
  return {
    mock,
    provider: { provide: FullTextSearchService, useValue: mock },
  };
}

/** The arguments a mocked Prisma `findMany` was called with */
export interface FindManyArgs {
  where: Record<string, unknown> & { AND?: unknown[] };
  skip?: number;
  take?: number;
}

export function findManyArgs(fn: jest.Mock, call = 0): FindManyArgs {
  const calls = fn.mock.calls as [FindManyArgs][];
  return calls[call][0];
}
