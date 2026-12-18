import { Project, Task as PrismaTask, User } from '@prisma/client';
import { Task, TaskStatusEnum } from './entities/task.entity';
import { ProjectResponseDto } from './dto/project-response.dto';

/** Prisma include that loads a task's assignee name with it */
export const TASK_WITH_ASSIGNEE = {
  include: { assignee: { select: { id: true, name: true } } },
} as const;

export type TaskWithAssignee = PrismaTask & {
  assignee?: Pick<User, 'id' | 'name'> | null;
};

export function mapTaskToDTO(task: TaskWithAssignee): Task {
  return {
    id: task.id,
    title: task.title,
    description: task.description ?? undefined,
    dueDate: task.dueDate,
    status: task.status as TaskStatusEnum,
    priority: task.priority,
    type: task.type,
    assignee: task.assignee ?? null,
  };
}

export function mapProjectToDTO(
  project: Project & {
    owner: Pick<User, 'id' | 'name'> | null;
    tasks: TaskWithAssignee[];
  },
): ProjectResponseDto {
  return {
    id: project.id,
    title: project.title,
    description: project.description ?? undefined,
    owner: project.owner,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    tasks: project.tasks.map(mapTaskToDTO),
  };
}
