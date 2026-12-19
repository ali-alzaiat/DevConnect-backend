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
import {
  contentChanged,
  mapRevisionToDTO,
  mapSnippetToDTO,
} from './snippet.util';
import SnippetRevisionDTO from './dto/snippet-revision.dto';
import CreateSnippetDTO from './dto/create-snippet.dto';
import { UpdateSnippetDto } from './dto/update-snippet.dto';
import { UserEntity } from 'src/user/entities/user.entity';
import { PaginatedResponseDto } from 'src/common/dto/pagination.dto';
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
  ) {
    const version = await this.getSnippetCacheVersion();
    return `snippets_version_${version}_u${userId}_page_${page}_limit_${limit}_q_${q ?? ''}`;
  }

  async getAllSnippets(
    page: number = 1,
    limit: number = 10,
    q?: string,
    userId?: number,
  ): Promise<PaginatedResponseDto<SnippetResponseDTO>> {
    const cacheKey = await this.getCacheKey(page, limit, q, userId ?? 0);
    const cachedData: PaginatedResponseDto<SnippetResponseDTO> | undefined =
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
                  { language: { equals: q } },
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
        language: snippet.language ?? null,
        description: snippet.description,
        creator: { connect: { id: user.userId } },
        // Every snippet's history starts with the content it was created with
        revisions: {
          create: {
            number: 1,
            name: snippet.name,
            description: snippet.description,
            code: snippet.code,
            language: snippet.language ?? null,
            author: { connect: { id: user.userId } },
          },
        },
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

      const updated = await tx.snippet.update({
        where: { id },
        data: {
          name: updateSnippetDto.name,
          code: updateSnippetDto.code,
          language: updateSnippetDto.language,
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

      // A save that only changed tags does not make a new version
      if (contentChanged(existingSnippet, updated)) {
        await this.addRevision(tx, updated, userId);
      }
      return updated;
    });

    this.logger.log(`Updated snippet with id ${id}`);
    await this.invalidateSnippetCache();

    return mapSnippetToDTO(snippet);
  }

  /** Stores the snippet's current content as its next version number */
  private async addRevision(
    tx: Prisma.TransactionClient,
    snippet: {
      id: number;
      name: string;
      description: string | null;
      code: string;
      language: string | null;
    },
    authorId: number,
    restoredFrom?: number,
  ) {
    const latest = await tx.snippetRevision.findFirst({
      where: { snippetId: snippet.id },
      orderBy: { number: Prisma.SortOrder.desc },
      select: { number: true },
    });
    await tx.snippetRevision.create({
      data: {
        snippetId: snippet.id,
        number: (latest?.number ?? 0) + 1,
        name: snippet.name,
        description: snippet.description,
        code: snippet.code,
        language: snippet.language,
        restoredFrom: restoredFrom ?? null,
        authorId,
      },
    });
  }

  /**
   * Lists a snippet's saved versions, newest first. Anyone who can open the
   * snippet can read its history.
   */
  async getSnippetRevisions(
    id: number,
    userId: number,
  ): Promise<SnippetRevisionDTO[]> {
    // Throws 404 when the user can't see the snippet
    await this.getSnippetById(id, userId);

    const revisions = await this.prisma.snippetRevision.findMany({
      where: { snippetId: id },
      orderBy: { number: Prisma.SortOrder.desc },
      take: SnippetService.MAX_REVISIONS_LISTED,
      include: { author: { select: { id: true, name: true } } },
    });
    return revisions.map(mapRevisionToDTO);
  }

  /**
   * Puts an older version's content back on the snippet. The restore is saved
   * as a new version, so nothing in the history is lost.
   */
  async restoreSnippetRevision(
    id: number,
    revisionId: number,
    userId: number,
  ): Promise<SnippetResponseDTO> {
    const existing = await this.prisma.snippet.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Snippet with ID ${id} not found`);
    }
    await this.assertCanModify(id, userId);

    const revision = await this.prisma.snippetRevision.findFirst({
      where: { id: revisionId, snippetId: id },
    });
    if (!revision) {
      throw new NotFoundException(
        `Version ${revisionId} of snippet ${id} not found`,
      );
    }

    const snippet = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.snippet.update({
        where: { id },
        data: {
          name: revision.name,
          description: revision.description,
          code: revision.code,
          language: revision.language,
        },
        include: {
          tags: true,
          creator: { select: { id: true, name: true } },
        },
      });
      if (contentChanged(existing, updated)) {
        await this.addRevision(tx, updated, userId, revision.number);
      }
      return updated;
    });

    this.logger.log(
      `Restored snippet ${id} to version ${revision.number} by user ${userId}`,
    );
    await this.invalidateSnippetCache();
    return mapSnippetToDTO(snippet);
  }

  /** The history list shows at most this many versions */
  static readonly MAX_REVISIONS_LISTED = 100;
}
