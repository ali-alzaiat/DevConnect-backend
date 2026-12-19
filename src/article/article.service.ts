import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  LoggerService,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { PrismaService } from 'src/common/prisma/prisma.service';
import ArticleResponseDto from './dto/article-response.dto';
import { ArticleWithAuthor, mapArticleToDTO } from './article.util';
import { createArticleDto } from './dto/create-article.dto';
import { PermissionLevel, Prisma } from '@prisma/client';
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
import {
  MAX_TAGS_PER_ARTICLE,
  connectOrCreateTags,
  normalizeTag,
} from 'src/common/tags/tags';
import { StorageService } from 'src/common/storage/storage.service';
import { detectImageType } from 'src/common/storage/image-type';
import { readingTimeMinutes } from './reading-time';

/** Largest cover image accepted, in bytes */
export const MAX_COVER_BYTES = 5 * 1024 * 1024;

/** The parts of a multer upload this service reads */
export interface UploadedImage {
  buffer: Buffer;
  size: number;
}

/** Relations every article response needs */
const ARTICLE_INCLUDE = {
  author: { select: { id: true, name: true } },
  tags: { select: { name: true }, orderBy: { name: 'asc' } },
} satisfies Prisma.ArticleInclude;

@Injectable()
export class ArticleService {
  private readonly logger: LoggerService = new Logger(ArticleService.name);
  constructor(
    private prisma: PrismaService,
    @Inject(CACHE_MANAGER) private cacheManager: Cache,
    private storage: StorageService,
  ) {}

  private toDTO(article: ArticleWithAuthor): ArticleResponseDto {
    return mapArticleToDTO(article, (key) => this.storage.urlFor(key));
  }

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
    tag?: string,
  ) {
    const version = await this.getArticleVersion();
    return `articles_v_${version}_u${userId ?? 0}_${scope}_page_${page}_limit_${limit}_q_${q ?? ''}_tag_${tag ?? ''}`;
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
    tag?: string,
  ): Promise<PaginatedResponseDto<ArticleResponseDto>> {
    const tagName = tag ? normalizeTag(tag) : undefined;
    const cacheKey = await this.getCacheKey(
      page,
      limit,
      q,
      userId,
      scope,
      tagName,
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
      // Articles they wrote, articles shared with them and, unless the scope
      // is "mine", everyone's public articles; admins see everything
      ...listAccessFilter<Prisma.ArticleWhereInput>(
        [{ authorId: userId }, { permissions: { some: { userId } } }],
        scope,
        await this.isAdmin(userId),
      ),
      AND: [
        ...(q
          ? [
              {
                OR: [
                  { title: { contains: q } },
                  { description: { contains: q } },
                  { content: { contains: q } },
                ],
              },
            ]
          : []),
        ...(tagName ? [{ tags: { some: { name: tagName } } }] : []),
      ],
    };

    const [articles, total] = await Promise.all([
      this.prisma.article.findMany({
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: Prisma.SortOrder.desc },
        where,
        include: ARTICLE_INCLUDE,
      }),
      this.prisma.article.count({ where }),
    ]);

    const data = articles.map((article) => this.toDTO(article));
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
        ...ARTICLE_INCLUDE,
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
    return { ...this.toDTO(article), permission };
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
        readingTimeMinutes: readingTimeMinutes(article.content),
        visibility: article.visibility,
        author: { connect: { id: user.userId } },
        ...(article.tags && {
          tags: {
            connectOrCreate: connectOrCreateTags(
              article.tags,
              MAX_TAGS_PER_ARTICLE,
            ),
          },
        }),
      },
      include: ARTICLE_INCLUDE,
    });

    this.logger.log(
      `Created article titled "${article.title}" with ID ${newArticle.id}`,
    );

    await this.invalidateArticlesCache();

    return this.toDTO(newArticle);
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
    if (
      updateArticleDto.visibility &&
      updateArticleDto.visibility !== article.visibility
    ) {
      await this.assertCanChangeVisibility(article.authorId, userId);
    }

    const { tags, ...fields } = updateArticleDto;
    const updatedArticle = await this.prisma.article.update({
      where: { id: articleId },
      data: {
        ...fields,
        ...(fields.content !== undefined && {
          readingTimeMinutes: readingTimeMinutes(fields.content),
        }),
        // A tags list replaces the article's tags; leaving it out keeps them
        ...(tags && {
          tags: {
            set: [],
            connectOrCreate: connectOrCreateTags(tags, MAX_TAGS_PER_ARTICLE),
          },
        }),
      },
      include: ARTICLE_INCLUDE,
    });
    this.logger.log(`Updated article with ID ${articleId}`);
    await this.invalidateArticlesCache();
    return this.toDTO(updatedArticle);
  }

  /**
   * Replaces the article's cover image. The file is checked by its bytes,
   * stored under a new random key, and the old file is removed afterwards.
   */
  async setCoverImage(
    articleId: number,
    file: UploadedImage | undefined,
    userId: number,
  ): Promise<ArticleResponseDto> {
    const article = await this.prisma.article.findUnique({
      where: { id: articleId },
      select: { coverImageKey: true },
    });
    if (!article) {
      throw new NotFoundException(`Article with ID ${articleId} not found`);
    }
    await this.assertCanModify(articleId, userId);

    if (!file?.buffer?.length) {
      throw new BadRequestException('Choose an image to upload');
    }
    if (file.size > MAX_COVER_BYTES) {
      throw new PayloadTooLargeException('The image must be 5 MB or smaller');
    }
    const type = detectImageType(file.buffer);
    if (!type) {
      throw new BadRequestException(
        'The cover must be a PNG, JPEG or WebP image',
      );
    }

    const key = await this.storage.saveImage('covers', file.buffer, type);
    let updated: ArticleWithAuthor;
    try {
      updated = await this.prisma.article.update({
        where: { id: articleId },
        data: { coverImageKey: key },
        include: ARTICLE_INCLUDE,
      });
    } catch (error) {
      await this.storage.remove(key);
      throw error;
    }
    await this.storage.remove(article.coverImageKey);
    this.logger.log(`Set cover image of article ${articleId}`);
    await this.invalidateArticlesCache();
    return this.toDTO(updated);
  }

  async removeCoverImage(
    articleId: number,
    userId: number,
  ): Promise<ArticleResponseDto> {
    const article = await this.prisma.article.findUnique({
      where: { id: articleId },
      select: { coverImageKey: true },
    });
    if (!article) {
      throw new NotFoundException(`Article with ID ${articleId} not found`);
    }
    await this.assertCanModify(articleId, userId);

    const updated = await this.prisma.article.update({
      where: { id: articleId },
      data: { coverImageKey: null },
      include: ARTICLE_INCLUDE,
    });
    await this.storage.remove(article.coverImageKey);
    this.logger.log(`Removed cover image of article ${articleId}`);
    await this.invalidateArticlesCache();
    return this.toDTO(updated);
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
    await this.storage.remove(article.coverImageKey);
    this.logger.log(`Deleted article with ID ${id}`);
    await this.invalidateArticlesCache();
  }
}
