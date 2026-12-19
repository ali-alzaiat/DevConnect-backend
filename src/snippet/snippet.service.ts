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
import { PermissionLevel, Prisma, Visibility } from '@prisma/client';
import SnippetResponseDTO from './dto/snippet-response.dto';
import { mapSnippetToDTO } from './snippet.util';
import CreateSnippetDTO from './dto/create-snippet.dto';
import { UpdateSnippetDto } from './dto/update-snippet.dto';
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
export class SnippetService {
  private readonly logger: LoggerService = new Logger(SnippetService.name);
  constructor(
    private prisma: PrismaService,
    @Inject(CACHE_MANAGER) private cacheManager: Cache,
  ) {
    this.lists = new ListCache(cacheManager, 'snippet');
  }

  private readonly lists: ListCache;

  /**
   * Refreshes the cached lists that could show this snippet: its creator's,
   * the lists of people it is shared with, and everyone's when it is or was
   * public. Call it after any write that changes what a list shows.
   */
  async invalidateSnippetLists(
    snippet: {
      creatorId: number | null;
      visibility: Visibility;
      permissions?: { userId: number }[];
    },
    previousVisibility?: Visibility,
  ) {
    await this.lists.invalidate({
      userIds: [
        snippet.creatorId,
        ...(snippet.permissions ?? []).map((p) => p.userId),
      ],
      public:
        snippet.visibility === Visibility.PUBLIC ||
        previousVisibility === Visibility.PUBLIC,
    });
  }

  async getAllSnippets(
    page: number = 1,
    limit: number = 10,
    q?: string,
    userId?: number,
    scope: ListScope = ListScope.ALL,
  ): Promise<PaginatedResponseDto<SnippetResponseDTO>> {
    const admin = await this.isAdmin(userId);
    const cacheKey = await this.lists.keyFor({
      userId,
      scope,
      isAdmin: admin,
      params: `page=${page}&limit=${limit}&q=${q ?? ''}`,
    });
    const cachedData: PaginatedResponseDto<SnippetResponseDTO> | undefined =
      await this.cacheManager.get(cacheKey);

    if (cachedData) {
      this.logger.log(
        `Returning cached snippets for page ${page} with limit ${limit}`,
      );
      return cachedData;
    }

    const where: Prisma.SnippetWhereInput = {
      // Snippets they created, snippets shared with them and, unless the
      // scope is "mine", everyone's public snippets; admins see everything
      ...listAccessFilter<Prisma.SnippetWhereInput>(
        [{ creatorId: userId }, { permissions: { some: { userId } } }],
        scope,
        admin,
      ),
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

    const [snippets, total] = await Promise.all([
      this.prisma.snippet.findMany({
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: Prisma.SortOrder.desc },
        where,
        include: {
          creator: {
            select: { id: true, name: true },
          },
          tags: true,
        },
      }),
      this.prisma.snippet.count({ where }),
    ]);

    const data = snippets.map(mapSnippetToDTO);
    const totalPages = Math.ceil(total / limit);

    const res: PaginatedResponseDto<SnippetResponseDTO> = {
      data,
      meta: {
        page,
        limit,
        total,
        totalPages,
      },
    };

    await this.cacheManager.set(cacheKey, res);

    this.logger.log(`Fetched ${data.length} snippets (Total: ${total})`);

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
   * Only the creator or an admin may change who can see a snippet; people
   * with EDIT access can change its code but not publish it.
   */
  private async assertCanChangeVisibility(
    creatorId: number | null,
    userId: number,
  ) {
    if (creatorId === userId || (await this.isAdmin(userId))) return;
    throw new ForbiddenException(
      'Only the creator can change who can see this snippet',
    );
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
        // Their own, shared with them, or public/unlisted (anyone with the
        // link); admins can view anything
        ...detailAccessFilter<Prisma.SnippetWhereInput>(
          [{ creatorId: userId }, { permissions: { some: { userId } } }],
          admin,
        ),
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
        visibility: snippet.visibility,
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
    await this.invalidateSnippetLists(newSnippet);

    return mapSnippetToDTO(newSnippet);
  }

  async deleteSnippet(id: number, userId: number) {
    const snippet = await this.prisma.snippet.findUnique({
      where: { id },
      include: { permissions: { select: { userId: true } } },
    });

    if (!snippet) {
      throw new NotFoundException(`Snippet with ID ${id} not found`);
    }

    await this.assertCanModify(id, userId);

    await this.prisma.snippet.delete({
      where: { id },
    });
    this.logger.log(`deleted snippet with id ${id}`);
    await this.invalidateSnippetLists(snippet);
  }

  async updateSnippet(
    id: number,
    updateSnippetDto: UpdateSnippetDto,
    userId: number,
  ): Promise<SnippetResponseDTO> {
    const existingSnippet = await this.prisma.snippet.findUnique({
      where: { id },
      include: { permissions: { select: { userId: true } } },
    });

    if (!existingSnippet) {
      throw new NotFoundException(`Snippet with ID ${id} not found`);
    }

    await this.assertCanModify(id, userId);
    if (
      updateSnippetDto.visibility &&
      updateSnippetDto.visibility !== existingSnippet.visibility
    ) {
      await this.assertCanChangeVisibility(existingSnippet.creatorId, userId);
    }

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
          visibility: updateSnippetDto.visibility,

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
    await this.invalidateSnippetLists(
      { ...snippet, permissions: existingSnippet.permissions },
      existingSnippet.visibility,
    );

    return mapSnippetToDTO(snippet);
  }
}
