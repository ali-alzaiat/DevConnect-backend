import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { FullTextSearchService, sortByRank } from './full-text-search.service';

const prisma = { $queryRaw: jest.fn() };

/** Joins the SQL of a tagged-template call so tests can look at it */
function sqlOf(index: number): Prisma.Sql {
  const calls = prisma.$queryRaw.mock.calls as [
    TemplateStringsArray,
    ...unknown[],
  ][];
  const [strings, ...values] = calls[index];
  return Prisma.sql(strings, ...values);
}

describe('FullTextSearchService', () => {
  let service: FullTextSearchService;

  beforeEach(async () => {
    prisma.$queryRaw.mockReset();
    const module = await Test.createTestingModule({
      providers: [
        FullTextSearchService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    service = module.get(FullTextSearchService);
  });

  /** First call returns the id rows, second the count */
  function respond(ids: number[], total: number) {
    prisma.$queryRaw
      .mockResolvedValueOnce(ids.map((id) => ({ id })))
      .mockResolvedValueOnce([{ total: BigInt(total) }]);
  }

  it.each([
    ['rankArticles' as const],
    ['rankSnippets' as const],
    ['rankProjects' as const],
    ['rankUsers' as const],
  ])(
    '%s returns null without touching the database for short queries',
    async (method) => {
      await expect(
        service[method]('js', { page: 1, limit: 10 }),
      ).resolves.toBeNull();
      expect(prisma.$queryRaw).not.toHaveBeenCalled();
    },
  );

  it('ranks articles with the boolean query, visibility rule and paging', async () => {
    respond([7, 3], 12);
    const result = await service.rankArticles('nest guard', {
      page: 2,
      limit: 2,
      userId: 5,
    });

    expect(result).toEqual({ ids: [7, 3], total: 12 });
    const select = sqlOf(0);
    expect(select.sql).toContain(
      'MATCH (a.title, a.description, a.content) AGAINST (? IN BOOLEAN MODE)',
    );
    expect(select.sql).toContain('ArticlePermission');
    expect(select.sql).toContain("admin.role = 'ADMIN'");
    expect(select.values).toContain('+nest* +guard*');
    expect(select.values).toContain(5);
    // LIMIT 2 OFFSET 2
    expect(select.values.slice(-2)).toEqual([2, 2]);
    expect(sqlOf(1).sql).toContain('COUNT(*)');
  });

  it('also finds snippets by a tag that starts with the query', async () => {
    respond([4], 1);
    await service.rankSnippets('react_hooks', { page: 1, limit: 5, userId: 1 });
    const select = sqlOf(0);
    expect(select.sql).toContain('_SnippetTags');
    expect(select.values).toContain('react\\_hooks%');
  });

  it('ranks projects with the project permission table', async () => {
    respond([], 0);
    await expect(
      service.rankProjects('kanban', { page: 1, limit: 5, userId: 1 }),
    ).resolves.toEqual({ ids: [], total: 0 });
    expect(sqlOf(0).sql).toContain('ProjectPermission');
  });

  it('matches email starts only when asked, and can leave a user out', async () => {
    respond([1], 1);
    await service.rankUsers('alice', { page: 1, limit: 5 });
    expect(sqlOf(0).sql).not.toContain('email');

    respond([2], 1);
    await service.rankUsers('alice', {
      page: 1,
      limit: 5,
      matchEmail: true,
      excludeUserId: 9,
    });
    const select = sqlOf(2);
    expect(select.sql).toContain('u.email LIKE ?');
    expect(select.sql).toContain('u.id <> ?');
    expect(select.values).toContain('alice%');
    expect(select.values).toContain(9);
  });
});

describe('sortByRank', () => {
  it('puts rows in the ranked order', () => {
    const rows = [{ id: 1 }, { id: 2 }, { id: 3 }];
    expect(sortByRank(rows, [3, 1, 2]).map((r) => r.id)).toEqual([3, 1, 2]);
  });
});
