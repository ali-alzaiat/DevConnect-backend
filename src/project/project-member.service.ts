import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { ProjectMemberDto } from './dto/project-member.dto';

@Injectable()
export class ProjectMemberService {
  constructor(private prisma: PrismaService) {}

  /**
   * The project's owner and everyone it is shared with, for anyone who can
   * view the project. These are the people tasks can be assigned to.
   */
  async getMembers(
    projectId: number,
    userId: number,
  ): Promise<ProjectMemberDto[]> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    const admin = user?.role === 'ADMIN';

    const project = await this.prisma.project.findFirst({
      where: {
        id: projectId,
        ...(admin
          ? {}
          : {
              OR: [{ ownerId: userId }, { permissions: { some: { userId } } }],
            }),
      },
      select: {
        owner: { select: { id: true, name: true } },
        permissions: {
          select: {
            level: true,
            user: { select: { id: true, name: true } },
          },
          orderBy: { user: { name: 'asc' } },
        },
      },
    });
    if (!project) {
      throw new NotFoundException(`Project with ID ${projectId} not found`);
    }

    const members: ProjectMemberDto[] = [];
    if (project.owner) {
      members.push({ ...project.owner, role: 'OWNER' });
    }
    for (const permission of project.permissions) {
      if (permission.user.id === project.owner?.id) continue;
      members.push({ ...permission.user, role: permission.level });
    }
    return members;
  }

  /** Whether the user owns the project or has it shared with them */
  async isMember(projectId: number, userId: number): Promise<boolean> {
    const count = await this.prisma.project.count({
      where: {
        id: projectId,
        OR: [{ ownerId: userId }, { permissions: { some: { userId } } }],
      },
    });
    return count > 0;
  }
}
