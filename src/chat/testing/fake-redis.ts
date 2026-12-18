/** Minimal in-memory stand-in for the ioredis calls the service makes. */
export default class FakeRedis {
  static store = new Map<string, unknown>();
  private get s() {
    return FakeRedis.store;
  }
  connect = jest.fn().mockResolvedValue(undefined);
  quit = jest.fn().mockResolvedValue(undefined);
  private hash(key: string) {
    if (!this.s.has(key)) this.s.set(key, new Map<string, number>());
    return this.s.get(key) as Map<string, number>;
  }
  private set(key: string) {
    if (!this.s.has(key)) this.s.set(key, new Set<string>());
    return this.s.get(key) as Set<string>;
  }
  hincrby(key: string, field: string, by: number) {
    const h = this.hash(key);
    h.set(field, (h.get(field) ?? 0) + by);
    return Promise.resolve(h.get(field));
  }
  hdel(key: string, field: string) {
    this.hash(key).delete(field);
    return Promise.resolve(1);
  }
  hget(key: string, field: string) {
    const v = this.hash(key).get(field);
    return Promise.resolve(v === undefined ? null : String(v));
  }
  hmget(key: string, ...fields: string[]) {
    return Promise.all(fields.map((f) => this.hget(key, f)));
  }
  smembers(key: string) {
    return Promise.resolve([...this.set(key)]);
  }
  mget(...keys: string[]) {
    return Promise.resolve(
      keys.map((k) => (this.s.get(k) as string | undefined) ?? null),
    );
  }
  multi() {
    const ops: (() => void)[] = [];
    const chain = {
      sadd: (key: string, ...members: string[]) => {
        ops.push(() => members.forEach((m) => this.set(key).add(m)));
        return chain;
      },
      srem: (key: string, ...members: string[]) => {
        ops.push(() => members.forEach((m) => this.set(key).delete(m)));
        return chain;
      },
      set: (key: string, value: string) => {
        ops.push(() => this.s.set(key, value));
        return chain;
      },
      del: (...keys: string[]) => {
        ops.push(() => keys.forEach((k) => this.s.delete(k)));
        return chain;
      },
      exec: () => {
        ops.forEach((op) => op());
        return Promise.resolve([]);
      },
    };
    return chain;
  }
}
