import { Module } from '@nestjs/common';
import { ArticleModule } from 'src/article/article.module';
import { SnippetModule } from 'src/snippet/snippet.module';
import { CommentController } from './comment.controller';
import { CommentService } from './comment.service';

@Module({
  imports: [ArticleModule, SnippetModule],
  controllers: [CommentController],
  providers: [CommentService],
})
export class CommentModule {}
