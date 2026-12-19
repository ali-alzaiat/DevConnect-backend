import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  LoggerService,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, TaskStatus } from '@prisma/client';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { ProjectService } from './project.service';
import {
  MAX_COLUMNS_PER_PROJECT,
  MAX_LABELS_PER_PROJECT,
} from './board.constants';
import { CreateColumnDto } from './dto/create-column.dto';
import { UpdateColumnDto } from './dto/update-column.dto';
import { ReorderColumnsDto } from './dto/reorder-columns.dto';
import { CreateLabelDto } from './dto/create-label.dto';
import { UpdateLabelDto } from './dto/update-label.dto';
import { BoardResponseDto } from './dto/board-response.dto';
import { attachLooseTasks, ensureColumns, loadBoard, Tx } from './board.utils';

/**
 * Board setup for a project: its columns (add, rename, reorder, delete) and
 * its labels. Every change needs edit access and returns the whole board.
 */
@Injectable()
export class BoardService {
  private readonly logger: LoggerService = new Logger(BoardService.name);

  constructor(
    private prisma: PrismaService,
    private projectService: ProjectService,
  ) {}

  /** Checks access, runs `change` in a transaction and returns the board */
  private async change(
    projectId: number,
    userId: number,
    change: (tx: Tx) => Promise<void>,
  ): Promise<BoardResponseDto> {
    await this.projectService.assertCanModify(projectId, userId);
    const board = await this.prisma.$transaction(async (tx) => {
      await ensureColumns(tx, projectId);
      await change(tx);
      return loadBoard(tx, projectId);
    });
    await this.projectService.invalidateProjectsCache();
    return board;
  }

  private async findColumn(tx: Tx, projectId: number, columnId: number) {
    const column = await tx.boardColumn.findFirst({
      where: { id: columnId, projectId },
    });
    if (!column) {
      throw new NotFoundException(
        `Column with ID ${columnId} not found in project ${projectId}`,
      );
    }
    return column;
  }

  private async assertUniqueColumnName(
    tx: Tx,
    projectId: number,
    name: string,
    exceptId?: number,
  ) {
    const columns = await tx.boardColumn.findMany({
      where: { projectId, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { name: true },
    });
    const lower = name.toLowerCase();
    if (columns.some((c) => c.name.toLowerCase() === lower)) {
      throw new ConflictException(`A column named "${name}" already exists`);
    }
  }

  createColumn(projectId: number, dto: CreateColumnDto, userId: number) {
    return this.change(projectId, userId, async (tx) => {
      const count = await tx.boardColumn.count({ where: { projectId } });
      if (count >= MAX_COLUMNS_PER_PROJECT) {
        throw new BadRequestException(
          `A board can have at most ${MAX_COLUMNS_PER_PROJECT} columns`,
        );
      }
      await this.assertUniqueColumnName(tx, projectId, dto.name);
      await tx.boardColumn.create({
        data: {
          name: dto.name,
          category: (dto.category as TaskStatus) ?? TaskStatus.TO_DO,
          order: count,
          projectId,
        },
      });
      this.logger.log(`Added column to project ${projectId}`);
    });
  }

  updateColumn(
    projectId: number,
    columnId: number,
    dto: UpdateColumnDto,
    userId: number,
  ) {
    return this.change(projectId, userId, async (tx) => {
      const column = await this.findColumn(tx, projectId, columnId);
      if (dto.name !== undefined) {
        await this.assertUniqueColumnName(tx, projectId, dto.name, columnId);
      }
      const category = dto.category as TaskStatus | undefined;
      await tx.boardColumn.update({
        where: { id: columnId },
        data: { name: dto.name, category },
      });
      // Tasks take the status of the column they sit in
      if (category && category !== column.category) {
        await attachLooseTasks(tx, projectId);
        await tx.task.updateMany({
          where: { columnId },
          data: { status: category },
        });
      }
      this.logger.log(`Updated column ${columnId} of project ${projectId}`);
    });
  }

  reorderColumns(projectId: number, dto: ReorderColumnsDto, userId: number) {
    return this.change(projectId, userId, async (tx) => {
      const columns = await tx.boardColumn.findMany({
        where: { projectId },
        select: { id: true },
      });
      const ids = new Set(columns.map((c) => c.id));
      const given = new Set(dto.columnIds);
      if (
        given.size !== dto.columnIds.length ||
        given.size !== ids.size ||
        dto.columnIds.some((id) => !ids.has(id))
      ) {
        throw new BadRequestException(
          'columnIds must list every column of the project exactly once',
        );
      }
      await Promise.all(
        dto.columnIds.map((id, order) =>
          tx.boardColumn.update({ where: { id }, data: { order } }),
        ),
      );
      this.logger.log(`Reordered columns of project ${projectId}`);
    });
  }

  deleteColumn(
    projectId: number,
    columnId: number,
    moveTasksTo: number | undefined,
    userId: number,
  ) {
    return this.change(projectId, userId, async (tx) => {
      await this.findColumn(tx, projectId, columnId);
      const count = await tx.boardColumn.count({ where: { projectId } });
      if (count <= 1) {
        throw new BadRequestException("A board's last column can't be deleted");
      }
      await attachLooseTasks(tx, projectId);

      const tasks = await tx.task.findMany({
        where: { columnId },
        orderBy: [{ order: 'asc' }, { id: 'asc' }],
        select: { id: true },
      });
      if (tasks.length > 0) {
        if (moveTasksTo === undefined) {
          throw new BadRequestException(
            'This column has tasks. Choose a column to move them to (moveTasksTo).',
          );
        }
        if (moveTasksTo === columnId) {
          throw new BadRequestException(
            'Tasks must move to a different column',
          );
        }
        const target = await this.findColumn(tx, projectId, moveTasksTo);
        const last = await tx.task.aggregate({
          where: { columnId: target.id },
          _max: { order: true },
        });
        const start = (last._max.order ?? -1) + 1;
        await Promise.all(
          tasks.map((task, i) =>
            tx.task.update({
              where: { id: task.id },
              data: {
                columnId: target.id,
                status: target.category,
                order: start + i,
              },
            }),
          ),
        );
      }

      await tx.boardColumn.delete({ where: { id: columnId } });
      // Close the gap the column left
      const rest = await tx.boardColumn.findMany({
        where: { projectId },
        orderBy: [{ order: 'asc' }, { id: 'asc' }],
        select: { id: true, order: true },
      });
      await Promise.all(
        rest
          .map((c, order) => ({ ...c, newOrder: order }))
          .filter((c) => c.order !== c.newOrder)
          .map((c) =>
            tx.boardColumn.update({
              where: { id: c.id },
              data: { order: c.newOrder },
            }),
          ),
      );
      this.logger.log(`Deleted column ${columnId} of project ${projectId}`);
    });
  }

  private async findLabel(tx: Tx, projectId: number, labelId: number) {
    const label = await tx.label.findFirst({
      where: { id: labelId, projectId },
    });
    if (!label) {
      throw new NotFoundException(
        `Label with ID ${labelId} not found in project ${projectId}`,
      );
    }
    return label;
  }

  /** Turns the unique-name violation into a readable 409 */
  private async withUniqueLabelName(name: string, write: () => Promise<void>) {
    try {
      await write();
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(`A label named "${name}" already exists`);
      }
      throw error;
    }
  }

  createLabel(projectId: number, dto: CreateLabelDto, userId: number) {
    return this.change(projectId, userId, async (tx) => {
      const count = await tx.label.count({ where: { projectId } });
      if (count >= MAX_LABELS_PER_PROJECT) {
        throw new BadRequestException(
          `A project can have at most ${MAX_LABELS_PER_PROJECT} labels`,
        );
      }
      await this.withUniqueLabelName(dto.name, async () => {
        await tx.label.create({ data: { ...dto, projectId } });
      });
      this.logger.log(`Added label to project ${projectId}`);
    });
  }

  updateLabel(
    projectId: number,
    labelId: number,
    dto: UpdateLabelDto,
    userId: number,
  ) {
    return this.change(projectId, userId, async (tx) => {
      await this.findLabel(tx, projectId, labelId);
      await this.withUniqueLabelName(dto.name ?? '', async () => {
        await tx.label.update({ where: { id: labelId }, data: dto });
      });
      this.logger.log(`Updated label ${labelId} of project ${projectId}`);
    });
  }

  deleteLabel(projectId: number, labelId: number, userId: number) {
    return this.change(projectId, userId, async (tx) => {
      await this.findLabel(tx, projectId, labelId);
      // TaskLabel rows go with it (onDelete: Cascade)
      await tx.label.delete({ where: { id: labelId } });
      this.logger.log(`Deleted label ${labelId} of project ${projectId}`);
    });
  }

  setTaskLabels(
    projectId: number,
    taskId: number,
    labelIds: number[],
    userId: number,
  ) {
    return this.change(projectId, userId, async (tx) => {
      const task = await tx.task.findFirst({
        where: { id: taskId, projectId },
        select: { id: true },
      });
      if (!task) {
        throw new NotFoundException(
          `Task with ID ${taskId} not found in project ${projectId}`,
        );
      }
      const unique = [...new Set(labelIds)];
      const found = await tx.label.count({
        where: { projectId, id: { in: unique } },
      });
      if (found !== unique.length) {
        throw new BadRequestException(
          'Every label must belong to this project',
        );
      }
      await tx.taskLabel.deleteMany({ where: { taskId } });
      if (unique.length > 0) {
        await tx.taskLabel.createMany({
          data: unique.map((labelId) => ({ taskId, labelId })),
        });
      }
      this.logger.log(`Set ${unique.length} labels on task ${taskId}`);
    });
  }
}
