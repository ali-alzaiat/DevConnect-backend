import { Injectable } from '@nestjs/common';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { ArticleService } from 'src/article/article.service';
import { SnippetService } from 'src/snippet/snippet.service';
import type { ApiTokenScope } from 'src/api-token/api-token.scopes';
import type { UserEntity } from 'src/user/entities/user.entity';

export const MCP_SERVER_NAME = 'devconnect';
export const MCP_SERVER_VERSION = '1.0.0';
const MAX_PAGE_SIZE = 50;

function json(value: unknown): CallToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] };
}

const searchInput = {
  query: z
    .string()
    .max(200)
    .optional()
    .describe('Words to search for. Leave out to list the newest items.'),
  page: z.number().int().min(1).default(1).describe('Page number, from 1'),
  limit: z
    .number()
    .int()
    .min(1)
    .max(MAX_PAGE_SIZE)
    .default(10)
    .describe(`Items per page, at most ${MAX_PAGE_SIZE}`),
};

/**
 * Builds the DevConnect MCP server for one caller. Tools run as that user,
 * through the same services (and permission checks) as the REST API, and
 * only the tools the caller's token scopes allow are listed.
 */
@Injectable()
export class McpService {
  constructor(
    private articles: ArticleService,
    private snippets: SnippetService,
  ) {}

  createServer(user: UserEntity, scopes: readonly ApiTokenScope[]): McpServer {
    const server = new McpServer(
      { name: MCP_SERVER_NAME, version: MCP_SERVER_VERSION },
      {
        instructions:
          'DevConnect is a developer platform. Use these tools to search, read and create the articles and code snippets the signed-in user can see.',
      },
    );
    const can = (scope: ApiTokenScope) => scopes.includes(scope);

    if (can('articles:read')) {
      server.registerTool(
        'search_articles',
        {
          title: 'Search articles',
          description:
            'Search the articles you can see by title, description or content. Returns summaries; use get_article for the full text.',
          inputSchema: searchInput,
          annotations: { readOnlyHint: true },
        },
        async ({ query, page, limit }) => {
          const result = await this.articles.getAllArticles(
            page,
            limit,
            query || undefined,
            user.userId,
          );
          return json({
            ...result,
            data: result.data.map(
              ({ id, title, description, author, createdAt, updatedAt }) => ({
                id,
                title,
                description,
                author,
                createdAt,
                updatedAt,
              }),
            ),
          });
        },
      );
      server.registerTool(
        'get_article',
        {
          title: 'Read an article',
          description: 'Get one article with its full content, by id.',
          inputSchema: { id: z.number().int().positive() },
          annotations: { readOnlyHint: true },
        },
        async ({ id }) =>
          json(await this.articles.getArticleById(id, user.userId)),
      );
    }

    if (can('articles:write')) {
      server.registerTool(
        'create_article',
        {
          title: 'Publish an article',
          description:
            'Publish a new article as the signed-in user. Content is Markdown.',
          inputSchema: {
            title: z.string().min(1).max(200),
            description: z.string().max(500).optional(),
            content: z.string().min(1),
          },
        },
        async ({ title, description, content }) =>
          json(
            await this.articles.createArticle(
              { title, description, content },
              user,
            ),
          ),
      );
    }

    if (can('snippets:read')) {
      server.registerTool(
        'search_snippets',
        {
          title: 'Search code snippets',
          description:
            'Search the code snippets you can see by name, description or tag. Results include the code.',
          inputSchema: searchInput,
          annotations: { readOnlyHint: true },
        },
        async ({ query, page, limit }) =>
          json(
            await this.snippets.getAllSnippets(
              page,
              limit,
              query || undefined,
              user.userId,
            ),
          ),
      );
      server.registerTool(
        'get_snippet',
        {
          title: 'Read a code snippet',
          description: 'Get one code snippet by id.',
          inputSchema: { id: z.number().int().positive() },
          annotations: { readOnlyHint: true },
        },
        async ({ id }) =>
          json(await this.snippets.getSnippetById(id, user.userId)),
      );
    }

    if (can('snippets:write')) {
      server.registerTool(
        'create_snippet',
        {
          title: 'Save a code snippet',
          description: 'Save a new code snippet as the signed-in user.',
          inputSchema: {
            name: z.string().min(1).max(200),
            code: z.string().min(1),
            description: z.string().max(500).optional(),
            tags: z
              .array(z.string().min(1).max(50))
              .max(10)
              .default([])
              .describe('Tags such as the language, e.g. ["typescript"]'),
          },
        },
        async ({ name, code, description, tags }) =>
          json(
            await this.snippets.createSnippet(
              { name, code, description, tags },
              user,
            ),
          ),
      );
    }

    return server;
  }
}
