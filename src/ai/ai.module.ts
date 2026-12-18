import { Module } from '@nestjs/common';
import { ArticleModule } from 'src/article/article.module';
import { SnippetModule } from 'src/snippet/snippet.module';
import { ProjectModule } from 'src/project/project.module';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';
import { AiClientService } from './ai-client.service';
import { AiQuotaService } from './ai-quota.service';

@Module({
  imports: [ArticleModule, SnippetModule, ProjectModule],
  controllers: [AiController],
  providers: [AiService, AiClientService, AiQuotaService],
})
export class AiModule {}
