import { ConfigService } from '@nestjs/config';
import {
  GithubOAuthClient,
  GithubSignInException,
} from './github-oauth.client';

const json = (body: unknown, ok = true, status = 200) =>
  Promise.resolve({
    ok,
    status,
    json: () => Promise.resolve(body),
  } as Response);

describe('GithubOAuthClient', () => {
  const values: Record<string, string> = {
    GITHUB_CLIENT_ID: 'client-id',
    GITHUB_CLIENT_SECRET: 'secret',
    GITHUB_CALLBACK_URL: 'http://api.test/v1/auth/github/callback',
  };
  const config = {
    get: jest.fn((key: string) => values[key]),
  } as unknown as ConfigService;
  const client = new GithubOAuthClient(config);
  const fetchMock = jest.fn();

  beforeAll(() => {
    global.fetch = fetchMock as unknown as typeof fetch;
  });
  afterEach(() => fetchMock.mockReset());

  it('builds the authorize URL with the callback, scopes and state', () => {
    const url = new URL(client.authorizeUrl('xyz'));

    expect(url.origin + url.pathname).toBe(
      'https://github.com/login/oauth/authorize',
    );
    expect(url.searchParams.get('client_id')).toBe('client-id');
    expect(url.searchParams.get('redirect_uri')).toBe(
      'http://api.test/v1/auth/github/callback',
    );
    expect(url.searchParams.get('scope')).toBe('read:user user:email');
    expect(url.searchParams.get('state')).toBe('xyz');
  });

  it('is only configured with both an id and a secret', () => {
    expect(client.isConfigured).toBe(true);
    const bare = new GithubOAuthClient({
      get: () => undefined,
    } as unknown as ConfigService);
    expect(bare.isConfigured).toBe(false);
  });

  it('reads the profile and prefers the verified primary email', async () => {
    fetchMock
      .mockReturnValueOnce(json({ access_token: 'gh-token' }))
      .mockReturnValueOnce(
        json({ id: 42, login: 'octo', name: null, avatar_url: 'https://a/42' }),
      )
      .mockReturnValueOnce(
        json([
          { email: 'old@example.com', primary: false, verified: true },
          { email: 'Octo@Example.com', primary: true, verified: true },
        ]),
      );

    await expect(client.fetchProfile('code-1')).resolves.toEqual({
      id: '42',
      username: 'octo',
      name: 'octo',
      avatarUrl: 'https://a/42',
      verifiedEmail: 'octo@example.com',
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.github.com/user',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer gh-token',
        }) as unknown,
      }),
    );
  });

  it('ignores unverified emails', async () => {
    fetchMock
      .mockReturnValueOnce(json({ access_token: 'gh-token' }))
      .mockReturnValueOnce(
        json({ id: 1, login: 'a', name: 'A', avatar_url: null }),
      )
      .mockReturnValueOnce(
        json([{ email: 'a@example.com', primary: true, verified: false }]),
      );

    const profile = await client.fetchProfile('code');
    expect(profile.verifiedEmail).toBeNull();
  });

  it('fails when GitHub refuses the code', async () => {
    fetchMock.mockReturnValueOnce(json({ error: 'bad_verification_code' }));

    await expect(client.fetchProfile('bad')).rejects.toEqual(
      new GithubSignInException('failed'),
    );
  });
});
