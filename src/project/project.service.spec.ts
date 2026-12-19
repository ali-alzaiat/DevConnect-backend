import { Test, TestingModule } from '@nestjs/testing';
import { ProjectService } from './project.service';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { NotFoundException, ForbiddenException } from '@nestjs/common';
import { GithubRepoService } from './github/github-repo.service';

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
  const mockGithubRepoService = {
    getSummary: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProjectService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: CACHE_MANAGER, useValue: mockCacheManager },
        { provide: GithubRepoService, useValue: mockGithubRepoService },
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

  describe('createProject', () => {
    it('stores the linked repository address', async () => {
      mockPrisma.project.create.mockResolvedValue({
        id: 1,
        title: 'API',
        description: null,
        repoUrl: 'https://github.com/nestjs/nest',
        createdAt: new Date(),
        updatedAt: new Date(),
        ownerId: 1,
        owner: { id: 1, name: 'Ali' },
        tasks: [],
      });
      const result = await service.createProject(
        { title: 'API', repoUrl: 'https://github.com/nestjs/nest' },
        { userId: 1 } as never,
      );
      expect(mockPrisma.project.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            repoUrl: 'https://github.com/nestjs/nest',
          }) as object,
        }),
      );
      expect(result.repoUrl).toBe('https://github.com/nestjs/nest');
    });
  });

  describe('getProjectRepository', () => {
    beforeEach(() => {
      mockPrisma.user.findUnique.mockResolvedValue({ role: 'USER' });
    });

    it('throws NotFoundException when the user cannot see the project', async () => {
      mockPrisma.project.findFirst.mockResolvedValue(null);
      await expect(service.getProjectRepository(1, 1)).rejects.toThrow(
        NotFoundException,
      );
      expect(mockGithubRepoService.getSummary).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when no repository is linked', async () => {
      mockPrisma.project.findFirst.mockResolvedValue({ repoUrl: null });
      await expect(service.getProjectRepository(1, 1)).rejects.toThrow(
        'has no linked repository',
      );
    });

    it('returns the GitHub summary of the linked repository', async () => {
      mockPrisma.project.findFirst.mockResolvedValue({
        repoUrl: 'https://github.com/nestjs/nest',
      });
      const summary = { status: 'ok', fullName: 'nestjs/nest' };
      mockGithubRepoService.getSummary.mockResolvedValue(summary);
      await expect(service.getProjectRepository(1, 1)).resolves.toBe(summary);
      expect(mockGithubRepoService.getSummary).toHaveBeenCalledWith(
        'https://github.com/nestjs/nest',
      );
    });
  });
});
