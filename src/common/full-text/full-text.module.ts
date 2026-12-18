import { Global, Module } from '@nestjs/common';
import { FullTextSearchService } from './full-text-search.service';

@Global()
@Module({
  providers: [FullTextSearchService],
  exports: [FullTextSearchService],
})
export class FullTextModule {}
