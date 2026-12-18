import { Test, TestingModule } from '@nestjs/testing';
import { ProjectService } from './project.service';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { NotFoundException, ForbiddenException } from '@nestjs/common';
import { Visibility } from '@prisma/client';

/** The `where` of the first call to a mocked Prisma finder */
const whereOf = (mock: jest.Mock): { OR?: unknown[] } =>
  (mock.mock.calls[0] as [{ where: { OR?: unknown[] } }])[0].where;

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

  describe('visibility', () => {
    it('stops an editor who is not the owner from changing visibility', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ role: 'USER' });
      mockPrisma.project.findUnique.mockResolvedValue({
        id: 1,
        ownerId: 2,
        visibility: Visibility.PRIVATE,
      });
      mockPrisma.project.findFirst.mockResolvedValue({ id: 1 }); // has EDIT
      await expect(
        service.update(1, { visibility: Visibility.UNLISTED }, 1),
      ).rejects.toThrow(ForbiddenException);
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });

    it('opens public and unlisted projects by link', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ role: 'USER' });
      mockPrisma.project.findFirst.mockResolvedValue(null);
      await expect(service.getProjectById(1, 1)).rejects.toThrow(
        NotFoundException,
      );
      const where = whereOf(mockPrisma.project.findFirst);
      expect(where.OR).toContainEqual({
        visibility: { in: [Visibility.PUBLIC, Visibility.UNLISTED] },
      });
    });
  });
});
