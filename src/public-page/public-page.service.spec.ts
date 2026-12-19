import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { TaskStatus, Visibility } from '@prisma/client';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { PublicPageService } from './public-page.service';

const finder = () => ({
  findFirst: jest.fn(),
  findMany: jest.fn().mockResolvedValue([]),
});

/** The `where` of the first call to a mocked Prisma finder */
const whereOf = (mock: jest.Mock): Record<string, unknown> =>
  (mock.mock.calls[0] as [{ where: Record<string, unknown> }])[0].where;

describe('PublicPageService', () => {
  let service: PublicPageService;
  let prisma: {
    article: ReturnType<typeof finder>;
    snippet: ReturnType<typeof finder>;
    project: ReturnType<typeof finder>;
    task: { groupBy: jest.Mock };
    user: { findUnique: jest.Mock };
  };

  const jan = new Date('2026-01-01T00:00:00Z');
  const feb = new Date('2026-02-01T00:00:00Z');

  beforeEach(async () => {
    prisma = {
      article: finder(),
      snippet: finder(),
      project: finder(),
      task: { groupBy: jest.fn().mockResolvedValue([]) },
      user: { findUnique: jest.fn() },
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PublicPageService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    service = module.get(PublicPageService);
  });

  describe('getArticle', () => {
    it('only looks up public articles', async () => {
      const article = { id: 1, title: 'Hello', author: { id: 2, name: 'Ali' } };
      prisma.article.findFirst.mockResolvedValue(article);

      await expect(service.getArticle(1)).resolves.toBe(article);
      expect(whereOf(prisma.article.findFirst)).toEqual({
        id: 1,
        visibility: Visibility.PUBLIC,
      });
    });

    it('does not select private fields of the author', async () => {
      prisma.article.findFirst.mockResolvedValue({ id: 1 });
      await service.getArticle(1);
      const args = prisma.article.findFirst.mock.calls[0] as [
        { select: { author: { select: Record<string, boolean> } } },
      ];
      expect(args[0].select.author.select).toEqual({ id: true, name: true });
    });

    it('throws when the article is missing, private or unlisted', async () => {
      prisma.article.findFirst.mockResolvedValue(null);
      await expect(service.getArticle(9)).rejects.toThrow(NotFoundException);
    });
  });

  describe('getSnippet', () => {
    it('flattens tags to names', async () => {
      prisma.snippet.findFirst.mockResolvedValue({
        id: 3,
        name: 'debounce',
        tags: [{ name: 'ts' }, { name: 'react' }],
      });
      const snippet = await service.getSnippet(3);
      expect(snippet.tags).toEqual(['ts', 'react']);
      expect(whereOf(prisma.snippet.findFirst)).toMatchObject({
        visibility: Visibility.PUBLIC,
      });
    });

    it('throws when the snippet is not public', async () => {
      prisma.snippet.findFirst.mockResolvedValue(null);
      await expect(service.getSnippet(3)).rejects.toThrow(NotFoundException);
    });
  });

  describe('getProject', () => {
    it('adds task counts per column', async () => {
      prisma.project.findFirst.mockResolvedValue({ id: 5, title: 'Board' });
      prisma.task.groupBy.mockResolvedValue([
        { status: TaskStatus.TO_DO, _count: { _all: 3 } },
        { status: TaskStatus.DONE, _count: { _all: 1 } },
      ]);
      const project = await service.getProject(5);
      expect(project.taskCounts).toEqual([
        { status: TaskStatus.TO_DO, count: 3 },
        { status: TaskStatus.DONE, count: 1 },
      ]);
    });

    it('does not count tasks of a project that is not public', async () => {
      prisma.project.findFirst.mockResolvedValue(null);
      await expect(service.getProject(5)).rejects.toThrow(NotFoundException);
      expect(prisma.task.groupBy).not.toHaveBeenCalled();
    });
  });

  describe('getProfile', () => {
    const user = { id: 2, name: 'Ali', createdAt: jan };

    it('lists only public items and renames snippet names to titles', async () => {
      prisma.user.findUnique.mockResolvedValue(user);
      prisma.snippet.findMany.mockResolvedValue([
        { id: 3, name: 'debounce', updatedAt: feb },
      ]);
      const profile = await service.getProfile(2);

      expect(profile.snippets).toEqual([
        { id: 3, title: 'debounce', updatedAt: feb },
      ]);
      expect(whereOf(prisma.article.findMany)).toEqual({
        authorId: 2,
        visibility: Visibility.PUBLIC,
      });
      expect(whereOf(prisma.project.findMany)).toEqual({
        ownerId: 2,
        visibility: Visibility.PUBLIC,
      });
    });

    it('hides people who have nothing public', async () => {
      prisma.user.findUnique.mockResolvedValue(user);
      await expect(service.getProfile(2)).rejects.toThrow(NotFoundException);
    });

    it('throws for an unknown person', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      await expect(service.getProfile(2)).rejects.toThrow(NotFoundException);
    });
  });

  describe('getSitemap', () => {
    it('lists public items and the profiles of their authors', async () => {
      prisma.article.findMany.mockResolvedValue([
        { id: 1, updatedAt: jan, authorId: 2 },
        { id: 4, updatedAt: jan, authorId: null },
      ]);
      prisma.snippet.findMany.mockResolvedValue([
        { id: 3, updatedAt: feb, creatorId: 2 },
      ]);
      prisma.project.findMany.mockResolvedValue([
        { id: 5, updatedAt: jan, ownerId: 7 },
      ]);

      const { entries } = await service.getSitemap();

      expect(entries).toEqual([
        { path: '/articles/1', lastModified: jan },
        { path: '/articles/4', lastModified: jan },
        { path: '/snippets/3', lastModified: feb },
        { path: '/projects/5', lastModified: jan },
        // Newest change among the person's public items
        { path: '/users/2', lastModified: feb },
        { path: '/users/7', lastModified: jan },
      ]);
      expect(whereOf(prisma.article.findMany)).toEqual({
        visibility: Visibility.PUBLIC,
      });
    });
  });
});
