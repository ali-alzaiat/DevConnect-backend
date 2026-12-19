import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { ReactionTarget, ReactionType } from '@prisma/client';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { ReactionNoticeEvent, ReactionService } from './reaction.service';

describe('ReactionService', () => {
  let service: ReactionService;
  let prisma: {
    article: Record<string, jest.Mock>;
    snippet: Record<string, jest.Mock>;
    user: Record<string, jest.Mock>;
    articleReaction: Record<string, jest.Mock>;
    snippetReaction: Record<string, jest.Mock>;
    reactionNotice: Record<string, jest.Mock>;
  };
  let notices: ReactionNoticeEvent[];

  const reactionTable = () => ({
    createMany: jest.fn().mockResolvedValue({ count: 1 }),
    deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    groupBy: jest.fn().mockResolvedValue([]),
    findMany: jest.fn().mockResolvedValue([]),
  });

  beforeEach(async () => {
    prisma = {
      article: { findFirst: jest.fn().mockResolvedValue({ authorId: 9 }) },
      snippet: { findFirst: jest.fn().mockResolvedValue({ creatorId: 9 }) },
      user: { findUnique: jest.fn().mockResolvedValue({ role: 'USER' }) },
      articleReaction: reactionTable(),
      snippetReaction: reactionTable(),
      reactionNotice: {
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReactionService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get(ReactionService);
    notices = [];
    service.notices$.subscribe((event) => notices.push(event));
  });

  describe('addReaction', () => {
    it('adds the reaction idempotently and returns fresh counts', async () => {
      prisma.articleReaction.groupBy.mockResolvedValue([
        { articleId: 1, type: ReactionType.LIKE, _count: { _all: 4 } },
      ]);
      prisma.articleReaction.findMany.mockResolvedValue([
        { articleId: 1, type: ReactionType.LIKE },
      ]);

      const result = await service.addReaction(
        ReactionTarget.ARTICLE,
        1,
        ReactionType.LIKE,
        5,
      );

      expect(prisma.articleReaction.createMany).toHaveBeenCalledWith({
        data: [{ articleId: 1, userId: 5, type: ReactionType.LIKE }],
        skipDuplicates: true,
      });
      expect(result).toEqual({
        counts: { LIKE: 4, INSIGHTFUL: 0, FIRE: 0 },
        mine: [ReactionType.LIKE],
      });
    });

    it('only lets people react to items they can open', async () => {
      prisma.snippet.findFirst.mockResolvedValue(null);

      await expect(
        service.addReaction(ReactionTarget.SNIPPET, 2, ReactionType.FIRE, 5),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.snippetReaction.createMany).not.toHaveBeenCalled();

      const where = (
        prisma.snippet.findFirst.mock.calls[0] as [{ where: { OR: unknown[] } }]
      )[0].where;
      expect(where.OR).toContainEqual({
        visibility: { in: ['PUBLIC', 'UNLISTED'] },
      });
    });

    it('notifies the author the first time someone adds a reaction', async () => {
      await service.addReaction(
        ReactionTarget.SNIPPET,
        2,
        ReactionType.INSIGHTFUL,
        5,
      );

      expect(prisma.reactionNotice.createMany).toHaveBeenCalledWith({
        data: [
          {
            targetType: ReactionTarget.SNIPPET,
            targetId: 2,
            userId: 5,
            type: ReactionType.INSIGHTFUL,
          },
        ],
        skipDuplicates: true,
      });
      expect(notices).toEqual([
        {
          target: ReactionTarget.SNIPPET,
          itemId: 2,
          authorId: 9,
          reactorId: 5,
          type: ReactionType.INSIGHTFUL,
        },
      ]);
    });

    it('does not notify again after the reaction was removed and re-added', async () => {
      prisma.reactionNotice.createMany.mockResolvedValue({ count: 0 });

      await service.addReaction(
        ReactionTarget.ARTICLE,
        1,
        ReactionType.LIKE,
        5,
      );

      expect(notices).toHaveLength(0);
    });

    it('does not notify when the reaction already existed', async () => {
      prisma.articleReaction.createMany.mockResolvedValue({ count: 0 });

      await service.addReaction(
        ReactionTarget.ARTICLE,
        1,
        ReactionType.LIKE,
        5,
      );

      expect(prisma.reactionNotice.createMany).not.toHaveBeenCalled();
      expect(notices).toHaveLength(0);
    });

    it('does not notify authors about their own reactions', async () => {
      await service.addReaction(
        ReactionTarget.ARTICLE,
        1,
        ReactionType.LIKE,
        9,
      );

      expect(prisma.reactionNotice.createMany).not.toHaveBeenCalled();
    });
  });

  describe('removeReaction', () => {
    it("deletes only the caller's reaction of that type", async () => {
      const result = await service.removeReaction(
        ReactionTarget.SNIPPET,
        2,
        ReactionType.FIRE,
        5,
      );

      expect(prisma.snippetReaction.deleteMany).toHaveBeenCalledWith({
        where: { snippetId: 2, userId: 5, type: ReactionType.FIRE },
      });
      expect(result.mine).toEqual([]);
    });

    it('404s for items the caller cannot open', async () => {
      prisma.article.findFirst.mockResolvedValue(null);

      await expect(
        service.removeReaction(ReactionTarget.ARTICLE, 1, ReactionType.LIKE, 5),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.articleReaction.deleteMany).not.toHaveBeenCalled();
    });
  });

  describe('attach', () => {
    it('adds summaries to many items with two queries', async () => {
      prisma.snippetReaction.groupBy.mockResolvedValue([
        { snippetId: 1, type: ReactionType.FIRE, _count: { _all: 2 } },
        { snippetId: 3, type: ReactionType.LIKE, _count: { _all: 1 } },
      ]);
      prisma.snippetReaction.findMany.mockResolvedValue([
        { snippetId: 3, type: ReactionType.LIKE },
      ]);

      const items = await service.attach(
        ReactionTarget.SNIPPET,
        [{ id: 1 }, { id: 2 }, { id: 3 }],
        5,
      );

      expect(prisma.snippetReaction.groupBy).toHaveBeenCalledTimes(1);
      expect(prisma.snippetReaction.findMany).toHaveBeenCalledTimes(1);
      expect(items.map((item) => item.reactions)).toEqual([
        { counts: { LIKE: 0, INSIGHTFUL: 0, FIRE: 2 }, mine: [] },
        { counts: { LIKE: 0, INSIGHTFUL: 0, FIRE: 0 }, mine: [] },
        { counts: { LIKE: 1, INSIGHTFUL: 0, FIRE: 0 }, mine: ['LIKE'] },
      ]);
    });

    it('skips the database for an empty page', async () => {
      const items = await service.attach(ReactionTarget.ARTICLE, [], 5);

      expect(items).toEqual([]);
      expect(prisma.articleReaction.groupBy).not.toHaveBeenCalled();
    });
  });
});
