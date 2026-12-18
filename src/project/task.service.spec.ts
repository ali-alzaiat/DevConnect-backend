import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { TaskService } from './task.service';
import { ProjectService } from './project.service';
import { ProjectMemberService } from './project-member.service';
import { PrismaService } from 'src/common/prisma/prisma.service';

describe('TaskService', () => {
  let service: TaskService;
  const mockPrisma = {
    project: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    task: {
      create: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  const mockProjectService = {
    assertCanModify: jest.fn(),
    invalidateProjectsCache: jest.fn(),
  };
  const mockMemberService = {
    isMember: jest.fn(),
  };

  const dto = {
    title: 'Write the release notes',
    dueDate: new Date('2026-12-24T00:00:00.000Z'),
    status: 'IN_PROGRESS' as const,
    priority: 'HIGH' as const,
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TaskService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: ProjectService, useValue: mockProjectService },
        { provide: ProjectMemberService, useValue: mockMemberService },
      ],
    }).compile();

    service = module.get<TaskService>(TaskService);
  });

  it('creates the task, touches the project and clears the cache', async () => {
    mockPrisma.project.findUnique.mockResolvedValue({ id: 7 });
    mockPrisma.task.create.mockReturnValue('create-op');
    mockPrisma.project.update.mockReturnValue('update-op');
    mockPrisma.$transaction.mockResolvedValue([
      {
        id: 42,
        title: dto.title,
        description: null,
        dueDate: dto.dueDate,
        status: 'IN_PROGRESS',
        priority: 'HIGH',
        type: 'FEATURE',
        assigneeId: null,
        assignee: null,
        projectId: 7,
      },
      { id: 7 },
    ]);

    const result = await service.createTask(7, dto, 3);

    expect(mockProjectService.assertCanModify).toHaveBeenCalledWith(7, 3);
    expect(mockPrisma.task.create).toHaveBeenCalledWith({
      data: {
        title: dto.title,
        description: undefined,
        dueDate: dto.dueDate,
        status: 'IN_PROGRESS',
        priority: 'HIGH',
        type: undefined,
        project: { connect: { id: 7 } },
      },
      include: { assignee: { select: { id: true, name: true } } },
    });
    expect(mockMemberService.isMember).not.toHaveBeenCalled();
    expect(mockPrisma.$transaction).toHaveBeenCalledWith([
      'create-op',
      'update-op',
    ]);
    expect(mockProjectService.invalidateProjectsCache).toHaveBeenCalled();
    expect(result).toEqual({
      id: 42,
      title: dto.title,
      description: undefined,
      dueDate: dto.dueDate,
      status: 'IN_PROGRESS',
      priority: 'HIGH',
      type: 'FEATURE',
      assignee: null,
    });
  });

  it('saves the type and assignee when the assignee is a project member', async () => {
    mockPrisma.project.findUnique.mockResolvedValue({ id: 7 });
    mockMemberService.isMember.mockResolvedValue(true);
    mockPrisma.$transaction.mockResolvedValue([
      {
        id: 43,
        title: dto.title,
        description: null,
        dueDate: dto.dueDate,
        status: 'IN_PROGRESS',
        priority: 'HIGH',
        type: 'BUG',
        assigneeId: 5,
        assignee: { id: 5, name: 'Mona' },
        projectId: 7,
      },
      { id: 7 },
    ]);

    const result = await service.createTask(
      7,
      { ...dto, type: 'BUG', assigneeId: 5 },
      3,
    );

    expect(mockMemberService.isMember).toHaveBeenCalledWith(7, 5);
    expect(mockPrisma.task.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: 'BUG',
          assignee: { connect: { id: 5 } },
        }) as unknown,
      }),
    );
    expect(result.type).toBe('BUG');
    expect(result.assignee).toEqual({ id: 5, name: 'Mona' });
  });

  it('rejects an assignee who is not a project member', async () => {
    mockPrisma.project.findUnique.mockResolvedValue({ id: 7 });
    mockMemberService.isMember.mockResolvedValue(false);

    await expect(
      service.createTask(7, { ...dto, assigneeId: 99 }, 3),
    ).rejects.toThrow(BadRequestException);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it('throws NotFoundException when the project does not exist', async () => {
    mockPrisma.project.findUnique.mockResolvedValue(null);

    await expect(service.createTask(99, dto, 3)).rejects.toThrow(
      NotFoundException,
    );
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it('does not create the task when the user cannot edit the project', async () => {
    mockPrisma.project.findUnique.mockResolvedValue({ id: 7 });
    mockProjectService.assertCanModify.mockRejectedValueOnce(
      new ForbiddenException(),
    );

    await expect(service.createTask(7, dto, 3)).rejects.toThrow(
      ForbiddenException,
    );
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    expect(mockProjectService.invalidateProjectsCache).not.toHaveBeenCalled();
  });
});
