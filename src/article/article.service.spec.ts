import { Test, TestingModule } from '@nestjs/testing';
import { ArticleService } from './article.service';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { NotFoundException, ForbiddenException } from '@nestjs/common';
import { ArticleStatus, Visibility } from '@prisma/client';
import { ListScope } from 'src/common/visibility/visibility';

/** The `where` of the first call to a mocked Prisma finder */
const whereOf = (mock: jest.Mock): { OR?: unknown[] } =>
  (mock.mock.calls[0] as [{ where: { OR?: unknown[] } }])[0].where;

describe('ArticleService', () => {
  let service: ArticleService;
  let prisma: {
    article: Record<string, jest.Mock>;
    user: Record<string, jest.Mock>;
    $transaction: jest.Mock;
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
              updateMany: jest.fn(),
            },
            $transaction: jest.fn((ops: Promise<unknown>[]) =>
              Promise.all(ops),
            ),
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
        status: ArticleStatus.PUBLISHED,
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
        status: ArticleStatus.PUBLISHED,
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
      status: ArticleStatus.PUBLISHED,
      publishAt: null,
      publishedAt: new Date(),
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
      expect((cacheManager.get.mock.calls[1] as [string])[0]).toContain(
        '_mine_',
      );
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

  describe('drafts and scheduled publishing', () => {
    const draft = {
      id: 7,
      title: 'Draft',
      description: '',
      content: 'c',
      authorId: 2,
      visibility: Visibility.PUBLIC,
      status: ArticleStatus.DRAFT,
      publishAt: null,
      publishedAt: null,
      author: { id: 2, name: 'Author' },
      permissions: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const inAnHour = () => new Date(Date.now() + 60 * 60 * 1000);

    beforeEach(() => {
      prisma.user.findUnique.mockResolvedValue({ role: 'USER' });
      cacheManager.get.mockResolvedValue(undefined);
      prisma.article.findMany.mockResolvedValue([]);
      prisma.article.count.mockResolvedValue(0);
    });

    it('lists only published articles by default, newest first', async () => {
      await service.getAllArticles(1, 10, undefined, 1);
      const [args] = prisma.article.findMany.mock.calls[0] as [
        { where: { status: ArticleStatus }; orderBy: unknown },
      ];
      expect(args.where.status).toBe(ArticleStatus.PUBLISHED);
      expect(args.orderBy).toEqual([{ publishedAt: 'desc' }, { id: 'desc' }]);
    });

    it("lists only the caller's own drafts, even for admins", async () => {
      prisma.user.findUnique.mockResolvedValue({ role: 'ADMIN' });
      await service.getAllArticles(
        1,
        10,
        undefined,
        1,
        ListScope.ALL,
        ArticleStatus.DRAFT,
      );
      const where = whereOf(prisma.article.findMany) as Record<string, unknown>;
      expect(where).toMatchObject({ authorId: 1, status: ArticleStatus.DRAFT });
      expect(where.OR).toBeUndefined();
    });

    it('keeps the status in the cache key', async () => {
      await service.getAllArticles(
        1,
        10,
        undefined,
        1,
        ListScope.MINE,
        ArticleStatus.SCHEDULED,
      );
      expect((cacheManager.get.mock.calls[1] as [string])[0]).toContain(
        '_SCHEDULED_',
      );
    });

    it('opens drafts for their author only', async () => {
      prisma.article.findFirst.mockResolvedValue(null);
      await expect(service.getArticleById(7, 1)).rejects.toThrow(
        NotFoundException,
      );
      const where = whereOf(prisma.article.findFirst) as {
        AND: { OR: unknown[] }[];
      };
      expect(where.AND[0].OR).toEqual([
        { status: ArticleStatus.PUBLISHED },
        { authorId: 1 },
      ]);
    });

    it('creates a published article when no status is given', async () => {
      prisma.article.create.mockResolvedValue({ ...draft, authorId: 1 });
      await service.createArticle(
        { title: 'T', content: 'c' },
        { userId: 1, email: 'a@b.c', name: 'A' },
      );
      const [args] = prisma.article.create.mock.calls[0] as [
        { data: { status: ArticleStatus; publishedAt: Date | null } },
      ];
      expect(args.data.status).toBe(ArticleStatus.PUBLISHED);
      expect(args.data.publishedAt).toBeInstanceOf(Date);
    });

    it('creates a draft without a publish date', async () => {
      prisma.article.create.mockResolvedValue({ ...draft, authorId: 1 });
      await service.createArticle(
        { title: 'T', content: 'c', status: ArticleStatus.DRAFT },
        { userId: 1, email: 'a@b.c', name: 'A' },
      );
      const [args] = prisma.article.create.mock.calls[0] as [
        { data: { status: ArticleStatus; publishedAt: Date | null } },
      ];
      expect(args.data).toMatchObject({
        status: ArticleStatus.DRAFT,
        publishAt: null,
        publishedAt: null,
      });
    });

    it("hides someone else's draft from an editor on update", async () => {
      prisma.article.findUnique.mockResolvedValue(draft);
      await expect(service.updateArticle(7, { title: 'x' }, 1)).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.article.update).not.toHaveBeenCalled();
    });

    it('lets the author schedule a draft', async () => {
      const when = inAnHour();
      prisma.article.findUnique.mockResolvedValue(draft);
      prisma.article.findFirst.mockResolvedValue({ id: 7 });
      prisma.article.update.mockResolvedValue({
        ...draft,
        status: ArticleStatus.SCHEDULED,
        publishAt: when,
      });
      const result = await service.updateArticle(
        7,
        { status: ArticleStatus.SCHEDULED, publishAt: when },
        2,
      );
      const [args] = prisma.article.update.mock.calls[0] as [
        { data: Record<string, unknown> },
      ];
      expect(args.data).toMatchObject({
        status: ArticleStatus.SCHEDULED,
        publishAt: when,
        publishedAt: null,
      });
      expect(result.status).toBe(ArticleStatus.SCHEDULED);
    });

    it("stops an editor from publishing someone else's article", async () => {
      prisma.article.findUnique.mockResolvedValue({
        ...draft,
        status: ArticleStatus.PUBLISHED,
        publishedAt: new Date(),
      });
      prisma.article.findFirst.mockResolvedValue({ id: 7 }); // has EDIT
      await expect(
        service.updateArticle(7, { status: ArticleStatus.DRAFT }, 1),
      ).rejects.toThrow(ForbiddenException);
    });

    it('lets an editor save a published article without touching status', async () => {
      prisma.article.findUnique.mockResolvedValue({
        ...draft,
        status: ArticleStatus.PUBLISHED,
        publishedAt: new Date(),
      });
      prisma.article.findFirst.mockResolvedValue({ id: 7 });
      prisma.article.update.mockResolvedValue(draft);
      await service.updateArticle(
        7,
        { title: 'x', status: ArticleStatus.PUBLISHED },
        1,
      );
      const [args] = prisma.article.update.mock.calls[0] as [
        { data: Record<string, unknown> },
      ];
      expect(args.data).toEqual({ title: 'x' });
    });

    it('publishes due articles at their scheduled time', async () => {
      const due = new Date('2026-12-19T09:00:00Z');
      prisma.article.findMany.mockResolvedValue([{ id: 3, publishAt: due }]);
      prisma.article.updateMany.mockResolvedValue({ count: 1 });
      cacheManager.get.mockResolvedValue(4);

      const count = await service.publishDueArticles(
        new Date('2026-12-19T09:00:30Z'),
      );

      expect(count).toBe(1);
      expect(prisma.article.updateMany).toHaveBeenCalledWith({
        where: { id: 3, status: ArticleStatus.SCHEDULED },
        data: {
          status: ArticleStatus.PUBLISHED,
          publishedAt: due,
          publishAt: null,
        },
      });
      expect(cacheManager.set).toHaveBeenCalledWith('article_version', 5, 0);
    });

    it('does nothing when no article is due', async () => {
      prisma.article.findMany.mockResolvedValue([]);
      expect(await service.publishDueArticles()).toBe(0);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('does not clear the cache when another server already published', async () => {
      prisma.article.findMany.mockResolvedValue([
        { id: 3, publishAt: new Date() },
      ]);
      prisma.article.updateMany.mockResolvedValue({ count: 0 });
      expect(await service.publishDueArticles()).toBe(0);
      expect(cacheManager.set).not.toHaveBeenCalled();
    });
  });
});
