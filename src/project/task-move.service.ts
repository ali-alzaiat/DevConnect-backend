import {
  Injectable,
  Logger,
  LoggerService,
  NotFoundException,
} from '@nestjs/common';
import { TaskStatus } from '@prisma/client';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { ProjectService } from './project.service';
import { MoveTaskDto } from './dto/move-task.dto';
import { Task } from './entities/task.entity';
import { mapProjectToDTO } from './project.utils';

@Injectable()
export class TaskMoveService {
  private readonly logger: LoggerService = new Logger(TaskMoveService.name);

  constructor(
    private prisma: PrismaService,
    private projectService: ProjectService,
  ) {}

  /**
   * Moves a task to `status` at position `index` and renumbers the columns it
   * left and entered, so every column stays numbered 0..n-1 without gaps.
   * Returns all of the project's tasks in board order.
   */
  async moveTask(
    projectId: number,
    taskId: number,
    { status, index }: MoveTaskDto,
    userId: number,
  ): Promise<Task[]> {
    await this.projectService.assertCanModify(projectId, userId);

    const project = await this.prisma.$transaction(async (tx) => {
      const task = await tx.task.findFirst({
        where: { id: taskId, projectId },
        select: { id: true, status: true },
      });
      if (!task) {
        throw new NotFoundException(
          `Task with ID ${taskId} not found in project ${projectId}`,
        );
      }

      const targetStatus = status as TaskStatus;
      const columns =
        task.status === targetStatus
          ? [targetStatus]
          : [task.status, targetStatus];
      const columnTasks = await tx.task.findMany({
        where: { projectId, status: { in: columns }, id: { not: taskId } },
        orderBy: [{ order: 'asc' }, { id: 'asc' }],
        select: { id: true, status: true, order: true },
      });

      const target = columnTasks.filter((t) => t.status === targetStatus);
      const position = Math.min(index, target.length);
      target.splice(position, 0, {
        id: taskId,
        status: targetStatus,
        order: -1,
      });

      const source =
        task.status === targetStatus
          ? []
          : columnTasks.filter((t) => t.status === task.status);

      // Renumber both columns, writing only rows whose position changed
      const renumbered = [
        ...target.map((t, i) => ({ ...t, newOrder: i })),
        ...source.map((t, i) => ({ ...t, newOrder: i })),
      ];
      const updates = renumbered
        .filter((t) => t.id === taskId || t.order !== t.newOrder)
        .map((t) =>
          tx.task.update({
            where: { id: t.id },
            data:
              t.id === taskId
                ? { status: targetStatus, order: t.newOrder }
                : { order: t.newOrder },
          }),
        );
      await Promise.all(updates);

      return tx.project.findUniqueOrThrow({
        where: { id: projectId },
        include: {
          tasks: true,
          owner: { select: { id: true, name: true } },
        },
      });
    });

    this.logger.log(
      `Moved task ${taskId} of project ${projectId} to ${status} at ${index}`,
    );
    await this.projectService.invalidateProjectsCache();
    return mapProjectToDTO(project).tasks;
  }
}
