import { HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';

export const DEFAULT_AI_DAILY_LIMIT = 50;
export const DEFAULT_AI_MINUTE_LIMIT = 5;

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

function positiveInt(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export interface AiUsage {
  dailyLimit: number;
  usedToday: number;
}

/**
 * Per-user limits on AI calls that reach the provider (cached answers are
 * free): AI_USER_MINUTE_LIMIT per minute and AI_USER_DAILY_LIMIT per UTC day.
 *
 * Counters live in the shared cache (Redis), so they hold across servers.
 * The read-then-write is not atomic, so two calls racing at the limit can
 * both pass; that is acceptable for a cost guard.
 */
@Injectable()
export class AiQuotaService {
  readonly dailyLimit: number;
  readonly minuteLimit: number;

  constructor(
    configService: ConfigService,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
  ) {
    this.dailyLimit = positiveInt(
      configService.get('AI_USER_DAILY_LIMIT'),
      DEFAULT_AI_DAILY_LIMIT,
    );
    this.minuteLimit = positiveInt(
      configService.get('AI_USER_MINUTE_LIMIT'),
      DEFAULT_AI_MINUTE_LIMIT,
    );
  }

  private keys(userId: number, now: number) {
    return {
      day: `ai:quota:${userId}:d:${Math.floor(now / DAY_MS)}`,
      minute: `ai:quota:${userId}:m:${Math.floor(now / MINUTE_MS)}`,
    };
  }

  async usage(userId: number, now = Date.now()): Promise<AiUsage> {
    const { day } = this.keys(userId, now);
    const usedToday = (await this.cache.get<number>(day)) ?? 0;
    return { dailyLimit: this.dailyLimit, usedToday };
  }

  /** Counts one call, or throws 429 when the user is over a limit. */
  async consume(userId: number, now = Date.now()): Promise<void> {
    const { day, minute } = this.keys(userId, now);
    const [usedToday = 0, usedThisMinute = 0] = await Promise.all([
      this.cache.get<number>(day),
      this.cache.get<number>(minute),
    ]);

    if (usedToday >= this.dailyLimit) {
      throw new HttpException(
        `You have used all ${this.dailyLimit} AI requests for today`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (usedThisMinute >= this.minuteLimit) {
      throw new HttpException(
        'Too many AI requests, please wait a minute',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    await Promise.all([
      this.cache.set(day, (usedToday ?? 0) + 1, DAY_MS),
      this.cache.set(minute, (usedThisMinute ?? 0) + 1, MINUTE_MS),
    ]);
  }
}
