import { Prisma } from '@prisma/client';
import { DEFAULT_COLUMNS } from './board.constants';
import { BoardResponseDto } from './dto/board-response.dto';
import {
  fallbackColumnId,
  mapColumnToDTO,
  mapLabelToDTO,
  PROJECT_BOARD_INCLUDE,
  sortBoardTasks,
} from './project.utils';

export type Tx = Prisma.TransactionClient;

/** Gives a project the default columns when it has none */
export async function ensureColumns(tx: Tx, projectId: number) {
  const count = await tx.boardColumn.count({ where: { projectId } });
  if (count > 0) return;
  await tx.boardColumn.createMany({
    data: DEFAULT_COLUMNS.map((c, order) => ({ ...c, order, projectId })),
  });
}

/**
 * Puts tasks that have no column (saved by older code paths) into the first
 * column of their status, after the tasks already there, so every task has a
 * real column before the board is changed.
 */
export async function attachLooseTasks(tx: Tx, projectId: number) {
  const loose = await tx.task.findMany({
    where: { projectId, columnId: null },
    orderBy: [{ order: 'asc' }, { id: 'asc' }],
    select: { id: true, status: true },
  });
  if (loose.length === 0) return;

  await ensureColumns(tx, projectId);
  const columns = await tx.boardColumn.findMany({
    where: { projectId },
    orderBy: [{ order: 'asc' }, { id: 'asc' }],
    select: { id: true, category: true },
  });

  const nextOrder = new Map<number, number>();
  for (const task of loose) {
    const columnId = fallbackColumnId(columns, task.status)!;
    const category = columns.find((c) => c.id === columnId)!.category;
    if (!nextOrder.has(columnId)) {
      const last = await tx.task.aggregate({
        where: { columnId },
        _max: { order: true },
      });
      nextOrder.set(columnId, (last._max.order ?? -1) + 1);
    }
    const order = nextOrder.get(columnId)!;
    nextOrder.set(columnId, order + 1);
    await tx.task.update({
      where: { id: task.id },
      data: { columnId, order, status: category },
    });
  }
}

/** Loads the whole board of a project in board order */
export async function loadBoard(
  tx: Tx,
  projectId: number,
): Promise<BoardResponseDto> {
  const project = await tx.project.findUniqueOrThrow({
    where: { id: projectId },
    include: PROJECT_BOARD_INCLUDE,
  });
  return {
    columns: project.columns.map(mapColumnToDTO),
    labels: project.labels.map(mapLabelToDTO),
    tasks: sortBoardTasks(project.tasks, project.columns),
  };
}
