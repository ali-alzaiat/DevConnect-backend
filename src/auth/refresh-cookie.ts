import { ConfigService } from '@nestjs/config';
import type { CookieOptions, Response } from 'express';
import type { IssuedRefreshToken } from './refresh-token.service';

export const REFRESH_COOKIE_NAME = 'dc_refresh';

/**
 * The cookie is only sent to the auth routes that need it (refresh, logout),
 * not to every API call.
 */
export const REFRESH_COOKIE_PATH = '/v1/auth';

type SameSite = 'lax' | 'strict' | 'none';
const SAME_SITE_VALUES: SameSite[] = ['lax', 'strict', 'none'];

/**
 * Options for the refresh token cookie: httpOnly so page scripts can't read
 * it, Secure, and SameSite=lax by default. Set COOKIE_SAME_SITE=none when the
 * API and the frontend are served from different sites; COOKIE_SECURE=false
 * only for plain-http development in browsers that refuse Secure cookies on
 * localhost.
 */
export const refreshCookieOptions = (
  config: ConfigService,
  expiresAt?: Date,
): CookieOptions => {
  const sameSiteSetting = config
    .get<string>('COOKIE_SAME_SITE')
    ?.toLowerCase() as SameSite | undefined;
  const sameSite =
    sameSiteSetting && SAME_SITE_VALUES.includes(sameSiteSetting)
      ? sameSiteSetting
      : 'lax';
  const domain = config.get<string>('COOKIE_DOMAIN') || undefined;

  return {
    httpOnly: true,
    // SameSite=None is only accepted together with Secure
    secure:
      sameSite === 'none' || config.get<string>('COOKIE_SECURE') !== 'false',
    sameSite,
    path: REFRESH_COOKIE_PATH,
    domain,
    ...(expiresAt ? { expires: expiresAt } : {}),
  };
};

/** Puts a newly issued refresh token in the browser's cookie. */
export const setRefreshCookie = (
  res: Response,
  config: ConfigService,
  refreshToken: IssuedRefreshToken,
) => {
  res.cookie(
    REFRESH_COOKIE_NAME,
    refreshToken.token,
    refreshCookieOptions(config, refreshToken.expiresAt),
  );
};
