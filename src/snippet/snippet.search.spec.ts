import { Test } from '@nestjs/testing';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { mockFullTextSearch } from 'src/common/full-text/testing/full-text-search.mock';
import { SnippetService } from './snippet.service';

describe('SnippetService search', () => {
  const prisma = {
    snippet: { findMany: jest.fn(), count: jest.fn() },
    user: { findUnique: jest.fn() },
  };
  const cache = { get: jest.fn(), set: jest.fn() };
  let fullText = mockFullTextSearch();
  let service: SnippetService;

  beforeEach(async () => {
    jest.clearAllMocks();
    fullText = mockFullTextSearch();
    const module = await Test.createTestingModule({
      providers: [
        SnippetService,
        fullText.provider,
        { provide: PrismaService, useValue: prisma },
        { provide: CACHE_MANAGER, useValue: cache },
      ],
    }).compile();
    service = module.get(SnippetService);
  });

  const snippet = (id: number) => ({
    id,
    name: `Snippet ${id}`,
    description: null,
    code: '',
    createdAt: new Date(),
    updatedAt: new Date(),
    creator: { id: 1, name: 'Ali' },
    tags: [],
  });

  it('returns full-text matches in ranked order with the ranked total', async () => {
    fullText.mock.rankSnippets.mockResolvedValue({ ids: [9, 2, 5], total: 3 });
    prisma.snippet.findMany.mockResolvedValue([
      snippet(2),
      snippet(5),
      snippet(9),
    ]);

    const result = await service.getAllSnippets(1, 10, 'debounce', 1);

    expect(prisma.snippet.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: { in: [9, 2, 5] } }, skip: 0 }),
    );
    expect(prisma.snippet.count).not.toHaveBeenCalled();
    expect(result.data.map((s) => s.id)).toEqual([9, 2, 5]);
    expect(result.meta.total).toBe(3);
  });
});
