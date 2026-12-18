import { Test, TestingModule } from '@nestjs/testing';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import {
  HttpException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ArticleService } from 'src/article/article.service';
import { SnippetService } from 'src/snippet/snippet.service';
import { ProjectService } from 'src/project/project.service';
import { AiService, parseTags, parseTasks } from './ai.service';
import { AiClientService } from './ai-client.service';
import { AiQuotaService } from './ai-quota.service';

describe('AiService', () => {
  let service: AiService;
  const store = new Map<string, unknown>();
  const cache = {
    get: jest.fn((key: string) => Promise.resolve(store.get(key))),
    set: jest.fn((key: string, value: unknown) => {
      store.set(key, value);
      return Promise.resolve();
    }),
  };
  const client = {
    enabled: true,
    model: 'test-model',
    complete: jest.fn<
      Promise<string>,
      [{ prompt: string; schema?: unknown }]
    >(),
  };
  const quota = {
    consume: jest.fn(),
    usage: jest.fn(),
  };
  const articleService = { getArticleById: jest.fn() };
  const snippetService = { getSnippetById: jest.fn() };
  const projectService = { getProjectById: jest.fn() };

  const article = {
    id: 1,
    title: 'Hooks',
    description: 'About hooks',
    content: 'useEffect runs after render.',
  };

  beforeEach(async () => {
    store.clear();
    jest.clearAllMocks();
    client.enabled = true;
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiService,
        { provide: AiClientService, useValue: client },
        { provide: AiQuotaService, useValue: quota },
        { provide: ArticleService, useValue: articleService },
        { provide: SnippetService, useValue: snippetService },
        { provide: ProjectService, useValue: projectService },
        { provide: CACHE_MANAGER, useValue: cache },
      ],
    }).compile();
    service = module.get(AiService);
  });

  it('summarizes an article the user can read and counts the call', async () => {
    articleService.getArticleById.mockResolvedValue(article);
    client.complete.mockResolvedValue('- point');

    const result = await service.summarizeArticle(1, 7);

    expect(articleService.getArticleById).toHaveBeenCalledWith(1, 7);
    expect(quota.consume).toHaveBeenCalledWith(7);
    expect(result).toEqual({ text: '- point', cached: false });
    const prompt = client.complete.mock.calls[0][0].prompt;
    expect(prompt).toContain('<content>');
    expect(prompt).toContain('useEffect runs after render.');
  });

  it('serves the same content version from the cache without counting it', async () => {
    articleService.getArticleById.mockResolvedValue(article);
    client.complete.mockResolvedValue('- point');

    await service.summarizeArticle(1, 7);
    const second = await service.summarizeArticle(1, 8);

    expect(second).toEqual({ text: '- point', cached: true });
    expect(client.complete).toHaveBeenCalledTimes(1);
    expect(quota.consume).toHaveBeenCalledTimes(1);
  });

  it('asks again after the content changes', async () => {
    articleService.getArticleById.mockResolvedValueOnce(article);
    articleService.getArticleById.mockResolvedValueOnce({
      ...article,
      content: 'Edited text.',
    });
    client.complete.mockResolvedValue('- point');

    await service.summarizeArticle(1, 7);
    const second = await service.summarizeArticle(1, 7);

    expect(second.cached).toBe(false);
    expect(client.complete).toHaveBeenCalledTimes(2);
  });

  it('does not call the AI for content the user cannot read', async () => {
    articleService.getArticleById.mockRejectedValue(new NotFoundException());
    await expect(service.summarizeArticle(1, 7)).rejects.toThrow(
      NotFoundException,
    );
    expect(client.complete).not.toHaveBeenCalled();
  });

  it('stops at the quota before calling the AI', async () => {
    snippetService.getSnippetById.mockResolvedValue({
      name: 'debounce',
      tags: ['js'],
      code: 'const x = 1;',
    });
    quota.consume.mockRejectedValueOnce(new HttpException('limit', 429));
    await expect(service.explainSnippet(3, 7)).rejects.toThrow(HttpException);
    expect(client.complete).not.toHaveBeenCalled();
  });

  it('returns 503 when AI is not configured', async () => {
    client.enabled = false;
    articleService.getArticleById.mockResolvedValue(article);
    await expect(service.summarizeArticle(1, 7)).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  it('suggests tasks with the existing board as context', async () => {
    projectService.getProjectById.mockResolvedValue({
      title: 'Blog',
      description: 'A blog engine',
      tasks: [{ title: 'Set up repo', status: 'DONE' }],
    });
    client.complete.mockResolvedValue(
      JSON.stringify({
        tasks: [
          {
            title: 'Add RSS feed',
            description: 'Expose /rss',
            priority: 'LOW',
          },
        ],
      }),
    );

    const result = await service.suggestTasks(2, 7, 'Ship v1');

    const request = client.complete.mock.calls[0][0] as {
      prompt: string;
      schema?: unknown;
    };
    expect(request.schema).toBeDefined();
    expect(request.prompt).toContain('[DONE] Set up repo');
    expect(request.prompt).toContain('Ship v1');
    expect(result.tasks).toEqual([
      { title: 'Add RSS feed', description: 'Expose /rss', priority: 'LOW' },
    ]);
  });

  it('suggests tags for a draft', async () => {
    client.complete.mockResolvedValue(
      JSON.stringify({ tags: ['React', 'error handling'] }),
    );
    const result = await service.suggestTags(
      { kind: 'snippet', content: 'try {} catch {}' },
      7,
    );
    expect(result).toEqual({
      tags: ['react', 'error-handling'],
      cached: false,
    });
  });
});

describe('AI answer parsing', () => {
  it('drops tasks without a title and fixes unknown priorities', () => {
    expect(
      parseTasks(
        JSON.stringify({
          tasks: [
            { title: ' ', priority: 'HIGH' },
            { title: 'Write docs', priority: 'URGENT' },
          ],
        }),
      ),
    ).toEqual([{ title: 'Write docs', description: '', priority: 'MEDIUM' }]);
  });

  it('normalises and de-duplicates tags', () => {
    expect(
      parseTags(JSON.stringify({ tags: ['C#', 'c#', 'Node JS', 42, ''] })),
    ).toEqual(['c#', 'node-js']);
  });

  it('rejects answers that are not JSON', () => {
    expect(() => parseTags('not json')).toThrow(ServiceUnavailableException);
  });
});
