import { Test, TestingModule } from '@nestjs/testing';
import { SnippetService } from './snippet.service';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { NotFoundException, ForbiddenException } from '@nestjs/common';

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
      update: jest.fn(),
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

  describe('language', () => {
    /** The `data` argument of the latest call to a mocked Prisma write */
    const lastData = (fn: jest.Mock) =>
      (fn.mock.lastCall as [{ data: { language?: string | null } }])[0].data;

    const saved = {
      id: 7,
      name: 'debounce',
      description: null,
      code: 'const x = 1;',
      language: 'typescript',
      createdAt: new Date(),
      updatedAt: new Date(),
      creatorId: 1,
      tags: [],
      creator: { id: 1, name: 'Ali' },
    };

    it('saves the chosen language and returns it', async () => {
      mockPrisma.snippet.create.mockResolvedValue(saved);
      const result = await service.createSnippet(
        {
          name: 'debounce',
          code: 'const x = 1;',
          tags: [],
          language: 'typescript',
        },
        { userId: 1 } as never,
      );
      expect(lastData(mockPrisma.snippet.create).language).toBe('typescript');
      expect(result.language).toBe('typescript');
    });

    it('stores null when no language is chosen', async () => {
      mockPrisma.snippet.create.mockResolvedValue({ ...saved, language: null });
      const result = await service.createSnippet(
        { name: 'debounce', code: 'x', tags: [] },
        { userId: 1 } as never,
      );
      expect(lastData(mockPrisma.snippet.create).language).toBe(null);
      expect(result.language).toBeNull();
    });

    it('changes the language on update', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ role: 'USER' });
      mockPrisma.snippet.findUnique.mockResolvedValue({ id: 7, creatorId: 1 });
      mockPrisma.snippet.findFirst.mockResolvedValue({ id: 7 });
      mockPrisma.$transaction.mockImplementation(
        (fn: (tx: typeof mockPrisma) => unknown) => fn(mockPrisma),
      );
      mockPrisma.snippet.update.mockResolvedValue({ ...saved, language: 'go' });
      const result = await service.updateSnippet(7, { language: 'go' }, 1);
      expect(lastData(mockPrisma.snippet.update).language).toBe('go');
      expect(result.language).toBe('go');
    });
  });
});
