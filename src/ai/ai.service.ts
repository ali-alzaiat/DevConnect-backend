import { createHash } from 'node:crypto';
import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import { ArticleService } from 'src/article/article.service';
import { SnippetService } from 'src/snippet/snippet.service';
import { ProjectService } from 'src/project/project.service';
import { AiClientService, AiRequest } from './ai-client.service';
import { AiQuotaService } from './ai-quota.service';
import {
  asContent,
  EXPLAIN_SYSTEM,
  SUMMARY_SYSTEM,
  TAGS_SCHEMA,
  TAGS_SYSTEM,
  TASKS_SCHEMA,
  TASKS_SYSTEM,
} from './ai.prompts';
import { AiTextResponseDto } from './dto/ai-text-response.dto';
import {
  SuggestedTaskDto,
  SuggestedTaskPriority,
  TaskSuggestionsResponseDto,
} from './dto/task-suggestions.dto';
import {
  MAX_AI_INPUT_CHARS,
  SuggestTagsDto,
  TagSuggestionsResponseDto,
} from './dto/tag-suggestions.dto';
import { AiUsageDto } from './dto/ai-usage.dto';

/** Answers are kept for 30 days; any edit changes the key, so stale answers are never served. */
export const AI_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const PRIORITIES = new Set<string>(Object.values(SuggestedTaskPriority));

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(
    private readonly client: AiClientService,
    private readonly quota: AiQuotaService,
    private readonly articleService: ArticleService,
    private readonly snippetService: SnippetService,
    private readonly projectService: ProjectService,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
  ) {}

  async usage(userId: number): Promise<AiUsageDto> {
    return {
      enabled: this.client.enabled,
      ...(await this.quota.usage(userId)),
    };
  }

  /** "Summarize" on an article the user can read. */
  async summarizeArticle(
    articleId: number,
    userId: number,
  ): Promise<AiTextResponseDto> {
    const article = await this.articleService.getArticleById(articleId, userId);
    const { value, cached } = await this.run('summary', userId, {
      system: SUMMARY_SYSTEM,
      prompt: asContent({
        title: article.title,
        description: article.description,
        body: article.content,
      }),
    });
    return { text: value, cached };
  }

  /** "Explain" on a snippet the user can read. */
  async explainSnippet(
    snippetId: number,
    userId: number,
  ): Promise<AiTextResponseDto> {
    const snippet = await this.snippetService.getSnippetById(snippetId, userId);
    const { value, cached } = await this.run('explain', userId, {
      system: EXPLAIN_SYSTEM,
      prompt: asContent({
        name: snippet.name,
        description: snippet.description,
        tags: snippet.tags.join(', '),
        code: snippet.code,
      }),
    });
    return { text: value, cached };
  }

  /** "Suggest tasks" on a project the user can read. Nothing is saved. */
  async suggestTasks(
    projectId: number,
    userId: number,
    goal?: string,
  ): Promise<TaskSuggestionsResponseDto> {
    const project = await this.projectService.getProjectById(projectId, userId);
    const existing = project.tasks
      .map((task) => `- [${task.status}] ${task.title}`)
      .join('\n');
    const { value, cached } = await this.run('tasks', userId, {
      system: TASKS_SYSTEM,
      schema: TASKS_SCHEMA,
      prompt: asContent({
        project_title: project.title,
        project_description: project.description,
        goal: goal?.trim(),
        tasks_already_on_board: existing || '(none)',
      }),
    });
    return { tasks: parseTasks(value), cached };
  }

  /** "Suggest tags" in the article and snippet editors (unsaved text). */
  async suggestTags(
    body: SuggestTagsDto,
    userId: number,
  ): Promise<TagSuggestionsResponseDto> {
    const { value, cached } = await this.run('tags', userId, {
      system: TAGS_SYSTEM,
      schema: TAGS_SCHEMA,
      prompt: asContent({
        kind: body.kind,
        title: body.title,
        [body.kind === 'snippet' ? 'code' : 'body']: body.content,
      }),
    });
    return { tags: parseTags(value), cached };
  }

  /**
   * Serves the cached answer for this exact input, or counts one call against
   * the user's limit and asks the model. The cache key is a hash of the model,
   * the prompts and the content, so it changes with every content version.
   */
  private async run(
    kind: string,
    userId: number,
    request: AiRequest,
  ): Promise<{ value: string; cached: boolean }> {
    if (!this.client.enabled) {
      throw new ServiceUnavailableException('AI features are not configured');
    }
    if (request.prompt.length > MAX_AI_INPUT_CHARS + 5_000) {
      throw new BadRequestException('This content is too long for AI helpers');
    }

    const key = `ai:v1:${kind}:${createHash('sha256')
      .update(JSON.stringify([this.client.model, request]))
      .digest('hex')}`;

    const hit = await this.cache.get<string>(key);
    if (hit != null) return { value: hit, cached: true };

    await this.quota.consume(userId);
    const value = await this.client.complete(request);
    await this.cache.set(key, value, AI_CACHE_TTL_MS);
    this.logger.log(`AI ${kind} generated for user ${userId}`);
    return { value, cached: false };
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new ServiceUnavailableException(
      'The AI returned an unreadable answer',
    );
  }
}

export function parseTasks(text: string): SuggestedTaskDto[] {
  const data = parseJson(text) as { tasks?: unknown };
  if (!Array.isArray(data?.tasks)) return [];
  const tasks = data.tasks as Array<
    Partial<Record<keyof SuggestedTaskDto, unknown>>
  >;
  return tasks.flatMap((task) => {
    if (typeof task?.title !== 'string' || task.title.trim() === '') return [];
    const priority = String(task.priority);
    return [
      {
        title: task.title.trim().slice(0, 200),
        description:
          typeof task.description === 'string' ? task.description.trim() : '',
        priority: PRIORITIES.has(priority)
          ? (priority as SuggestedTaskPriority)
          : SuggestedTaskPriority.MEDIUM,
      },
    ];
  });
}

export function parseTags(text: string): string[] {
  const data = parseJson(text) as { tags?: unknown };
  if (!Array.isArray(data?.tags)) return [];
  const tags = data.tags
    .filter((tag): tag is string => typeof tag === 'string')
    .map((tag) =>
      tag
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '-')
        .replace(/[^a-z0-9+#.-]/g, ''),
    )
    .filter((tag) => tag.length > 0 && tag.length <= 40);
  return [...new Set(tags)].slice(0, 8);
}
