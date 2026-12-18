import { Test } from '@nestjs/testing';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { PrismaService } from 'src/common/prisma/prisma.service';
import {
  findManyArgs,
  mockFullTextSearch,
} from 'src/common/full-text/testing/full-text-search.mock';
import { ArticleService } from './article.service';

describe('ArticleService search', () => {
  const prisma = {
    article: { findMany: jest.fn(), count: jest.fn() },
    user: { findUnique: jest.fn() },
  };
  const cache = { get: jest.fn(), set: jest.fn() };
  let fullText = mockFullTextSearch();
  let service: ArticleService;

  beforeEach(async () => {
    jest.clearAllMocks();
    fullText = mockFullTextSearch();
    const module = await Test.createTestingModule({
      providers: [
        ArticleService,
        fullText.provider,
        { provide: PrismaService, useValue: prisma },
        { provide: CACHE_MANAGER, useValue: cache },
      ],
    }).compile();
    service = module.get(ArticleService);
  });

  const article = (id: number) => ({
    id,
    title: `Article ${id}`,
    description: null,
    content: '',
    createdAt: new Date(),
    updatedAt: new Date(),
    author: { id: 1, name: 'Ali' },
  });

  it('returns full-text matches in ranked order with the ranked total', async () => {
    fullText.mock.rankArticles.mockResolvedValue({ ids: [3, 1], total: 12 });
    prisma.article.findMany.mockResolvedValue([article(1), article(3)]);

    const result = await service.getAllArticles(2, 2, 'nest guard', 5);

    expect(fullText.mock.rankArticles).toHaveBeenCalledWith('nest guard', {
      page: 2,
      limit: 2,
      userId: 5,
    });
    expect(prisma.article.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: { in: [3, 1] } }, skip: 0 }),
    );
    expect(prisma.article.count).not.toHaveBeenCalled();
    expect(result.data.map((a) => a.id)).toEqual([3, 1]);
    expect(result.meta).toEqual({
      page: 2,
      limit: 2,
      total: 12,
      totalPages: 6,
    });
  });

  it('keeps the contains search for queries with no indexable word', async () => {
    prisma.user.findUnique.mockResolvedValue({ role: 'USER' });
    prisma.article.findMany.mockResolvedValue([]);
    prisma.article.count.mockResolvedValue(0);

    await service.getAllArticles(1, 10, 'js', 5);

    const { where, skip } = findManyArgs(prisma.article.findMany);
    expect(skip).toBe(0);
    expect(JSON.stringify(where)).toContain('"contains":"js"');
    expect(prisma.article.count).toHaveBeenCalled();
  });
});
