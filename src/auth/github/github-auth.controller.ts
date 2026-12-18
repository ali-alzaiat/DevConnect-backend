import { Controller, Get, Logger, Query, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { CookieOptions, Request, Response } from 'express';
import { randomBytes, timingSafeEqual } from 'crypto';
import { AuthService } from '../auth.service';
import { PublicRoute } from '../decorator/public-route.decorator';
import { setRefreshCookie } from '../refresh-cookie';
import {
  GithubOAuthClient,
  GithubSignInError,
  GithubSignInException,
} from './github-oauth.client';
import {
  AuthProvidersDto,
  GithubCallbackQueryDto,
  GithubStartQueryDto,
} from './github-auth.dto';

export const GITHUB_STATE_COOKIE = 'dc_github_state';
const STATE_COOKIE_PATH = '/v1/auth/github';
const STATE_TTL_MS = 10 * 60 * 1000;

/**
 * Only same-app paths are allowed after sign-in, so the flow can't be used to
 * send people to another site.
 */
export const safeNextPath = (next: string | undefined): string =>
  next && next.startsWith('/') && !next.startsWith('//') && !next.includes('\\')
    ? next
    : '/';

const sameString = (a: string, b: string) => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};

/**
 * "Continue with GitHub". The browser is sent to GitHub and back here; on
 * success the refresh cookie is set and the browser lands in the app, which
 * then gets its access token through POST /v1/auth/refresh as on any reload.
 * No token ever appears in a URL.
 */
@ApiTags('Auth')
@Controller('auth')
export class GithubAuthController {
  private readonly logger = new Logger(GithubAuthController.name);

  constructor(
    private readonly authService: AuthService,
    private readonly github: GithubOAuthClient,
    private readonly configService: ConfigService,
  ) {}

  @PublicRoute()
  @Get('providers')
  @ApiOperation({ summary: 'List the sign-in methods offered besides email' })
  @ApiResponse({ status: 200, type: AuthProvidersDto })
  getAuthProviders(): AuthProvidersDto {
    return { github: this.github.isConfigured };
  }

  @PublicRoute()
  @Get('github')
  @ApiOperation({
    summary: 'Start signing in with GitHub',
    description:
      'Open this URL in the browser (not with fetch). It redirects to GitHub, which redirects back to /v1/auth/github/callback.',
  })
  @ApiResponse({ status: 302, description: 'Redirect to GitHub' })
  startGithubSignIn(
    @Query() query: GithubStartQueryDto,
    @Res() res: Response,
  ): void {
    if (!this.github.isConfigured) {
      return this.redirectWithError(res, 'unavailable');
    }
    const state = randomBytes(16).toString('hex');
    res.cookie(
      GITHUB_STATE_COOKIE,
      `${state}:${encodeURIComponent(safeNextPath(query.next))}`,
      this.stateCookieOptions(STATE_TTL_MS),
    );
    res.redirect(this.github.authorizeUrl(state));
  }

  @PublicRoute()
  @Get('github/callback')
  @ApiOperation({
    summary: 'GitHub sends the browser back here',
    description:
      'Signs in, links or creates the account, sets the refresh cookie and redirects to the app. On failure it redirects to /login?error=github_<reason>.',
  })
  @ApiResponse({ status: 302, description: 'Redirect to the app' })
  async githubCallback(
    @Query() query: GithubCallbackQueryDto,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const cookies = req.cookies as Record<string, unknown> | undefined;
    const saved = cookies?.[GITHUB_STATE_COOKIE];
    res.clearCookie(GITHUB_STATE_COOKIE, this.stateCookieOptions());

    if (query.error) {
      return this.redirectWithError(res, 'denied');
    }
    const [savedState, savedNext] =
      typeof saved === 'string' ? saved.split(':') : [];
    if (
      !savedState ||
      !query.state ||
      !query.code ||
      !sameString(savedState, query.state)
    ) {
      this.logger.warn('GitHub callback with a missing or wrong state');
      return this.redirectWithError(res, 'state');
    }

    try {
      const profile = await this.github.fetchProfile(query.code);
      const session = await this.authService.signInWithGitHub(profile);
      setRefreshCookie(res, this.configService, session.refreshToken);
      res.redirect(
        `${this.frontendUrl}${safeNextPath(decodeURIComponent(savedNext ?? ''))}`,
      );
    } catch (error) {
      if (error instanceof GithubSignInException) {
        return this.redirectWithError(res, error.reason);
      }
      this.logger.error(
        `GitHub sign-in failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      this.redirectWithError(res, 'failed');
    }
  }

  private get frontendUrl(): string {
    return (
      this.configService.get<string>('FRONTEND_URL') ?? 'http://localhost:5173'
    ).replace(/\/$/, '');
  }

  private redirectWithError(res: Response, reason: GithubSignInError) {
    res.redirect(`${this.frontendUrl}/login?error=github_${reason}`);
  }

  /**
   * Lax so the cookie comes back on GitHub's top-level redirect to the
   * callback, whatever COOKIE_SAME_SITE is set to.
   */
  private stateCookieOptions(maxAge?: number): CookieOptions {
    return {
      httpOnly: true,
      secure: this.configService.get<string>('COOKIE_SECURE') !== 'false',
      sameSite: 'lax',
      path: STATE_COOKIE_PATH,
      ...(maxAge ? { maxAge } : {}),
    };
  }
}
