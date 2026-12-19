import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  LoggerService,
  NotFoundException,
} from '@nestjs/common';
import { Comment, Prisma } from '@prisma/client';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { PaginatedResponseDto } from 'src/common/dto/pagination.dto';
import { detailAccessFilter } from 'src/common/visibility/visibility';
import { ArticleService } from 'src/article/article.service';
import { SnippetService } from 'src/snippet/snippet.service';
import { CommentOrder, CommentTarget } from './comment-target';
import { CreateCommentDto, UpdateCommentDto } from './dto/create-comment.dto';
import {
  CommentReplyDto,
  CommentResponseDto,
} from './dto/comment-response.dto';
import { CommentViewer, mapCommentToDTO, mapReplyToDTO } from './comment.util';

/** Replies included with each top-level comment in a list */
export const REPLY_PREVIEW = 3;
export const MAX_PAGE_SIZE = 50;

const AUTHOR = { select: { id: true, name: true } } as const;

const threadInclude = (replyLimit?: number) =>
  ({
    author: AUTHOR,
    replies: {
      orderBy: { createdAt: Prisma.SortOrder.asc },
      ...(replyLimit === undefined ? {} : { take: replyLimit }),
      include: { author: AUTHOR },
    },
    _count: { select: { replies: true } },
  }) satisfies Prisma.CommentInclude;

@Injectable()
export class CommentService {
  private readonly logger: LoggerService = new Logger(CommentService.name);

  constructor(
    private prisma: PrismaService,
    private articleService: ArticleService,
    private snippetService: SnippetService,
  ) {}

  async getComments(
    targetType: CommentTarget,
    targetId: number,
    userId: number,
    order: CommentOrder = CommentOrder.NEWEST,
    page = 1,
    limit = 20,
  ): Promise<PaginatedResponseDto<CommentResponseDto>> {
    ({ page, limit } = this.clampPaging(page, limit));
    const viewer = await this.viewerFor(targetType, targetId, userId);
    const where: Prisma.CommentWhereInput = {
      ...this.targetWhere(targetType, targetId),
      parentId: null,
    };
    const direction =
      order === CommentOrder.OLDEST
        ? Prisma.SortOrder.asc
        : Prisma.SortOrder.desc;

    const [comments, total] = await Promise.all([
      this.prisma.comment.findMany({
        where,
        // id breaks ties between comments posted in the same millisecond
        orderBy: [{ createdAt: direction }, { id: direction }],
        skip: (page - 1) * limit,
        take: limit,
        include: threadInclude(REPLY_PREVIEW),
      }),
      this.prisma.comment.count({ where }),
    ]);

    return {
      data: comments.map((c) => mapCommentToDTO(c, viewer)),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  /** Replies to one top-level comment, oldest first */
  async getReplies(
    commentId: number,
    userId: number,
    page = 1,
    limit = 20,
  ): Promise<PaginatedResponseDto<CommentReplyDto>> {
    ({ page, limit } = this.clampPaging(page, limit));
    // A blanked comment still shows its replies
    const parent = await this.findComment(commentId, { allowDeleted: true });
    const viewer = await this.viewerFor(...this.targetOf(parent), userId);
    const where: Prisma.CommentWhereInput = { parentId: parent.id };

    const [replies, total] = await Promise.all([
      this.prisma.comment.findMany({
        where,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: { author: AUTHOR },
      }),
      this.prisma.comment.count({ where }),
    ]);

    return {
      data: replies.map((r) => mapReplyToDTO(r, viewer)),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async createComment(
    dto: CreateCommentDto,
    userId: number,
  ): Promise<CommentResponseDto> {
    const viewer = await this.viewerFor(dto.targetType, dto.targetId, userId);

    let parentId: number | null = null;
    if (dto.parentId) {
      const parent = await this.prisma.comment.findUnique({
        where: { id: dto.parentId },
      });
      const [parentType, parentTarget] = parent
        ? this.targetOf(parent)
        : [null, null];
      if (
        !parent ||
        parentType !== dto.targetType ||
        parentTarget !== dto.targetId
      ) {
        throw new BadRequestException(
          'The comment you replied to is not on this item',
        );
      }
      // Replies go one level deep: a reply to a reply joins its thread
      parentId = parent.parentId ?? parent.id;
    }

    const comment = await this.prisma.comment.create({
      data: {
        body: dto.body,
        authorId: userId,
        parentId,
        ...this.targetWhere(dto.targetType, dto.targetId),
      },
      include: threadInclude(REPLY_PREVIEW),
    });
    this.logger.log(
      `User ${userId} commented on ${dto.targetType} ${dto.targetId} (comment ${comment.id})`,
    );
    await this.invalidateTargetLists(dto.targetType);
    return mapCommentToDTO(comment, viewer);
  }

  async updateComment(
    id: number,
    dto: UpdateCommentDto,
    userId: number,
  ): Promise<CommentResponseDto> {
    const existing = await this.findComment(id);
    // Also confirms they can still open the item it is on
    const viewer = await this.viewerFor(...this.targetOf(existing), userId);
    if (existing.authorId !== userId) {
      throw new ForbiddenException('Only the author can edit a comment');
    }

    const comment = await this.prisma.comment.update({
      where: { id },
      data: { body: dto.body, editedAt: new Date() },
      include: threadInclude(REPLY_PREVIEW),
    });
    this.logger.log(`Updated comment ${id}`);
    return mapCommentToDTO(comment, viewer);
  }

  /**
   * The author, the item's owner or an admin can delete. A top-level comment
   * with replies is blanked instead so the thread stays readable; deleting
   * the last reply of a blanked comment removes the comment too.
   */
  async deleteComment(id: number, userId: number): Promise<void> {
    const comment = await this.findComment(id);
    const [targetType] = this.targetOf(comment);
    const viewer = await this.viewerFor(...this.targetOf(comment), userId);
    const allowed =
      comment.authorId === userId || viewer.ownsTarget || viewer.isAdmin;
    if (!allowed) {
      throw new ForbiddenException(
        'Only the author, the owner or an admin can delete this comment',
      );
    }

    const replies = comment.parentId
      ? 0
      : await this.prisma.comment.count({ where: { parentId: id } });

    if (replies > 0) {
      await this.prisma.comment.update({
        where: { id },
        data: { body: '', deletedAt: new Date() },
      });
    } else {
      await this.prisma.$transaction(async (tx) => {
        await tx.comment.delete({ where: { id } });
        if (comment.parentId) {
          // A blanked parent with no replies left has nothing to show
          await tx.comment.deleteMany({
            where: {
              id: comment.parentId,
              deletedAt: { not: null },
              replies: { none: {} },
            },
          });
        }
      });
    }
    this.logger.log(`Deleted comment ${id} (by user ${userId})`);
    await this.invalidateTargetLists(targetType);
  }

  private clampPaging(page: number, limit: number) {
    return {
      page: Math.max(1, Math.floor(page) || 1),
      limit: Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(limit) || 20)),
    };
  }

  /** 404s for missing comments and, unless allowed, blanked ones */
  private async findComment(
    id: number,
    { allowDeleted = false } = {},
  ): Promise<Comment> {
    const comment = await this.prisma.comment.findUnique({ where: { id } });
    if (!comment || (comment.deletedAt && !allowDeleted)) {
      throw new NotFoundException(`Comment with ID ${id} not found`);
    }
    return comment;
  }

  private targetWhere(type: CommentTarget, id: number) {
    return type === CommentTarget.ARTICLE
      ? { articleId: id }
      : { snippetId: id };
  }

  private targetOf(comment: Comment): [CommentTarget, number] {
    if (comment.articleId) return [CommentTarget.ARTICLE, comment.articleId];
    if (comment.snippetId) return [CommentTarget.SNIPPET, comment.snippetId];
    throw new NotFoundException(`Comment with ID ${comment.id} not found`);
  }

  /**
   * Checks the caller can open the article or snippet (comments follow the
   * item's visibility and sharing) and works out what they may do.
   */
  private async viewerFor(
    type: CommentTarget,
    id: number,
    userId: number,
  ): Promise<CommentViewer> {
    const isAdmin = await this.isAdmin(userId);
    let ownerId: number | null | undefined;
    if (type === CommentTarget.ARTICLE) {
      const article = await this.prisma.article.findFirst({
        where: {
          id,
          ...detailAccessFilter<Prisma.ArticleWhereInput>(
            [{ authorId: userId }, { permissions: { some: { userId } } }],
            isAdmin,
          ),
        },
        select: { authorId: true },
      });
      ownerId = article ? article.authorId : undefined;
    } else {
      const snippet = await this.prisma.snippet.findFirst({
        where: {
          id,
          ...detailAccessFilter<Prisma.SnippetWhereInput>(
            [{ creatorId: userId }, { permissions: { some: { userId } } }],
            isAdmin,
          ),
        },
        select: { creatorId: true },
      });
      ownerId = snippet ? snippet.creatorId : undefined;
    }
    if (ownerId === undefined) {
      const label = type === CommentTarget.ARTICLE ? 'Article' : 'Snippet';
      throw new NotFoundException(`${label} with ID ${id} not found`);
    }
    return { userId, isAdmin, ownsTarget: ownerId === userId };
  }

  private async isAdmin(userId: number): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    return user?.role === 'ADMIN';
  }

  /** Cards show comment counts, so cached lists go stale on every change */
  private async invalidateTargetLists(type: CommentTarget) {
    if (type === CommentTarget.ARTICLE) {
      await this.articleService.invalidateArticlesCache();
    } else {
      await this.snippetService.invalidateSnippetCache();
    }
  }
}
