import { ApiProperty, PartialType } from '@nestjs/swagger';
import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { WEBHOOK_EVENTS, type WebhookEvent } from '../webhook.events';

export class CreateWebhookDto {
  @IsString()
  @MaxLength(2048)
  @ApiProperty({ example: 'https://example.com/hooks/devconnect' })
  url: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsIn(WEBHOOK_EVENTS, { each: true })
  @ApiProperty({ enum: WEBHOOK_EVENTS, isArray: true })
  events: WebhookEvent[];
}

export class UpdateWebhookDto extends PartialType(CreateWebhookDto) {
  @IsOptional()
  @IsBoolean()
  @ApiProperty({ required: false })
  active?: boolean;
}
