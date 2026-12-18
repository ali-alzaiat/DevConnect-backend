import {
  BadRequestException,
  Injectable,
  Logger,
  LoggerService,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { ProjectService } from './project.service';
import { ProjectMemberService } from './project-member.service';
import { CreateTaskDto } from './dto/create-task.dto';
import { Task } from './entities/task.entity';
import { mapTaskToDTO, TASK_WITH_ASSIGNEE } from './project.utils';

@Injectable()
export class TaskService {
  private readonly logger: LoggerService = new Logger(TaskService.name);

  constructor(
    private prisma: PrismaService,
    private projectService: ProjectService,
    private projectMemberService: ProjectMemberService,
  ) {}

  /** Adds a task to a project the user owns, can edit, or administers */
  async createTask(
    projectId: number,
    createTaskDto: CreateTaskDto,
    userId: number,
  ): Promise<Task> {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true },
    });
    if (!project) {
      throw new NotFoundException(`Project with ID ${projectId} not found`);
    }

    await this.projectService.assertCanModify(projectId, userId);

    const assigneeId = createTaskDto.assigneeId ?? null;
    if (
      assigneeId !== null &&
      !(await this.projectMemberService.isMember(projectId, assigneeId))
    ) {
      throw new BadRequestException([
        'Assignee must be a member of this project',
      ]);
    }

    const [task] = await this.prisma.$transaction([
      this.prisma.task.create({
        data: {
          title: createTaskDto.title,
          description: createTaskDto.description,
          dueDate: createTaskDto.dueDate,
          status: createTaskDto.status,
          priority: createTaskDto.priority,
          type: createTaskDto.type,
          ...(assigneeId !== null && {
            assignee: { connect: { id: assigneeId } },
          }),
          project: { connect: { id: projectId } },
        },
        ...TASK_WITH_ASSIGNEE,
      }),
      // Touch the project so it moves up in "recently updated" lists
      this.prisma.project.update({
        where: { id: projectId },
        data: { updatedAt: new Date() },
      }),
    ]);
    await this.projectService.invalidateProjectsCache();

    this.logger.log(`Created task ${task.id} in project ${projectId}`);
    return mapTaskToDTO(task);
  }
}
