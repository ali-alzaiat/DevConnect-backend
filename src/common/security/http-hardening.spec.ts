import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { AppController } from 'src/app.controller';
import { AppService } from 'src/app.service';
import { AuthController } from 'src/auth/auth.controller';
import { AuthService } from 'src/auth/auth.service';
import { UserService } from 'src/user/user.service';
import { HttpThrottlerGuard } from '../throttler/http-throttler.guard';
import { throttlerOptions } from '../throttler/throttler.config';
import { applyHttpHardening, parseTrustProxy } from './http-hardening';

/**
 * Boots the real auth and health controllers with the same throttler and
 * Express hardening as main.ts / AppModule, using small limits from env.
 */
describe('HTTP hardening (helmet, compression, rate limits)', () => {
  let app: INestApplication<App>;
  const authService = {
    login: jest.fn().mockResolvedValue({ accessToken: 't' }),
    signup: jest.fn(),
    forgotPassword: jest.fn().mockResolvedValue({ message: 'ok' }),
    resetPassword: jest.fn(),
  };

  beforeEach(async () => {
    process.env.AUTH_THROTTLE_LIMIT = '3';
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          ignoreEnvFile: true,
          load: [() => ({ THROTTLE_LIMIT: 6 })],
        }),
        ThrottlerModule.forRootAsync({
          imports: [ConfigModule],
          useFactory: throttlerOptions,
          inject: [ConfigService],
        }),
      ],
      controllers: [AuthController, AppController],
      providers: [
        AppService,
        { provide: AuthService, useValue: authService },
        { provide: UserService, useValue: { findById: jest.fn() } },
        { provide: APP_GUARD, useClass: HttpThrottlerGuard },
      ],
    }).compile();

    const nestApp = moduleRef.createNestApplication<NestExpressApplication>();
    nestApp.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    nestApp.useGlobalPipes(new ValidationPipe({ whitelist: true }));
    applyHttpHardening(nestApp);
    await nestApp.init();
    app = nestApp as INestApplication<App>;
  });

  afterEach(async () => {
    delete process.env.AUTH_THROTTLE_LIMIT;
    await app.close();
  });

  const login = () =>
    request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({ email: 'a@b.com', password: 'Password1!' });

  it('sends helmet security headers', async () => {
    const res = await request(app.getHttpServer()).get('/v1/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toContain(
      "default-src 'self'",
    );
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('compresses large responses when the client accepts gzip', async () => {
    authService.forgotPassword.mockResolvedValueOnce({
      message: 'x'.repeat(5_000),
    });
    const res = await request(app.getHttpServer())
      .post('/v1/auth/forgot-password')
      .set('Accept-Encoding', 'gzip')
      .send({ email: 'a@b.com' });
    expect(res.status).toBe(200);
    expect(res.headers['content-encoding']).toBe('gzip');
  });

  it('returns 429 after the stricter auth limit', async () => {
    for (let i = 0; i < 3; i++) await login().expect(200);
    const res = await login().expect(429);
    expect((res.body as { message: string }).message).toBe(
      'Too many requests, please try again later.',
    );
    expect(res.headers['retry-after']).toBeDefined();
  });

  it('applies the global limit to other routes', async () => {
    // GET /v1/auth/me has no auth guard here, so it errors with 500, but the
    // throttler runs first and counts each request.
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) {
      statuses.push(
        (await request(app.getHttpServer()).get('/v1/auth/me')).status,
      );
    }
    expect(statuses.slice(0, 6)).not.toContain(429);
    expect(statuses[6]).toBe(429);
  });

  it('never rate-limits the health check', async () => {
    for (let i = 0; i < 10; i++) {
      await request(app.getHttpServer()).get('/v1/health').expect(200);
    }
  });

  it('parses TRUST_PROXY values', () => {
    expect(parseTrustProxy('1')).toBe(1);
    expect(parseTrustProxy('true')).toBe(true);
    expect(parseTrustProxy('false')).toBe(false);
    expect(parseTrustProxy('loopback')).toBe('loopback');
  });
});
