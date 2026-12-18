import { Module } from '@nestjs/common';
import { SnippetService } from './snippet.service';
import { SnippetController } from './snippet.controller';
import { WebhookModule } from 'src/webhook/webhook.module';

@Module({
  imports: [WebhookModule],
  providers: [SnippetService],
  exports: [SnippetService],
  controllers: [SnippetController],
})
export class SnippetModule {}
