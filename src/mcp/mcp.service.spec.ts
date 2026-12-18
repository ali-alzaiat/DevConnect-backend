import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { NotFoundException } from '@nestjs/common';
import { ArticleService } from 'src/article/article.service';
import { SnippetService } from 'src/snippet/snippet.service';
import type { ApiTokenScope } from 'src/api-token/api-token.scopes';
import { McpService } from './mcp.service';

describe('McpService', () => {
  const articles = {
    getAllArticles: jest.fn(),
    getArticleById: jest.fn(),
    createArticle: jest.fn(),
  };
  const snippets = {
    getAllSnippets: jest.fn(),
    getSnippetById: jest.fn(),
    createSnippet: jest.fn(),
  };
  const service = new McpService(
    articles as unknown as ArticleService,
    snippets as unknown as SnippetService,
  );
  const user = { userId: 3, email: 'me@x.dev' };

  async function connect(scopes: ApiTokenScope[]) {
    const server = service.createServer(user, scopes);
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'test', version: '1.0.0' });
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    return client;
  }

  beforeEach(() => jest.resetAllMocks());

  it('lists only the tools the scopes allow', async () => {
    const client = await connect(['articles:read', 'snippets:write']);
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      'create_snippet',
      'get_article',
      'search_articles',
    ]);
  });

  it('searches articles as the caller and returns summaries', async () => {
    articles.getAllArticles.mockResolvedValue({
      data: [
        {
          id: 1,
          title: 'T',
          description: 'D',
          content: 'long',
          author: { id: 3, name: 'Me' },
        },
      ],
      meta: { page: 1, limit: 5, total: 1, totalPages: 1 },
    });
    const client = await connect(['articles:read']);

    const result = await client.callTool({
      name: 'search_articles',
      arguments: { query: 'nest', limit: 5 },
    });

    expect(articles.getAllArticles).toHaveBeenCalledWith(1, 5, 'nest', 3);
    const text = (result.content as { text: string }[])[0].text;
    const parsed = JSON.parse(text) as { data: object[] };
    expect(parsed.data[0]).not.toHaveProperty('content');
  });

  it('creates snippets as the caller', async () => {
    snippets.createSnippet.mockResolvedValue({ id: 9, name: 'n' });
    const client = await connect(['snippets:write']);

    await client.callTool({
      name: 'create_snippet',
      arguments: { name: 'n', code: 'x()' },
    });

    expect(snippets.createSnippet).toHaveBeenCalledWith(
      { name: 'n', code: 'x()', description: undefined, tags: [] },
      user,
    );
  });

  it('reports service errors as tool errors', async () => {
    articles.getArticleById.mockRejectedValue(
      new NotFoundException('Article with ID 5 not found'),
    );
    const client = await connect(['articles:read']);

    const result = await client.callTool({
      name: 'get_article',
      arguments: { id: 5 },
    });

    expect(result.isError).toBe(true);
  });
});
