import {
  Injectable,
  Logger,
  LoggerService,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, TaskStatus } from '@prisma/client';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { ProjectService } from './project.service';
import { MoveTaskDto } from './dto/move-task.dto';
import { Task, TaskStatusEnum } from './entities/task.entity';
import { attachLooseTasks, ensureColumns, loadBoard } from './board.utils';

@Injectable()
export class TaskMoveService {
  private readonly logger: LoggerService = new Logger(TaskMoveService.name);

  constructor(
    private prisma: PrismaService,
    private projectService: ProjectService,
  ) {}

  /**
   * Moves a task to a column at position `index` and renumbers the columns it
   * left and entered, so every column stays numbered 0..n-1 without gaps.
   * The task takes the status its new column counts as. Returns all of the
   * project's tasks in board order.
   */
  async moveTask(
    projectId: number,
    taskId: number,
    { columnId, status, index }: MoveTaskDto,
    userId: number,
  ): Promise<Task[]> {
    await this.projectService.assertCanModify(projectId, userId);

    const board = await this.prisma.$transaction(async (tx) => {
      const exists = await tx.task.findFirst({
        where: { id: taskId, projectId },
        select: { id: true },
      });
      if (!exists) {
        throw new NotFoundException(
          `Task with ID ${taskId} not found in project ${projectId}`,
        );
      }
      await ensureColumns(tx, projectId);
      await attachLooseTasks(tx, projectId);

      const task = await tx.task.findUniqueOrThrow({
        where: { id: taskId },
        select: { id: true, columnId: true },
      });
      const target = await this.findTargetColumn(
        tx,
        projectId,
        columnId,
        status,
      );
      const sourceId = task.columnId!;

      const columnTasks = await tx.task.findMany({
        where: {
          projectId,
          columnId: { in: [...new Set([sourceId, target.id])] },
          id: { not: taskId },
        },
        orderBy: [{ order: 'asc' }, { id: 'asc' }],
        select: { id: true, columnId: true, order: true },
      });

      const targetTasks = columnTasks.filter((t) => t.columnId === target.id);
      const position = Math.min(index, targetTasks.length);
      targetTasks.splice(position, 0, {
        id: taskId,
        columnId: target.id,
        order: -1,
      });
      const sourceTasks =
        sourceId === target.id
          ? []
          : columnTasks.filter((t) => t.columnId === sourceId);

      // Renumber both columns, writing only rows whose position changed
      const renumbered = [
        ...targetTasks.map((t, i) => ({ ...t, newOrder: i })),
        ...sourceTasks.map((t, i) => ({ ...t, newOrder: i })),
      ];
      await Promise.all(
        renumbered
          .filter((t) => t.id === taskId || t.order !== t.newOrder)
          .map((t) =>
            tx.task.update({
              where: { id: t.id },
              data:
                t.id === taskId
                  ? {
                      columnId: target.id,
                      status: target.category,
                      order: t.newOrder,
                    }
                  : { order: t.newOrder },
            }),
          ),
      );

      return loadBoard(tx, projectId);
    });

    this.logger.log(
      `Moved task ${taskId} of project ${projectId} to column ${columnId ?? status} at ${index}`,
    );
    await this.projectService.invalidateProjectsCache();
    return board.tasks;
  }

  /** The column named by id, or else the first column of `status` */
  private async findTargetColumn(
    tx: Prisma.TransactionClient,
    projectId: number,
    columnId: number | undefined,
    status: TaskStatusEnum | undefined,
  ) {
    const column = await tx.boardColumn.findFirst({
      where:
        columnId !== undefined
          ? { id: columnId, projectId }
          : { projectId, category: status as TaskStatus },
      orderBy: [{ order: 'asc' }, { id: 'asc' }],
    });
    if (!column) {
      throw new NotFoundException(
        columnId !== undefined
          ? `Column with ID ${columnId} not found in project ${projectId}`
          : `No column with status ${status} in project ${projectId}`,
      );
    }
    return column;
  }
}
