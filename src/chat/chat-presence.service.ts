import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import Redis from 'ioredis';

const SERVERS_KEY = 'chat:presence:servers';
const aliveKey = (serverId: string) => `chat:presence:alive:${serverId}`;
const countsKey = (serverId: string) => `chat:presence:counts:${serverId}`;

/** How long a server counts as alive without a heartbeat. */
const ALIVE_TTL_SECONDS = 30;
const HEARTBEAT_MS = 10_000;

/**
 * Tracks which users have at least one open chat socket.
 *
 * With REDIS_URL set, every backend server keeps its own socket counts in
 * Redis and refreshes a short-lived "alive" key. A user is online if any
 * live server has a socket for them, so presence is correct across several
 * servers, and a crashed server's users drop offline within 30 seconds.
 * Without Redis (tests, a quick local run) the counts stay in memory.
 */
@Injectable()
export class ChatPresenceService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ChatPresenceService.name);
  private readonly serverId = randomUUID();
  private readonly local = new Map<number, number>();
  private redis: Redis | null = null;
  private heartbeat?: NodeJS.Timeout;

  constructor(private config: ConfigService) {}

  async onModuleInit(): Promise<void> {
    const url = this.config.get<string>('REDIS_URL');
    if (!url) return;
    this.redis = new Redis(url, { lazyConnect: true });
    await this.redis.connect();
    await this.beat();
    this.heartbeat = setInterval(() => {
      this.beat().catch((error: unknown) =>
        this.logger.warn(`Presence heartbeat failed: ${String(error)}`),
      );
    }, HEARTBEAT_MS);
    this.heartbeat.unref();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.heartbeat) clearInterval(this.heartbeat);
    if (!this.redis) return;
    await this.redis
      .multi()
      .srem(SERVERS_KEY, this.serverId)
      .del(aliveKey(this.serverId), countsKey(this.serverId))
      .exec();
    await this.redis.quit();
  }

  /** Registers a socket. Returns true when the user just came online. */
  async connect(userId: number): Promise<boolean> {
    const count = (this.local.get(userId) ?? 0) + 1;
    this.local.set(userId, count);
    if (!this.redis) return count === 1;

    await this.redis.hincrby(countsKey(this.serverId), String(userId), 1);
    if (count > 1) return false;
    return !(await this.isOnElsewhere(userId));
  }

  /** Unregisters a socket. Returns true when the user just went offline. */
  async disconnect(userId: number): Promise<boolean> {
    const count = this.local.get(userId) ?? 0;
    if (count === 0) return false;
    if (count > 1) this.local.set(userId, count - 1);
    else this.local.delete(userId);

    if (!this.redis) return count === 1;

    if (count > 1) {
      await this.redis.hincrby(countsKey(this.serverId), String(userId), -1);
      return false;
    }
    await this.redis.hdel(countsKey(this.serverId), String(userId));
    return !(await this.isOnElsewhere(userId));
  }

  /** Returns the ids from `userIds` that have an open socket anywhere. */
  async onlineUsers(userIds: number[]): Promise<Set<number>> {
    const ids = [...new Set(userIds)];
    if (ids.length === 0) return new Set();
    if (!this.redis) return new Set(ids.filter((id) => this.local.has(id)));

    const online = new Set<number>();
    for (const serverId of await this.liveServers()) {
      const counts = await this.redis.hmget(
        countsKey(serverId),
        ...ids.map(String),
      );
      counts.forEach((value, index) => {
        if (value && Number(value) > 0) online.add(ids[index]);
      });
    }
    return online;
  }

  private async isOnElsewhere(userId: number): Promise<boolean> {
    if (!this.redis) return false;
    for (const serverId of await this.liveServers()) {
      if (serverId === this.serverId) continue;
      const value = await this.redis.hget(countsKey(serverId), String(userId));
      if (value && Number(value) > 0) return true;
    }
    return false;
  }

  /** Lists servers with a fresh heartbeat and cleans up dead ones. */
  private async liveServers(): Promise<string[]> {
    if (!this.redis) return [this.serverId];
    const servers = await this.redis.smembers(SERVERS_KEY);
    if (servers.length === 0) return [];
    const alive = await this.redis.mget(...servers.map(aliveKey));
    const dead = servers.filter((_, index) => !alive[index]);
    if (dead.length > 0) {
      await this.redis
        .multi()
        .srem(SERVERS_KEY, ...dead)
        .del(...dead.map(countsKey))
        .exec();
    }
    return servers.filter((_, index) => alive[index]);
  }

  private async beat(): Promise<void> {
    if (!this.redis) return;
    await this.redis
      .multi()
      .sadd(SERVERS_KEY, this.serverId)
      .set(aliveKey(this.serverId), '1', 'EX', ALIVE_TTL_SECONDS)
      .exec();
  }
}
