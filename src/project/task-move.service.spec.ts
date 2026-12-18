import { Test, TestingModule } from '@nestjs/testing';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { TaskStatus } from '@prisma/client';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { ProjectService } from './project.service';
import { TaskMoveService } from './task-move.service';
import { TaskStatusEnum } from './entities/task.entity';

type Row = { id: number; status: TaskStatus; order: number };

/** A tiny in-memory stand-in for the Task table, enough for moveTask */
const fakeTx = (rows: Row[]) => ({
  task: {
    findFirst: jest.fn(({ where }: { where: { id: number } }) =>
      Promise.resolve(rows.find((r) => r.id === where.id) ?? null),
    ),
    findMany: jest.fn(
      ({
        where,
      }: {
        where: { status: { in: TaskStatus[] }; id: { not: number } };
      }) =>
        Promise.resolve(
          rows
            .filter(
              (r) =>
                where.status.in.includes(r.status) && r.id !== where.id.not,
            )
            .sort((a, b) => a.order - b.order || a.id - b.id)
            .map((r) => ({ ...r })),
        ),
    ),
    update: jest.fn(
      ({ where, data }: { where: { id: number }; data: Partial<Row> }) => {
        const row = rows.find((r) => r.id === where.id)!;
        Object.assign(row, data);
        return Promise.resolve(row);
      },
    ),
  },
  project: {
    findUniqueOrThrow: jest.fn(() =>
      Promise.resolve({
        id: 1,
        title: 'Board',
        description: null,
        ownerId: 1,
        createdAt: new Date(),
        updatedAt: new Date(),
        owner: { id: 1, name: 'Ali' },
        tasks: rows.map((r) => ({
          ...r,
          title: `Task ${r.id}`,
          description: null,
          dueDate: new Date('2026-12-31'),
          priority: 'MEDIUM',
          assigneeId: null,
          projectId: 1,
        })),
      }),
    ),
  },
});

const column = (rows: Row[], status: TaskStatus) =>
  rows
    .filter((r) => r.status === status)
    .sort((a, b) => a.order - b.order)
    .map((r) => r.id);

describe('TaskMoveService', () => {
  let service: TaskMoveService;
  let rows: Row[];
  let tx: ReturnType<typeof fakeTx>;
  const mockProjectService = {
    assertCanModify: jest.fn(),
    invalidateProjectsCache: jest.fn(),
  };
  const mockPrisma = {
    $transaction: jest.fn((fn: (t: unknown) => unknown) => fn(tx)),
  };

  beforeEach(async () => {
    rows = [
      { id: 1, status: TaskStatus.TO_DO, order: 0 },
      { id: 2, status: TaskStatus.TO_DO, order: 1 },
      { id: 3, status: TaskStatus.TO_DO, order: 2 },
      { id: 4, status: TaskStatus.IN_PROGRESS, order: 0 },
      { id: 5, status: TaskStatus.IN_PROGRESS, order: 1 },
    ];
    tx = fakeTx(rows);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TaskMoveService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: ProjectService, useValue: mockProjectService },
      ],
    }).compile();
    service = module.get(TaskMoveService);
  });

  afterEach(() => jest.clearAllMocks());

  it('moves a task to another column at the given position', async () => {
    const tasks = await service.moveTask(
      1,
      1,
      { status: TaskStatusEnum.IN_PROGRESS, index: 1 },
      1,
    );
    expect(column(rows, TaskStatus.TO_DO)).toEqual([2, 3]);
    expect(column(rows, TaskStatus.IN_PROGRESS)).toEqual([4, 1, 5]);
    expect(rows.find((r) => r.id === 2)!.order).toBe(0);
    expect(tasks.find((t) => t.id === 1)).toMatchObject({
      status: 'IN_PROGRESS',
      order: 1,
    });
    expect(mockProjectService.invalidateProjectsCache).toHaveBeenCalled();
  });

  it('reorders within the same column and only writes changed rows', async () => {
    await service.moveTask(1, 3, { status: TaskStatusEnum.TO_DO, index: 0 }, 1);
    expect(column(rows, TaskStatus.TO_DO)).toEqual([3, 1, 2]);
    expect(column(rows, TaskStatus.IN_PROGRESS)).toEqual([4, 5]);
    expect(tx.task.update).toHaveBeenCalledTimes(3);
  });

  it('puts the task last when the index is past the end', async () => {
    await service.moveTask(1, 1, { status: TaskStatusEnum.DONE, index: 99 }, 1);
    expect(column(rows, TaskStatus.DONE)).toEqual([1]);
    expect(rows.find((r) => r.id === 1)!.order).toBe(0);
  });

  it('throws NotFoundException for a task outside the project', async () => {
    await expect(
      service.moveTask(1, 42, { status: TaskStatusEnum.DONE, index: 0 }, 1),
    ).rejects.toThrow(NotFoundException);
    expect(tx.task.update).not.toHaveBeenCalled();
  });

  it('throws when the user cannot edit the project', async () => {
    mockProjectService.assertCanModify.mockRejectedValueOnce(
      new ForbiddenException(),
    );
    await expect(
      service.moveTask(1, 1, { status: TaskStatusEnum.DONE, index: 0 }, 2),
    ).rejects.toThrow(ForbiddenException);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });
});
