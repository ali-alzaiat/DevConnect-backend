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
import { mapArticleToDTO, mapArticleToListItem } from './article.util';
import ArticleListItemDto from './dto/article-list-item.dto';
import { createArticleDto } from './dto/create-article.dto';
import { PermissionLevel, Prisma } from '@prisma/client';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Cache } from 'cache-manager';
import { updateArticleDto } from './dto/update-article.dto';
import { UserEntity } from 'src/user/entities/user.entity';
import { PaginatedResponseDto } from 'src/common/dto/pagination.dto';
import { ItemPermission } from 'src/types/item-permission';
import {
  decodeCursor,
  keysetOrderBy,
  keysetWhere,
  pageMeta,
  takePage,
} from 'src/common/pagination/cursor';

/** Articles list newest first; id breaks ties between equal timestamps */
const ARTICLE_SORT = 'createdAt';
const ARTICLE_ORDER = 'desc';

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
    userId?: number,
    cursor?: string,
  ) {
    const version = await this.getArticleVersion();
    // "list" in the key keeps entries cached in the old full shape from being served
    const position = cursor ? `c_${cursor}` : `page_${page}`;
    return `articles_list_v_${version}_u${userId ?? 0}_${position}_limit_${limit}_q_${q ?? ''}`;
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
    cursor?: string,
  ): Promise<PaginatedResponseDto<ArticleListItemDto>> {
    // Validate the cursor before touching the cache, so a bad one always 400s
    const after = cursor
      ? decodeCursor(cursor, ARTICLE_SORT, ARTICLE_ORDER)
      : undefined;
    const cacheKey = await this.getCacheKey(page, limit, q, userId, cursor);
    const cachedData: PaginatedResponseDto<ArticleListItemDto> | undefined =
      await this.cacheManager.get(cacheKey);

    if (cachedData) {
      this.logger.log(
        `Returning cached articles for page ${page} with limit ${limit}`,
      );
      return cachedData;
    }

    const where: Prisma.ArticleWhereInput = {
      // Users only see articles they wrote or that are shared with them;
      // admins see everything
      ...(userId && (await this.isAdmin(userId))
        ? {}
        : {
            OR: [{ authorId: userId }, { permissions: { some: { userId } } }],
          }),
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

    // With a cursor the query seeks past the last row seen and skips the
    // count; without one it serves page numbers and counts the total
    const [rows, total] = await Promise.all([
      this.prisma.article.findMany({
        ...(after ? {} : { skip: (page - 1) * limit }),
        take: limit + 1,
        orderBy: keysetOrderBy(ARTICLE_SORT, ARTICLE_ORDER),
        where: after
          ? { AND: [where, keysetWhere(ARTICLE_SORT, ARTICLE_ORDER, after)] }
          : where,
        // content is read only to build the excerpt and reading time; the
        // response carries neither the full content nor unused columns
        select: {
          id: true,
          title: true,
          description: true,
          content: true,
          createdAt: true,
          updatedAt: true,
          author: { select: { id: true, name: true } },
        },
      }),
      after ? undefined : this.prisma.article.count({ where }),
    ]);
    const { rows: articles, nextCursor } = takePage(
      rows,
      limit,
      ARTICLE_SORT,
      ARTICLE_ORDER,
    );

    const res: PaginatedResponseDto<ArticleListItemDto> = {
      data: articles.map(mapArticleToListItem),
      meta: pageMeta(
        limit,
        nextCursor,
        total === undefined ? undefined : { page, total },
      ),
    };

    await this.cacheManager.set(cacheKey, res);

    this.logger.log(
      `Fetched ${articles.length} articles (Total: ${total ?? 'not counted'})`,
    );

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
        // Users can only view articles they wrote or that are shared with
        // them; admins can view anything
        ...(admin
          ? {}
          : {
              OR: [{ authorId: userId }, { permissions: { some: { userId } } }],
            }),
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

    await this.assertCanModify(articleId, userId);

    const updatedArticle = await this.prisma.article.update({
      where: { id: articleId },
      data: updateArticleDto,
      include: { author: { select: { id: true, name: true } } },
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

    await this.assertCanModify(id, userId);

    await this.prisma.article.delete({
      where: { id },
    });
    this.logger.log(`Deleted article with ID ${id}`);
    await this.invalidateArticlesCache();
  }
}
