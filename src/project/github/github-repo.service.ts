import { Inject, Injectable, Logger, LoggerService } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Cache } from 'cache-manager';
import { parseGithubRepo } from './github-repo-url';
import {
  ProjectRepositoryDto,
  RepositoryCommitDto,
} from '../dto/project-repository.dto';

const GITHUB_API = 'https://api.github.com';
const REQUEST_TIMEOUT_MS = 5000;
/** Found repos change slowly; 10 minutes keeps us far below GitHub's limits */
const FOUND_TTL_MS = 10 * 60 * 1000;
/** A missing repo may be made public soon after linking, so retry sooner */
const NOT_FOUND_TTL_MS = 2 * 60 * 1000;

interface GithubRepoResponse {
  full_name: string;
  html_url: string;
  description: string | null;
  stargazers_count: number;
  forks_count: number;
  open_issues_count: number;
  language: string | null;
  default_branch: string;
  archived: boolean;
}

interface GithubCommitResponse {
  sha: string;
  html_url: string;
  commit: {
    message: string;
    author: { name?: string; date: string } | null;
    committer: { date: string } | null;
  };
  author: { login: string } | null;
}

/**
 * Reads public details of a linked GitHub repository: stars, language and
 * the latest commit. Results are cached so a busy project page doesn't hit
 * GitHub's rate limit (60 requests an hour per server without GITHUB_TOKEN,
 * 5,000 with one).
 */
@Injectable()
export class GithubRepoService {
  private readonly logger: LoggerService = new Logger(GithubRepoService.name);

  constructor(
    private readonly configService: ConfigService,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
  ) {}

  async getSummary(repoUrl: string): Promise<ProjectRepositoryDto> {
    const ref = parseGithubRepo(repoUrl);
    const fullName = ref ? `${ref.owner}/${ref.repo}` : repoUrl;
    const base = { repoUrl, fullName };
    if (!ref) {
      return { ...base, status: 'not_found', fetchedAt: now() };
    }

    const cacheKey = `github_repo_${fullName.toLowerCase()}`;
    const cached = await this.cacheManager.get<ProjectRepositoryDto>(cacheKey);
    if (cached) return cached;

    try {
      const [repoRes, commitsRes] = await Promise.all([
        this.request(`/repos/${fullName}`),
        this.request(`/repos/${fullName}/commits?per_page=1`),
      ]);

      if (repoRes.status === 404) {
        const summary: ProjectRepositoryDto = {
          ...base,
          status: 'not_found',
          fetchedAt: now(),
        };
        await this.cacheManager.set(cacheKey, summary, NOT_FOUND_TTL_MS);
        return summary;
      }
      if (!repoRes.ok) {
        this.logger.warn(
          `GitHub answered ${repoRes.status} for ${fullName}; not caching`,
        );
        return { ...base, status: 'unavailable', fetchedAt: now() };
      }

      const repo = (await repoRes.json()) as GithubRepoResponse;
      // An empty repository answers 409 on /commits; that's "no commits yet"
      const commits = commitsRes.ok
        ? ((await commitsRes.json()) as GithubCommitResponse[])
        : [];

      const summary: ProjectRepositoryDto = {
        status: 'ok',
        // GitHub redirects renamed repos, so trust its name and address
        repoUrl: repo.html_url,
        fullName: repo.full_name,
        description: repo.description,
        stars: repo.stargazers_count,
        forks: repo.forks_count,
        openIssues: repo.open_issues_count,
        language: repo.language,
        defaultBranch: repo.default_branch,
        archived: repo.archived,
        lastCommit: commits[0] ? toCommit(commits[0]) : null,
        fetchedAt: now(),
      };
      await this.cacheManager.set(cacheKey, summary, FOUND_TTL_MS);
      return summary;
    } catch (error) {
      this.logger.warn(
        `Could not reach GitHub for ${fullName}: ${(error as Error).message}`,
      );
      return { ...base, status: 'unavailable', fetchedAt: now() };
    }
  }

  private request(path: string): Promise<Response> {
    const token = this.configService.get<string>('GITHUB_TOKEN');
    return fetch(`${GITHUB_API}${path}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'DevConnect',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  }
}

function toCommit(commit: GithubCommitResponse): RepositoryCommitDto {
  return {
    sha: commit.sha.slice(0, 7),
    message: commit.commit.message.split('\n')[0],
    date: commit.commit.committer?.date ?? commit.commit.author?.date ?? now(),
    author: commit.author?.login ?? commit.commit.author?.name ?? null,
    url: commit.html_url,
  };
}

function now(): string {
  return new Date().toISOString();
}
