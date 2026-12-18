import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createServer, IncomingHttpHeaders, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { signWebhookPayload, WebhookService } from './webhook.service';

interface Received {
  headers: IncomingHttpHeaders;
  body: string;
}

/** Delivers without waiting between retries. */
class TestWebhookService extends WebhookService {
  protected retryDelaysMs = [0, 0];
}

describe('WebhookService', () => {
  let server: Server;
  let baseUrl: string;
  let received: Received[];
  let statuses: number[];

  const prisma = {
    webhook: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    webhookDelivery: {
      create: jest.fn(),
      findMany: jest.fn(),
      deleteMany: jest.fn(),
    },
  };

  const devConfig = new ConfigService({
    WEBHOOK_ALLOW_INSECURE_URLS: 'true',
    WEBHOOK_ALLOW_PRIVATE_URLS: 'true',
  });

  const make = (config = devConfig) =>
    new TestWebhookService(prisma as unknown as PrismaService, config);

  beforeAll(async () => {
    server = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk: Buffer) => (body += chunk.toString()));
      req.on('end', () => {
        received.push({ headers: req.headers, body });
        res.writeHead(statuses.shift() ?? 200).end();
      });
    });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(() => new Promise((resolve) => server.close(resolve)));

  beforeEach(() => {
    jest.resetAllMocks();
    received = [];
    statuses = [];
    prisma.webhookDelivery.findMany.mockResolvedValue([]);
    prisma.webhookDelivery.create.mockImplementation(({ data }) =>
      Promise.resolve({ id: 1, createdAt: new Date(), ...data }),
    );
  });

  const hook = (events: string[]) => ({
    id: 3,
    url: `${baseUrl}/hook`,
    secret: 'whsec_test',
    events,
    active: true,
    userId: 1,
  });

  type DeliveryRow = {
    webhookId: number;
    attempt: number;
    success: boolean;
    statusCode: number | null;
  };
  const deliveryRows = () =>
    (prisma.webhookDelivery.create.mock.calls as [{ data: DeliveryRow }][]).map(
      ([{ data }]) => data,
    );

  async function waitFor(check: () => boolean) {
    for (let i = 0; i < 100 && !check(); i++) {
      await new Promise((r) => setTimeout(r, 10));
    }
  }

  it('sends a signed payload to subscribed webhooks only', async () => {
    prisma.webhook.findMany.mockResolvedValue([
      hook(['article.published']),
      { ...hook(['snippet.deleted']), id: 4 },
    ]);

    make().emit(1, 'article.published', { id: 10, title: 'Hi' });
    await waitFor(() => prisma.webhookDelivery.create.mock.calls.length > 0);

    expect(received).toHaveLength(1);
    const { headers, body } = received[0];
    expect(headers['x-devconnect-event']).toBe('article.published');
    expect(headers['x-devconnect-signature']).toBe(
      signWebhookPayload(
        'whsec_test',
        headers['x-devconnect-timestamp'] as string,
        body,
      ),
    );
    expect(JSON.parse(body)).toMatchObject({
      event: 'article.published',
      data: { id: 10, title: 'Hi' },
    });
    expect(deliveryRows()[0]).toMatchObject({
      webhookId: 3,
      success: true,
      statusCode: 200,
      attempt: 1,
    });
  });

  it('retries server errors and stops after a success', async () => {
    statuses = [500, 503, 200];
    prisma.webhook.findMany.mockResolvedValue([hook(['snippet.updated'])]);

    make().emit(1, 'snippet.updated', { id: 1 });
    await waitFor(() => prisma.webhookDelivery.create.mock.calls.length === 3);

    const attempts = deliveryRows().map((d) => [
      d.attempt,
      d.success,
      d.statusCode,
    ]);
    expect(attempts).toEqual([
      [1, false, 500],
      [2, false, 503],
      [3, true, 200],
    ]);
    const ids = new Set(
      received.map((r) => r.headers['x-devconnect-delivery']),
    );
    expect(ids.size).toBe(1); // Retries keep the same delivery id
  });

  it('does not retry client errors', async () => {
    statuses = [404];
    prisma.webhook.findMany.mockResolvedValue([hook(['article.deleted'])]);

    make().emit(1, 'article.deleted', { id: 1 });
    await waitFor(() => prisma.webhookDelivery.create.mock.calls.length > 0);
    await new Promise((r) => setTimeout(r, 50));

    expect(received).toHaveLength(1);
  });

  it('ignores content without an owner', () => {
    make().emit(null, 'article.published', {});
    expect(prisma.webhook.findMany).not.toHaveBeenCalled();
  });

  it('blocks private addresses unless allowed', async () => {
    const strict = make(new ConfigService({}));
    prisma.webhook.findFirst.mockResolvedValue({
      ...hook([]),
      url: 'https://127.0.0.1/hook',
    });

    const result = await strict.sendTest(1, 3);

    expect(result.success).toBe(false);
    expect(result.error).toBe(
      'Webhook URL must not point to a private address',
    );
    expect(received).toHaveLength(0);
    await expect(
      strict.create(1, {
        url: 'http://example.com',
        events: ['article.published'],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('creates a webhook with a one-time secret', async () => {
    prisma.webhook.count.mockResolvedValue(0);
    prisma.webhook.create.mockImplementation(({ data }) =>
      Promise.resolve({ id: 8, createdAt: new Date(), active: true, ...data }),
    );

    const created = await make().create(1, {
      url: 'https://hooks.example.com',
      events: ['article.published'],
    });

    expect(created.secret).toMatch(/^whsec_/);
    expect(created.lastDeliverySuccess).toBeNull();
  });

  it('only manages the caller’s own webhooks', async () => {
    prisma.webhook.findFirst.mockResolvedValue(null);
    await expect(make().remove(1, 99)).rejects.toThrow(NotFoundException);
    expect(prisma.webhook.findFirst).toHaveBeenCalledWith({
      where: { id: 99, userId: 1 },
    });
  });
});
