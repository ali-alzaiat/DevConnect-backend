import { Test, TestingModule } from '@nestjs/testing';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { ProjectService } from './project.service';
import { TaskMoveService } from './task-move.service';
import { TaskStatusEnum } from './entities/task.entity';
import {
  columnTaskIds,
  defaultColumns,
  fakeBoardDb,
  TaskRow,
} from './testing/fake-board-db';

describe('TaskMoveService', () => {
  let service: TaskMoveService;
  let rows: TaskRow[];
  let db: ReturnType<typeof fakeBoardDb>;
  const mockProjectService = {
    assertCanModify: jest.fn(),
    invalidateProjectsCache: jest.fn(),
  };
  const mockPrisma = {
    $transaction: jest.fn((fn: (t: unknown) => unknown) => fn(db)),
  };

  beforeEach(async () => {
    rows = [
      { id: 1, projectId: 1, status: 'TO_DO', order: 0, columnId: 11 },
      { id: 2, projectId: 1, status: 'TO_DO', order: 1, columnId: 11 },
      { id: 3, projectId: 1, status: 'TO_DO', order: 2, columnId: 11 },
      { id: 4, projectId: 1, status: 'IN_PROGRESS', order: 0, columnId: 12 },
      { id: 5, projectId: 1, status: 'IN_PROGRESS', order: 1, columnId: 12 },
    ];
    db = fakeBoardDb({ tasks: rows, columns: defaultColumns() });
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
    const tasks = await service.moveTask(1, 1, { columnId: 12, index: 1 }, 1);
    expect(columnTaskIds(rows, 11)).toEqual([2, 3]);
    expect(columnTaskIds(rows, 12)).toEqual([4, 1, 5]);
    expect(rows.find((r) => r.id === 2)!.order).toBe(0);
    expect(tasks.find((t) => t.id === 1)).toMatchObject({
      status: 'IN_PROGRESS',
      columnId: 12,
      order: 1,
    });
    expect(mockProjectService.invalidateProjectsCache).toHaveBeenCalled();
  });

  it('still accepts a status and uses the first column of it', async () => {
    db.boardColumn.rows.push({
      id: 14,
      projectId: 1,
      name: 'Review',
      category: 'IN_PROGRESS',
      order: 3,
    });
    await service.moveTask(
      1,
      1,
      { status: TaskStatusEnum.IN_PROGRESS, index: 0 },
      1,
    );
    expect(columnTaskIds(rows, 12)).toEqual([1, 4, 5]);
  });

  it('gives the task the status of a custom column', async () => {
    db.boardColumn.rows.push({
      id: 14,
      projectId: 1,
      name: 'Shipped',
      category: 'DONE',
      order: 3,
    });
    await service.moveTask(1, 4, { columnId: 14, index: 0 }, 1);
    expect(rows.find((r) => r.id === 4)).toMatchObject({
      columnId: 14,
      status: 'DONE',
    });
  });

  it('reorders within the same column and only writes changed rows', async () => {
    await service.moveTask(1, 3, { columnId: 11, index: 0 }, 1);
    expect(columnTaskIds(rows, 11)).toEqual([3, 1, 2]);
    expect(columnTaskIds(rows, 12)).toEqual([4, 5]);
    expect(db.task.update).toHaveBeenCalledTimes(3);
  });

  it('puts the task last when the index is past the end', async () => {
    await service.moveTask(1, 1, { columnId: 13, index: 99 }, 1);
    expect(columnTaskIds(rows, 13)).toEqual([1]);
    expect(rows.find((r) => r.id === 1)!.order).toBe(0);
  });

  it('first puts tasks without a column into the column of their status', async () => {
    rows.push({
      id: 6,
      projectId: 1,
      status: 'IN_PROGRESS',
      order: 0,
      columnId: null,
    });
    await service.moveTask(1, 6, { columnId: 13, index: 0 }, 1);
    expect(columnTaskIds(rows, 13)).toEqual([6]);
    expect(columnTaskIds(rows, 12)).toEqual([4, 5]);
  });

  it('throws NotFoundException for a column outside the project', async () => {
    await expect(
      service.moveTask(1, 1, { columnId: 99, index: 0 }, 1),
    ).rejects.toThrow(NotFoundException);
  });

  it('throws NotFoundException for a task outside the project', async () => {
    await expect(
      service.moveTask(1, 42, { columnId: 13, index: 0 }, 1),
    ).rejects.toThrow(NotFoundException);
    expect(db.task.update).not.toHaveBeenCalled();
  });

  it('throws when the user cannot edit the project', async () => {
    mockProjectService.assertCanModify.mockRejectedValueOnce(
      new ForbiddenException(),
    );
    await expect(
      service.moveTask(1, 1, { columnId: 13, index: 0 }, 2),
    ).rejects.toThrow(ForbiddenException);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });
});
