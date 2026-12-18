import { applyDecorators } from '@nestjs/common';
import { ApiTooManyRequestsResponse } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { authThrottleLimit, throttleTtl } from './throttler.config';

/**
 * Applies the stricter auth limit (AUTH_THROTTLE_LIMIT per THROTTLE_TTL_MS)
 * to endpoints that are targets for password guessing or email spam.
 * The values are read per request, so .env changes apply after a restart.
 */
export const AuthThrottle = () =>
  applyDecorators(
    Throttle({ default: { limit: authThrottleLimit, ttl: throttleTtl } }),
    ApiTooManyRequestsResponse({ description: 'Too many attempts' }),
  );
