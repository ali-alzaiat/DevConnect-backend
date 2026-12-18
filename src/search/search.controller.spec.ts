import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { SearchController } from './search.controller';
import { SearchService } from './search.service';

describe('SearchController', () => {
  let app: INestApplication<App>;
  const searchService = { search: jest.fn() };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [SearchController],
      providers: [{ provide: SearchService, useValue: searchService }],
    }).compile();
    app = module.createNestApplication();
    // Stand in for the JWT guard: every request is user 7
    app.use((req: { user?: unknown }, _res: unknown, next: () => void) => {
      req.user = { userId: 7 };
      next();
    });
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
  beforeEach(() => searchService.search.mockReset());

  it('searches for the signed-in user with a trimmed query', async () => {
    const empty = { items: [], total: 0 };
    searchService.search.mockResolvedValue({
      articles: empty,
      snippets: empty,
      projects: empty,
      people: empty,
    });

    await request(app.getHttpServer())
      .get('/search')
      .query({ q: '  nest guard ', limit: 3 })
      .expect(200);

    expect(searchService.search).toHaveBeenCalledWith('nest guard', 7, 3);
  });

  it.each([
    [{}],
    [{ q: '' }],
    [{ q: 'x'.repeat(201) }],
    [{ q: 'ok', limit: 0 }],
    [{ q: 'ok', limit: 21 }],
  ])('rejects %j', async (query) => {
    await request(app.getHttpServer()).get('/search').query(query).expect(400);
    expect(searchService.search).not.toHaveBeenCalled();
  });
});
