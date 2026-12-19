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
    snippetRevision: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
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

  describe('version history', () => {
    const current = {
      id: 7,
      name: 'debounce',
      description: null,
      code: 'const x = 1;',
      language: 'typescript',
      createdAt: new Date(),
      updatedAt: new Date(),
      creatorId: 1,
    };
    const withRelations = (over: object = {}) => ({
      ...current,
      tags: [],
      creator: { id: 1, name: 'Ali' },
      ...over,
    });

    /** The `data` of the latest stored version */
    const lastRevision = () =>
      (
        mockPrisma.snippetRevision.create.mock.lastCall as [
          { data: Record<string, unknown> },
        ]
      )[0].data;

    beforeEach(() => {
      mockPrisma.user.findUnique.mockResolvedValue({ role: 'USER' });
      mockPrisma.$transaction.mockImplementation(
        (fn: (tx: typeof mockPrisma) => unknown) => fn(mockPrisma),
      );
    });

    it('stores version 1 when a snippet is created', async () => {
      mockPrisma.snippet.create.mockResolvedValue(withRelations());
      await service.createSnippet(
        { name: 'debounce', code: 'const x = 1;', tags: [] },
        { userId: 1 } as never,
      );
      const data = (
        mockPrisma.snippet.create.mock.lastCall as [
          { data: { revisions: { create: { number: number; code: string } } } },
        ]
      )[0].data;
      expect(data.revisions.create).toMatchObject({
        number: 1,
        code: 'const x = 1;',
      });
    });

    it('adds the next version when the code changes', async () => {
      mockPrisma.snippet.findUnique.mockResolvedValue(current);
      mockPrisma.snippet.findFirst.mockResolvedValue({ id: 7 });
      mockPrisma.snippet.update.mockResolvedValue(
        withRelations({ code: 'const x = 2;' }),
      );
      mockPrisma.snippetRevision.findFirst.mockResolvedValue({ number: 3 });
      await service.updateSnippet(7, { code: 'const x = 2;' }, 1);
      expect(lastRevision()).toMatchObject({
        snippetId: 7,
        number: 4,
        code: 'const x = 2;',
        authorId: 1,
        restoredFrom: null,
      });
    });

    it('does not add a version when only tags change', async () => {
      mockPrisma.snippet.findUnique.mockResolvedValue(current);
      mockPrisma.snippet.findFirst.mockResolvedValue({ id: 7 });
      mockPrisma.snippet.update.mockResolvedValue(withRelations());
      await service.updateSnippet(7, { tags: ['react'] }, 1);
      expect(mockPrisma.snippetRevision.create).not.toHaveBeenCalled();
    });

    it('lists versions newest first for someone who can see the snippet', async () => {
      mockPrisma.snippet.findFirst.mockResolvedValue(
        withRelations({ permissions: [] }),
      );
      mockPrisma.snippetRevision.findMany.mockResolvedValue([
        {
          ...current,
          id: 12,
          number: 2,
          snippetId: 7,
          restoredFrom: null,
          authorId: 1,
          author: { id: 1, name: 'Ali' },
        },
      ]);
      const result = await service.getSnippetRevisions(7, 1);
      expect(mockPrisma.snippetRevision.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { snippetId: 7 },
          orderBy: { number: 'desc' },
        }),
      );
      expect(result[0]).toMatchObject({
        id: 12,
        number: 2,
        author: { id: 1, name: 'Ali' },
      });
    });

    it('hides the history of a snippet the user cannot see', async () => {
      mockPrisma.snippet.findFirst.mockResolvedValue(null);
      await expect(service.getSnippetRevisions(7, 2)).rejects.toThrow(
        NotFoundException,
      );
      expect(mockPrisma.snippetRevision.findMany).not.toHaveBeenCalled();
    });

    it('restores an old version as a new version', async () => {
      mockPrisma.snippet.findUnique.mockResolvedValue(current);
      mockPrisma.snippet.findFirst.mockResolvedValue({ id: 7 });
      mockPrisma.snippetRevision.findFirst
        .mockResolvedValueOnce({
          ...current,
          id: 10,
          number: 1,
          code: 'let x = 0;',
        })
        .mockResolvedValueOnce({ number: 5 });
      mockPrisma.snippet.update.mockResolvedValue(
        withRelations({ code: 'let x = 0;' }),
      );
      const result = await service.restoreSnippetRevision(7, 10, 1);
      expect(result.code).toBe('let x = 0;');
      expect(lastRevision()).toMatchObject({ number: 6, restoredFrom: 1 });
    });

    it('refuses a restore from someone without edit access', async () => {
      mockPrisma.snippet.findUnique.mockResolvedValue(current);
      mockPrisma.snippet.findFirst.mockResolvedValue(null);
      await expect(service.restoreSnippetRevision(7, 10, 2)).rejects.toThrow(
        ForbiddenException,
      );
      expect(mockPrisma.snippet.update).not.toHaveBeenCalled();
    });

    it('returns 404 for a version of another snippet', async () => {
      mockPrisma.snippet.findUnique.mockResolvedValue(current);
      mockPrisma.snippet.findFirst.mockResolvedValue({ id: 7 });
      mockPrisma.snippetRevision.findFirst.mockResolvedValue(null);
      await expect(service.restoreSnippetRevision(7, 99, 1)).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
