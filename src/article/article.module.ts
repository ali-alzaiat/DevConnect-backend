import { Module } from '@nestjs/common';
import { ArticleService } from './article.service';
import { ArticleController } from './article.controller';
import { ArticleScheduler } from './article-scheduler';

@Module({
  controllers: [ArticleController],
  providers: [ArticleService, ArticleScheduler],
})
export class ArticleModule {}
