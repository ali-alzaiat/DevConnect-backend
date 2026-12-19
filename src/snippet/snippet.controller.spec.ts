import { Test, TestingModule } from '@nestjs/testing';
import { SnippetController } from './snippet.controller';
import { SnippetService } from './snippet.service';
import { ReactionService } from 'src/reaction/reaction.service';

describe('SnippetController', () => {
  let controller: SnippetController;
  const summary = {
    counts: { LIKE: 2, INSIGHTFUL: 0, FIRE: 1 },
    mine: ['LIKE'],
  };
  const reactionService = {
    attach: jest.fn((_target: string, items: { id: number }[]) =>
      Promise.resolve(items.map((item) => ({ ...item, reactions: summary }))),
    ),
  };
  const mockSnippetService = {
    getAllSnippets: jest.fn(),
    getSnippetById: jest.fn(),
    createSnippet: jest.fn(),
    updateSnippet: jest.fn(),
    deleteSnippet: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [SnippetController],
      providers: [
        { provide: SnippetService, useValue: mockSnippetService },
        { provide: ReactionService, useValue: reactionService },
      ],
    }).compile();

    controller = module.get<SnippetController>(SnippetController);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('adds reaction summaries to each snippet in a list page', async () => {
    mockSnippetService.getAllSnippets.mockResolvedValue({
      data: [{ id: 1 }, { id: 2 }],
      meta: { page: 1, limit: 10, total: 2, totalPages: 1 },
    });

    const result = await controller.getAllSnippets(1, 10, {
      userId: 7,
      email: 'a@b.c',
    });

    expect(reactionService.attach).toHaveBeenCalledWith(
      'SNIPPET',
      [{ id: 1 }, { id: 2 }],
      7,
    );
    expect(result.data[1].reactions).toEqual(summary);
    expect(result.meta.total).toBe(2);
  });

  it('adds the reaction summary to a single snippet', async () => {
    mockSnippetService.getSnippetById.mockResolvedValue({ id: 3 });

    const result = await controller.getSnippetById(3, {
      userId: 7,
      email: 'a@b.c',
    });

    expect(result.reactions).toEqual(summary);
  });
});
