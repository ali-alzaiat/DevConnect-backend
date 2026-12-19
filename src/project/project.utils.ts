import {
  BoardColumn as PrismaBoardColumn,
  Label as PrismaLabel,
  Prisma,
  Project,
  Task as PrismaTask,
  TaskStatus,
  User,
} from '@prisma/client';
import { Task, TaskStatusEnum } from './entities/task.entity';
import { BoardColumn } from './entities/board-column.entity';
import { Label } from './entities/label.entity';
import { ProjectResponseDto } from './dto/project-response.dto';

/** Prisma include that loads everything the board shows */
export const PROJECT_BOARD_INCLUDE = {
  tasks: {
    include: {
      assignee: { select: { id: true, name: true } },
      labels: { select: { labelId: true } },
    },
  },
  owner: { select: { id: true, name: true } },
  columns: { orderBy: [{ order: 'asc' }, { id: 'asc' }] },
  labels: { orderBy: { name: 'asc' } },
} satisfies Prisma.ProjectInclude;

export type BoardTask = PrismaTask & {
  assignee?: Pick<User, 'id' | 'name'> | null;
  labels?: { labelId: number }[];
};

type ProjectWithBoard = Project & {
  owner: Pick<User, 'id' | 'name'> | null;
  tasks: BoardTask[];
  columns?: PrismaBoardColumn[];
  labels?: PrismaLabel[];
};

/**
 * The column a task without one shows in: the first column of its status,
 * or the first column when no column has that status.
 */
export function fallbackColumnId(
  columns: Pick<PrismaBoardColumn, 'id' | 'category'>[],
  status: TaskStatus,
): number | undefined {
  return (columns.find((c) => c.category === status) ?? columns[0])?.id;
}

export function mapColumnToDTO(column: PrismaBoardColumn): BoardColumn {
  return {
    id: column.id,
    name: column.name,
    category: column.category as TaskStatusEnum,
    order: column.order,
  };
}

export function mapLabelToDTO(label: PrismaLabel): Label {
  return { id: label.id, name: label.name, color: label.color };
}

export function mapTaskToDTO(
  task: BoardTask,
  columns: Pick<PrismaBoardColumn, 'id' | 'category'>[] = [],
): Task {
  return {
    id: task.id,
    title: task.title,
    description: task.description ?? undefined,
    dueDate: task.dueDate,
    status: task.status as TaskStatusEnum,
    order: task.order,
    columnId: task.columnId ?? fallbackColumnId(columns, task.status),
    labelIds: task.labels?.map((l) => l.labelId) ?? [],
    priority: task.priority,
    assignee: task.assignee ?? null,
  };
}

/** Tasks in board order: by column, then position, oldest first on ties */
export function sortBoardTasks(
  tasks: BoardTask[],
  columns: Pick<PrismaBoardColumn, 'id' | 'category'>[] = [],
): Task[] {
  return tasks
    .map((task) => mapTaskToDTO(task, columns))
    .sort((a, b) => a.order! - b.order! || a.id! - b.id!);
}

export function mapProjectToDTO(project: ProjectWithBoard): ProjectResponseDto {
  return {
    id: project.id,
    title: project.title,
    description: project.description ?? undefined,
    owner: project.owner,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    tasks: sortBoardTasks(project.tasks, project.columns),
    ...(project.columns
      ? { columns: project.columns.map(mapColumnToDTO) }
      : {}),
    ...(project.labels ? { labels: project.labels.map(mapLabelToDTO) } : {}),
  };
}
