import { Injectable, Logger, LoggerService } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/common/prisma/prisma.service';
import {
  FullTextSearchService,
  RankedPage,
  sortByRank,
} from 'src/common/full-text/full-text-search.service';
import {
  SearchArticleResultsDto,
  SearchPeopleResultsDto,
  SearchProjectResultsDto,
  SearchResponseDto,
  SearchSnippetResultsDto,
} from './dto/search-response.dto';

/**
 * One search across every kind of content, for the search box and command
 * palette. Words the FULLTEXT index can match are ranked by relevance; a query
 * with none (for example "js" or "ui") falls back to a `contains` match,
 * newest first, so short queries still find something.
 */
@Injectable()
export class SearchService {
  private readonly logger: LoggerService = new Logger(SearchService.name);

  constructor(
    private prisma: PrismaService,
    private fullText: FullTextSearchService,
  ) {}

  async search(
    q: string,
    userId: number,
    limit: number = 5,
  ): Promise<SearchResponseDto> {
    const isAdmin = await this.isAdmin(userId);
    const [articles, snippets, projects, people] = await Promise.all([
      this.searchArticles(q, userId, isAdmin, limit),
      this.searchSnippets(q, userId, isAdmin, limit),
      this.searchProjects(q, userId, isAdmin, limit),
      this.searchPeople(q, userId, limit),
    ]);
    this.logger.log(
      `Search found ${articles.total} articles, ${snippets.total} snippets, ${projects.total} projects, ${people.total} people`,
    );
    return { articles, snippets, projects, people };
  }

  private async searchArticles(
    q: string,
    userId: number,
    isAdmin: boolean,
    limit: number,
  ): Promise<SearchArticleResultsDto> {
    const ranked = await this.fullText.rankArticles(q, {
      page: 1,
      limit,
      userId,
    });
    const where: Prisma.ArticleWhereInput = ranked
      ? { id: { in: ranked.ids } }
      : {
          AND: [
            isAdmin
              ? {}
              : {
                  OR: [
                    { authorId: userId },
                    { permissions: { some: { userId } } },
                  ],
                },
            {
              OR: [
                { title: { contains: q } },
                { description: { contains: q } },
                { content: { contains: q } },
              ],
            },
          ],
        };
    const [rows, total] = await Promise.all([
      this.prisma.article.findMany({
        where,
        take: limit,
        orderBy: { createdAt: Prisma.SortOrder.desc },
        select: {
          id: true,
          title: true,
          description: true,
          author: { select: { name: true } },
        },
      }),
      totalOf(ranked, () => this.prisma.article.count({ where })),
    ]);
    const items = rows.map((a) => ({
      id: a.id,
      title: a.title,
      description: a.description,
      authorName: a.author?.name ?? null,
    }));
    return { items: rankIfNeeded(items, ranked), total };
  }

  private async searchSnippets(
    q: string,
    userId: number,
    isAdmin: boolean,
    limit: number,
  ): Promise<SearchSnippetResultsDto> {
    const ranked = await this.fullText.rankSnippets(q, {
      page: 1,
      limit,
      userId,
    });
    const where: Prisma.SnippetWhereInput = ranked
      ? { id: { in: ranked.ids } }
      : {
          AND: [
            isAdmin
              ? {}
              : {
                  OR: [
                    { creatorId: userId },
                    { permissions: { some: { userId } } },
                  ],
                },
            {
              OR: [
                { name: { contains: q } },
                { description: { contains: q } },
                { tags: { some: { name: { contains: q } } } },
              ],
            },
          ],
        };
    const [rows, total] = await Promise.all([
      this.prisma.snippet.findMany({
        where,
        take: limit,
        orderBy: { createdAt: Prisma.SortOrder.desc },
        select: {
          id: true,
          name: true,
          description: true,
          tags: { select: { name: true } },
        },
      }),
      totalOf(ranked, () => this.prisma.snippet.count({ where })),
    ]);
    const items = rows.map((s) => ({
      id: s.id,
      name: s.name,
      description: s.description,
      tags: s.tags.map((t) => t.name),
    }));
    return { items: rankIfNeeded(items, ranked), total };
  }

  private async searchProjects(
    q: string,
    userId: number,
    isAdmin: boolean,
    limit: number,
  ): Promise<SearchProjectResultsDto> {
    const ranked = await this.fullText.rankProjects(q, {
      page: 1,
      limit,
      userId,
    });
    const where: Prisma.ProjectWhereInput = ranked
      ? { id: { in: ranked.ids } }
      : {
          AND: [
            isAdmin
              ? {}
              : {
                  OR: [
                    { ownerId: userId },
                    { permissions: { some: { userId } } },
                  ],
                },
            {
              OR: [
                { title: { contains: q } },
                { description: { contains: q } },
              ],
            },
          ],
        };
    const [rows, total] = await Promise.all([
      this.prisma.project.findMany({
        where,
        take: limit,
        orderBy: { updatedAt: Prisma.SortOrder.desc },
        select: { id: true, title: true, description: true },
      }),
      totalOf(ranked, () => this.prisma.project.count({ where })),
    ]);
    return { items: rankIfNeeded(rows, ranked), total };
  }

  /** Everyone can find everyone else by name, as in the chat people picker */
  private async searchPeople(
    q: string,
    userId: number,
    limit: number,
  ): Promise<SearchPeopleResultsDto> {
    const ranked = await this.fullText.rankUsers(q, {
      page: 1,
      limit,
      excludeUserId: userId,
    });
    const where: Prisma.UserWhereInput = ranked
      ? { id: { in: ranked.ids } }
      : { id: { not: userId }, name: { contains: q } };
    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        take: limit,
        orderBy: [{ name: Prisma.SortOrder.asc }, { id: Prisma.SortOrder.asc }],
        select: { id: true, name: true },
      }),
      totalOf(ranked, () => this.prisma.user.count({ where })),
    ]);
    return { items: rankIfNeeded(rows, ranked), total };
  }

  private async isAdmin(userId: number): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    return user?.role === 'ADMIN';
  }
}

function totalOf(
  ranked: RankedPage | null,
  count: () => Promise<number>,
): Promise<number> {
  return ranked ? Promise.resolve(ranked.total) : count();
}

function rankIfNeeded<T extends { id: number }>(
  items: T[],
  ranked: RankedPage | null,
): T[] {
  return ranked ? sortByRank(items, ranked.ids) : items;
}
