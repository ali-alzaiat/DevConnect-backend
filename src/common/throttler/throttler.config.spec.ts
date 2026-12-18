import { ConfigService } from '@nestjs/config';
import {
  authThrottleLimit,
  DEFAULT_AUTH_THROTTLE_LIMIT,
  DEFAULT_THROTTLE_LIMIT,
  DEFAULT_THROTTLE_TTL_MS,
  throttlerOptions,
} from './throttler.config';

describe('throttler config', () => {
  const config = (values: Record<string, unknown>) => new ConfigService(values);

  it('uses defaults when nothing is configured', () => {
    expect(throttlerOptions(config({}))).toMatchObject({
      throttlers: [
        {
          name: 'default',
          ttl: DEFAULT_THROTTLE_TTL_MS,
          limit: DEFAULT_THROTTLE_LIMIT,
        },
      ],
    });
  });

  it('reads limits from the environment and ignores bad values', () => {
    const options = throttlerOptions(
      config({ THROTTLE_LIMIT: '50', THROTTLE_TTL_MS: 'soon' }),
    );
    expect(options).toMatchObject({
      throttlers: [{ limit: 50, ttl: DEFAULT_THROTTLE_TTL_MS }],
    });
  });

  it('reads the auth limit from AUTH_THROTTLE_LIMIT', () => {
    process.env.AUTH_THROTTLE_LIMIT = '4';
    expect(authThrottleLimit()).toBe(4);
    process.env.AUTH_THROTTLE_LIMIT = '-1';
    expect(authThrottleLimit()).toBe(DEFAULT_AUTH_THROTTLE_LIMIT);
    delete process.env.AUTH_THROTTLE_LIMIT;
  });
});
