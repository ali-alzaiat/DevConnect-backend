import { Module } from '@nestjs/common';
import { ArticleModule } from 'src/article/article.module';
import { SnippetModule } from 'src/snippet/snippet.module';
import { McpController } from './mcp.controller';
import { McpService } from './mcp.service';

@Module({
  imports: [ArticleModule, SnippetModule],
  controllers: [McpController],
  providers: [McpService],
})
export class McpModule {}
