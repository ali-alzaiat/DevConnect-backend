import { INestApplicationContext, Logger } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import Redis from 'ioredis';
import { Server, ServerOptions } from 'socket.io';

/**
 * Socket.IO adapter that applies the same CORS rule as the REST API (only
 * the configured frontend origin may connect).
 *
 * When a Redis URL is given, events are relayed through Redis pub/sub, so
 * an event emitted on one backend server reaches sockets on every server.
 */
export class SocketIoAdapter extends IoAdapter {
  private readonly redisLogger = new Logger(SocketIoAdapter.name);
  private redisAdapter?: ReturnType<typeof createAdapter>;
  private clients: Redis[] = [];

  constructor(
    app: INestApplicationContext,
    private readonly frontendUrl?: string,
  ) {
    super(app);
  }

  async connectToRedis(url: string): Promise<void> {
    const pub = new Redis(url, { lazyConnect: true });
    const sub = pub.duplicate();
    await Promise.all([pub.connect(), sub.connect()]);
    this.clients = [pub, sub];
    this.redisAdapter = createAdapter(pub, sub);
    this.redisLogger.log('Socket.IO events are shared through Redis');
  }

  createIOServer(port: number, options?: ServerOptions): unknown {
    const server = super.createIOServer(port, {
      ...options,
      cors: {
        origin: this.frontendUrl ? [this.frontendUrl] : false,
        credentials: true,
      },
    }) as Server;
    if (this.redisAdapter) server.adapter(this.redisAdapter);
    return server;
  }

  async close(server: Server): Promise<void> {
    await super.close(server);
    await Promise.all(this.clients.map((client) => client.quit()));
    this.clients = [];
  }
}
