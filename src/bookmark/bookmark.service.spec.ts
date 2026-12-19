import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { Visibility } from '@prisma/client';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { BookmarkService } from './bookmark.service';
import { BookmarkType } from './bookmark-type';

const firstArg = <T>(mock: jest.Mock): T => (mock.mock.calls[0] as [T])[0];

describe('BookmarkService', () => {
  let service: BookmarkService;
  const mockPrisma = {
    bookmark: {
      findMany: jest.fn(),
      count: jest.fn(),
      upsert: jest.fn(),
      deleteMany: jest.fn(),
    },
    article: { findFirst: jest.fn() },
    snippet: { findFirst: jest.fn() },
    user: { findUnique: jest.fn() },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BookmarkService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();
    service = module.get(BookmarkService);
    mockPrisma.user.findUnique.mockResolvedValue({ role: 'USER' });
  });

  afterEach(() => jest.clearAllMocks());

  describe('listBookmarks', () => {
    const created = new Date('2026-12-19T10:00:00Z');
    const articleRow = {
      id: 7,
      userId: 1,
      articleId: 3,
      snippetId: null,
      createdAt: created,
      article: {
        id: 3,
        title: 'Hooks in depth',
        description: null,
        visibility: Visibility.PUBLIC,
        createdAt: created,
        author: { id: 2, name: 'Sara' },
      },
      snippet: null,
    };
    const snippetRow = {
      id: 6,
      userId: 1,
      articleId: null,
      snippetId: 4,
      createdAt: created,
      article: null,
      snippet: {
        id: 4,
        name: 'debounce',
        description: 'Tiny helper',
        visibility: Visibility.UNLISTED,
        createdAt: created,
        creator: null,
        tags: [{ name: 'ts' }],
      },
    };

    it('maps saved articles and snippets with page info', async () => {
      mockPrisma.bookmark.findMany.mockResolvedValue([articleRow, snippetRow]);
      mockPrisma.bookmark.count.mockResolvedValue(2);

      const res = await service.listBookmarks(1, 1, 20);

      expect(res.meta).toEqual({ page: 1, limit: 20, total: 2, totalPages: 1 });
      expect(res.data[0]).toMatchObject({
        id: 7,
        type: BookmarkType.ARTICLE,
        article: { id: 3, title: 'Hooks in depth', author: { name: 'Sara' } },
      });
      expect(res.data[1]).toMatchObject({
        type: BookmarkType.SNIPPET,
        snippet: { id: 4, tags: ['ts'], author: { id: 0, name: 'Unknown' } },
      });
    });

    it('orders newest first and only returns items the user can open', async () => {
      mockPrisma.bookmark.findMany.mockResolvedValue([]);
      mockPrisma.bookmark.count.mockResolvedValue(0);

      await service.listBookmarks(1, 2, 10);

      const args = firstArg<{
        where: { userId: number; OR: unknown[] };
        orderBy: unknown;
        skip: number;
      }>(mockPrisma.bookmark.findMany);
      expect(args.where.userId).toBe(1);
      expect(args.where.OR).toHaveLength(2);
      expect(JSON.stringify(args.where)).toContain('UNLISTED');
      expect(args.orderBy).toEqual([{ createdAt: 'desc' }, { id: 'desc' }]);
      expect(args.skip).toBe(10);
    });

    it('filters by type', async () => {
      mockPrisma.bookmark.findMany.mockResolvedValue([]);
      mockPrisma.bookmark.count.mockResolvedValue(0);

      await service.listBookmarks(1, 1, 20, BookmarkType.SNIPPET);

      const { where } = firstArg<{ where: { OR: object[] } }>(
        mockPrisma.bookmark.findMany,
      );
      expect(where.OR).toHaveLength(1);
      expect(where.OR[0]).toHaveProperty('snippet');
    });
  });

  it('getBookmarkIds splits article and snippet ids', async () => {
    mockPrisma.bookmark.findMany.mockResolvedValue([
      { articleId: 3, snippetId: null },
      { articleId: null, snippetId: 4 },
      { articleId: 9, snippetId: null },
    ]);
    await expect(service.getBookmarkIds(1)).resolves.toEqual({
      articleIds: [3, 9],
      snippetIds: [4],
    });
  });

  describe('bookmarkArticle', () => {
    it('saves an article the user can open, idempotently', async () => {
      mockPrisma.article.findFirst.mockResolvedValue({ id: 3 });
      await service.bookmarkArticle(3, 1);
      expect(mockPrisma.bookmark.upsert).toHaveBeenCalledWith({
        where: { userId_articleId: { userId: 1, articleId: 3 } },
        create: { userId: 1, articleId: 3 },
        update: {},
      });
    });

    it('returns 404 for an article the user cannot open', async () => {
      mockPrisma.article.findFirst.mockResolvedValue(null);
      await expect(service.bookmarkArticle(3, 1)).rejects.toThrow(
        NotFoundException,
      );
      expect(mockPrisma.bookmark.upsert).not.toHaveBeenCalled();
    });
  });

  describe('bookmarkSnippet', () => {
    it('saves a snippet the user can open', async () => {
      mockPrisma.snippet.findFirst.mockResolvedValue({ id: 4 });
      await service.bookmarkSnippet(4, 1);
      expect(mockPrisma.bookmark.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId_snippetId: { userId: 1, snippetId: 4 } },
        }),
      );
    });

    it('returns 404 for a snippet the user cannot open', async () => {
      mockPrisma.snippet.findFirst.mockResolvedValue(null);
      await expect(service.bookmarkSnippet(4, 1)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  it('removes only the caller’s own bookmark', async () => {
    await service.removeArticleBookmark(3, 1);
    await service.removeSnippetBookmark(4, 1);
    expect(mockPrisma.bookmark.deleteMany).toHaveBeenNthCalledWith(1, {
      where: { userId: 1, articleId: 3 },
    });
    expect(mockPrisma.bookmark.deleteMany).toHaveBeenNthCalledWith(2, {
      where: { userId: 1, snippetId: 4 },
    });
  });
});
