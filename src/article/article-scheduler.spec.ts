import { ArticleScheduler } from './article-scheduler';
import { ArticleService } from './article.service';

describe('ArticleScheduler', () => {
  it('runs the publish job', async () => {
    const publishDueArticles = jest.fn().mockResolvedValue(2);
    const scheduler = new ArticleScheduler({
      publishDueArticles,
    } as unknown as ArticleService);
    await scheduler.publishDueArticles();
    expect(publishDueArticles).toHaveBeenCalled();
  });

  it('keeps going when one run fails', async () => {
    const scheduler = new ArticleScheduler({
      publishDueArticles: jest.fn().mockRejectedValue(new Error('db down')),
    } as unknown as ArticleService);
    jest.spyOn(scheduler['logger'], 'error').mockImplementation(() => {});
    await expect(scheduler.publishDueArticles()).resolves.toBeUndefined();
  });
});
