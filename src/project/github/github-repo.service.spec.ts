import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { GithubRepoService } from './github-repo.service';

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const repoBody = {
  full_name: 'nestjs/nest',
  html_url: 'https://github.com/nestjs/nest',
  description: 'A progressive Node.js framework',
  stargazers_count: 70000,
  forks_count: 7600,
  open_issues_count: 50,
  language: 'TypeScript',
  default_branch: 'master',
  archived: false,
};

const commitBody = [
  {
    sha: 'abcdef1234567890',
    html_url: 'https://github.com/nestjs/nest/commit/abcdef1234567890',
    commit: {
      message: 'fix(core): handle edge case\n\nLonger body',
      author: { name: 'Kamil', date: '2026-12-01T10:00:00Z' },
      committer: { date: '2026-12-01T11:00:00Z' },
    },
    author: { login: 'kamilmysliwiec' },
  },
];

describe('GithubRepoService', () => {
  let service: GithubRepoService;
  let fetchMock: jest.SpyInstance;
  const cache = { get: jest.fn(), set: jest.fn() };
  const config = { get: jest.fn() };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GithubRepoService,
        { provide: ConfigService, useValue: config },
        { provide: CACHE_MANAGER, useValue: cache },
      ],
    }).compile();
    service = module.get(GithubRepoService);
    fetchMock = jest.spyOn(global, 'fetch');
  });

  afterEach(() => {
    jest.clearAllMocks();
    fetchMock.mockRestore();
  });

  it('returns a cached summary without calling GitHub', async () => {
    const cached = { status: 'ok', fullName: 'nestjs/nest' };
    cache.get.mockResolvedValue(cached);
    await expect(
      service.getSummary('https://github.com/nestjs/nest'),
    ).resolves.toBe(cached);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reads stars, language and the latest commit, and caches them', async () => {
    cache.get.mockResolvedValue(undefined);
    config.get.mockReturnValue('secret-token');
    fetchMock.mockImplementation((url: string) =>
      Promise.resolve(
        url.includes('/commits')
          ? jsonResponse(200, commitBody)
          : jsonResponse(200, repoBody),
      ),
    );

    const summary = await service.getSummary('https://github.com/nestjs/nest');

    expect(summary).toMatchObject({
      status: 'ok',
      fullName: 'nestjs/nest',
      stars: 70000,
      language: 'TypeScript',
      lastCommit: {
        sha: 'abcdef1',
        message: 'fix(core): handle edge case',
        date: '2026-12-01T11:00:00Z',
        author: 'kamilmysliwiec',
      },
    });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>).Authorization).toBe(
      'Bearer secret-token',
    );
    expect(cache.set).toHaveBeenCalledWith(
      'github_repo_nestjs/nest',
      summary,
      600000,
    );
  });

  it('treats an empty repository as having no last commit', async () => {
    cache.get.mockResolvedValue(undefined);
    fetchMock.mockImplementation((url: string) =>
      Promise.resolve(
        url.includes('/commits')
          ? jsonResponse(409, { message: 'Git Repository is empty.' })
          : jsonResponse(200, repoBody),
      ),
    );
    const summary = await service.getSummary('https://github.com/nestjs/nest');
    expect(summary.status).toBe('ok');
    expect(summary.lastCommit).toBeNull();
  });

  it('reports not_found for a private or missing repo and caches it briefly', async () => {
    cache.get.mockResolvedValue(undefined);
    fetchMock.mockResolvedValue(jsonResponse(404, { message: 'Not Found' }));
    const summary = await service.getSummary('https://github.com/acme/secret');
    expect(summary).toMatchObject({
      status: 'not_found',
      fullName: 'acme/secret',
    });
    expect(cache.set).toHaveBeenCalledWith(
      'github_repo_acme/secret',
      summary,
      120000,
    );
  });

  it('reports unavailable without caching when GitHub rate limits', async () => {
    cache.get.mockResolvedValue(undefined);
    fetchMock.mockResolvedValue(jsonResponse(403, { message: 'rate limit' }));
    const summary = await service.getSummary('https://github.com/nestjs/nest');
    expect(summary.status).toBe('unavailable');
    expect(cache.set).not.toHaveBeenCalled();
  });

  it('reports unavailable when GitHub cannot be reached', async () => {
    cache.get.mockResolvedValue(undefined);
    fetchMock.mockRejectedValue(new Error('timeout'));
    const summary = await service.getSummary('https://github.com/nestjs/nest');
    expect(summary.status).toBe('unavailable');
  });
});
