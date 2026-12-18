import { Test } from '@nestjs/testing';
import { PrismaService } from 'src/common/prisma/prisma.service';
import {
  findManyArgs,
  mockFullTextSearch,
} from 'src/common/full-text/testing/full-text-search.mock';
import { SearchService } from './search.service';

describe('SearchService', () => {
  const prisma = {
    article: { findMany: jest.fn(), count: jest.fn() },
    snippet: { findMany: jest.fn(), count: jest.fn() },
    project: { findMany: jest.fn(), count: jest.fn() },
    user: { findMany: jest.fn(), count: jest.fn(), findUnique: jest.fn() },
  };
  let fullText = mockFullTextSearch();
  let service: SearchService;

  beforeEach(async () => {
    jest.clearAllMocks();
    fullText = mockFullTextSearch();
    for (const model of ['article', 'snippet', 'project', 'user'] as const) {
      prisma[model].findMany.mockResolvedValue([]);
      prisma[model].count.mockResolvedValue(0);
    }
    prisma.user.findUnique.mockResolvedValue({ role: 'USER' });
    const module = await Test.createTestingModule({
      providers: [
        SearchService,
        fullText.provider,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    service = module.get(SearchService);
  });

  it('returns ranked hits of every kind', async () => {
    fullText.mock.rankArticles.mockResolvedValue({ ids: [2, 1], total: 7 });
    fullText.mock.rankSnippets.mockResolvedValue({ ids: [5], total: 1 });
    fullText.mock.rankProjects.mockResolvedValue({ ids: [], total: 0 });
    fullText.mock.rankUsers.mockResolvedValue({ ids: [8], total: 1 });
    prisma.article.findMany.mockResolvedValue([
      { id: 1, title: 'B', description: null, author: null },
      { id: 2, title: 'A', description: 'd', author: { name: 'Ali' } },
    ]);
    prisma.snippet.findMany.mockResolvedValue([
      { id: 5, name: 'debounce', description: null, tags: [{ name: 'js' }] },
    ]);
    prisma.user.findMany.mockResolvedValue([{ id: 8, name: 'Sara' }]);

    const result = await service.search('react hooks', 3, 2);

    expect(fullText.mock.rankArticles).toHaveBeenCalledWith('react hooks', {
      page: 1,
      limit: 2,
      userId: 3,
    });
    expect(fullText.mock.rankUsers).toHaveBeenCalledWith('react hooks', {
      page: 1,
      limit: 2,
      excludeUserId: 3,
    });
    expect(result).toEqual({
      articles: {
        items: [
          { id: 2, title: 'A', description: 'd', authorName: 'Ali' },
          { id: 1, title: 'B', description: null, authorName: null },
        ],
        total: 7,
      },
      snippets: {
        items: [{ id: 5, name: 'debounce', description: null, tags: ['js'] }],
        total: 1,
      },
      projects: { items: [], total: 0 },
      people: { items: [{ id: 8, name: 'Sara' }], total: 1 },
    });
    expect(prisma.article.count).not.toHaveBeenCalled();
  });

  it('falls back to contains, limited to what the user can see, for short queries', async () => {
    prisma.article.count.mockResolvedValue(1);

    const result = await service.search('js', 3);

    const articleWhere = findManyArgs(prisma.article.findMany).where;
    expect(articleWhere.AND?.[0]).toEqual({
      OR: [{ authorId: 3 }, { permissions: { some: { userId: 3 } } }],
    });
    expect(findManyArgs(prisma.article.findMany).take).toBe(5);
    expect(findManyArgs(prisma.user.findMany).where).toEqual({
      id: { not: 3 },
      name: { contains: 'js' },
    });
    expect(result.articles.total).toBe(1);
  });

  it('lets admins see everything in the fallback', async () => {
    prisma.user.findUnique.mockResolvedValue({ role: 'ADMIN' });
    await service.search('ui', 1);
    expect(findManyArgs(prisma.project.findMany).where.AND?.[0]).toEqual({});
  });
});
