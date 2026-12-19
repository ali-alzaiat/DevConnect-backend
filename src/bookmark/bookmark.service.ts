import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { PaginatedResponseDto } from 'src/common/dto/pagination.dto';
import { detailAccessFilter } from 'src/common/visibility/visibility';
import BookmarkResponseDto from './dto/bookmark-response.dto';
import BookmarkIdsDto from './dto/bookmark-ids.dto';
import { BookmarkType } from './bookmark-type';
import { BOOKMARK_ITEM_INCLUDE, mapBookmarkToDTO } from './bookmark.util';

@Injectable()
export class BookmarkService {
  constructor(private prisma: PrismaService) {}

  private async isAdmin(userId: number): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    return user?.role === 'ADMIN';
  }

  /** Articles the user may open: theirs, shared with them, or public/unlisted */
  private articleAccess(userId: number, admin: boolean) {
    return detailAccessFilter<Prisma.ArticleWhereInput>(
      [{ authorId: userId }, { permissions: { some: { userId } } }],
      admin,
    );
  }

  private snippetAccess(userId: number, admin: boolean) {
    return detailAccessFilter<Prisma.SnippetWhereInput>(
      [{ creatorId: userId }, { permissions: { some: { userId } } }],
      admin,
    );
  }

  /**
   * Bookmarks whose item the user can still open. A bookmark on an item that
   * was later made private stays saved but is hidden until access returns.
   */
  private visibleWhere(
    userId: number,
    admin: boolean,
    type?: BookmarkType,
  ): Prisma.BookmarkWhereInput {
    const article: Prisma.BookmarkWhereInput = {
      article: { is: this.articleAccess(userId, admin) },
    };
    const snippet: Prisma.BookmarkWhereInput = {
      snippet: { is: this.snippetAccess(userId, admin) },
    };
    const kinds =
      type === BookmarkType.ARTICLE
        ? [article]
        : type === BookmarkType.SNIPPET
          ? [snippet]
          : [article, snippet];
    return { userId, OR: kinds };
  }

  async listBookmarks(
    userId: number,
    page = 1,
    limit = 20,
    type?: BookmarkType,
  ): Promise<PaginatedResponseDto<BookmarkResponseDto>> {
    const where = this.visibleWhere(userId, await this.isAdmin(userId), type);
    const [rows, total] = await Promise.all([
      this.prisma.bookmark.findMany({
        where,
        include: BOOKMARK_ITEM_INCLUDE,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.bookmark.count({ where }),
    ]);
    return {
      data: rows.map(mapBookmarkToDTO),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async getBookmarkIds(userId: number): Promise<BookmarkIdsDto> {
    const rows = await this.prisma.bookmark.findMany({
      where: { userId },
      select: { articleId: true, snippetId: true },
    });
    return {
      articleIds: rows.flatMap((r) => (r.articleId ? [r.articleId] : [])),
      snippetIds: rows.flatMap((r) => (r.snippetId ? [r.snippetId] : [])),
    };
  }

  /** Saves an article; saving it twice is a no-op */
  async bookmarkArticle(articleId: number, userId: number): Promise<void> {
    const admin = await this.isAdmin(userId);
    const article = await this.prisma.article.findFirst({
      where: { id: articleId, ...this.articleAccess(userId, admin) },
      select: { id: true },
    });
    if (!article) throw new NotFoundException('Article not found');
    await this.prisma.bookmark.upsert({
      where: { userId_articleId: { userId, articleId } },
      create: { userId, articleId },
      update: {},
    });
  }

  /** Saves a snippet; saving it twice is a no-op */
  async bookmarkSnippet(snippetId: number, userId: number): Promise<void> {
    const admin = await this.isAdmin(userId);
    const snippet = await this.prisma.snippet.findFirst({
      where: { id: snippetId, ...this.snippetAccess(userId, admin) },
      select: { id: true },
    });
    if (!snippet) throw new NotFoundException('Snippet not found');
    await this.prisma.bookmark.upsert({
      where: { userId_snippetId: { userId, snippetId } },
      create: { userId, snippetId },
      update: {},
    });
  }

  /** Removing works even if the user lost access, so nothing gets stuck */
  async removeArticleBookmark(articleId: number, userId: number) {
    await this.prisma.bookmark.deleteMany({ where: { userId, articleId } });
  }

  async removeSnippetBookmark(snippetId: number, userId: number) {
    await this.prisma.bookmark.deleteMany({ where: { userId, snippetId } });
  }
}
