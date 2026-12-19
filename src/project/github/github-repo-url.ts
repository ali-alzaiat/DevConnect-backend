/** The canonical form DevConnect stores: https://github.com/<owner>/<repo> */
export const GITHUB_REPO_URL_PATTERN =
  /^https:\/\/github\.com\/[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/;

export interface GithubRepoRef {
  owner: string;
  repo: string;
}

/**
 * Reads a GitHub repository address the way people paste it ("owner/repo",
 * "github.com/owner/repo", a clone URL ending in .git, or a link to a file or
 * branch inside the repo) and returns its owner and name, or null when the
 * text is not a GitHub repository address.
 */
export function parseGithubRepo(input: string): GithubRepoRef | null {
  const text = input.trim();
  const match =
    /^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/)?([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?(?:[/?#].*)?$/i.exec(
      text,
    );
  if (!match) return null;
  const [, owner, repo] = match;
  if (repo === '.' || repo === '..') return null;
  return { owner, repo };
}

/** Turns pasted text into the canonical address, or null if it isn't one */
export function toCanonicalGithubRepoUrl(input: string): string | null {
  const ref = parseGithubRepo(input);
  return ref ? `https://github.com/${ref.owner}/${ref.repo}` : null;
}
