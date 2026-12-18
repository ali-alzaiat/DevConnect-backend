import { Test, TestingModule } from '@nestjs/testing';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';
import { UserEntity } from 'src/user/entities/user.entity';

describe('AiController', () => {
  let controller: AiController;
  const aiService = {
    usage: jest.fn(),
    summarizeArticle: jest.fn(),
    explainSnippet: jest.fn(),
    suggestTasks: jest.fn(),
    suggestTags: jest.fn(),
  };
  const user = { userId: 7 } as UserEntity;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AiController],
      providers: [{ provide: AiService, useValue: aiService }],
    }).compile();
    controller = module.get(AiController);
  });

  it('passes the current user to each helper', async () => {
    await controller.getAiUsage(user);
    await controller.summarizeArticle(1, user);
    await controller.explainSnippet(2, user);
    await controller.suggestTasks(3, { goal: 'Ship' }, user);
    await controller.suggestTags({ kind: 'article', content: 'x' }, user);

    expect(aiService.usage).toHaveBeenCalledWith(7);
    expect(aiService.summarizeArticle).toHaveBeenCalledWith(1, 7);
    expect(aiService.explainSnippet).toHaveBeenCalledWith(2, 7);
    expect(aiService.suggestTasks).toHaveBeenCalledWith(3, 7, 'Ship');
    expect(aiService.suggestTags).toHaveBeenCalledWith(
      { kind: 'article', content: 'x' },
      7,
    );
  });
});
