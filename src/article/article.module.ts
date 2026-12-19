import { Module } from '@nestjs/common';
import { ArticleService } from './article.service';
import { ArticleController } from './article.controller';
import { SeriesController } from './series.controller';
import { SeriesService } from './series.service';

@Module({
  controllers: [ArticleController, SeriesController],
  providers: [ArticleService, SeriesService],
})
export class ArticleModule {}
