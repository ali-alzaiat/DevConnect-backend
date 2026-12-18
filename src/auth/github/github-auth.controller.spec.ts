import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { AuthService } from '../auth.service';
import { REFRESH_COOKIE_NAME } from '../refresh-cookie';
import {
  GITHUB_STATE_COOKIE,
  GithubAuthController,
  safeNextPath,
} from './github-auth.controller';
import {
  GithubOAuthClient,
  GithubSignInException,
} from './github-oauth.client';

describe('GithubAuthController', () => {
  let controller: GithubAuthController;
  const github = {
    isConfigured: true,
    authorizeUrl: jest.fn((state: string) => `https://github.test/?s=${state}`),
    fetchProfile: jest.fn(),
  };
  const authService = { signInWithGitHub: jest.fn() };
  const config = {
    get: jest.fn((key: string) =>
      key === 'FRONTEND_URL' ? 'http://app.test/' : undefined,
    ),
  };
  const mockResponse = () =>
    ({
      cookie: jest.fn(),
      clearCookie: jest.fn(),
      redirect: jest.fn(),
    }) as unknown as Response & {
      cookie: jest.Mock;
      clearCookie: jest.Mock;
      redirect: jest.Mock;
    };
  const withStateCookie = (value?: string) =>
    ({
      cookies: value ? { [GITHUB_STATE_COOKIE]: value } : {},
    }) as unknown as Request;

  beforeEach(async () => {
    github.isConfigured = true;
    const module: TestingModule = await Test.createTestingModule({
      controllers: [GithubAuthController],
      providers: [
        { provide: GithubOAuthClient, useValue: github },
        { provide: AuthService, useValue: authService },
        { provide: ConfigService, useValue: config },
      ],
    }).compile();
    controller = module.get(GithubAuthController);
  });

  afterEach(() => jest.clearAllMocks());

  it('reports whether GitHub sign-in is available', () => {
    expect(controller.getAuthProviders()).toEqual({ github: true });
    github.isConfigured = false;
    expect(controller.getAuthProviders()).toEqual({ github: false });
  });

  describe('start', () => {
    it('saves a random state with the next path and redirects to GitHub', () => {
      const res = mockResponse();

      controller.startGithubSignIn({ next: '/projects' }, res);

      const [name, value, options] = res.cookie.mock.calls[0] as [
        string,
        string,
        Record<string, unknown>,
      ];
      const [state, next] = value.split(':');
      expect(name).toBe(GITHUB_STATE_COOKIE);
      expect(state).toMatch(/^[0-9a-f]{32}$/);
      expect(decodeURIComponent(next)).toBe('/projects');
      expect(options).toMatchObject({
        httpOnly: true,
        sameSite: 'lax',
        path: '/v1/auth/github',
      });
      expect(res.redirect).toHaveBeenCalledWith(
        `https://github.test/?s=${state}`,
      );
    });

    it('sends the user back to login when GitHub is not configured', () => {
      github.isConfigured = false;
      const res = mockResponse();

      controller.startGithubSignIn({}, res);

      expect(res.cookie).not.toHaveBeenCalled();
      expect(res.redirect).toHaveBeenCalledWith(
        'http://app.test/login?error=github_unavailable',
      );
    });
  });

  describe('callback', () => {
    const session = {
      response: { token: 'a', user: { id: 1, email: 'e', name: 'n' } },
      refreshToken: { token: 'r', expiresAt: new Date('2027-01-01') },
    };

    it('signs in, sets the refresh cookie and opens the saved path', async () => {
      github.fetchProfile.mockResolvedValue({ id: '1' });
      authService.signInWithGitHub.mockResolvedValue(session);
      const res = mockResponse();

      await controller.githubCallback(
        { code: 'c', state: 'abc' },
        withStateCookie(`abc:${encodeURIComponent('/projects/4')}`),
        res,
      );

      expect(github.fetchProfile).toHaveBeenCalledWith('c');
      expect(res.clearCookie).toHaveBeenCalledWith(
        GITHUB_STATE_COOKIE,
        expect.objectContaining({ path: '/v1/auth/github' }),
      );
      expect(res.cookie).toHaveBeenCalledWith(
        REFRESH_COOKIE_NAME,
        'r',
        expect.objectContaining({ httpOnly: true, path: '/v1/auth' }),
      );
      expect(res.redirect).toHaveBeenCalledWith('http://app.test/projects/4');
    });

    it('rejects a state that does not match the cookie', async () => {
      const res = mockResponse();

      await controller.githubCallback(
        { code: 'c', state: 'other' },
        withStateCookie('abc:%2F'),
        res,
      );

      expect(github.fetchProfile).not.toHaveBeenCalled();
      expect(res.redirect).toHaveBeenCalledWith(
        'http://app.test/login?error=github_state',
      );
    });

    it('rejects a callback without the state cookie', async () => {
      const res = mockResponse();

      await controller.githubCallback(
        { code: 'c', state: 'abc' },
        withStateCookie(),
        res,
      );

      expect(res.redirect).toHaveBeenCalledWith(
        'http://app.test/login?error=github_state',
      );
    });

    it('handles the user cancelling on GitHub', async () => {
      const res = mockResponse();

      await controller.githubCallback(
        { error: 'access_denied', state: 'abc' },
        withStateCookie('abc:%2F'),
        res,
      );

      expect(res.redirect).toHaveBeenCalledWith(
        'http://app.test/login?error=github_denied',
      );
    });

    it('passes a sign-in refusal on to the login page', async () => {
      github.fetchProfile.mockResolvedValue({ id: '1' });
      authService.signInWithGitHub.mockRejectedValue(
        new GithubSignInException('no_verified_email'),
      );
      const res = mockResponse();

      await controller.githubCallback(
        { code: 'c', state: 'abc' },
        withStateCookie('abc:%2F'),
        res,
      );

      expect(res.cookie).not.toHaveBeenCalled();
      expect(res.redirect).toHaveBeenCalledWith(
        'http://app.test/login?error=github_no_verified_email',
      );
    });

    it('reports unexpected errors as a failed sign-in', async () => {
      github.fetchProfile.mockRejectedValue(new Error('network down'));
      const res = mockResponse();

      await controller.githubCallback(
        { code: 'c', state: 'abc' },
        withStateCookie('abc:%2F'),
        res,
      );

      expect(res.redirect).toHaveBeenCalledWith(
        'http://app.test/login?error=github_failed',
      );
    });
  });

  it.each([
    [undefined, '/'],
    ['/projects', '/projects'],
    ['//evil.example', '/'],
    ['https://evil.example', '/'],
    ['/\\evil.example', '/'],
  ])('safeNextPath(%p) is %p', (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });
});
