import { Project, Task, User } from '@prisma/client';
import { TaskStatusEnum } from './entities/task.entity';
import { ProjectResponseDto } from './dto/project-response.dto';
import { ProjectListItemDto, TaskCountsDto } from './dto/project-list-item.dto';

export function mapProjectToDTO(
  project: Project & { owner: Pick<User, 'id' | 'name'> | null; tasks: Task[] },
): ProjectResponseDto {
  return {
    id: project.id,
    title: project.title,
    description: project.description ?? undefined,
    owner: project.owner,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    tasks: project.tasks.map((task) => ({
      id: task.id,
      title: task.title,
      description: task.description ?? undefined,
      dueDate: task.dueDate,
      status: task.status as TaskStatusEnum,
      projectId: task.projectId,
    })),
  };
}

export type ProjectForList = Pick<
  Project,
  'id' | 'title' | 'description' | 'createdAt' | 'updatedAt'
> & { owner: Pick<User, 'id' | 'name'> | null };

/** Counts tasks by status from `groupBy` rows of one project. */
export function countTasks(
  rows: { status: string; _count: { _all: number } }[],
): TaskCountsDto {
  const counts = { todo: 0, inProgress: 0, done: 0, total: 0 };
  for (const row of rows) {
    const n = row._count._all;
    counts.total += n;
    if (row.status === 'DONE') counts.done += n;
    else if (row.status === 'IN_PROGRESS') counts.inProgress += n;
    else counts.todo += n;
  }
  return counts;
}

/** Maps a project to the lighter shape used by lists and cards. */
export function mapProjectToListItem(
  project: ProjectForList,
  taskCounts: TaskCountsDto,
): ProjectListItemDto {
  return {
    id: project.id,
    title: project.title,
    description: project.description ?? undefined,
    taskCounts,
    owner: project.owner,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  };
}
