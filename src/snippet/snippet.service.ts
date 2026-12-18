import { CACHE_MANAGER } from '@nestjs/cache-manager';
import {
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  LoggerService,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { Cache } from 'cache-manager';
import { PermissionLevel, Prisma } from '@prisma/client';
import SnippetResponseDTO from './dto/snippet-response.dto';
import { mapSnippetToDTO, mapSnippetToListItem } from './snippet.util';
import SnippetListItemDto from './dto/snippet-list-item.dto';
import CreateSnippetDTO from './dto/create-snippet.dto';
import { UpdateSnippetDto } from './dto/update-snippet.dto';
import { UserEntity } from 'src/user/entities/user.entity';
import { PaginatedResponseDto } from 'src/common/dto/pagination.dto';
import {
  decodeCursor,
  keysetOrderBy,
  keysetWhere,
  pageMeta,
  takePage,
} from 'src/common/pagination/cursor';

/** Snippets list newest first; id breaks ties between equal timestamps */
const SNIPPET_SORT = 'createdAt';
const SNIPPET_ORDER = 'desc';
import { ItemPermission } from 'src/types/item-permission';

@Injectable()
export class SnippetService {
  private readonly logger: LoggerService = new Logger(SnippetService.name);
  constructor(
    private prisma: PrismaService,
    @Inject(CACHE_MANAGER) private cacheManager: Cache,
  ) {}

  private async getSnippetCacheVersion(): Promise<number> {
    const version = await this.cacheManager.get('snippet_version');
    return (version as number) || 1;
  }

  private async incrementSnippetVersion() {
    const version = await this.getSnippetCacheVersion();
    await this.cacheManager.set('snippet_version', version + 1, 0);
  }

  private async invalidateSnippetCache() {
    await this.incrementSnippetVersion();
  }

  private async getCacheKey(
    page: number,
    limit: number,
    q: string | undefined,
    userId: number,
    cursor?: string,
  ) {
    const version = await this.getSnippetCacheVersion();
    // "list" in the key keeps entries cached in the old full shape from being served
    const position = cursor ? `c_${cursor}` : `page_${page}`;
    return `snippets_list_version_${version}_u${userId}_${position}_limit_${limit}_q_${q ?? ''}`;
  }

  async getAllSnippets(
    page: number = 1,
    limit: number = 10,
    q?: string,
    userId?: number,
    cursor?: string,
  ): Promise<PaginatedResponseDto<SnippetListItemDto>> {
    // Validate the cursor before touching the cache, so a bad one always 400s
    const after = cursor
      ? decodeCursor(cursor, SNIPPET_SORT, SNIPPET_ORDER)
      : undefined;
    const cacheKey = await this.getCacheKey(
      page,
      limit,
      q,
      userId ?? 0,
      cursor,
    );
    const cachedData: PaginatedResponseDto<SnippetListItemDto> | undefined =
      await this.cacheManager.get(cacheKey);

    if (cachedData) {
      this.logger.log(
        `Returning cached snippets for page ${page} with limit ${limit}`,
      );
      return cachedData;
    }

    const where: Prisma.SnippetWhereInput = {
      // Users only see snippets they created or that are shared with them;
      // admins see everything
      ...(userId && (await this.isAdmin(userId))
        ? {}
        : {
            OR: [{ creatorId: userId }, { permissions: { some: { userId } } }],
          }),
      ...(q
        ? {
            AND: [
              {
                OR: [
                  { name: { contains: q } },
                  { description: { contains: q } },
                  { tags: { some: { name: { contains: q } } } },
                ],
              },
            ],
          }
        : {}),
    };

    // With a cursor the query seeks past the last row seen and skips the
    // count; without one it serves page numbers and counts the total
    const [rows, total] = await Promise.all([
      this.prisma.snippet.findMany({
        ...(after ? {} : { skip: (page - 1) * limit }),
        take: limit + 1,
        orderBy: keysetOrderBy(SNIPPET_SORT, SNIPPET_ORDER),
        where: after
          ? { AND: [where, keysetWhere(SNIPPET_SORT, SNIPPET_ORDER, after)] }
          : where,
        // code is read only to build the preview; the response carries the
        // first lines, not the whole file
        select: {
          id: true,
          name: true,
          description: true,
          code: true,
          createdAt: true,
          updatedAt: true,
          tags: { select: { name: true } },
        },
      }),
      after ? undefined : this.prisma.snippet.count({ where }),
    ]);
    const { rows: snippets, nextCursor } = takePage(
      rows,
      limit,
      SNIPPET_SORT,
      SNIPPET_ORDER,
    );
    const data = snippets.map(mapSnippetToListItem);

    const res: PaginatedResponseDto<SnippetListItemDto> = {
      data,
      meta: pageMeta(
        limit,
        nextCursor,
        total === undefined ? undefined : { page, total },
      ),
    };

    await this.cacheManager.set(cacheKey, res);

    this.logger.log(
      `Fetched ${data.length} snippets (Total: ${total ?? 'not counted'})`,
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

  /** Throws unless the user created the snippet, has EDIT access, or is an admin */
  private async assertCanModify(id: number, userId: number) {
    if (await this.isAdmin(userId)) return;
    const snippet = await this.prisma.snippet.findFirst({
      where: {
        id,
        OR: [
          { creatorId: userId },
          { permissions: { some: { userId, level: PermissionLevel.EDIT } } },
        ],
      },
      select: { id: true },
    });
    if (!snippet) {
      throw new ForbiddenException(
        'You do not have permission to modify this snippet',
      );
    }
  }

  async getSnippetById(
    id: number,
    userId?: number,
  ): Promise<SnippetResponseDTO> {
    const admin = await this.isAdmin(userId);
    const snippet = await this.prisma.snippet.findFirst({
      where: {
        id,
        // Users can only view snippets they created or that are shared with
        // them; admins can view anything
        ...(admin
          ? {}
          : {
              OR: [
                { creatorId: userId },
                { permissions: { some: { userId } } },
              ],
            }),
      },
      include: {
        creator: {
          select: { id: true, name: true },
        },
        tags: true,
        permissions: { where: { userId: userId ?? -1 } },
      },
    });

    if (!snippet) {
      this.logger.warn(`Snippet with ID ${id} not found`);
      throw new NotFoundException(`Snippet with ID ${id} not found`);
    }

    this.logger.log(`Fetched snippet with ID ${id}`);
    const permission: ItemPermission = admin
      ? 'ADMIN'
      : snippet.creatorId === userId
        ? 'OWNER'
        : ((snippet.permissions[0]?.level as ItemPermission) ?? 'VIEW');
    return { ...mapSnippetToDTO(snippet), permission };
  }

  async createSnippet(
    snippet: CreateSnippetDTO,
    user: UserEntity,
  ): Promise<SnippetResponseDTO> {
    const newSnippet = await this.prisma.snippet.create({
      data: {
        name: snippet.name,
        code: snippet.code,
        description: snippet.description,
        creator: { connect: { id: user.userId } },
        tags: {
          connectOrCreate: snippet.tags.map((name) => ({
            where: { name },
            create: { name },
          })),
        },
      },
      include: {
        tags: true,
        creator: { select: { id: true, name: true } },
      },
    });

    this.logger.log(`Created new snippet with ID ${newSnippet.id}`);
    await this.invalidateSnippetCache();

    return mapSnippetToDTO(newSnippet);
  }

  async deleteSnippet(id: number, userId: number) {
    const snippet = await this.prisma.snippet.findUnique({
      where: { id },
    });

    if (!snippet) {
      throw new NotFoundException(`Snippet with ID ${id} not found`);
    }

    await this.assertCanModify(id, userId);

    await this.prisma.snippet.delete({
      where: { id },
    });
    this.logger.log(`deleted snippet with id ${id}`);
    await this.invalidateSnippetCache();
  }

  async updateSnippet(
    id: number,
    updateSnippetDto: UpdateSnippetDto,
    userId: number,
  ): Promise<SnippetResponseDTO> {
    const existingSnippet = await this.prisma.snippet.findUnique({
      where: { id },
    });

    if (!existingSnippet) {
      throw new NotFoundException(`Snippet with ID ${id} not found`);
    }

    await this.assertCanModify(id, userId);

    const snippet = await this.prisma.$transaction(async (tx) => {
      if (updateSnippetDto.tags) {
        await tx.snippet.update({
          where: { id },
          data: {
            tags: {
              set: [], // This disconnects all currently linked tags
            },
          },
        });
      }

      return tx.snippet.update({
        where: { id },
        data: {
          name: updateSnippetDto.name,
          code: updateSnippetDto.code,
          description: updateSnippetDto.description,

          // We conditionally add the 'tags' object only if it exists in the DTO
          ...(updateSnippetDto.tags && {
            tags: {
              connectOrCreate: updateSnippetDto.tags.map((name) => ({
                where: { name },
                create: { name },
              })),
            },
          }),
        },
        include: {
          tags: true,
          creator: { select: { id: true, name: true } },
        },
      });
    });

    this.logger.log(`Updated snippet with id ${id}`);
    await this.invalidateSnippetCache();

    return mapSnippetToDTO(snippet);
  }
}
