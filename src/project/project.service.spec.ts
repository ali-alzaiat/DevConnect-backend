import { Test, TestingModule } from '@nestjs/testing';
import { ProjectService } from './project.service';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import {
  BadRequestException,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';

describe('ProjectService', () => {
  let service: ProjectService;
  const mockPrisma = {
    project: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      count: jest.fn(),
      delete: jest.fn(),
    },
    task: {
      groupBy: jest.fn(),
    },
    user: {
      findUnique: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  const mockCacheManager = {
    get: jest.fn(),
    set: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProjectService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: CACHE_MANAGER, useValue: mockCacheManager },
      ],
    }).compile();

    service = module.get<ProjectService>(ProjectService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getAllProjects', () => {
    it('returns task counts instead of the tasks themselves', async () => {
      mockCacheManager.get.mockResolvedValue(undefined);
      mockPrisma.user.findUnique.mockResolvedValue({ role: 'USER' });
      const now = new Date();
      mockPrisma.project.findMany.mockResolvedValue([
        {
          id: 1,
          title: 'Board',
          description: null,
          createdAt: now,
          updatedAt: now,
          owner: { id: 1, name: 'Ali' },
        },
        {
          id: 2,
          title: 'Empty',
          description: 'none yet',
          createdAt: now,
          updatedAt: now,
          owner: null,
        },
      ]);
      mockPrisma.project.count.mockResolvedValue(2);
      mockPrisma.task.groupBy.mockResolvedValue([
        { projectId: 1, status: 'TO_DO', _count: { _all: 3 } },
        { projectId: 1, status: 'IN_PROGRESS', _count: { _all: 1 } },
        { projectId: 1, status: 'DONE', _count: { _all: 2 } },
      ]);

      const result = await service.getAllProjects({ page: 1, limit: 10 }, 1);

      const [findManyArgs] = mockPrisma.project.findMany.mock.calls[0] as [
        { include?: unknown; select: Record<string, unknown> },
      ];
      expect(findManyArgs.include).toBeUndefined();
      expect(findManyArgs.select.tasks).toBeUndefined();
      expect(result.data[0]).toEqual(
        expect.objectContaining({
          id: 1,
          taskCounts: { todo: 3, inProgress: 1, done: 2, total: 6 },
        }),
      );
      expect(result.data[0]).not.toHaveProperty('tasks');
      expect(result.data[1].taskCounts).toEqual({
        todo: 0,
        inProgress: 0,
        done: 0,
        total: 0,
      });
    });

    it('skips the task query when the page is empty', async () => {
      mockCacheManager.get.mockResolvedValue(undefined);
      mockPrisma.user.findUnique.mockResolvedValue({ role: 'USER' });
      mockPrisma.project.findMany.mockResolvedValue([]);
      mockPrisma.project.count.mockResolvedValue(0);

      await service.getAllProjects({ page: 1, limit: 10 }, 1);

      expect(mockPrisma.task.groupBy).not.toHaveBeenCalled();
    });
  });

  describe('getAllProjects (cursor pagination)', () => {
    it('pages by the chosen sort column with id as the tiebreaker', async () => {
      mockCacheManager.get.mockResolvedValue(undefined);
      mockPrisma.user.findUnique.mockResolvedValue({ role: 'USER' });
      mockPrisma.task.groupBy.mockResolvedValue([]);
      const project = (id: number, title: string) => ({
        id,
        title,
        description: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        owner: null,
      });
      mockPrisma.project.findMany.mockResolvedValueOnce([
        project(1, 'Alpha'),
        project(2, 'Beta'),
      ]);
      mockPrisma.project.count.mockResolvedValue(5);

      const first = await service.getAllProjects(
        { limit: 1, sortBy: 'title', sortOrder: 'asc' },
        1,
      );
      expect(first.meta.nextCursor).toEqual(expect.any(String));

      mockPrisma.project.count.mockClear();
      mockPrisma.project.findMany.mockResolvedValueOnce([project(2, 'Beta')]);
      const second = await service.getAllProjects(
        {
          limit: 1,
          sortBy: 'title',
          sortOrder: 'asc',
          cursor: first.meta.nextCursor!,
        },
        1,
      );

      expect(mockPrisma.project.count).not.toHaveBeenCalled();
      expect(second.meta).toEqual({ limit: 1, nextCursor: null });
      const [args] = mockPrisma.project.findMany.mock.calls[1] as [
        { orderBy: unknown; where: { AND: unknown[] } },
      ];
      expect(args.orderBy).toEqual([{ title: 'asc' }, { id: 'asc' }]);
      expect(args.where.AND[1]).toEqual({
        OR: [{ title: { gt: 'Alpha' } }, { title: 'Alpha', id: { gt: 1 } }],
      });
    });

    it('rejects a cursor from a different sort', async () => {
      mockCacheManager.get.mockResolvedValue(undefined);
      mockPrisma.user.findUnique.mockResolvedValue({ role: 'USER' });
      mockPrisma.task.groupBy.mockResolvedValue([]);
      mockPrisma.project.findMany.mockResolvedValueOnce([
        { id: 1, title: 'A', createdAt: new Date(), updatedAt: new Date() },
        { id: 2, title: 'B', createdAt: new Date(), updatedAt: new Date() },
      ]);
      mockPrisma.project.count.mockResolvedValue(2);
      const first = await service.getAllProjects({ limit: 1 }, 1);

      await expect(
        service.getAllProjects(
          { limit: 1, sortBy: 'title', cursor: first.meta.nextCursor! },
          1,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('getProjectById', () => {
    it('should throw NotFoundException if project not found', async () => {
      mockPrisma.project.findFirst.mockResolvedValue(null);
      await expect(service.getProjectById(1, 1)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('deleteProject', () => {
    it('should throw NotFoundException if project not found', async () => {
      mockPrisma.project.findUnique.mockResolvedValue(null);
      await expect(service.deleteProject(1, 1)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw ForbiddenException if user is not owner', async () => {
      mockPrisma.project.findUnique.mockResolvedValue({
        id: 1,
        ownerId: 2,
      });
      await expect(service.deleteProject(1, 1)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });
});
