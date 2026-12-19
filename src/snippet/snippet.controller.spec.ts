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
    forkSnippet: jest.fn(),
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

  it('forks a snippet as the signed-in user', async () => {
    mockSnippetService.forkSnippet.mockResolvedValue({ id: 20 });
    await expect(
      controller.forkSnippet(7, { userId: 1, email: 'a@b.c' }),
    ).resolves.toEqual({ id: 20 });
    expect(mockSnippetService.forkSnippet).toHaveBeenCalledWith(7, 1);
  });
});
