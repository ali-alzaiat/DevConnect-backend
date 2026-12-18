import { ConfigService } from '@nestjs/config';
import { ChatPresenceService } from './chat-presence.service';
import FakeRedis from './testing/fake-redis';

jest.mock('ioredis', (): unknown => jest.requireActual('./testing/fake-redis'));

const config = (url?: string) =>
  ({ get: () => url }) as unknown as ConfigService;

describe('ChatPresenceService', () => {
  describe('without Redis', () => {
    it('reports transitions only on the first connect and last disconnect', async () => {
      const presence = new ChatPresenceService(config());
      await presence.onModuleInit();

      expect(await presence.connect(1)).toBe(true);
      expect(await presence.connect(1)).toBe(false);
      expect(await presence.onlineUsers([1, 2])).toEqual(new Set([1]));

      expect(await presence.disconnect(1)).toBe(false);
      expect(await presence.disconnect(1)).toBe(true);
      expect(await presence.onlineUsers([1])).toEqual(new Set());
    });

    it('ignores disconnects for unknown users', async () => {
      const presence = new ChatPresenceService(config());
      expect(await presence.disconnect(5)).toBe(false);
    });
  });

  describe('with Redis, across two servers', () => {
    let a: ChatPresenceService;
    let b: ChatPresenceService;

    beforeEach(async () => {
      FakeRedis.store = new Map();
      a = new ChatPresenceService(config('redis://test'));
      b = new ChatPresenceService(config('redis://test'));
      await a.onModuleInit();
      await b.onModuleInit();
    });

    afterEach(async () => {
      await a.onModuleDestroy();
      await b.onModuleDestroy();
    });

    it('sees users connected to the other server', async () => {
      expect(await a.connect(1)).toBe(true);
      expect(await b.onlineUsers([1, 2])).toEqual(new Set([1]));
    });

    it('only goes offline when the last server lets go', async () => {
      await a.connect(1);
      expect(await b.connect(1)).toBe(false);
      expect(await a.disconnect(1)).toBe(false);
      expect(await b.onlineUsers([1])).toEqual(new Set([1]));
      expect(await b.disconnect(1)).toBe(true);
      expect(await a.onlineUsers([1])).toEqual(new Set());
    });

    it("drops a crashed server's users once its heartbeat expires", async () => {
      await a.connect(1);
      // A crash looks like the server's alive key expiring
      const [countsKey] = [...FakeRedis.store.entries()].find(
        ([key, value]) =>
          key.startsWith('chat:presence:counts:') &&
          (value as Map<string, number>).has('1'),
      ) as [string, unknown];
      const serverId = countsKey.split(':').pop() as string;
      FakeRedis.store.delete(`chat:presence:alive:${serverId}`);

      expect(await b.onlineUsers([1])).toEqual(new Set());
    });
  });
});
