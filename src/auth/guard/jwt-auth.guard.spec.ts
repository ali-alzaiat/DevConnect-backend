import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiTokenService } from 'src/api-token/api-token.service';
import { API_TOKEN_SCOPES_KEY } from '../decorator/api-token-scopes.decorator';
import { AuthenticatedRequest, JwtAuthGuard } from './jwt-auth.guard';

describe('JwtAuthGuard with API tokens', () => {
  const apiTokens = { authenticate: jest.fn() };
  const reflector = { getAllAndOverride: jest.fn() };
  const guard = new JwtAuthGuard(
    reflector as unknown as Reflector,
    apiTokens as unknown as ApiTokenService,
  );

  function contextFor(request: Partial<AuthenticatedRequest>) {
    return {
      getType: () => 'http',
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
  }

  function routeMeta(meta: { isPublic?: boolean; scopes?: string[] }) {
    reflector.getAllAndOverride.mockImplementation((key: string) =>
      key === 'isPublic'
        ? meta.isPublic
        : key === API_TOKEN_SCOPES_KEY
          ? meta.scopes
          : undefined,
    );
  }

  beforeEach(() => {
    jest.resetAllMocks();
    apiTokens.authenticate.mockResolvedValue({
      tokenId: 1,
      userId: 5,
      email: 'e@x.dev',
      scopes: ['articles:read'],
    });
  });

  const tokenRequest = () =>
    ({
      headers: { authorization: 'Bearer dc_pat_secret' },
    }) as unknown as AuthenticatedRequest;

  it('lets a token with the scope through and sets the user', async () => {
    routeMeta({ scopes: ['articles:read'] });
    const request = tokenRequest();
    await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);
    expect(request.user).toEqual({ userId: 5, email: 'e@x.dev' });
    expect(request.apiToken).toEqual({ tokenId: 1, scopes: ['articles:read'] });
  });

  it('rejects a token missing the scope', async () => {
    routeMeta({ scopes: ['articles:write'] });
    await expect(guard.canActivate(contextFor(tokenRequest()))).rejects.toThrow(
      'API token is missing scope: articles:write',
    );
  });

  it('rejects tokens on routes not opened to tokens', async () => {
    routeMeta({});
    await expect(guard.canActivate(contextFor(tokenRequest()))).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('skips authentication on public routes', async () => {
    routeMeta({ isPublic: true });
    await expect(guard.canActivate(contextFor(tokenRequest()))).resolves.toBe(
      true,
    );
    expect(apiTokens.authenticate).not.toHaveBeenCalled();
  });
});
