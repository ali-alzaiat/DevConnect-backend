import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { SeriesService } from './series.service';

describe('SeriesService', () => {
  let service: SeriesService;
  let prisma: {
    article: Record<string, jest.Mock>;
    articleSeries: Record<string, jest.Mock>;
    user: Record<string, jest.Mock>;
    $transaction: jest.Mock;
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SeriesService,
        {
          provide: PrismaService,
          useValue: {
            article: {
              findMany: jest.fn(),
              update: jest.fn((args: unknown) => args),
              updateMany: jest.fn((args: unknown) => args),
              aggregate: jest.fn(),
            },
            articleSeries: {
              findMany: jest.fn(),
              findUnique: jest.fn(),
              create: jest.fn(),
              update: jest.fn(),
              delete: jest.fn((args: unknown) => args),
            },
            user: { findUnique: jest.fn() },
            $transaction: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get(SeriesService);
    prisma = module.get(PrismaService);
    prisma.user.findUnique.mockResolvedValue({ role: 'USER' });
  });

  it('lists my series with article counts', async () => {
    prisma.articleSeries.findMany.mockResolvedValue([
      {
        id: 1,
        title: 'Series',
        description: null,
        updatedAt: new Date(0),
        _count: { articles: 3 },
      },
    ]);
    const result = await service.listMine(7);
    expect(prisma.articleSeries.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { authorId: 7 } }),
    );
    expect(result[0]).toEqual(
      expect.objectContaining({ id: 1, articleCount: 3 }),
    );
  });

  it('puts new parts after the last one', async () => {
    prisma.article.aggregate.mockResolvedValue({ _max: { seriesOrder: 4 } });
    expect(await service.nextPartOrder(1)).toBe(5);
    prisma.article.aggregate.mockResolvedValue({
      _max: { seriesOrder: null },
    });
    expect(await service.nextPartOrder(1)).toBe(1);
  });

  describe('getById', () => {
    it('hides a series the user cannot read any part of', async () => {
      prisma.articleSeries.findUnique.mockResolvedValue({
        id: 1,
        title: 'Private',
        authorId: 2,
        articles: [],
      });
      await expect(service.getById(1, 7)).rejects.toThrow(NotFoundException);
    });

    it('returns the readable parts in order', async () => {
      prisma.articleSeries.findUnique.mockResolvedValue({
        id: 1,
        title: 'Shared',
        description: null,
        authorId: 2,
        articles: [{ id: 3, title: 'Part one' }],
      });
      const result = await service.getById(1, 7);
      expect(result.articles).toEqual([{ id: 3, title: 'Part one' }]);
    });
  });

  describe('changes', () => {
    it("refuses to rename someone else's series", async () => {
      prisma.articleSeries.findUnique.mockResolvedValue({ id: 1, authorId: 2 });
      await expect(service.update(1, { title: 'x' }, 7)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('detaches the articles when a series is deleted', async () => {
      prisma.articleSeries.findUnique.mockResolvedValue({ id: 1, authorId: 7 });
      await service.remove(1, 7);
      expect(prisma.article.updateMany).toHaveBeenCalledWith({
        where: { seriesId: 1 },
        data: { seriesId: null, seriesOrder: null },
      });
      expect(prisma.$transaction).toHaveBeenCalled();
    });

    it('rejects an order that does not list every part', async () => {
      prisma.articleSeries.findUnique.mockResolvedValue({ id: 1, authorId: 7 });
      prisma.article.findMany.mockResolvedValue([{ id: 3 }, { id: 4 }]);
      await expect(service.reorder(1, [3], 7)).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.reorder(1, [3, 5], 7)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('saves the new reading order', async () => {
      prisma.articleSeries.findUnique
        .mockResolvedValueOnce({ id: 1, authorId: 7 })
        .mockResolvedValueOnce({
          id: 1,
          title: 'S',
          description: null,
          authorId: 7,
          articles: [
            { id: 4, title: 'B' },
            { id: 3, title: 'A' },
          ],
        });
      prisma.article.findMany.mockResolvedValue([{ id: 3 }, { id: 4 }]);
      const result = await service.reorder(1, [4, 3], 7);
      expect(prisma.article.update).toHaveBeenNthCalledWith(1, {
        where: { id: 4 },
        data: { seriesOrder: 1 },
      });
      expect(prisma.article.update).toHaveBeenNthCalledWith(2, {
        where: { id: 3 },
        data: { seriesOrder: 2 },
      });
      expect(result.articles.map((a) => a.id)).toEqual([4, 3]);
    });
  });

  it('only lets an article join a series by its own author', async () => {
    prisma.articleSeries.findUnique.mockResolvedValue({ authorId: 2 });
    await expect(service.assertSeriesFitsArticle(1, 7)).rejects.toThrow(
      ForbiddenException,
    );
    prisma.articleSeries.findUnique.mockResolvedValue(null);
    await expect(service.assertSeriesFitsArticle(1, 7)).rejects.toThrow(
      NotFoundException,
    );
  });
});
