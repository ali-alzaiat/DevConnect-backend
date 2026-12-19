import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { ReactionController } from './reaction.controller';
import { ReactionService } from './reaction.service';

describe('ReactionController', () => {
  let app: INestApplication<App>;
  const summary = {
    counts: { LIKE: 1, INSIGHTFUL: 0, FIRE: 0 },
    mine: ['LIKE'],
  };
  const reactionService = {
    addReaction: jest.fn().mockResolvedValue(summary),
    removeReaction: jest.fn().mockResolvedValue(summary),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ReactionController],
      providers: [{ provide: ReactionService, useValue: reactionService }],
    }).compile();

    app = module.createNestApplication();
    // Stand-in for the JWT guard: every request is user 7
    app.use((req: { user?: unknown }, _res: unknown, next: () => void) => {
      req.user = { userId: 7, email: 'a@b.c' };
      next();
    });
    app.useGlobalPipes(new ValidationPipe());
    await app.init();
  });

  afterEach(async () => {
    jest.clearAllMocks();
    await app.close();
  });

  it('PUT adds a reaction to an article', async () => {
    await request(app.getHttpServer())
      .put('/article/4/reactions/LIKE')
      .expect(200)
      .expect(summary);
    expect(reactionService.addReaction).toHaveBeenCalledWith(
      'ARTICLE',
      4,
      'LIKE',
      7,
    );
  });

  it('DELETE removes a reaction from a snippet', async () => {
    await request(app.getHttpServer())
      .delete('/snippet/2/reactions/FIRE')
      .expect(200);
    expect(reactionService.removeReaction).toHaveBeenCalledWith(
      'SNIPPET',
      2,
      'FIRE',
      7,
    );
  });

  it('rejects reactions outside the fixed set', async () => {
    await request(app.getHttpServer())
      .put('/article/4/reactions/HEART')
      .expect(400);
    expect(reactionService.addReaction).not.toHaveBeenCalled();
  });
});
