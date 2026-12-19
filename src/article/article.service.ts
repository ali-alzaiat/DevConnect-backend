import {
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  LoggerService,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/common/prisma/prisma.service';
import ArticleResponseDto from './dto/article-response.dto';
import { mapArticleToDTO } from './article.util';
import { createArticleDto } from './dto/create-article.dto';
import { ArticleStatus, PermissionLevel, Prisma } from '@prisma/client';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Cache } from 'cache-manager';
import { updateArticleDto } from './dto/update-article.dto';
import { UserEntity } from 'src/user/entities/user.entity';
import { PaginatedResponseDto } from 'src/common/dto/pagination.dto';
import { ItemPermission } from 'src/types/item-permission';
import {
  ListScope,
  detailAccessFilter,
  listAccessFilter,
} from 'src/common/visibility/visibility';
import { resolvePublishing } from './article-publishing';

const AUTHOR = { author: { select: { id: true, name: true } } } as const;

/** How each status list is sorted */
const ORDER_BY: Record<
  ArticleStatus,
  Prisma.ArticleOrderByWithRelationInput[]
> = {
  [ArticleStatus.PUBLISHED]: [{ publishedAt: 'desc' }, { id: 'desc' }],
  [ArticleStatus.SCHEDULED]: [{ publishAt: 'asc' }, { id: 'asc' }],
  [ArticleStatus.DRAFT]: [{ updatedAt: 'desc' }, { id: 'desc' }],
};

@Injectable()
export class ArticleService {
  private readonly logger: LoggerService = new Logger(ArticleService.name);
  constructor(
    private prisma: PrismaService,
    @Inject(CACHE_MANAGER) private cacheManager: Cache,
  ) {}

  private async getArticleVersion(): Promise<number> {
    const v = await this.cacheManager.get('article_version');
    return (v as number) || 1;
  }

  private async getCacheKey(
    page: number,
    limit: number,
    q: string | undefined,
    userId: number | undefined,
    scope: ListScope,
    status: ArticleStatus,
  ) {
    const version = await this.getArticleVersion();
    return `articles_v_${version}_u${userId ?? 0}_${scope}_${status}_page_${page}_limit_${limit}_q_${q ?? ''}`;
  }

  private async incrementArticleVersion() {
    const version = await this.getArticleVersion();
    await this.cacheManager.set('article_version', version + 1, 0);
  }

  async invalidateArticlesCache() {
    await this.incrementArticleVersion();
  }

  async getAllArticles(
    page: number = 1,
    limit: number = 10,
    q?: string,
    userId?: number,
    scope: ListScope = ListScope.ALL,
    status: ArticleStatus = ArticleStatus.PUBLISHED,
  ): Promise<PaginatedResponseDto<ArticleResponseDto>> {
    const cacheKey = await this.getCacheKey(
      page,
      limit,
      q,
      userId,
      scope,
      status,
    );
    const cachedData: PaginatedResponseDto<ArticleResponseDto> | undefined =
      await this.cacheManager.get(cacheKey);

    if (cachedData) {
      this.logger.log(
        `Returning cached articles for page ${page} with limit ${limit}`,
      );
      return cachedData;
    }

    const where: Prisma.ArticleWhereInput = {
      ...(status === ArticleStatus.PUBLISHED
        ? // Articles they wrote, articles shared with them and, unless the
          // scope is "mine", everyone's public articles; admins see everything
          listAccessFilter<Prisma.ArticleWhereInput>(
            [{ authorId: userId }, { permissions: { some: { userId } } }],
            scope,
            await this.isAdmin(userId),
          )
        : // Drafts and scheduled articles: only the author's own, whatever
          // the scope, and not even admins see other people's
          { authorId: userId ?? -1 }),
      status,
      ...(q
        ? {
            AND: [
              {
                OR: [
                  { title: { contains: q } },
                  { description: { contains: q } },
                  { content: { contains: q } },
                ],
              },
            ],
          }
        : {}),
    };

    const [articles, total] = await Promise.all([
      this.prisma.article.findMany({
        skip: (page - 1) * limit,
        take: limit,
        orderBy: ORDER_BY[status],
        where,
        include: AUTHOR,
      }),
      this.prisma.article.count({ where }),
    ]);

    const data = articles.map(mapArticleToDTO);
    const totalPages = Math.ceil(total / limit);

    const res: PaginatedResponseDto<ArticleResponseDto> = {
      data,
      meta: {
        page,
        limit,
        total,
        totalPages,
      },
    };

    await this.cacheManager.set(cacheKey, res);

    this.logger.log(`Fetched ${articles.length} articles (Total: ${total})`);

    return res;
  }

  private async isAdmin(userId?: number): Promise<boolean> {
    if (!userId) return false;
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    return user?.role === 'ADMIN';
  }

  /**
   * Only the author or an admin may change who can see an article; people
   * with EDIT access can change its content but not publish it.
   */
  private async assertCanChangeVisibility(
    authorId: number | null,
    userId: number,
  ) {
    if (authorId === userId || (await this.isAdmin(userId))) return;
    throw new ForbiddenException(
      'Only the author can change who can see this article',
    );
  }

  /**
   * Drafts and scheduled articles are hidden from everyone but their author,
   * so to others they answer 404 rather than revealing that they exist.
   */
  private assertCanSeeUnpublished(
    article: { id: number; status: ArticleStatus; authorId: number | null },
    userId: number,
  ) {
    if (article.status === ArticleStatus.PUBLISHED) return;
    if (article.authorId === userId) return;
    throw new NotFoundException(`Article with ID ${article.id} not found`);
  }

  /**
   * Publishes every SCHEDULED article whose time has come, dated at its
   * scheduled time. The status check in each update makes this safe to run
   * from several servers at once: an article is only published once.
   * Returns how many articles went live.
   */
  async publishDueArticles(now: Date = new Date()): Promise<number> {
    const due = await this.prisma.article.findMany({
      where: { status: ArticleStatus.SCHEDULED, publishAt: { lte: now } },
      select: { id: true, publishAt: true },
      orderBy: { publishAt: 'asc' },
      take: 500,
    });
    if (due.length === 0) return 0;

    const results = await this.prisma.$transaction(
      due.map(({ id, publishAt }) =>
        this.prisma.article.updateMany({
          where: { id, status: ArticleStatus.SCHEDULED },
          data: {
            status: ArticleStatus.PUBLISHED,
            publishedAt: publishAt ?? now,
            publishAt: null,
          },
        }),
      ),
    );
    const published = results.reduce((sum, r) => sum + r.count, 0);
    if (published > 0) {
      this.logger.log(`Published ${published} scheduled article(s)`);
      await this.invalidateArticlesCache();
    }
    return published;
  }

  /** Throws unless the user wrote the article, has EDIT access, or is an admin */
  private async assertCanModify(id: number, userId: number) {
    if (await this.isAdmin(userId)) return;
    const article = await this.prisma.article.findFirst({
      where: {
        id,
        OR: [
          { authorId: userId },
          { permissions: { some: { userId, level: PermissionLevel.EDIT } } },
        ],
      },
      select: { id: true },
    });
    if (!article) {
      throw new ForbiddenException(
        'You do not have permission to modify this article',
      );
    }
  }

  async getArticleById(
    id: number,
    userId?: number,
  ): Promise<ArticleResponseDto> {
    const admin = await this.isAdmin(userId);
    const article = await this.prisma.article.findFirst({
      where: {
        id,
        // Their own, shared with them, or public/unlisted (anyone with the
        // link); admins can view anything
        ...detailAccessFilter<Prisma.ArticleWhereInput>(
          [{ authorId: userId }, { permissions: { some: { userId } } }],
          admin,
        ),
        // Drafts and scheduled articles open for their author only
        AND: [
          {
            OR: [
              { status: ArticleStatus.PUBLISHED },
              { authorId: userId ?? -1 },
            ],
          },
        ],
      },
      include: {
        author: {
          select: { id: true, name: true },
        },
        permissions: { where: { userId: userId ?? -1 } },
      },
    });

    if (!article) {
      this.logger.warn(`Article with ID ${id} not found`);
      throw new NotFoundException(`Article with ID ${id} not found`);
    }

    this.logger.log(`Fetched article with ID ${id}`);

    const permission: ItemPermission = admin
      ? 'ADMIN'
      : article.authorId === userId
        ? 'OWNER'
        : ((article.permissions[0]?.level as ItemPermission) ?? 'VIEW');
    return { ...mapArticleToDTO(article), permission };
  }

  async createArticle(
    article: createArticleDto,
    user: UserEntity,
  ): Promise<ArticleResponseDto> {
    this.logger.log(`Creating article titled "${article.title}"`);

    const publishing = resolvePublishing(null, article);

    const newArticle = await this.prisma.article.create({
      data: {
        title: article.title,
        description: article.description,
        content: article.content,
        visibility: article.visibility,
        ...publishing,
        author: { connect: { id: user.userId } },
      },
      include: AUTHOR,
    });

    this.logger.log(
      `Created article titled "${article.title}" with ID ${newArticle.id}`,
    );

    await this.invalidateArticlesCache();

    return mapArticleToDTO(newArticle);
  }

  async updateArticle(
    articleId: number,
    updateArticleDto: updateArticleDto,
    userId: number,
  ): Promise<ArticleResponseDto> {
    const article = await this.prisma.article.findUnique({
      where: { id: articleId },
    });

    if (!article) {
      throw new NotFoundException(`Article with ID ${articleId} not found`);
    }
    this.assertCanSeeUnpublished(article, userId);

    await this.assertCanModify(articleId, userId);
    if (
      updateArticleDto.visibility &&
      updateArticleDto.visibility !== article.visibility
    ) {
      await this.assertCanChangeVisibility(article.authorId, userId);
    }

    const { status, publishAt, ...fields } = updateArticleDto;
    const publishing = resolvePublishing(article, { status, publishAt });
    if (publishing && article.authorId !== userId) {
      throw new ForbiddenException(
        'Only the author can publish, schedule or unpublish this article',
      );
    }

    const updatedArticle = await this.prisma.article.update({
      where: { id: articleId },
      data: { ...fields, ...publishing },
      include: AUTHOR,
    });
    this.logger.log(`Updated article with ID ${articleId}`);
    await this.invalidateArticlesCache();
    return mapArticleToDTO(updatedArticle);
  }

  async deleteArticle(id: number, userId: number): Promise<void> {
    const article = await this.prisma.article.findUnique({
      where: { id },
    });

    if (!article) {
      throw new NotFoundException(`Article with ID ${id} not found`);
    }
    this.assertCanSeeUnpublished(article, userId);

    await this.assertCanModify(id, userId);

    await this.prisma.article.delete({
      where: { id },
    });
    this.logger.log(`Deleted article with ID ${id}`);
    await this.invalidateArticlesCache();
  }
}
