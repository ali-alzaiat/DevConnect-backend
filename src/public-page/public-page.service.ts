import { Injectable, NotFoundException } from '@nestjs/common';
import { Visibility } from '@prisma/client';
import { PrismaService } from 'src/common/prisma/prisma.service';
import {
  PublicArticleDto,
  PublicItemLinkDto,
  PublicProfileDto,
  PublicProjectDto,
  PublicSnippetDto,
  SitemapDto,
  SitemapEntryDto,
} from './dto/public-page.dto';

/** Items per list on a profile page */
export const PROFILE_LIST_LIMIT = 20;

/**
 * A sitemap file holds at most 50,000 URLs. Until there is a sitemap index,
 * each content type gets a share of that, newest first.
 */
export const SITEMAP_LIMIT_PER_TYPE = 12_000;

const PUBLIC = { visibility: Visibility.PUBLIC };
const PERSON = { select: { id: true, name: true } } as const;

/**
 * Read-only data for pages that anyone can open without signing in, such as
 * search engine crawlers and link previews. Only PUBLIC items are served:
 * unlisted items are reachable by link but stay out of search results, and
 * private items never leave the signed-in API.
 */
@Injectable()
export class PublicPageService {
  constructor(private readonly prisma: PrismaService) {}

  async getArticle(id: number): Promise<PublicArticleDto> {
    const article = await this.prisma.article.findFirst({
      where: { id, ...PUBLIC },
      select: {
        id: true,
        title: true,
        description: true,
        content: true,
        createdAt: true,
        updatedAt: true,
        author: PERSON,
      },
    });
    if (!article) throw new NotFoundException('Article not found');
    return article;
  }

  async getSnippet(id: number): Promise<PublicSnippetDto> {
    const snippet = await this.prisma.snippet.findFirst({
      where: { id, ...PUBLIC },
      select: {
        id: true,
        name: true,
        description: true,
        code: true,
        createdAt: true,
        updatedAt: true,
        creator: PERSON,
        tags: { select: { name: true } },
      },
    });
    if (!snippet) throw new NotFoundException('Snippet not found');
    return { ...snippet, tags: snippet.tags.map((tag) => tag.name) };
  }

  async getProject(id: number): Promise<PublicProjectDto> {
    const project = await this.prisma.project.findFirst({
      where: { id, ...PUBLIC },
      select: {
        id: true,
        title: true,
        description: true,
        createdAt: true,
        updatedAt: true,
        owner: PERSON,
      },
    });
    if (!project) throw new NotFoundException('Project not found');

    const groups = await this.prisma.task.groupBy({
      by: ['status'],
      where: { projectId: id },
      _count: { _all: true },
    });
    return {
      ...project,
      taskCounts: groups.map((group) => ({
        status: group.status,
        count: group._count._all,
      })),
    };
  }

  /**
   * A profile is public only when the person has published something public.
   * People who keep everything private stay out of search engines.
   */
  async getProfile(id: number): Promise<PublicProfileDto> {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, name: true, createdAt: true },
    });
    if (!user) throw new NotFoundException('Profile not found');

    const recent = {
      orderBy: { updatedAt: 'desc' as const },
      take: PROFILE_LIST_LIMIT,
    };
    const [articles, snippets, projects] = await Promise.all([
      this.prisma.article.findMany({
        where: { authorId: id, ...PUBLIC },
        select: { id: true, title: true, updatedAt: true },
        ...recent,
      }),
      this.prisma.snippet.findMany({
        where: { creatorId: id, ...PUBLIC },
        select: { id: true, name: true, updatedAt: true },
        ...recent,
      }),
      this.prisma.project.findMany({
        where: { ownerId: id, ...PUBLIC },
        select: { id: true, title: true, updatedAt: true },
        ...recent,
      }),
    ]);

    const snippetLinks: PublicItemLinkDto[] = snippets.map(
      ({ name, ...rest }) => ({ ...rest, title: name }),
    );
    if (!articles.length && !snippetLinks.length && !projects.length) {
      throw new NotFoundException('Profile not found');
    }
    return { ...user, articles, snippets: snippetLinks, projects };
  }

  /** Every public page, for sitemap.xml. Paths match the web app's routes. */
  async getSitemap(): Promise<SitemapDto> {
    const newest = {
      orderBy: { updatedAt: 'desc' as const },
      take: SITEMAP_LIMIT_PER_TYPE,
    };
    const [articles, snippets, projects] = await Promise.all([
      this.prisma.article.findMany({
        where: PUBLIC,
        select: { id: true, updatedAt: true, authorId: true },
        ...newest,
      }),
      this.prisma.snippet.findMany({
        where: PUBLIC,
        select: { id: true, updatedAt: true, creatorId: true },
        ...newest,
      }),
      this.prisma.project.findMany({
        where: PUBLIC,
        select: { id: true, updatedAt: true, ownerId: true },
        ...newest,
      }),
    ]);

    // A profile changes whenever one of its public items does
    const profiles = new Map<number, Date>();
    const touchProfile = (userId: number | null, updatedAt: Date) => {
      if (userId == null) return;
      const known = profiles.get(userId);
      if (!known || known < updatedAt) profiles.set(userId, updatedAt);
    };
    articles.forEach((a) => touchProfile(a.authorId, a.updatedAt));
    snippets.forEach((s) => touchProfile(s.creatorId, s.updatedAt));
    projects.forEach((p) => touchProfile(p.ownerId, p.updatedAt));

    const entries: SitemapEntryDto[] = [
      ...articles.map((a) => ({
        path: `/articles/${a.id}`,
        lastModified: a.updatedAt,
      })),
      ...snippets.map((s) => ({
        path: `/snippets/${s.id}`,
        lastModified: s.updatedAt,
      })),
      ...projects.map((p) => ({
        path: `/projects/${p.id}`,
        lastModified: p.updatedAt,
      })),
      ...[...profiles].map(([userId, lastModified]) => ({
        path: `/users/${userId}`,
        lastModified,
      })),
    ];
    return { entries };
  }
}
