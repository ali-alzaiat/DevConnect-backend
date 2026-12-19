import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma, ReactionTarget, ReactionType } from '@prisma/client';
import { Subject } from 'rxjs';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { detailAccessFilter } from 'src/common/visibility/visibility';
import { ReactionSummaryDto } from './dto/reaction-summary.dto';

/**
 * Fired the first time a user adds a given reaction to someone else's item.
 * Removing and adding the reaction again does not fire it a second time, so a
 * notifications feature can subscribe without deduplicating itself.
 */
export interface ReactionNoticeEvent {
  target: ReactionTarget;
  itemId: number;
  authorId: number;
  reactorId: number;
  type: ReactionType;
}

export const emptyReactionSummary = (): ReactionSummaryDto => ({
  counts: { LIKE: 0, INSIGHTFUL: 0, FIRE: 0 },
  mine: [],
});

@Injectable()
export class ReactionService {
  private readonly logger = new Logger(ReactionService.name);
  private readonly notices = new Subject<ReactionNoticeEvent>();

  /** Stream of first-time reactions, for notifications (DC-405) */
  readonly notices$ = this.notices.asObservable();

  constructor(private prisma: PrismaService) {}

  /**
   * Adds a reaction. Adding one the user already has is a no-op, so a retried
   * or double-clicked request is safe. Returns the item's new summary.
   */
  async addReaction(
    target: ReactionTarget,
    itemId: number,
    type: ReactionType,
    userId: number,
  ): Promise<ReactionSummaryDto> {
    const authorId = await this.findViewableItem(target, itemId, userId);
    const key = { userId, type };
    const { count } =
      target === ReactionTarget.ARTICLE
        ? await this.prisma.articleReaction.createMany({
            data: [{ ...key, articleId: itemId }],
            skipDuplicates: true,
          })
        : await this.prisma.snippetReaction.createMany({
            data: [{ ...key, snippetId: itemId }],
            skipDuplicates: true,
          });

    if (count > 0 && authorId !== null && authorId !== userId) {
      await this.noticeOnce({
        target,
        itemId,
        authorId,
        reactorId: userId,
        type,
      });
    }

    return this.summaryFor(target, itemId, userId);
  }

  /** Removes a reaction; removing one the user does not have is a no-op */
  async removeReaction(
    target: ReactionTarget,
    itemId: number,
    type: ReactionType,
    userId: number,
  ): Promise<ReactionSummaryDto> {
    await this.findViewableItem(target, itemId, userId);
    if (target === ReactionTarget.ARTICLE) {
      await this.prisma.articleReaction.deleteMany({
        where: { articleId: itemId, userId, type },
      });
    } else {
      await this.prisma.snippetReaction.deleteMany({
        where: { snippetId: itemId, userId, type },
      });
    }
    return this.summaryFor(target, itemId, userId);
  }

  /**
   * Reaction summaries for many items in two queries (counts + the caller's
   * own). Items with no reactions get zero counts.
   */
  async summaries(
    target: ReactionTarget,
    itemIds: number[],
    userId?: number,
  ): Promise<Map<number, ReactionSummaryDto>> {
    const result = new Map<number, ReactionSummaryDto>(
      itemIds.map((id) => [id, emptyReactionSummary()]),
    );
    if (itemIds.length === 0) return result;

    const rows = await this.loadRows(target, itemIds, userId);
    for (const row of rows.counts) {
      const summary = result.get(row.itemId);
      if (summary) summary.counts[row.type] = row.count;
    }
    for (const row of rows.mine) {
      result.get(row.itemId)?.mine.push(row.type);
    }
    return result;
  }

  /** Returns a copy of each item with its reaction summary attached */
  async attach<T extends { id: number }>(
    target: ReactionTarget,
    items: T[],
    userId?: number,
  ): Promise<(T & { reactions: ReactionSummaryDto })[]> {
    const map = await this.summaries(
      target,
      items.map((item) => item.id),
      userId,
    );
    return items.map((item) => ({
      ...item,
      reactions: map.get(item.id) ?? emptyReactionSummary(),
    }));
  }

  private async summaryFor(
    target: ReactionTarget,
    itemId: number,
    userId: number,
  ): Promise<ReactionSummaryDto> {
    const map = await this.summaries(target, [itemId], userId);
    return map.get(itemId) ?? emptyReactionSummary();
  }

  private async loadRows(
    target: ReactionTarget,
    itemIds: number[],
    userId?: number,
  ): Promise<{
    counts: { itemId: number; type: ReactionType; count: number }[];
    mine: { itemId: number; type: ReactionType }[];
  }> {
    if (target === ReactionTarget.ARTICLE) {
      const [counts, mine] = await Promise.all([
        this.prisma.articleReaction.groupBy({
          by: ['articleId', 'type'],
          where: { articleId: { in: itemIds } },
          _count: { _all: true },
        }),
        userId
          ? this.prisma.articleReaction.findMany({
              where: { articleId: { in: itemIds }, userId },
              select: { articleId: true, type: true },
            })
          : Promise.resolve<{ articleId: number; type: ReactionType }[]>([]),
      ]);
      return {
        counts: counts.map((c) => ({
          itemId: c.articleId,
          type: c.type,
          count: c._count._all,
        })),
        mine: mine.map((m) => ({ itemId: m.articleId, type: m.type })),
      };
    }

    const [counts, mine] = await Promise.all([
      this.prisma.snippetReaction.groupBy({
        by: ['snippetId', 'type'],
        where: { snippetId: { in: itemIds } },
        _count: { _all: true },
      }),
      userId
        ? this.prisma.snippetReaction.findMany({
            where: { snippetId: { in: itemIds }, userId },
            select: { snippetId: true, type: true },
          })
        : Promise.resolve<{ snippetId: number; type: ReactionType }[]>([]),
    ]);
    return {
      counts: counts.map((c) => ({
        itemId: c.snippetId,
        type: c.type,
        count: c._count._all,
      })),
      mine: mine.map((m) => ({ itemId: m.snippetId, type: m.type })),
    };
  }

  /**
   * People can react to anything they can open: their own items, items shared
   * with them, and public or unlisted items. Returns the author's id, and
   * 404s otherwise so private items stay hidden.
   */
  private async findViewableItem(
    target: ReactionTarget,
    itemId: number,
    userId: number,
  ): Promise<number | null> {
    const admin = await this.isAdmin(userId);
    const item =
      target === ReactionTarget.ARTICLE
        ? await this.prisma.article
            .findFirst({
              where: {
                id: itemId,
                ...detailAccessFilter<Prisma.ArticleWhereInput>(
                  [{ authorId: userId }, { permissions: { some: { userId } } }],
                  admin,
                ),
              },
              select: { authorId: true },
            })
            .then((a) => a && { ownerId: a.authorId })
        : await this.prisma.snippet
            .findFirst({
              where: {
                id: itemId,
                ...detailAccessFilter<Prisma.SnippetWhereInput>(
                  [
                    { creatorId: userId },
                    { permissions: { some: { userId } } },
                  ],
                  admin,
                ),
              },
              select: { creatorId: true },
            })
            .then((s) => s && { ownerId: s.creatorId });

    if (!item) {
      const name = target === ReactionTarget.ARTICLE ? 'Article' : 'Snippet';
      throw new NotFoundException(`${name} with ID ${itemId} not found`);
    }
    return item.ownerId;
  }

  private async noticeOnce(event: ReactionNoticeEvent) {
    const { count } = await this.prisma.reactionNotice.createMany({
      data: [
        {
          targetType: event.target,
          targetId: event.itemId,
          userId: event.reactorId,
          type: event.type,
        },
      ],
      skipDuplicates: true,
    });
    if (count === 0) return;
    this.logger.log(
      `First ${event.type} on ${event.target.toLowerCase()} ${event.itemId}`,
    );
    this.notices.next(event);
  }

  private async isAdmin(userId: number): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    return user?.role === 'ADMIN';
  }
}
