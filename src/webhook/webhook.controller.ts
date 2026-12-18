import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from 'src/auth/decorator/current-user.decorator';
import { UserEntity } from 'src/user/entities/user.entity';
import { WebhookService } from './webhook.service';
import { CreateWebhookDto, UpdateWebhookDto } from './dto/create-webhook.dto';
import {
  CreatedWebhookResponseDto,
  WebhookDeliveryResponseDto,
  WebhookResponseDto,
} from './dto/webhook-response.dto';

/** Managing webhooks needs a normal sign-in, not an API token. */
@ApiTags('Webhooks')
@Controller('webhooks')
export class WebhookController {
  constructor(private webhookService: WebhookService) {}

  @Get()
  @ApiOperation({ summary: 'List your webhooks' })
  @ApiResponse({ status: 200, type: WebhookResponseDto, isArray: true })
  listWebhooks(@CurrentUser() user: UserEntity): Promise<WebhookResponseDto[]> {
    return this.webhookService.list(user.userId);
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({
    summary: 'Create a webhook',
    description:
      'The response holds the signing secret. It is shown only once.',
  })
  @ApiResponse({ status: 201, type: CreatedWebhookResponseDto })
  @ApiResponse({ status: 400, description: 'URL not allowed' })
  createWebhook(
    @CurrentUser() user: UserEntity,
    @Body() body: CreateWebhookDto,
  ): Promise<CreatedWebhookResponseDto> {
    return this.webhookService.create(user.userId, body);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Change a webhook URL, events or pause it' })
  @ApiResponse({ status: 200, type: WebhookResponseDto })
  @ApiResponse({ status: 404, description: 'Webhook not found' })
  updateWebhook(
    @CurrentUser() user: UserEntity,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UpdateWebhookDto,
  ): Promise<WebhookResponseDto> {
    return this.webhookService.update(user.userId, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a webhook' })
  @ApiResponse({ status: 204, description: 'Webhook deleted' })
  @ApiResponse({ status: 404, description: 'Webhook not found' })
  deleteWebhook(
    @CurrentUser() user: UserEntity,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<void> {
    return this.webhookService.remove(user.userId, id);
  }

  @Get(':id/deliveries')
  @ApiOperation({ summary: 'Recent delivery attempts for a webhook' })
  @ApiResponse({ status: 200, type: WebhookDeliveryResponseDto, isArray: true })
  listWebhookDeliveries(
    @CurrentUser() user: UserEntity,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<WebhookDeliveryResponseDto[]> {
    return this.webhookService.listDeliveries(user.userId, id);
  }

  @Post(':id/test')
  @HttpCode(200)
  @ApiOperation({ summary: 'Send a test "ping" event to a webhook now' })
  @ApiResponse({ status: 200, type: WebhookDeliveryResponseDto })
  testWebhook(
    @CurrentUser() user: UserEntity,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<WebhookDeliveryResponseDto> {
    return this.webhookService.sendTest(user.userId, id);
  }
}
