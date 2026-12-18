import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import * as http from 'node:http';
import * as https from 'node:https';
import { isIP } from 'node:net';
import { Webhook, WebhookDelivery } from '@prisma/client';
import { PrismaService } from 'src/common/prisma/prisma.service';
import {
  WEBHOOK_EVENTS,
  WEBHOOK_PING_EVENT,
  type WebhookEvent,
} from './webhook.events';
import {
  createSafeLookup,
  isBlockedAddress,
  validateWebhookUrl,
  type WebhookUrlPolicy,
} from './webhook-url';
import { CreateWebhookDto, UpdateWebhookDto } from './dto/create-webhook.dto';
import {
  CreatedWebhookResponseDto,
  WebhookDeliveryResponseDto,
  WebhookResponseDto,
} from './dto/webhook-response.dto';

export const MAX_WEBHOOKS_PER_USER = 10;
/** Delivery rows kept per webhook; older ones are pruned. */
export const DELIVERIES_KEPT = 50;
const REQUEST_TIMEOUT_MS = 5_000;
const USER_AGENT = 'DevConnect-Webhooks/1.0';

interface AttemptResult {
  success: boolean;
  retryable: boolean;
  statusCode: number | null;
  error: string | null;
  durationMs: number;
}

type WebhookWithLast = Webhook & { deliveries: WebhookDelivery[] };

function toEvents(value: unknown): WebhookEvent[] {
  if (!Array.isArray(value)) return [];
  return value.filter((e): e is WebhookEvent =>
    (WEBHOOK_EVENTS as readonly string[]).includes(e as string),
  );
}

function toDto(hook: WebhookWithLast): WebhookResponseDto {
  const last = hook.deliveries[0];
  return {
    id: hook.id,
    url: hook.url,
    events: toEvents(hook.events),
    active: hook.active,
    createdAt: hook.createdAt,
    lastDeliverySuccess: last ? last.success : null,
    lastDeliveryAt: last ? last.createdAt : null,
  };
}

function toDeliveryDto(row: WebhookDelivery): WebhookDeliveryResponseDto {
  return {
    id: row.id,
    deliveryId: row.deliveryId,
    event: row.event,
    attempt: row.attempt,
    success: row.success,
    statusCode: row.statusCode,
    error: row.error,
    durationMs: row.durationMs,
    createdAt: row.createdAt,
  };
}

/** Value of the X-DevConnect-Signature header for a delivery. */
export function signWebhookPayload(
  secret: string,
  timestamp: string,
  body: string,
): string {
  const digest = createHmac('sha256', secret)
    .update(`${timestamp}.${body}`)
    .digest('hex');
  return `sha256=${digest}`;
}

@Injectable()
export class WebhookService {
  private readonly logger = new Logger(WebhookService.name);
  private readonly policy: WebhookUrlPolicy;
  /** Wait before each retry; the first try is immediate (3 tries in all). */
  protected retryDelaysMs = [10_000, 60_000];

  constructor(
    private prisma: PrismaService,
    config: ConfigService,
  ) {
    this.policy = {
      allowInsecure:
        config.get<string>('WEBHOOK_ALLOW_INSECURE_URLS') === 'true',
      allowPrivate: config.get<string>('WEBHOOK_ALLOW_PRIVATE_URLS') === 'true',
    };
  }

  // ---- Management -------------------------------------------------------

  async list(userId: number): Promise<WebhookResponseDto[]> {
    const hooks = await this.prisma.webhook.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: { deliveries: { orderBy: { id: 'desc' }, take: 1 } },
    });
    return hooks.map(toDto);
  }

  async create(
    userId: number,
    dto: CreateWebhookDto,
  ): Promise<CreatedWebhookResponseDto> {
    this.assertUrlAllowed(dto.url);
    const count = await this.prisma.webhook.count({ where: { userId } });
    if (count >= MAX_WEBHOOKS_PER_USER) {
      throw new BadRequestException(
        `You can have at most ${MAX_WEBHOOKS_PER_USER} webhooks. Delete one first.`,
      );
    }
    const secret = 'whsec_' + randomBytes(24).toString('base64url');
    const hook = await this.prisma.webhook.create({
      data: { url: dto.url, events: dto.events, secret, userId },
    });
    this.logger.log(`User ${userId} created webhook ${hook.id}`);
    return { ...toDto({ ...hook, deliveries: [] }), secret };
  }

  async update(
    userId: number,
    id: number,
    dto: UpdateWebhookDto,
  ): Promise<WebhookResponseDto> {
    await this.findOwned(userId, id);
    if (dto.url !== undefined) this.assertUrlAllowed(dto.url);
    const hook = await this.prisma.webhook.update({
      where: { id },
      data: {
        url: dto.url,
        events: dto.events,
        active: dto.active,
      },
      include: { deliveries: { orderBy: { id: 'desc' }, take: 1 } },
    });
    return toDto(hook);
  }

  async remove(userId: number, id: number): Promise<void> {
    await this.findOwned(userId, id);
    await this.prisma.webhook.delete({ where: { id } });
    this.logger.log(`User ${userId} deleted webhook ${id}`);
  }

  async listDeliveries(
    userId: number,
    id: number,
  ): Promise<WebhookDeliveryResponseDto[]> {
    await this.findOwned(userId, id);
    const rows = await this.prisma.webhookDelivery.findMany({
      where: { webhookId: id },
      orderBy: { id: 'desc' },
      take: 20,
    });
    return rows.map(toDeliveryDto);
  }

  /** Sends one "ping" event right away and reports how it went. */
  async sendTest(
    userId: number,
    id: number,
  ): Promise<WebhookDeliveryResponseDto> {
    const hook = await this.findOwned(userId, id);
    const deliveryId = randomUUID();
    const body = this.buildBody(deliveryId, WEBHOOK_PING_EVENT, {
      webhookId: hook.id,
      message: 'This is a test event from DevConnect.',
    });
    const { row } = await this.attempt(
      hook,
      deliveryId,
      WEBHOOK_PING_EVENT,
      body,
      1,
    );
    return toDeliveryDto(row);
  }

  // ---- Delivery ---------------------------------------------------------

  /**
   * Notifies the owner's webhooks about a content change. Never throws and
   * never waits for delivery, so a slow receiver cannot slow down or break
   * the request that changed the content.
   */
  emit(
    ownerId: number | null | undefined,
    event: WebhookEvent,
    data: unknown,
  ): void {
    if (!ownerId) return;
    this.dispatch(ownerId, event, data).catch((err: Error) =>
      this.logger.error(`Webhook dispatch failed: ${err.message}`),
    );
  }

  private async dispatch(
    ownerId: number,
    event: WebhookEvent,
    data: unknown,
  ): Promise<void> {
    const hooks = await this.prisma.webhook.findMany({
      where: { userId: ownerId, active: true },
    });
    for (const hook of hooks) {
      if (!toEvents(hook.events).includes(event)) continue;
      const deliveryId = randomUUID();
      const body = this.buildBody(deliveryId, event, data);
      void this.deliverWithRetries(hook, deliveryId, event, body);
    }
  }

  private async deliverWithRetries(
    hook: Webhook,
    deliveryId: string,
    event: string,
    body: string,
  ): Promise<void> {
    const attempts = this.retryDelaysMs.length + 1;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        const { result } = await this.attempt(
          hook,
          deliveryId,
          event,
          body,
          attempt,
        );
        if (result.success || !result.retryable) return;
      } catch (err) {
        this.logger.error(
          `Webhook ${hook.id} delivery bookkeeping failed: ${(err as Error).message}`,
        );
        return;
      }
      if (attempt < attempts) await this.sleep(this.retryDelaysMs[attempt - 1]);
    }
  }

  private buildBody(deliveryId: string, event: string, data: unknown) {
    return JSON.stringify({
      id: deliveryId,
      event,
      createdAt: new Date().toISOString(),
      data,
    });
  }

  private async attempt(
    hook: Webhook,
    deliveryId: string,
    event: string,
    body: string,
    attempt: number,
  ): Promise<{ result: AttemptResult; row: WebhookDelivery }> {
    const result = await this.post(hook, deliveryId, event, body);
    const row = await this.prisma.webhookDelivery.create({
      data: {
        webhookId: hook.id,
        deliveryId,
        event,
        attempt,
        success: result.success,
        statusCode: result.statusCode,
        error: result.error?.slice(0, 500) ?? null,
        durationMs: result.durationMs,
      },
    });
    await this.prune(hook.id);
    if (!result.success) {
      this.logger.warn(
        `Webhook ${hook.id} ${event} attempt ${attempt} failed: ${result.error ?? result.statusCode}`,
      );
    }
    return { result, row };
  }

  private async prune(webhookId: number) {
    const oldest = await this.prisma.webhookDelivery.findMany({
      where: { webhookId },
      orderBy: { id: 'desc' },
      skip: DELIVERIES_KEPT,
      take: 1,
      select: { id: true },
    });
    if (oldest[0]) {
      await this.prisma.webhookDelivery.deleteMany({
        where: { webhookId, id: { lte: oldest[0].id } },
      });
    }
  }

  private async post(
    hook: Webhook,
    deliveryId: string,
    event: string,
    body: string,
  ): Promise<AttemptResult> {
    const started = Date.now();
    const done = (
      partial: Omit<AttemptResult, 'durationMs'>,
    ): AttemptResult => ({ ...partial, durationMs: Date.now() - started });

    // Re-check on every send: the rules may be stricter than when saved
    const invalid = validateWebhookUrl(hook.url, this.policy);
    if (invalid) {
      return done({
        success: false,
        retryable: false,
        statusCode: null,
        error: invalid,
      });
    }

    const timestamp = Math.floor(Date.now() / 1000).toString();
    const headers = {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(body).toString(),
      'User-Agent': USER_AGENT,
      'X-DevConnect-Event': event,
      'X-DevConnect-Delivery': deliveryId,
      'X-DevConnect-Timestamp': timestamp,
      'X-DevConnect-Signature': signWebhookPayload(
        hook.secret,
        timestamp,
        body,
      ),
    };

    try {
      const statusCode = await this.request(hook.url, headers, body);
      const success = statusCode >= 200 && statusCode < 300;
      return done({
        success,
        // Redirects are not followed, so a 3xx counts as a final failure
        retryable:
          statusCode >= 500 || statusCode === 429 || statusCode === 408,
        statusCode,
        error: success ? null : `Receiver answered HTTP ${statusCode}`,
      });
    } catch (err) {
      const error = err as NodeJS.ErrnoException;
      return done({
        success: false,
        retryable: error.code !== 'EBLOCKED',
        statusCode: null,
        error: error.message,
      });
    }
  }

  /** POSTs the body and resolves with the status code. Redirects are not followed. */
  protected request(
    target: string,
    headers: Record<string, string>,
    body: string,
  ): Promise<number> {
    return new Promise((resolve, reject) => {
      const url = new URL(target);
      const host = url.hostname.replace(/^\[|\]$/g, '');
      // Node skips the lookup hook for IP literals, so check those here
      if (isIP(host) && !this.policy.allowPrivate && isBlockedAddress(host)) {
        const error: NodeJS.ErrnoException = new Error(
          `Blocked private address ${host}`,
        );
        error.code = 'EBLOCKED';
        return reject(error);
      }
      const client = url.protocol === 'https:' ? https : http;
      const req = client.request(
        url,
        {
          method: 'POST',
          headers,
          lookup: createSafeLookup(
            this.policy.allowPrivate,
          ) as unknown as http.RequestOptions['lookup'],
          timeout: REQUEST_TIMEOUT_MS,
        },
        (res) => {
          res.resume(); // The response body is not used
          res.on('end', () => resolve(res.statusCode ?? 0));
          res.on('error', reject);
        },
      );
      const deadline = setTimeout(
        () => req.destroy(new Error('Timed out after 5 seconds')),
        REQUEST_TIMEOUT_MS,
      );
      req.on('close', () => clearTimeout(deadline));
      req.on('timeout', () =>
        req.destroy(new Error('Timed out after 5 seconds')),
      );
      req.on('error', reject);
      req.end(body);
    });
  }

  protected sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms).unref());
  }

  private assertUrlAllowed(url: string) {
    const invalid = validateWebhookUrl(url, this.policy);
    if (invalid) throw new BadRequestException(invalid);
  }

  private async findOwned(userId: number, id: number): Promise<Webhook> {
    const hook = await this.prisma.webhook.findFirst({
      where: { id, userId },
    });
    if (!hook) throw new NotFoundException('Webhook not found');
    return hook;
  }
}
