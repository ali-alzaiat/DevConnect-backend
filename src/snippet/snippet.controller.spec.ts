import { Test, TestingModule } from '@nestjs/testing';
import { SnippetController } from './snippet.controller';
import { SnippetService } from './snippet.service';

describe('SnippetController', () => {
  let controller: SnippetController;
  const mockSnippetService = {
    getAllSnippets: jest.fn(),
    getSnippetById: jest.fn(),
    createSnippet: jest.fn(),
    updateSnippet: jest.fn(),
    deleteSnippet: jest.fn(),
    getSnippetRevisions: jest.fn(),
    restoreSnippetRevision: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [SnippetController],
      providers: [{ provide: SnippetService, useValue: mockSnippetService }],
    }).compile();

    controller = module.get<SnippetController>(SnippetController);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('lists versions for the current user', async () => {
    mockSnippetService.getSnippetRevisions.mockResolvedValue([]);
    await controller.getSnippetRevisions(7, { userId: 3 } as never);
    expect(mockSnippetService.getSnippetRevisions).toHaveBeenCalledWith(7, 3);
  });

  it('restores a version for the current user', async () => {
    await controller.restoreSnippetRevision(7, 10, { userId: 3 } as never);
    expect(mockSnippetService.restoreSnippetRevision).toHaveBeenCalledWith(
      7,
      10,
      3,
    );
  });
});
