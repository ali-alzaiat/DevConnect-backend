import {
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  LoggerService,
  NotFoundException,
} from '@nestjs/common';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Cache } from 'cache-manager';
import {
  countTasks,
  mapProjectToDTO,
  mapProjectToListItem,
} from './project.utils';
import { ProjectListItemDto } from './dto/project-list-item.dto';
import { UserEntity } from 'src/user/entities/user.entity';
import { PaginatedResponseDto } from 'src/common/dto/pagination.dto';
import { ProjectResponseDto } from './dto/project-response.dto';
import { ProjectListingFilter } from 'src/types/project-list-filters';
import { ItemPermission } from 'src/types/item-permission';
import { PermissionLevel } from '@prisma/client';
import {
  decodeCursor,
  keysetOrderBy,
  keysetWhere,
  pageMeta,
  takePage,
} from 'src/common/pagination/cursor';

@Injectable()
export class ProjectService {
  private readonly logger: LoggerService = new Logger(ProjectService.name);

  constructor(
    private prisma: PrismaService,
    @Inject(CACHE_MANAGER) private cacheManager: Cache,
  ) {}

  private async getCacheKey(
    filters: ProjectListingFilter,
    userId: number,
  ): Promise<string> {
    const version = await this.getProjectCacheVersion();
    // "list" in the key keeps entries cached in the old full shape from being served
    return `projects_list_v${version}_u${userId}_${JSON.stringify(filters)}`;
  }

  // Helper to get the current version
  private async getProjectCacheVersion(): Promise<number> {
    const version = await this.cacheManager.get('project_version');
    return (version as number) || 1;
  }

  // Helper to bump version
  private async incrementProjectCacheVersion() {
    const version = await this.getProjectCacheVersion();
    // Set version in all stores
    await this.cacheManager.set('project_version', version + 1, 0); // 0 = infinite TTL
  }

  async invalidateProjectsCache() {
    await this.incrementProjectCacheVersion();
  }

  async createProject(
    createProjectDto: CreateProjectDto,
    user: UserEntity,
  ): Promise<ProjectResponseDto> {
    this.logger.log(
      'Creating a new project with title: ' + createProjectDto.title,
    );
    const newProject = await this.prisma.project.create({
      data: {
        title: createProjectDto.title,
        description: createProjectDto.description,
        tasks: {
          create:
            createProjectDto.tasks?.map((task) => ({
              title: task.title,
              description: task.description,
              dueDate: task.dueDate,
              status: task.status,
            })) || [],
        },
        owner: { connect: { id: user.userId } },
      },
      include: {
        tasks: true,
        owner: { select: { id: true, name: true } },
      },
    });
    this.logger.log(
      'Project created successfully with title: ' + newProject.title,
    );
    await this.invalidateProjectsCache();
    return mapProjectToDTO(newProject);
  }

  async getAllProjects(
    filters: ProjectListingFilter,
    userId: number,
  ): Promise<PaginatedResponseDto<ProjectListItemDto>> {
    const {
      page = 1,
      limit = 10,
      sortBy = 'updatedAt',
      sortOrder = 'desc',
      searchTerm,
      cursor,
    } = filters;
    // Validate the cursor before touching the cache, so a bad one always 400s
    const after = cursor ? decodeCursor(cursor, sortBy, sortOrder) : undefined;
    const cacheKey = await this.getCacheKey(filters, userId);
    const cachedData: PaginatedResponseDto<ProjectListItemDto> | undefined =
      await this.cacheManager.get(cacheKey);

    if (cachedData) {
      this.logger.log(
        `Returning cached projects for filters ${JSON.stringify(filters)}`,
      );
      return cachedData;
    }

    const where = {
      // Users only see projects they own or that are shared with them;
      // admins see everything
      ...((await this.isAdmin(userId))
        ? {}
        : { OR: [{ ownerId: userId }, { permissions: { some: { userId } } }] }),
      ...(searchTerm
        ? {
            AND: [
              {
                OR: [
                  { title: { contains: searchTerm } },
                  { description: { contains: searchTerm } },
                ],
              },
            ],
          }
        : {}),
    };

    // With a cursor the query seeks past the last row seen and skips the
    // count; without one it serves page numbers and counts the total
    const [rows, total] = await Promise.all([
      this.prisma.project.findMany({
        ...(after ? {} : { skip: (page - 1) * limit }),
        take: limit + 1,
        orderBy: keysetOrderBy(sortBy, sortOrder),
        where: after
          ? { AND: [where, keysetWhere(sortBy, sortOrder, after)] }
          : where,
        select: {
          id: true,
          title: true,
          description: true,
          createdAt: true,
          updatedAt: true,
          owner: { select: { id: true, name: true } },
        },
      }),
      after ? undefined : this.prisma.project.count({ where }),
    ]);
    const { rows: projects, nextCursor } = takePage(
      rows,
      limit,
      sortBy,
      sortOrder,
    );

    // Cards only show how many tasks sit in each column, so count them in
    // one grouped query instead of loading every task of every project
    const taskGroups = projects.length
      ? await this.prisma.task.groupBy({
          by: ['projectId', 'status'],
          where: { projectId: { in: projects.map((p) => p.id) } },
          _count: { _all: true },
        })
      : [];
    const data = projects.map((project) =>
      mapProjectToListItem(
        project,
        countTasks(taskGroups.filter((g) => g.projectId === project.id)),
      ),
    );
    const res: PaginatedResponseDto<ProjectListItemDto> = {
      data,
      meta: pageMeta(
        limit,
        nextCursor,
        total === undefined ? undefined : { page, total },
      ),
    };

    this.logger.log(
      `Fetched ${projects.length} projects from database (Total: ${total ?? 'not counted'})`,
    );
    await this.cacheManager.set(cacheKey, res);
    return res;
  }

  private async isAdmin(userId: number): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    return user?.role === 'ADMIN';
  }

  async getProjectById(
    id: number,
    userId: number,
  ): Promise<ProjectResponseDto> {
    const admin = await this.isAdmin(userId);
    const project = await this.prisma.project.findFirst({
      where: {
        id,
        // Users can only view projects they own or that are shared with
        // them; admins can view anything
        ...(admin
          ? {}
          : {
              OR: [{ ownerId: userId }, { permissions: { some: { userId } } }],
            }),
      },
      include: {
        tasks: true,
        owner: { select: { id: true, name: true } },
        permissions: { where: { userId } },
      },
    });
    if (!project) {
      this.logger.warn(`Project with ID ${id} not found or not accessible`);
      throw new NotFoundException(`Project with ID ${id} not found`);
    }
    this.logger.log(`Fetched project with ID ${id}`);
    const permission: ItemPermission = admin
      ? 'ADMIN'
      : project.ownerId === userId
        ? 'OWNER'
        : ((project.permissions[0]?.level as ItemPermission) ?? 'VIEW');
    return { ...mapProjectToDTO(project), permission };
  }

  /** Throws unless the user owns the project, has EDIT access, or is an admin */
  private async assertCanModify(id: number, userId: number) {
    const admin = await this.isAdmin(userId);
    if (admin) return;
    const project = await this.prisma.project.findFirst({
      where: {
        id,
        OR: [
          { ownerId: userId },
          { permissions: { some: { userId, level: PermissionLevel.EDIT } } },
        ],
      },
      select: { id: true },
    });
    if (!project) {
      throw new ForbiddenException(
        'You do not have permission to modify this project',
      );
    }
  }

  async update(id: number, updateProjectDto: UpdateProjectDto, userId: number) {
    this.logger.log(`Updating project with ID: ${id}`);

    const existingProject = await this.prisma.project.findUnique({
      where: { id },
    });

    if (!existingProject) {
      throw new NotFoundException(`Project with ID ${id} not found`);
    }

    await this.assertCanModify(id, userId);

    const { tasks, ...projectData } = updateProjectDto;

    const updatedProject = await this.prisma.$transaction(async (tx) => {
      await tx.project.update({
        where: { id },
        data: projectData,
        include: { tasks: true },
      });

      if (tasks) {
        const tasksToUpdate = tasks.filter((t) => t.id);
        const tasksToCreate = tasks.filter((t) => !t.id);

        const incomingIds: number[] = tasksToUpdate.map((t) => t.id!);
        await tx.task.deleteMany({
          where: {
            projectId: id,
            id: { notIn: incomingIds },
          },
        });

        await Promise.all(
          tasksToUpdate.map((task) =>
            tx.task.update({
              where: { id: task.id },
              data: {
                title: task.title,
                description: task.description,
                status: task.status,
                dueDate: task.dueDate,
              },
            }),
          ),
        );

        if (tasksToCreate.length > 0) {
          await tx.task.createMany({
            data: tasksToCreate.map((task) => ({
              ...task,
              projectId: id,
            })),
          });
        }
      }

      return tx.project.findUnique({
        where: { id },
        include: {
          tasks: true,
          owner: { select: { id: true, name: true } },
        },
      });
    });

    await this.invalidateProjectsCache();

    if (!updatedProject) {
      throw new NotFoundException(`Project with ID ${id} not found`);
    }

    return mapProjectToDTO(updatedProject);
  }

  async deleteProject(id: number, userId: number): Promise<void> {
    const project = await this.prisma.project.findUnique({
      where: { id },
    });

    if (!project) {
      throw new NotFoundException(`Project with ID ${id} not found`);
    }

    await this.assertCanModify(id, userId);

    await this.prisma.project.delete({
      where: { id },
    });
    this.logger.log(`Deleted project with ID ${id}`);
    await this.invalidateProjectsCache();
  }
}
