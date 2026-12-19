import { parseGithubRepo, toCanonicalGithubRepoUrl } from './github-repo-url';

describe('toCanonicalGithubRepoUrl', () => {
  it.each([
    ['https://github.com/nestjs/nest', 'https://github.com/nestjs/nest'],
    ['github.com/nestjs/nest', 'https://github.com/nestjs/nest'],
    ['http://www.github.com/nestjs/nest/', 'https://github.com/nestjs/nest'],
    ['https://github.com/nestjs/nest.git', 'https://github.com/nestjs/nest'],
    [
      'https://github.com/nestjs/nest/tree/master/packages',
      'https://github.com/nestjs/nest',
    ],
    ['nestjs/nest', 'https://github.com/nestjs/nest'],
    ['  vercel/next.js  ', 'https://github.com/vercel/next.js'],
  ])('reads %s', (input, expected) => {
    expect(toCanonicalGithubRepoUrl(input)).toBe(expected);
  });

  it.each([
    'https://gitlab.com/group/project',
    'example.com/owner/repo',
    'https://github.com/nestjs',
    'not a url',
    '',
    '-bad/repo',
  ])('rejects %s', (input) => {
    expect(toCanonicalGithubRepoUrl(input)).toBeNull();
  });

  it('returns the owner and repo name', () => {
    expect(parseGithubRepo('https://github.com/a-b/c_d.e')).toEqual({
      owner: 'a-b',
      repo: 'c_d.e',
    });
  });
});
