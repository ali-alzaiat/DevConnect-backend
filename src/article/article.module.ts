import { Module } from '@nestjs/common';
import { ReactionModule } from 'src/reaction/reaction.module';
import { ArticleService } from './article.service';
import { ArticleController } from './article.controller';

@Module({
  imports: [ReactionModule],
  controllers: [ArticleController],
  providers: [ArticleService],
})
export class ArticleModule {}
