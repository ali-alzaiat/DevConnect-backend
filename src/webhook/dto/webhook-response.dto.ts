import { ApiProperty } from '@nestjs/swagger';
import { WEBHOOK_EVENTS, type WebhookEvent } from '../webhook.events';

export class WebhookResponseDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  url: string;

  @ApiProperty({ enum: WEBHOOK_EVENTS, isArray: true })
  events: WebhookEvent[];

  @ApiProperty()
  active: boolean;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty({
    type: Boolean,
    nullable: true,
    description: 'Whether the latest delivery succeeded; null if none yet',
  })
  lastDeliverySuccess: boolean | null;

  @ApiProperty({ type: Date, nullable: true })
  lastDeliveryAt: Date | null;
}

export class CreatedWebhookResponseDto extends WebhookResponseDto {
  @ApiProperty({
    description:
      'Signing secret for the X-DevConnect-Signature header. Shown only once.',
    example: 'whsec_...',
  })
  secret: string;
}

export class WebhookDeliveryResponseDto {
  @ApiProperty()
  id: number;

  @ApiProperty({ description: 'Same for every retry of one event' })
  deliveryId: string;

  @ApiProperty({ example: 'article.published' })
  event: string;

  @ApiProperty({ description: '1 for the first try, 2+ for retries' })
  attempt: number;

  @ApiProperty()
  success: boolean;

  @ApiProperty({ type: Number, nullable: true })
  statusCode: number | null;

  @ApiProperty({ type: String, nullable: true })
  error: string | null;

  @ApiProperty()
  durationMs: number;

  @ApiProperty()
  createdAt: Date;
}
