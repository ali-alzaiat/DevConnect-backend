import { ConfigService } from '@nestjs/config';
import { ThrottlerModuleOptions } from '@nestjs/throttler';

export const DEFAULT_THROTTLE_TTL_MS = 60_000;
export const DEFAULT_THROTTLE_LIMIT = 120;
export const DEFAULT_AUTH_THROTTLE_LIMIT = 10;

function positiveInt(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Global limit: THROTTLE_LIMIT requests per THROTTLE_TTL_MS for each client
 * IP (defaults: 120 per minute). Counters are kept in memory per server.
 */
export function throttlerOptions(
  config: ConfigService,
): ThrottlerModuleOptions {
  return {
    throttlers: [
      {
        name: 'default',
        ttl: positiveInt(
          config.get('THROTTLE_TTL_MS'),
          DEFAULT_THROTTLE_TTL_MS,
        ),
        limit: positiveInt(
          config.get('THROTTLE_LIMIT'),
          DEFAULT_THROTTLE_LIMIT,
        ),
      },
    ],
    errorMessage: 'Too many requests, please try again later.',
  };
}

/** Stricter limit for login, signup and password reset (default 10/min). */
export function authThrottleLimit(): number {
  return positiveInt(
    process.env.AUTH_THROTTLE_LIMIT,
    DEFAULT_AUTH_THROTTLE_LIMIT,
  );
}

export function throttleTtl(): number {
  return positiveInt(process.env.THROTTLE_TTL_MS, DEFAULT_THROTTLE_TTL_MS);
}
