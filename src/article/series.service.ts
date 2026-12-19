import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  LoggerService,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { CreateSeriesDto } from './dto/create-series.dto';
import { UpdateSeriesDto } from './dto/update-series.dto';
import {
  ArticleSeriesNavDto,
  SeriesResponseDto,
  SeriesSummaryDto,
} from './dto/series-response.dto';

/** Reading order inside a series: explicit order first, then oldest first */
const PART_ORDER: Prisma.ArticleOrderByWithRelationInput[] = [
  { seriesOrder: Prisma.SortOrder.asc },
  { id: Prisma.SortOrder.asc },
];

@Injectable()
export class SeriesService {
  private readonly logger: LoggerService = new Logger(SeriesService.name);

  constructor(private prisma: PrismaService) {}

  private async isAdmin(userId: number): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    return user?.role === 'ADMIN';
  }

  /** Articles the user may read: their own or shared with them (admins: all) */
  private readableArticles(
    userId: number,
    admin: boolean,
  ): Prisma.ArticleWhereInput {
    return admin
      ? {}
      : { OR: [{ authorId: userId }, { permissions: { some: { userId } } }] };
  }

  /** Loads a series and throws unless the user wrote it or is an admin */
  private async getOwnSeries(id: number, userId: number) {
    const series = await this.prisma.articleSeries.findUnique({
      where: { id },
    });
    if (!series) throw new NotFoundException(`Series with ID ${id} not found`);
    if (series.authorId !== userId && !(await this.isAdmin(userId))) {
      throw new ForbiddenException('Only the author can change this series');
    }
    return series;
  }

  /**
   * Checks that an article written by `articleAuthorId` may join the series:
   * a series only holds articles by its own author.
   */
  async assertSeriesFitsArticle(
    seriesId: number,
    articleAuthorId: number | null,
  ): Promise<void> {
    const series = await this.prisma.articleSeries.findUnique({
      where: { id: seriesId },
      select: { authorId: true },
    });
    if (!series) {
      throw new NotFoundException(`Series with ID ${seriesId} not found`);
    }
    if (series.authorId !== articleAuthorId) {
      throw new ForbiddenException(
        "An article can only join a series by the article's author",
      );
    }
  }

  /** The order value that puts a new part at the end of the series */
  async nextPartOrder(seriesId: number): Promise<number> {
    const last = await this.prisma.article.aggregate({
      where: { seriesId },
      _max: { seriesOrder: true },
    });
    return (last._max.seriesOrder ?? 0) + 1;
  }

  async listMine(userId: number): Promise<SeriesSummaryDto[]> {
    const series = await this.prisma.articleSeries.findMany({
      where: { authorId: userId },
      orderBy: { updatedAt: Prisma.SortOrder.desc },
      include: { _count: { select: { articles: true } } },
    });
    return series.map((s) => ({
      id: s.id,
      title: s.title,
      description: s.description ?? undefined,
      articleCount: s._count.articles,
      updatedAt: s.updatedAt,
    }));
  }

  /**
   * Returns the series with the parts the user may read. A series the user
   * can't read any part of is reported as not found, so titles don't leak.
   */
  async getById(id: number, userId: number): Promise<SeriesResponseDto> {
    const admin = await this.isAdmin(userId);
    const series = await this.prisma.articleSeries.findUnique({
      where: { id },
      include: {
        articles: {
          where: this.readableArticles(userId, admin),
          orderBy: PART_ORDER,
          select: { id: true, title: true },
        },
      },
    });
    if (
      !series ||
      (series.articles.length === 0 && series.authorId !== userId && !admin)
    ) {
      throw new NotFoundException(`Series with ID ${id} not found`);
    }
    return {
      id: series.id,
      title: series.title,
      description: series.description ?? undefined,
      authorId: series.authorId,
      articles: series.articles,
    };
  }

  /** Series navigation for one article, or undefined if it has no series */
  async getNavForArticle(
    articleId: number,
    seriesId: number | null,
    userId: number,
    admin: boolean,
  ): Promise<ArticleSeriesNavDto | undefined> {
    if (!seriesId) return undefined;
    const series = await this.prisma.articleSeries.findUnique({
      where: { id: seriesId },
      include: {
        articles: {
          where: this.readableArticles(userId, admin),
          orderBy: PART_ORDER,
          select: { id: true, title: true },
        },
      },
    });
    if (!series) return undefined;
    return {
      id: series.id,
      title: series.title,
      description: series.description ?? undefined,
      authorId: series.authorId,
      articles: series.articles,
      position: series.articles.findIndex((a) => a.id === articleId) + 1,
    };
  }

  async create(
    dto: CreateSeriesDto,
    userId: number,
  ): Promise<SeriesResponseDto> {
    const series = await this.prisma.articleSeries.create({
      data: {
        title: dto.title,
        description: dto.description,
        author: { connect: { id: userId } },
      },
    });
    this.logger.log(`Created series ${series.id}`);
    return {
      id: series.id,
      title: series.title,
      description: series.description ?? undefined,
      authorId: series.authorId,
      articles: [],
    };
  }

  async update(
    id: number,
    dto: UpdateSeriesDto,
    userId: number,
  ): Promise<SeriesResponseDto> {
    await this.getOwnSeries(id, userId);
    await this.prisma.articleSeries.update({ where: { id }, data: dto });
    this.logger.log(`Updated series ${id}`);
    return this.getById(id, userId);
  }

  /** Deletes the series; its articles stay and simply leave the series */
  async remove(id: number, userId: number): Promise<void> {
    await this.getOwnSeries(id, userId);
    await this.prisma.$transaction([
      this.prisma.article.updateMany({
        where: { seriesId: id },
        data: { seriesId: null, seriesOrder: null },
      }),
      this.prisma.articleSeries.delete({ where: { id } }),
    ]);
    this.logger.log(`Deleted series ${id}`);
  }

  /** Sets the reading order. `articleIds` must list every part exactly once. */
  async reorder(
    id: number,
    articleIds: number[],
    userId: number,
  ): Promise<SeriesResponseDto> {
    await this.getOwnSeries(id, userId);
    const parts = await this.prisma.article.findMany({
      where: { seriesId: id },
      select: { id: true },
    });
    const current = new Set(parts.map((p) => p.id));
    if (
      articleIds.length !== current.size ||
      articleIds.some((articleId) => !current.has(articleId))
    ) {
      throw new BadRequestException(
        'articleIds must list every article in the series exactly once',
      );
    }
    await this.prisma.$transaction(
      articleIds.map((articleId, index) =>
        this.prisma.article.update({
          where: { id: articleId },
          data: { seriesOrder: index + 1 },
        }),
      ),
    );
    this.logger.log(`Reordered series ${id}`);
    return this.getById(id, userId);
  }
}
