import { Test } from '@nestjs/testing';
import {
  CanActivate,
  ExecutionContext,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { CommentController } from './comment.controller';
import { CommentService } from './comment.service';
import { COMMENT_MAX_LENGTH } from './dto/create-comment.dto';

/** Stands in for JwtAuthGuard: every request is user 7 */
class FakeAuth implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    ctx.switchToHttp().getRequest<{ user: unknown }>().user = {
      userId: 7,
      email: 'ada@example.com',
    };
    return true;
  }
}

describe('CommentController', () => {
  let app: INestApplication<App>;
  const service = {
    getComments: jest.fn().mockResolvedValue({ data: [], meta: {} }),
    getReplies: jest.fn().mockResolvedValue({ data: [], meta: {} }),
    createComment: jest.fn().mockResolvedValue({ id: 1 }),
    updateComment: jest.fn().mockResolvedValue({ id: 1 }),
    deleteComment: jest.fn().mockResolvedValue(undefined),
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [CommentController],
      providers: [{ provide: CommentService, useValue: service }],
    }).compile();
    app = module.createNestApplication();
    app.useGlobalGuards(new FakeAuth());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    await app.init();
  });

  afterAll(() => app.close());
  beforeEach(() => jest.clearAllMocks());

  it('lists comments for a target', async () => {
    await request(app.getHttpServer())
      .get('/comments?targetType=ARTICLE&targetId=3&order=oldest&page=2')
      .expect(200);
    expect(service.getComments).toHaveBeenCalledWith(
      'ARTICLE',
      3,
      7,
      'oldest',
      2,
      20,
    );
  });

  it('rejects an unknown target type', async () => {
    await request(app.getHttpServer())
      .get('/comments?targetType=PROJECT&targetId=3')
      .expect(400);
  });

  it('trims the body and rejects blank comments', async () => {
    await request(app.getHttpServer())
      .post('/comments')
      .send({ targetType: 'SNIPPET', targetId: 4, body: '   ' })
      .expect(400);

    await request(app.getHttpServer())
      .post('/comments')
      .send({ targetType: 'SNIPPET', targetId: 4, body: '  hi  ' })
      .expect(201);
    expect(service.createComment).toHaveBeenCalledWith(
      { targetType: 'SNIPPET', targetId: 4, body: 'hi' },
      7,
    );
  });

  it('rejects overly long comments', async () => {
    await request(app.getHttpServer())
      .patch('/comments/1')
      .send({ body: 'x'.repeat(COMMENT_MAX_LENGTH + 1) })
      .expect(400);
  });

  it('deletes with 204', async () => {
    await request(app.getHttpServer()).delete('/comments/5').expect(204);
    expect(service.deleteComment).toHaveBeenCalledWith(5, 7);
  });
});
