import { Test, TestingModule } from '@nestjs/testing';
import { ArticleService } from './article.service';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import {
  BadRequestException,
  NotFoundException,
  ForbiddenException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { StorageService } from 'src/common/storage/storage.service';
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
  let storage: Record<string, jest.Mock>;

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
        {
          provide: StorageService,
          useValue: {
            saveImage: jest.fn(),
            remove: jest.fn(),
            urlFor: jest.fn((key: string) => `/v1/files/${key}`),
          },
        },
      ],
    }).compile();

    service = module.get<ArticleService>(ArticleService);
    prisma = module.get(PrismaService);
    cacheManager = module.get(CACHE_MANAGER);
    storage = module.get(StorageService);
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
        tags: [],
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
      tags: [{ name: 'go' }],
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

  describe('tags', () => {
    it('filters the list by a normalized tag', async () => {
      cacheManager.get.mockResolvedValue(undefined);
      prisma.user.findUnique.mockResolvedValue({ role: 'USER' });
      prisma.article.findMany.mockResolvedValue([]);
      prisma.article.count.mockResolvedValue(0);

      await service.getAllArticles(1, 10, undefined, 1, ListScope.ALL, '#Go');

      const where = (
        prisma.article.findMany.mock.calls[0] as [{ where: { AND: unknown[] } }]
      )[0].where;
      expect(where.AND).toContainEqual({ tags: { some: { name: 'go' } } });
      expect(cacheManager.set).toHaveBeenCalledWith(
        expect.stringContaining('_tag_go'),
        expect.anything(),
      );
    });

    it('creates an article with normalized tags', async () => {
      cacheManager.get.mockResolvedValue(1);
      prisma.article.create.mockResolvedValue({
        id: 3,
        title: 'T',
        content: '',
        description: null,
        visibility: Visibility.PRIVATE,
        author: { id: 1, name: 'User' },
        tags: [{ name: 'react' }],
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await service.createArticle(
        { title: 'T', content: '', tags: ['React', 'react '] },
        { userId: 1, email: 'test@test.com' },
      );

      const data = (
        prisma.article.create.mock.calls[0] as [{ data: { tags: unknown } }]
      )[0].data;
      expect(data.tags).toEqual({
        connectOrCreate: [
          { where: { name: 'react' }, create: { name: 'react' } },
        ],
      });
      expect(result.tags).toEqual(['react']);
    });

    it('replaces tags on update only when a list is sent', async () => {
      prisma.article.findUnique.mockResolvedValue({
        id: 1,
        authorId: 1,
        visibility: Visibility.PRIVATE,
      });
      prisma.user.findUnique.mockResolvedValue({ role: 'USER' });
      prisma.article.findFirst.mockResolvedValue({ id: 1 });
      prisma.article.update.mockResolvedValue({
        id: 1,
        title: 'T',
        content: '',
        description: null,
        visibility: Visibility.PRIVATE,
        author: { id: 1, name: 'User' },
        tags: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      cacheManager.get.mockResolvedValue(1);

      await service.updateArticle(1, { title: 'New' }, 1);
      await service.updateArticle(1, { tags: ['ts'] }, 1);

      const calls = prisma.article.update.mock.calls as [
        { data: Record<string, unknown> },
      ][];
      expect(calls[0][0].data).toEqual({ title: 'New' });
      expect(calls[1][0].data.tags).toEqual({
        set: [],
        connectOrCreate: [{ where: { name: 'ts' }, create: { name: 'ts' } }],
      });
    });
  });

  describe('reading time', () => {
    it('calculates reading time on create', async () => {
      cacheManager.get.mockResolvedValue(1);
      prisma.article.create.mockResolvedValue({
        id: 4,
        title: 'T',
        content: '',
        description: null,
        visibility: Visibility.PRIVATE,
        readingTimeMinutes: 3,
        coverImageKey: null,
        author: { id: 1, name: 'User' },
        tags: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await service.createArticle(
        { title: 'T', content: Array(660).fill('word').join(' ') },
        { userId: 1, email: 'test@test.com' },
      );

      const data = (
        prisma.article.create.mock.calls[0] as [
          { data: { readingTimeMinutes: number } },
        ]
      )[0].data;
      expect(data.readingTimeMinutes).toBe(3);
      expect(result.readingTimeMinutes).toBe(3);
    });

    it('recalculates only when the content changes', async () => {
      prisma.article.findUnique.mockResolvedValue({
        id: 1,
        authorId: 1,
        visibility: Visibility.PRIVATE,
      });
      prisma.user.findUnique.mockResolvedValue({ role: 'USER' });
      prisma.article.findFirst.mockResolvedValue({ id: 1 });
      prisma.article.update.mockResolvedValue({
        id: 1,
        title: 'T',
        content: '',
        description: null,
        visibility: Visibility.PRIVATE,
        author: { id: 1, name: 'User' },
        tags: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      cacheManager.get.mockResolvedValue(1);

      await service.updateArticle(1, { title: 'New' }, 1);
      await service.updateArticle(
        1,
        { content: Array(1100).fill('word').join(' ') },
        1,
      );

      const calls = prisma.article.update.mock.calls as [
        { data: Record<string, unknown> },
      ][];
      expect(calls[0][0].data.readingTimeMinutes).toBeUndefined();
      expect(calls[1][0].data.readingTimeMinutes).toBe(5);
    });
  });

  describe('article tags limit', () => {
    it('keeps at most 4 tags on an article', async () => {
      cacheManager.get.mockResolvedValue(1);
      prisma.article.create.mockResolvedValue({
        id: 5,
        title: 'T',
        content: '',
        author: { id: 1, name: 'User' },
        tags: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      await service.createArticle(
        { title: 'T', content: '', tags: ['a', 'b', 'c', 'd', 'e'] },
        { userId: 1, email: 'test@test.com' },
      );

      const data = (
        prisma.article.create.mock.calls[0] as [
          { data: { tags: { connectOrCreate: unknown[] } } },
        ]
      )[0].data;
      expect(data.tags.connectOrCreate).toHaveLength(4);
    });
  });

  describe('cover image', () => {
    const png = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0,
    ]);
    const updatedArticle = {
      id: 1,
      title: 'T',
      content: '',
      description: null,
      visibility: Visibility.PRIVATE,
      coverImageKey: 'covers/new.png',
      readingTimeMinutes: 1,
      author: { id: 1, name: 'User' },
      tags: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    beforeEach(() => {
      prisma.user.findUnique.mockResolvedValue({ role: 'USER' });
      prisma.article.findFirst.mockResolvedValue({ id: 1 });
      cacheManager.get.mockResolvedValue(1);
    });

    it('stores the image, saves its key and removes the old one', async () => {
      prisma.article.findUnique.mockResolvedValue({
        coverImageKey: 'covers/old.png',
      });
      storage.saveImage.mockResolvedValue('covers/new.png');
      prisma.article.update.mockResolvedValue(updatedArticle);

      const result = await service.setCoverImage(
        1,
        { buffer: png, size: png.length },
        1,
      );

      expect(storage.saveImage).toHaveBeenCalledWith(
        'covers',
        png,
        'image/png',
      );
      expect(storage.remove).toHaveBeenCalledWith('covers/old.png');
      expect(result.coverImageUrl).toBe('/v1/files/covers/new.png');
    });

    it('rejects files that are not images', async () => {
      prisma.article.findUnique.mockResolvedValue({ coverImageKey: null });
      const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>');

      await expect(
        service.setCoverImage(1, { buffer: svg, size: svg.length }, 1),
      ).rejects.toThrow(BadRequestException);
      expect(storage.saveImage).not.toHaveBeenCalled();
    });

    it('rejects images over 5 MB', async () => {
      prisma.article.findUnique.mockResolvedValue({ coverImageKey: null });

      await expect(
        service.setCoverImage(1, { buffer: png, size: 6 * 1024 * 1024 }, 1),
      ).rejects.toThrow(PayloadTooLargeException);
    });

    it('stops people who cannot edit the article', async () => {
      prisma.article.findUnique.mockResolvedValue({ coverImageKey: null });
      prisma.article.findFirst.mockResolvedValue(null);

      await expect(
        service.setCoverImage(1, { buffer: png, size: png.length }, 2),
      ).rejects.toThrow(ForbiddenException);
    });

    it('removes the stored file when saving the key fails', async () => {
      prisma.article.findUnique.mockResolvedValue({ coverImageKey: null });
      storage.saveImage.mockResolvedValue('covers/new.png');
      prisma.article.update.mockRejectedValue(new Error('db down'));

      await expect(
        service.setCoverImage(1, { buffer: png, size: png.length }, 1),
      ).rejects.toThrow('db down');
      expect(storage.remove).toHaveBeenCalledWith('covers/new.png');
    });

    it('removes the cover', async () => {
      prisma.article.findUnique.mockResolvedValue({
        coverImageKey: 'covers/old.png',
      });
      prisma.article.update.mockResolvedValue({
        ...updatedArticle,
        coverImageKey: null,
      });

      const result = await service.removeCoverImage(1, 1);

      expect(storage.remove).toHaveBeenCalledWith('covers/old.png');
      expect(result.coverImageUrl).toBeUndefined();
    });

    it('deletes the cover file with the article', async () => {
      prisma.article.findUnique.mockResolvedValue({
        id: 1,
        coverImageKey: 'covers/old.png',
      });

      await service.deleteArticle(1, 1);

      expect(storage.remove).toHaveBeenCalledWith('covers/old.png');
    });
  });
});
