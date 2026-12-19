import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ArticleService } from './article.service';

/** Runs the scheduled-publish job once a minute */
@Injectable()
export class ArticleScheduler {
  private readonly logger = new Logger(ArticleScheduler.name);

  constructor(private readonly articleService: ArticleService) {}

  @Cron(CronExpression.EVERY_MINUTE, { name: 'publish-scheduled-articles' })
  async publishDueArticles(): Promise<void> {
    try {
      await this.articleService.publishDueArticles();
    } catch (error) {
      // The next run retries; one failed tick must not stop the schedule
      this.logger.error('Publishing scheduled articles failed', error);
    }
  }
}
