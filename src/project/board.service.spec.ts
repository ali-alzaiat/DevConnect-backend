import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { ProjectService } from './project.service';
import { BoardService } from './board.service';
import { TaskStatusEnum } from './entities/task.entity';
import {
  columnTaskIds,
  defaultColumns,
  fakeBoardDb,
  TaskRow,
} from './testing/fake-board-db';

describe('BoardService', () => {
  let service: BoardService;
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
      { id: 3, projectId: 1, status: 'IN_PROGRESS', order: 0, columnId: 12 },
      { id: 4, projectId: 1, status: 'DONE', order: 0, columnId: 13 },
    ];
    db = fakeBoardDb({
      tasks: rows,
      columns: defaultColumns(),
      labels: [
        { id: 21, projectId: 1, name: 'bug', color: 'red' },
        { id: 22, projectId: 1, name: 'frontend', color: 'blue' },
        { id: 23, projectId: 2, name: 'other', color: 'gray' },
      ],
      taskLabels: [{ taskId: 1, labelId: 21 }],
    });
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BoardService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: ProjectService, useValue: mockProjectService },
      ],
    }).compile();
    service = module.get(BoardService);
  });

  afterEach(() => jest.clearAllMocks());

  const columnNames = () =>
    [...db.boardColumn.rows]
      .sort((a, b) => a.order - b.order)
      .map((c) => c.name);

  describe('columns', () => {
    it('adds a column at the end and returns the board', async () => {
      const board = await service.createColumn(
        1,
        { name: 'Review', category: TaskStatusEnum.IN_PROGRESS },
        1,
      );
      expect(columnNames()).toEqual(['To do', 'In progress', 'Done', 'Review']);
      expect(board.columns.at(-1)).toMatchObject({
        name: 'Review',
        category: 'IN_PROGRESS',
        order: 3,
      });
      expect(board.tasks).toHaveLength(4);
      expect(mockProjectService.invalidateProjectsCache).toHaveBeenCalled();
    });

    it('rejects a second column with the same name, ignoring case', async () => {
      await expect(
        service.createColumn(1, { name: 'done' }, 1),
      ).rejects.toThrow(ConflictException);
    });

    it('renames a column', async () => {
      await service.updateColumn(1, 12, { name: 'Doing' }, 1);
      expect(columnNames()).toEqual(['To do', 'Doing', 'Done']);
    });

    it('moves the tasks of a column to its new status', async () => {
      await service.updateColumn(1, 12, { category: TaskStatusEnum.DONE }, 1);
      expect(rows.find((r) => r.id === 3)!.status).toBe('DONE');
    });

    it('reorders columns', async () => {
      await service.reorderColumns(1, { columnIds: [13, 11, 12] }, 1);
      expect(columnNames()).toEqual(['Done', 'To do', 'In progress']);
    });

    it('rejects an order that leaves a column out', async () => {
      await expect(
        service.reorderColumns(1, { columnIds: [13, 11] }, 1),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.reorderColumns(1, { columnIds: [13, 11, 11] }, 1),
      ).rejects.toThrow(BadRequestException);
    });

    it('deletes an empty column and closes the gap', async () => {
      db.task.rows.splice(2, 1); // task 3 out of "In progress"
      await service.deleteColumn(1, 12, undefined, 1);
      expect(columnNames()).toEqual(['To do', 'Done']);
      expect(db.boardColumn.rows.map((c) => c.order).sort()).toEqual([0, 1]);
    });

    it('needs a target column to delete a column with tasks', async () => {
      await expect(service.deleteColumn(1, 11, undefined, 1)).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.deleteColumn(1, 11, 11, 1)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('moves the tasks of a deleted column to the end of the target', async () => {
      await service.deleteColumn(1, 11, 13, 1);
      expect(columnTaskIds(rows, 13)).toEqual([4, 1, 2]);
      expect(rows.find((r) => r.id === 1)!.status).toBe('DONE');
    });

    it("won't delete the last column", async () => {
      db.boardColumn.rows.splice(1, 2);
      await expect(service.deleteColumn(1, 11, undefined, 1)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('throws NotFoundException for a column of another project', async () => {
      await expect(
        service.updateColumn(2, 11, { name: 'x' }, 1),
      ).rejects.toThrow(NotFoundException);
    });

    it('gives a project without columns the defaults first', async () => {
      db.boardColumn.rows.splice(0, 3);
      const board = await service.createColumn(1, { name: 'Ideas' }, 1);
      expect(board.columns.map((c) => c.name)).toEqual([
        'To do',
        'In progress',
        'Done',
        'Ideas',
      ]);
    });
  });

  describe('labels', () => {
    it('adds a label', async () => {
      const board = await service.createLabel(
        1,
        { name: 'backend', color: 'green' },
        1,
      );
      expect(board.labels.map((l) => l.name)).toEqual([
        'backend',
        'bug',
        'frontend',
      ]);
    });

    it('turns a duplicate name into a 409', async () => {
      await expect(
        service.createLabel(1, { name: 'bug', color: 'green' }, 1),
      ).rejects.toThrow(ConflictException);
    });

    it('renames and recolors a label', async () => {
      const board = await service.updateLabel(
        1,
        21,
        { name: 'defect', color: 'orange' },
        1,
      );
      expect(board.labels.find((l) => l.id === 21)).toEqual({
        id: 21,
        name: 'defect',
        color: 'orange',
      });
    });

    it('deletes a label and takes it off tasks', async () => {
      const board = await service.deleteLabel(1, 21, 1);
      expect(board.labels.map((l) => l.id)).toEqual([22]);
      expect(board.tasks.find((t) => t.id === 1)!.labelIds).toEqual([]);
    });

    it("replaces a task's labels", async () => {
      const board = await service.setTaskLabels(1, 1, [22, 22], 1);
      expect(board.tasks.find((t) => t.id === 1)!.labelIds).toEqual([22]);
    });

    it("rejects another project's label", async () => {
      await expect(service.setTaskLabels(1, 1, [23], 1)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('throws NotFoundException for a task outside the project', async () => {
      await expect(service.setTaskLabels(1, 99, [21], 1)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  it('checks edit access before changing anything', async () => {
    mockProjectService.assertCanModify.mockRejectedValueOnce(
      new ForbiddenException(),
    );
    await expect(
      service.createLabel(1, { name: 'x', color: 'red' }, 2),
    ).rejects.toThrow(ForbiddenException);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });
});
