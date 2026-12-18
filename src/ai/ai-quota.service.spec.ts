import { ConfigService } from '@nestjs/config';
import { HttpException } from '@nestjs/common';
import type { Cache } from 'cache-manager';
import {
  AiQuotaService,
  DEFAULT_AI_DAILY_LIMIT,
  DEFAULT_AI_MINUTE_LIMIT,
} from './ai-quota.service';

describe('AiQuotaService', () => {
  const store = new Map<string, unknown>();
  const cache = {
    get: (key: string) => Promise.resolve(store.get(key)),
    set: (key: string, value: unknown) => {
      store.set(key, value);
      return Promise.resolve(value);
    },
  } as unknown as Cache;
  const make = (values: Record<string, unknown> = {}) =>
    new AiQuotaService(new ConfigService(values), cache);

  beforeEach(() => store.clear());

  it('uses default limits', () => {
    const quota = make();
    expect(quota.dailyLimit).toBe(DEFAULT_AI_DAILY_LIMIT);
    expect(quota.minuteLimit).toBe(DEFAULT_AI_MINUTE_LIMIT);
  });

  it('blocks a user after the per-minute limit, but not other users', async () => {
    const quota = make({ AI_USER_MINUTE_LIMIT: '2' });
    const now = 1_000_000;
    await quota.consume(1, now);
    await quota.consume(1, now);
    await expect(quota.consume(1, now)).rejects.toThrow(HttpException);
    await expect(quota.consume(2, now)).resolves.toBeUndefined();
    // next minute is allowed again
    await expect(quota.consume(1, now + 60_000)).resolves.toBeUndefined();
  });

  it('blocks after the daily limit and reports usage', async () => {
    const quota = make({ AI_USER_DAILY_LIMIT: '2', AI_USER_MINUTE_LIMIT: 99 });
    const now = 5_000_000;
    await quota.consume(1, now);
    await quota.consume(1, now + 60_000);
    await expect(quota.consume(1, now + 120_000)).rejects.toMatchObject({
      status: 429,
    });
    await expect(quota.usage(1, now)).resolves.toEqual({
      dailyLimit: 2,
      usedToday: 2,
    });
  });
});
