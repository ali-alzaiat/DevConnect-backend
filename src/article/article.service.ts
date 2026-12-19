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
import { PermissionLevel, Prisma, Visibility } from '@prisma/client';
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
import { ListCache } from 'src/common/cache/list-cache';

@Injectable()
export class ArticleService {
  private readonly logger: LoggerService = new Logger(ArticleService.name);
  constructor(
    private prisma: PrismaService,
    @Inject(CACHE_MANAGER) private cacheManager: Cache,
  ) {
    this.lists = new ListCache(cacheManager, 'article');
  }

  private readonly lists: ListCache;

  /**
   * Refreshes the cached lists that could show this article: its author's,
   * the lists of people it is shared with, and everyone's when it is or was
   * public. Call it after any write that changes what a list shows.
   */
  async invalidateArticleLists(
    article: {
      authorId: number | null;
      visibility: Visibility;
      permissions?: { userId: number }[];
    },
    previousVisibility?: Visibility,
  ) {
    await this.lists.invalidate({
      userIds: [
        article.authorId,
        ...(article.permissions ?? []).map((p) => p.userId),
      ],
      public:
        article.visibility === Visibility.PUBLIC ||
        previousVisibility === Visibility.PUBLIC,
    });
  }

  async getAllArticles(
    page: number = 1,
    limit: number = 10,
    q?: string,
    userId?: number,
    scope: ListScope = ListScope.ALL,
  ): Promise<PaginatedResponseDto<ArticleResponseDto>> {
    const admin = await this.isAdmin(userId);
    const cacheKey = await this.lists.keyFor({
      userId,
      scope,
      isAdmin: admin,
      params: `page=${page}&limit=${limit}&q=${q ?? ''}`,
    });
    const cachedData: PaginatedResponseDto<ArticleResponseDto> | undefined =
      await this.cacheManager.get(cacheKey);

    if (cachedData) {
      this.logger.log(
        `Returning cached articles for page ${page} with limit ${limit}`,
      );
      return cachedData;
    }

    const where: Prisma.ArticleWhereInput = {
      // Articles they wrote, articles shared with them and, unless the scope
      // is "mine", everyone's public articles; admins see everything
      ...listAccessFilter<Prisma.ArticleWhereInput>(
        [{ authorId: userId }, { permissions: { some: { userId } } }],
        scope,
        admin,
      ),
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
        orderBy: { createdAt: Prisma.SortOrder.desc },
        where,
        include: {
          author: {
            select: { id: true, name: true },
          },
        },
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

    const newArticle = await this.prisma.article.create({
      data: {
        title: article.title,
        description: article.description,
        content: article.content,
        visibility: article.visibility,
        author: { connect: { id: user.userId } },
      },
      include: {
        author: {
          select: { id: true, name: true },
        },
      },
    });

    this.logger.log(
      `Created article titled "${article.title}" with ID ${newArticle.id}`,
    );

    await this.invalidateArticleLists(newArticle);

    return mapArticleToDTO(newArticle);
  }

  async updateArticle(
    articleId: number,
    updateArticleDto: updateArticleDto,
    userId: number,
  ): Promise<ArticleResponseDto> {
    const article = await this.prisma.article.findUnique({
      where: { id: articleId },
      include: { permissions: { select: { userId: true } } },
    });

    if (!article) {
      throw new NotFoundException(`Article with ID ${articleId} not found`);
    }

    await this.assertCanModify(articleId, userId);
    if (
      updateArticleDto.visibility &&
      updateArticleDto.visibility !== article.visibility
    ) {
      await this.assertCanChangeVisibility(article.authorId, userId);
    }

    const updatedArticle = await this.prisma.article.update({
      where: { id: articleId },
      data: updateArticleDto,
      include: { author: { select: { id: true, name: true } } },
    });
    this.logger.log(`Updated article with ID ${articleId}`);
    await this.invalidateArticleLists(
      { ...updatedArticle, permissions: article.permissions },
      article.visibility,
    );
    return mapArticleToDTO(updatedArticle);
  }

  async deleteArticle(id: number, userId: number): Promise<void> {
    const article = await this.prisma.article.findUnique({
      where: { id },
      include: { permissions: { select: { userId: true } } },
    });

    if (!article) {
      throw new NotFoundException(`Article with ID ${id} not found`);
    }

    await this.assertCanModify(id, userId);

    await this.prisma.article.delete({
      where: { id },
    });
    this.logger.log(`Deleted article with ID ${id}`);
    await this.invalidateArticleLists(article);
  }
}
