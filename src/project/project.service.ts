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
import { mapProjectToDTO } from './project.utils';
import { UserEntity } from 'src/user/entities/user.entity';
import { PaginatedResponseDto } from 'src/common/dto/pagination.dto';
import { ProjectResponseDto } from './dto/project-response.dto';
import { ProjectListingFilter } from 'src/types/project-list-filters';
import { ItemPermission } from 'src/types/item-permission';
import { PermissionLevel, Prisma, Visibility } from '@prisma/client';
import {
  ListScope,
  detailAccessFilter,
  listAccessFilter,
} from 'src/common/visibility/visibility';
import { ListCache } from 'src/common/cache/list-cache';

@Injectable()
export class ProjectService {
  private readonly logger: LoggerService = new Logger(ProjectService.name);

  constructor(
    private prisma: PrismaService,
    @Inject(CACHE_MANAGER) private cacheManager: Cache,
  ) {
    this.lists = new ListCache(cacheManager, 'project');
  }

  private readonly lists: ListCache;

  /**
   * Refreshes the cached lists that could show this project: its owner's,
   * the lists of people it is shared with, and everyone's when it is or was
   * public. Call it after any write that changes what a list shows.
   */
  async invalidateProjectLists(
    project: {
      ownerId: number | null;
      visibility: Visibility;
      permissions?: { userId: number }[];
    },
    previousVisibility?: Visibility,
  ) {
    await this.lists.invalidate({
      userIds: [
        project.ownerId,
        ...(project.permissions ?? []).map((p) => p.userId),
      ],
      public:
        project.visibility === Visibility.PUBLIC ||
        previousVisibility === Visibility.PUBLIC,
    });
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
        visibility: createProjectDto.visibility,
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
    await this.invalidateProjectLists(newProject);
    return mapProjectToDTO(newProject);
  }

  async getAllProjects(
    filters: ProjectListingFilter,
    userId: number,
  ): Promise<PaginatedResponseDto<ProjectResponseDto>> {
    const {
      page = 1,
      limit = 10,
      sortBy = 'updatedAt',
      sortOrder = 'desc',
      searchTerm,
      scope = ListScope.ALL,
    } = filters;
    const admin = await this.isAdmin(userId);
    const cacheKey = await this.lists.keyFor({
      userId,
      scope,
      isAdmin: admin,
      params: JSON.stringify(filters),
    });
    const cachedData: PaginatedResponseDto<ProjectResponseDto> | undefined =
      await this.cacheManager.get(cacheKey);

    if (cachedData) {
      this.logger.log(
        `Returning cached projects for filters ${JSON.stringify(filters)}`,
      );
      return cachedData;
    }

    const where: Prisma.ProjectWhereInput = {
      // Projects they own, projects shared with them and, unless the scope
      // is "mine", everyone's public projects; admins see everything
      ...listAccessFilter<Prisma.ProjectWhereInput>(
        [{ ownerId: userId }, { permissions: { some: { userId } } }],
        scope,
        admin,
      ),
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

    const [projects, total] = await Promise.all([
      this.prisma.project.findMany({
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
        where,
        include: {
          tasks: true,
          owner: { select: { id: true, name: true } },
        },
      }),
      this.prisma.project.count({ where }),
    ]);

    const data = projects.map(mapProjectToDTO);
    const totalPages = Math.ceil(total / limit);

    const res: PaginatedResponseDto<ProjectResponseDto> = {
      data,
      meta: {
        page,
        limit,
        total,
        totalPages,
      },
    };

    this.logger.log(
      `Fetched ${projects.length} projects from database (Total: ${total})`,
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
        // Their own, shared with them, or public/unlisted (anyone with the
        // link); admins can view anything
        ...detailAccessFilter<Prisma.ProjectWhereInput>(
          [{ ownerId: userId }, { permissions: { some: { userId } } }],
          admin,
        ),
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

  /**
   * Only the owner or an admin may change who can see a project; people
   * with EDIT access can work on its board but not publish it.
   */
  private async assertCanChangeVisibility(
    ownerId: number | null,
    userId: number,
  ) {
    if (ownerId === userId || (await this.isAdmin(userId))) return;
    throw new ForbiddenException(
      'Only the owner can change who can see this project',
    );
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
      include: { permissions: { select: { userId: true } } },
    });

    if (!existingProject) {
      throw new NotFoundException(`Project with ID ${id} not found`);
    }

    await this.assertCanModify(id, userId);
    if (
      updateProjectDto.visibility &&
      updateProjectDto.visibility !== existingProject.visibility
    ) {
      await this.assertCanChangeVisibility(existingProject.ownerId, userId);
    }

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

    if (!updatedProject) {
      throw new NotFoundException(`Project with ID ${id} not found`);
    }

    await this.invalidateProjectLists(
      { ...updatedProject, permissions: existingProject.permissions },
      existingProject.visibility,
    );

    return mapProjectToDTO(updatedProject);
  }

  async deleteProject(id: number, userId: number): Promise<void> {
    const project = await this.prisma.project.findUnique({
      where: { id },
      include: { permissions: { select: { userId: true } } },
    });

    if (!project) {
      throw new NotFoundException(`Project with ID ${id} not found`);
    }

    await this.assertCanModify(id, userId);

    await this.prisma.project.delete({
      where: { id },
    });
    this.logger.log(`Deleted project with ID ${id}`);
    await this.invalidateProjectLists(project);
  }
}
