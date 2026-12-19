import {
  CanActivate,
  ExecutionContext,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { ProfileController } from './profile.controller';
import { ProfileService } from './profile.service';

/** Signs every request in as user 7, like the global JWT guard would */
class FakeAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<{ user: unknown }>();
    req.user = { userId: 7, email: 'ada@example.com' };
    return true;
  }
}

describe('ProfileController', () => {
  let app: INestApplication<App>;
  const service = {
    getProfile: jest.fn().mockResolvedValue({ id: 3 }),
    getActivity: jest.fn().mockResolvedValue({ days: [] }),
    updateProfile: jest.fn().mockResolvedValue({ id: 7 }),
    setAvatar: jest.fn().mockResolvedValue({ avatarUrl: '/v1/user/7/avatar' }),
    removeAvatar: jest.fn().mockResolvedValue(undefined),
    getAvatar: jest.fn(),
    setPins: jest.fn().mockResolvedValue([]),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ProfileController],
      providers: [{ provide: ProfileService, useValue: service }],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalGuards(new FakeAuthGuard());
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

  it("reads someone's profile as the signed-in viewer", async () => {
    await request(app.getHttpServer()).get('/user/3/profile').expect(200);
    expect(service.getProfile).toHaveBeenCalledWith(3, 7);
  });

  it('rejects a non-numeric id', async () => {
    await request(app.getHttpServer()).get('/user/abc/profile').expect(400);
  });

  it('reads the activity heatmap', async () => {
    await request(app.getHttpServer()).get('/user/3/activity').expect(200);
    expect(service.getActivity).toHaveBeenCalledWith(3, 7);
  });

  describe('PATCH /user/me/profile', () => {
    it('turns blank fields into null and keeps valid links', async () => {
      await request(app.getHttpServer())
        .patch('/user/me/profile')
        .send({
          bio: '  ',
          githubUrl: 'https://github.com/ada',
          linkedinUrl: 'https://www.linkedin.com/in/ada-l',
          skills: ['Go'],
        })
        .expect(200);
      expect(service.updateProfile).toHaveBeenCalledWith(7, {
        bio: null,
        githubUrl: 'https://github.com/ada',
        linkedinUrl: 'https://www.linkedin.com/in/ada-l',
        skills: ['Go'],
      });
    });

    it.each([
      ['githubUrl', 'https://gitlab.com/ada'],
      ['linkedinUrl', 'https://example.com/in/ada'],
      ['websiteUrl', 'javascript:alert(1)'],
      ['websiteUrl', 'not a url'],
      ['bio', 'x'.repeat(501)],
    ])('rejects a bad %s', async (field, value) => {
      await request(app.getHttpServer())
        .patch('/user/me/profile')
        .send({ [field]: value })
        .expect(400);
      expect(service.updateProfile).not.toHaveBeenCalled();
    });

    it('rejects more than 20 skills', async () => {
      await request(app.getHttpServer())
        .patch('/user/me/profile')
        .send({ skills: Array.from({ length: 21 }, (_, i) => `s${i}`) })
        .expect(400);
    });
  });

  it('passes the uploaded file to the service', async () => {
    await request(app.getHttpServer())
      .put('/user/me/avatar')
      .attach('file', Buffer.from([137, 80, 78, 71]), 'me.png')
      .expect(200);
    const [userId, file] = service.setAvatar.mock.calls[0] as [
      number,
      { buffer: Buffer },
    ];
    expect(userId).toBe(7);
    expect(file.buffer).toEqual(Buffer.from([137, 80, 78, 71]));
  });

  it('refuses an upload over 512 KB before it reaches the service', async () => {
    await request(app.getHttpServer())
      .put('/user/me/avatar')
      .attach('file', Buffer.alloc(513 * 1024), 'big.png')
      .expect(413);
    expect(service.setAvatar).not.toHaveBeenCalled();
  });

  it('serves the avatar with its type and cache headers', async () => {
    service.getAvatar.mockResolvedValue({
      data: Buffer.from([1, 2, 3]),
      mimeType: 'image/webp',
      updatedAt: new Date(0),
    });
    const res = await request(app.getHttpServer())
      .get('/user/7/avatar')
      .expect(200);
    expect(res.headers['content-type']).toBe('image/webp');
    expect(res.headers['cache-control']).toContain('immutable');
    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
  });

  it('validates pins', async () => {
    await request(app.getHttpServer())
      .put('/user/me/pins')
      .send({ pins: [{ kind: 'VIDEO', id: 1 }] })
      .expect(400);
    await request(app.getHttpServer())
      .put('/user/me/pins')
      .send({ pins: [{ kind: 'ARTICLE', id: 1 }] })
      .expect(200);
    expect(service.setPins).toHaveBeenCalledWith(7, {
      pins: [{ kind: 'ARTICLE', id: 1 }],
    });
  });

  it('removes the avatar', async () => {
    await request(app.getHttpServer()).delete('/user/me/avatar').expect(204);
    expect(service.removeAvatar).toHaveBeenCalledWith(7);
  });
});
