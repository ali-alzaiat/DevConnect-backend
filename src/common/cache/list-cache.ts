import { randomUUID } from 'node:crypto';
import { Cache } from 'cache-manager';
import { ListScope } from 'src/common/visibility/visibility';

/**
 * Bump this when a list endpoint's response shape changes, so entries cached
 * in the old shape are never served after a deploy.
 */
const LIST_CACHE_SHAPE = 1;

/**
 * How long a version stamp lives. When one expires a fresh stamp is made, so
 * the lists cached under the old stamp are simply never read again: expiry
 * can only cause a cache miss, never a stale answer.
 */
const VERSION_TTL_MS = 1000 * 60 * 60 * 24 * 7;

/** The content types whose lists are cached */
export type ListCacheEntity = 'article' | 'snippet' | 'project';

/** Who could see a written item in their lists, before or after the write */
export interface ListChange {
  /** The owner and everyone the item is shared with */
  userIds: (number | null | undefined)[];
  /** True when the item was public before the write or is public after it */
  public: boolean;
}

/** Who is asking for a list, and which page of it */
export interface ListRequest {
  userId: number | undefined;
  scope: ListScope;
  isAdmin: boolean;
  /** Paging, search and sort options; any string that tells pages apart */
  params: string;
}

/** Minimal store shape the version stamps are kept in (a Keyv store) */
interface VersionStore {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown, ttl?: number): Promise<unknown>;
}

/**
 * Cache keys for list endpoints, with invalidation scoped to the people a
 * write can affect.
 *
 * Each list key carries version stamps for the slices of data it shows:
 * - `user:<id>`: the items that person owns or that are shared with them
 * - `public`: everyone's public items
 * - `every`: all items, which only admin "all" lists show
 *
 * A write replaces the stamps of the slices the item was or is in, so one
 * person editing a private draft refreshes their own lists (and the lists of
 * people it is shared with) instead of everyone's.
 *
 * Stamps are random rather than counters: replacing one needs no read, so two
 * writes at once cannot both compute the same "next" number.
 */
export class ListCache {
  private readonly versions: VersionStore;

  constructor(
    private readonly cache: Cache,
    private readonly entity: ListCacheEntity,
  ) {
    // The app stacks an in-memory store in front of Redis. Lists may be read
    // from the per-server memory store because their keys change on every
    // write, but the stamps themselves must come from the shared (last)
    // store, or another server would keep using a stamp that was replaced.
    this.versions = cache.stores?.at(-1) ?? cache;
  }

  /** The cache key for one page of a list, as the caller is allowed to see it */
  async keyFor(request: ListRequest): Promise<string> {
    const { userId, scope, isAdmin, params } = request;
    const stamps = await Promise.all(
      this.slicesFor(userId ?? 0, scope, isAdmin).map((slice) =>
        this.stamp(slice),
      ),
    );
    const viewer = scope === ListScope.ALL && isAdmin ? 'admin' : 'user';
    return [
      'list',
      this.entity,
      `s${LIST_CACHE_SHAPE}`,
      scope,
      viewer,
      `u${userId ?? 0}`,
      stamps.join('.'),
      params,
    ].join(':');
  }

  /** Refreshes every list that could have shown the item before or after a write */
  async invalidate(change: ListChange): Promise<void> {
    const userIds = [
      ...new Set(change.userIds.filter((id): id is number => id != null)),
    ];
    const slices = [
      'every',
      ...(change.public ? ['public'] : []),
      ...userIds.map((id) => `user:${id}`),
    ];
    await Promise.all(
      slices.map((slice) =>
        this.versions.set(this.stampKey(slice), randomUUID(), VERSION_TTL_MS),
      ),
    );
  }

  private slicesFor(userId: number, scope: ListScope, isAdmin: boolean) {
    if (scope === ListScope.MINE) return [`user:${userId}`];
    if (isAdmin) return ['every'];
    return ['public', `user:${userId}`];
  }

  private stampKey(slice: string) {
    return `list:${this.entity}:stamp:${slice}`;
  }

  private async stamp(slice: string): Promise<string> {
    const key = this.stampKey(slice);
    const current = await this.versions.get(key);
    if (typeof current === 'string' && current) return current;
    // No stamp yet (first read, or it expired): start a fresh one, so no
    // list cached under an older stamp can be picked up again
    const fresh = randomUUID();
    await this.versions.set(key, fresh, VERSION_TTL_MS);
    return fresh;
  }
}
