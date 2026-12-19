import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, NotFoundException } from '@nestjs/common';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { PublicPageController } from './public-page.controller';
import { PublicPageService } from './public-page.service';

describe('PublicPageController', () => {
  let app: INestApplication<App>;
  const service = {
    getArticle: jest.fn(),
    getSnippet: jest.fn(),
    getProject: jest.fn(),
    getProfile: jest.fn(),
    getSitemap: jest.fn(),
  };

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [PublicPageController],
      providers: [{ provide: PublicPageService, useValue: service }],
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });

  afterAll(() => app.close());
  afterEach(() => jest.clearAllMocks());

  it('serves a public article with a short shared cache', async () => {
    service.getArticle.mockResolvedValue({ id: 1, title: 'Hello' });
    const res = await request(app.getHttpServer()).get('/public/articles/1');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: 1, title: 'Hello' });
    expect(res.headers['cache-control']).toBe('public, max-age=300');
    expect(service.getArticle).toHaveBeenCalledWith(1);
  });

  it('answers 404 for items that are not public', async () => {
    service.getSnippet.mockRejectedValue(new NotFoundException());
    const res = await request(app.getHttpServer()).get('/public/snippets/2');
    expect(res.status).toBe(404);
  });

  it('rejects ids that are not numbers', async () => {
    const res = await request(app.getHttpServer()).get('/public/projects/abc');
    expect(res.status).toBe(400);
    expect(service.getProject).not.toHaveBeenCalled();
  });

  it('serves profiles and the sitemap', async () => {
    service.getProfile.mockResolvedValue({ id: 2 });
    service.getSitemap.mockResolvedValue({ entries: [] });
    await request(app.getHttpServer()).get('/public/users/2').expect(200);
    await request(app.getHttpServer()).get('/public/sitemap').expect(200, {
      entries: [],
    });
  });
});
