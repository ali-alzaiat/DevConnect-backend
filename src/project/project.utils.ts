import { Project, Task, User } from '@prisma/client';
import { TaskStatusEnum } from './entities/task.entity';
import { ProjectResponseDto } from './dto/project-response.dto';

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
    // Board order: by position in the column, oldest first on ties
    tasks: [...project.tasks]
      .sort((a, b) => a.order - b.order || a.id - b.id)
      .map((task) => ({
        id: task.id,
        title: task.title,
        description: task.description ?? undefined,
        dueDate: task.dueDate,
        status: task.status as TaskStatusEnum,
        order: task.order,
        projectId: task.projectId,
      })),
  };
}
