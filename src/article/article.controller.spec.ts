import { Test, TestingModule } from '@nestjs/testing';
import { ArticleController } from './article.controller';
import { ArticleService } from './article.service';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { ReactionService } from 'src/reaction/reaction.service';

describe('ArticleController', () => {
  let controller: ArticleController;
  let articleService: ArticleService;
  const summary = {
    counts: { LIKE: 2, INSIGHTFUL: 0, FIRE: 1 },
    mine: ['LIKE'],
  };
  const reactionService = {
    attach: jest.fn((_target: string, items: { id: number }[]) =>
      Promise.resolve(items.map((item) => ({ ...item, reactions: summary }))),
    ),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ArticleController],
      providers: [
        ArticleService,
        { provide: ReactionService, useValue: reactionService },
        {
          provide: PrismaService,
          useValue: {
            article: {
              findMany: jest.fn(),
              findUnique: jest.fn(),
              create: jest.fn(),
              update: jest.fn(),
              delete: jest.fn(),
              count: jest.fn(),
            },
          },
        },
        {
          provide: CACHE_MANAGER,
          useValue: {
            get: jest.fn(),
            set: jest.fn(),
            del: jest.fn(),
          },
        },
      ],
    }).compile();

    controller = module.get<ArticleController>(ArticleController);
    articleService = module.get(ArticleService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('adds reaction summaries to each article in a list page', async () => {
    jest.spyOn(articleService, 'getAllArticles').mockResolvedValue({
      data: [{ id: 1 }] as never,
      meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });

    const result = await controller.getAllArticles(1, 10, {
      userId: 7,
      email: 'a@b.c',
    });

    expect(reactionService.attach).toHaveBeenCalledWith(
      'ARTICLE',
      [{ id: 1 }],
      7,
    );
    expect(result.data[0].reactions).toEqual(summary);
  });
});
