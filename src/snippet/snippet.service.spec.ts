import { Test, TestingModule } from '@nestjs/testing';
import { SnippetService } from './snippet.service';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { NotFoundException, ForbiddenException } from '@nestjs/common';
import { Visibility } from '@prisma/client';

/** The `where` of the first call to a mocked Prisma finder */
const whereOf = (mock: jest.Mock): { OR?: unknown[] } =>
  (mock.mock.calls[0] as [{ where: { OR?: unknown[] } }])[0].where;

describe('SnippetService', () => {
  let service: SnippetService;
  const mockPrisma = {
    snippet: {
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
        SnippetService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: CACHE_MANAGER, useValue: mockCacheManager },
      ],
    }).compile();

    service = module.get<SnippetService>(SnippetService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('forkSnippet', () => {
    const source = {
      id: 7,
      name: 'debounce',
      description: 'Wait for a pause',
      code: 'const debounce = () => {}',
      visibility: Visibility.PUBLIC,
      creatorId: 2,
      creator: { name: 'Sara' },
      tags: [{ id: 11 }, { id: 12 }],
    };

    it('copies a snippet the user can open into a private snippet they own', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ role: 'USER' });
      mockPrisma.snippet.findFirst.mockResolvedValue(source);
      mockPrisma.snippet.create.mockResolvedValue({
        ...source,
        id: 20,
        creatorId: 1,
        visibility: Visibility.PRIVATE,
        forkedFromId: 7,
        createdAt: new Date(),
        updatedAt: new Date(),
        tags: [
          { id: 11, name: 'js' },
          { id: 12, name: 'utils' },
        ],
        creator: { id: 1, name: 'Ali' },
        _count: { forks: 0 },
      });

      const fork = await service.forkSnippet(7, 1);

      const createArgs = (
        mockPrisma.snippet.create.mock.calls[0] as [
          { data: Record<string, unknown> },
        ]
      )[0];
      expect(createArgs.data).toMatchObject({
        name: 'debounce',
        description: 'Wait for a pause',
        code: 'const debounce = () => {}',
        visibility: Visibility.PRIVATE,
        creator: { connect: { id: 1 } },
        forkedFrom: { connect: { id: 7 } },
        tags: { connect: [{ id: 11 }, { id: 12 }] },
      });
      expect(fork).toMatchObject({
        id: 20,
        permission: 'OWNER',
        visibility: Visibility.PRIVATE,
        forkCount: 0,
        tags: ['js', 'utils'],
        forkedFrom: { id: 7, name: 'debounce', creatorName: 'Sara' },
      });
      // Cached lists hold the original's old fork count
      expect(mockCacheManager.set).toHaveBeenCalledWith(
        'snippet_version',
        expect.any(Number),
        0,
      );
    });

    it('only forks snippets the user could open', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ role: 'USER' });
      mockPrisma.snippet.findFirst.mockResolvedValue(source);
      mockPrisma.snippet.create.mockResolvedValue({
        ...source,
        tags: [],
        creator: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await service.forkSnippet(7, 1);
      expect(whereOf(mockPrisma.snippet.findFirst).OR).toEqual([
        { creatorId: 1 },
        { permissions: { some: { userId: 1 } } },
        { visibility: { in: [Visibility.PUBLIC, Visibility.UNLISTED] } },
      ]);
    });

    it('throws NotFoundException for a snippet the user cannot open', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ role: 'USER' });
      mockPrisma.snippet.findFirst.mockResolvedValue(null);
      await expect(service.forkSnippet(7, 1)).rejects.toThrow(
        NotFoundException,
      );
      expect(mockPrisma.snippet.create).not.toHaveBeenCalled();
    });
  });

  describe('getSnippetById forks', () => {
    const fork = (forkedFrom: unknown) => ({
      id: 20,
      name: 'debounce',
      code: 'x',
      description: null,
      visibility: Visibility.PRIVATE,
      creatorId: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
      tags: [],
      creator: { id: 1, name: 'Ali' },
      permissions: [],
      _count: { forks: 3 },
      forkedFrom,
    });

    it('returns the fork count and a link to an original the user can open', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ role: 'USER' });
      mockPrisma.snippet.findFirst.mockResolvedValue(
        fork({
          id: 7,
          name: 'debounce',
          visibility: Visibility.UNLISTED,
          creatorId: 2,
          creator: { name: 'Sara' },
          permissions: [],
        }),
      );
      const snippet = await service.getSnippetById(20, 1);
      expect(snippet.forkCount).toBe(3);
      expect(snippet.forkedFrom).toEqual({
        id: 7,
        name: 'debounce',
        creatorName: 'Sara',
      });
    });

    it('hides the link once the original is private to someone else', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ role: 'USER' });
      mockPrisma.snippet.findFirst.mockResolvedValue(
        fork({
          id: 7,
          name: 'secret plan',
          visibility: Visibility.PRIVATE,
          creatorId: 2,
          creator: { name: 'Sara' },
          permissions: [],
        }),
      );
      const snippet = await service.getSnippetById(20, 1);
      expect(snippet.forkedFrom).toBeNull();
    });

    it('returns no link for a snippet that is not a fork', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ role: 'USER' });
      mockPrisma.snippet.findFirst.mockResolvedValue(fork(null));
      const snippet = await service.getSnippetById(20, 1);
      expect(snippet.forkedFrom).toBeNull();
    });
  });

  describe('getSnippetById', () => {
    it('should throw NotFoundException if snippet not found', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ role: 'USER' });
      mockPrisma.snippet.findFirst.mockResolvedValue(null);
      await expect(service.getSnippetById(1, 1)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('deleteSnippet', () => {
    it('should throw NotFoundException if snippet not found', async () => {
      mockPrisma.snippet.findUnique.mockResolvedValue(null);
      await expect(service.deleteSnippet(1, 1)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw ForbiddenException if user is not creator and no EDIT grant', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ role: 'USER' });
      mockPrisma.snippet.findUnique.mockResolvedValue({
        id: 1,
        creatorId: 2,
      });
      mockPrisma.snippet.findFirst.mockResolvedValue(null);
      await expect(service.deleteSnippet(1, 1)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('visibility', () => {
    it('stops an editor who is not the creator from changing visibility', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ role: 'USER' });
      mockPrisma.snippet.findUnique.mockResolvedValue({
        id: 1,
        creatorId: 2,
        visibility: Visibility.PRIVATE,
      });
      mockPrisma.snippet.findFirst.mockResolvedValue({ id: 1 }); // has EDIT
      await expect(
        service.updateSnippet(1, { visibility: Visibility.UNLISTED }, 1),
      ).rejects.toThrow(ForbiddenException);
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });

    it('opens public and unlisted snippets by link', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ role: 'USER' });
      mockPrisma.snippet.findFirst.mockResolvedValue(null);
      await expect(service.getSnippetById(1, 1)).rejects.toThrow(
        NotFoundException,
      );
      const where = whereOf(mockPrisma.snippet.findFirst);
      expect(where.OR).toContainEqual({
        visibility: { in: [Visibility.PUBLIC, Visibility.UNLISTED] },
      });
    });
  });
});
