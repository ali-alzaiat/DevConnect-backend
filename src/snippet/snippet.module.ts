import { Module } from '@nestjs/common';
import { ReactionModule } from 'src/reaction/reaction.module';
import { SnippetService } from './snippet.service';
import { SnippetController } from './snippet.controller';

@Module({
  imports: [ReactionModule],
  providers: [SnippetService],
  controllers: [SnippetController],
})
export class SnippetModule {}
