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

  describe('getAllSnippets', () => {
    it('returns a code preview instead of the whole code', async () => {
      mockCacheManager.get.mockResolvedValue(undefined);
      mockPrisma.user.findUnique.mockResolvedValue({ role: 'USER' });
      const code = Array.from({ length: 40 }, (_, i) => `line ${i}`).join('\n');
      const now = new Date();
      mockPrisma.snippet.findMany.mockResolvedValue([
        {
          id: 1,
          name: 'Many lines',
          description: null,
          code: '```ts\n' + code + '\n```',
          createdAt: now,
          updatedAt: now,
          tags: [{ name: 'util' }],
        },
      ]);
      mockPrisma.snippet.count.mockResolvedValue(1);

      const result = await service.getAllSnippets(1, 10, undefined, 1);
      const item = result.data[0];

      expect(item).not.toHaveProperty('code');
      expect(item.codePreview.split('\n')).toHaveLength(8);
      expect(item.codePreview.startsWith('line 0')).toBe(true);
      expect(item.language).toBe('ts');
      expect(item.lineCount).toBe(42);
      expect(item.tags).toEqual(['util']);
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
});
