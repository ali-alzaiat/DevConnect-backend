import { Test, TestingModule } from '@nestjs/testing';
import { ArticleService } from './article.service';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { NotFoundException, ForbiddenException } from '@nestjs/common';
import { Visibility } from '@prisma/client';
import { ListScope } from 'src/common/visibility/visibility';

/** The `where` of the first call to a mocked Prisma finder */
const whereOf = (mock: jest.Mock): { OR?: unknown[] } =>
  (mock.mock.calls[0] as [{ where: { OR?: unknown[] } }])[0].where;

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

  describe('visibility', () => {
    const stored = {
      id: 1,
      title: 'T',
      description: '',
      content: '',
      authorId: 2,
      visibility: Visibility.PRIVATE,
      author: { id: 2, name: 'Author' },
      permissions: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    beforeEach(() => {
      prisma.user.findUnique.mockResolvedValue({ role: 'USER' });
      cacheManager.get.mockResolvedValue(undefined);
      prisma.article.findMany.mockResolvedValue([]);
      prisma.article.count.mockResolvedValue(0);
    });

    it('lists own, shared and public articles by default', async () => {
      await service.getAllArticles(1, 10, undefined, 1);
      const where = whereOf(prisma.article.findMany);
      expect(where.OR).toContainEqual({ visibility: Visibility.PUBLIC });
      expect(where.OR).toContainEqual({ authorId: 1 });
    });

    it('lists only own and shared articles for the "mine" scope', async () => {
      await service.getAllArticles(1, 10, undefined, 1, ListScope.MINE);
      const where = whereOf(prisma.article.findMany);
      expect(where.OR).not.toContainEqual({ visibility: Visibility.PUBLIC });
    });

    it('keeps the scope in the cache key', async () => {
      await service.getAllArticles(1, 10, undefined, 1, ListScope.MINE);
      const keys = cacheManager.get.mock.calls.map(([key]) => key as string);
      expect(keys.at(-1)).toMatch(/^list:article:s\d+:mine:/);
    });

    it('a private edit refreshes only the people who can see the article', async () => {
      prisma.article.findUnique.mockResolvedValue({
        ...stored,
        permissions: [{ userId: 5 }],
      });
      prisma.article.findFirst.mockResolvedValue({ id: 1 });
      prisma.article.update.mockResolvedValue(stored);
      cacheManager.set.mockClear();
      await service.updateArticle(1, { title: 'New' }, 2);
      const stamped = cacheManager.set.mock.calls.map(([key]) => key as string);
      expect(stamped.sort()).toEqual([
        'list:article:stamp:every',
        'list:article:stamp:user:2',
        'list:article:stamp:user:5',
      ]);
    });

    it("unpublishing an article also refreshes everyone's public lists", async () => {
      prisma.article.findUnique.mockResolvedValue({
        ...stored,
        visibility: Visibility.PUBLIC,
      });
      prisma.article.findFirst.mockResolvedValue({ id: 1 });
      prisma.article.update.mockResolvedValue(stored);
      cacheManager.set.mockClear();
      await service.updateArticle(1, { visibility: Visibility.PRIVATE }, 2);
      const stamped = cacheManager.set.mock.calls.map(([key]) => key as string);
      expect(stamped).toContain('list:article:stamp:public');
    });

    it('opens public and unlisted articles by link', async () => {
      prisma.article.findFirst.mockResolvedValue({
        ...stored,
        visibility: Visibility.UNLISTED,
      });
      const result = await service.getArticleById(1, 1);
      const where = whereOf(prisma.article.findFirst);
      expect(where.OR).toContainEqual({
        visibility: { in: [Visibility.PUBLIC, Visibility.UNLISTED] },
      });
      expect(result.permission).toBe('VIEW');
      expect(result.visibility).toBe(Visibility.UNLISTED);
    });

    it('creates with the chosen visibility', async () => {
      prisma.article.create.mockResolvedValue({
        ...stored,
        authorId: 1,
        visibility: Visibility.PUBLIC,
      });
      const result = await service.createArticle(
        { title: 'T', content: 'c', visibility: Visibility.PUBLIC },
        { userId: 1, email: 'a@b.c', name: 'A' },
      );
      const [args] = prisma.article.create.mock.calls[0] as [
        { data: { visibility?: Visibility } },
      ];
      expect(args.data.visibility).toBe(Visibility.PUBLIC);
      expect(result.visibility).toBe(Visibility.PUBLIC);
    });

    it('stops an editor who is not the author from changing visibility', async () => {
      prisma.article.findUnique.mockResolvedValue(stored);
      prisma.article.findFirst.mockResolvedValue({ id: 1 }); // has EDIT
      await expect(
        service.updateArticle(1, { visibility: Visibility.PUBLIC }, 1),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.article.update).not.toHaveBeenCalled();
    });

    it('lets an editor save content when visibility is unchanged', async () => {
      prisma.article.findUnique.mockResolvedValue(stored);
      prisma.article.findFirst.mockResolvedValue({ id: 1 });
      prisma.article.update.mockResolvedValue(stored);
      await service.updateArticle(
        1,
        { title: 'New', visibility: Visibility.PRIVATE },
        1,
      );
      expect(prisma.article.update).toHaveBeenCalled();
    });

    it('lets the author change visibility', async () => {
      prisma.article.findUnique.mockResolvedValue(stored);
      prisma.article.findFirst.mockResolvedValue({ id: 1 });
      prisma.article.update.mockResolvedValue({
        ...stored,
        visibility: Visibility.PUBLIC,
      });
      const result = await service.updateArticle(
        1,
        { visibility: Visibility.PUBLIC },
        2,
      );
      expect(result.visibility).toBe(Visibility.PUBLIC);
    });
  });
});
