import { Test, TestingModule } from '@nestjs/testing';
import { ArticleService } from './article.service';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import {
  BadRequestException,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';

describe('ArticleService', () => {
  let service: ArticleService;
  let prisma: {
    article: Record<string, jest.Mock>;
    user: Record<string, jest.Mock>;
  };

  let cacheManager: Record<string, jest.Mock>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ArticleService,
        {
          provide: PrismaService,
          useValue: {
            article: {
              findMany: jest.fn(),
              findUnique: jest.fn(),
              findFirst: jest.fn(),
              create: jest.fn(),
              update: jest.fn(),
              delete: jest.fn(),
              count: jest.fn(),
            },
            user: {
              findUnique: jest.fn(),
            },
          },
        },
        {
          provide: CACHE_MANAGER,
          useValue: {
            get: jest.fn(),
            set: jest.fn(),
            del: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<ArticleService>(ArticleService);
    prisma = module.get(PrismaService);
    cacheManager = module.get(CACHE_MANAGER);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getAllArticles', () => {
    it('should return cached articles when available', async () => {
      const cached = {
        data: [],
        meta: { page: 1, limit: 10, total: 0, totalPages: 0 },
      };
      prisma.article.findMany.mockResolvedValue([]);
      prisma.article.count.mockResolvedValue(0);

      cacheManager.get.mockResolvedValue(cached);

      const result = await service.getAllArticles(1, 10);
      expect(result).toEqual(cached);
    });
  });

  describe('getAllArticles (list shape)', () => {
    it('returns an excerpt and reading time instead of the content', async () => {
      cacheManager.get.mockResolvedValue(undefined);
      prisma.user.findUnique.mockResolvedValue({ role: 'USER' });
      const now = new Date();
      prisma.article.findMany.mockResolvedValue([
        {
          id: 1,
          title: 'Long read',
          description: null,
          content: '# Heading\n\n' + 'word '.repeat(1000),
          createdAt: now,
          updatedAt: now,
          author: { id: 1, name: 'Ali' },
        },
      ]);
      prisma.article.count.mockResolvedValue(1);

      const result = await service.getAllArticles(1, 10, undefined, 1);
      const item = result.data[0];

      expect(item).not.toHaveProperty('content');
      expect(item.excerpt.length).toBeLessThanOrEqual(201);
      expect(item.excerpt.startsWith('Heading word')).toBe(true);
      expect(item.readingMinutes).toBe(5);
    });
  });

  describe('getAllArticles (cursor pagination)', () => {
    const row = (id: number, createdAt: Date) => ({
      id,
      title: `Article ${id}`,
      description: 'd',
      content: 'text',
      createdAt,
      updatedAt: createdAt,
      author: { id: 1, name: 'Ali' },
    });

    beforeEach(() => {
      cacheManager.get.mockResolvedValue(undefined);
      prisma.user.findUnique.mockResolvedValue({ role: 'USER' });
    });

    it('counts and returns a next cursor on the first page', async () => {
      const t = new Date('2026-12-18T10:00:00.000Z');
      prisma.article.findMany.mockResolvedValue([
        row(3, t),
        row(2, t),
        row(1, t),
      ]);
      prisma.article.count.mockResolvedValue(3);

      const result = await service.getAllArticles(1, 2, undefined, 1);

      expect(result.data.map((a) => a.id)).toEqual([3, 2]);
      expect(result.meta.total).toBe(3);
      expect(result.meta.totalPages).toBe(2);
      expect(result.meta.nextCursor).toEqual(expect.any(String));
      const [args] = prisma.article.findMany.mock.calls[0] as [
        { take: number; skip?: number },
      ];
      expect(args.take).toBe(3);
      expect(args.skip).toBe(0);
    });

    it('seeks past the cursor without OFFSET or a count', async () => {
      const t = new Date('2026-12-18T10:00:00.000Z');
      prisma.article.findMany.mockResolvedValueOnce([
        row(3, t),
        row(2, t),
        row(1, t),
      ]);
      prisma.article.count.mockResolvedValue(3);
      const first = await service.getAllArticles(1, 2, undefined, 1);
      prisma.article.count.mockClear();

      prisma.article.findMany.mockResolvedValueOnce([row(1, t)]);
      const second = await service.getAllArticles(
        1,
        2,
        undefined,
        1,
        first.meta.nextCursor!,
      );

      expect(prisma.article.count).not.toHaveBeenCalled();
      expect(second.data.map((a) => a.id)).toEqual([1]);
      expect(second.meta).toEqual({ limit: 2, nextCursor: null });
      const [args] = prisma.article.findMany.mock.calls[1] as [
        { skip?: number; where: { AND: unknown[] } },
      ];
      expect(args.skip).toBeUndefined();
      expect(args.where.AND[1]).toEqual({
        OR: [{ createdAt: { lt: t } }, { createdAt: t, id: { lt: 2 } }],
      });
    });

    it('rejects a malformed cursor', async () => {
      await expect(
        service.getAllArticles(1, 2, undefined, 1, 'bogus'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('getArticleById', () => {
    it('should throw NotFoundException if article not found', async () => {
      prisma.user.findUnique.mockResolvedValue({ role: 'USER' });
      prisma.article.findFirst.mockResolvedValue(null);
      await expect(service.getArticleById(1, 1)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('createArticle', () => {
    it('should create article and invalidate cache', async () => {
      const mockArticle = {
        id: 1,
        title: 'Test',
        description: '',
        content: '',
        author: { id: 1, name: 'User' },
        authorId: 1,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      prisma.article.create.mockResolvedValue(mockArticle);

      cacheManager.set.mockResolvedValue(undefined);
      cacheManager.get.mockResolvedValue(1);

      const result = await service.createArticle(
        { title: 'Test', description: '', content: '' },
        { userId: 1, email: 'test@test.com', name: 'Test' },
      );
      expect(result.id).toBe(1);
      expect(cacheManager.set).toHaveBeenCalled();
    });
  });

  describe('updateArticle', () => {
    it('should throw ForbiddenException if not author and no EDIT grant', async () => {
      prisma.user.findUnique.mockResolvedValue({ role: 'USER' });
      prisma.article.findUnique.mockResolvedValue({
        authorId: 2,
        id: 1,
        title: '',
        description: '',
        content: '',
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      prisma.article.findFirst.mockResolvedValue(null);
      await expect(service.updateArticle(1, {}, 1)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('deleteArticle', () => {
    it('should throw ForbiddenException if not author and no EDIT grant', async () => {
      prisma.user.findUnique.mockResolvedValue({ role: 'USER' });
      prisma.article.findUnique.mockResolvedValue({
        authorId: 2,
        id: 1,
        title: '',
        description: '',
        content: '',
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      prisma.article.findFirst.mockResolvedValue(null);
      await expect(service.deleteArticle(1, 1)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });
});
