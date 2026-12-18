import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const AUTHORIZE_URL = 'https://github.com/login/oauth/authorize';
const TOKEN_URL = 'https://github.com/login/oauth/access_token';
const API_URL = 'https://api.github.com';
/** Profile and email addresses (including private ones) only, read-only. */
const SCOPES = 'read:user user:email';

/** What DevConnect needs from a GitHub account. */
export interface GithubProfile {
  id: string;
  username: string;
  name: string;
  avatarUrl: string | null;
  /** The primary email if it is verified, else any verified one. */
  verifiedEmail: string | null;
}

/** Why a GitHub sign-in failed, sent to the frontend as `?error=github_<reason>`. */
export type GithubSignInError =
  | 'unavailable'
  | 'denied'
  | 'state'
  | 'failed'
  | 'no_verified_email'
  | 'linked_elsewhere';

export class GithubSignInException extends Error {
  constructor(readonly reason: GithubSignInError) {
    super(`GitHub sign-in failed: ${reason}`);
  }
}

interface GithubUserResponse {
  id: number;
  login: string;
  name: string | null;
  avatar_url: string | null;
}

interface GithubEmailResponse {
  email: string;
  primary: boolean;
  verified: boolean;
}

/**
 * Talks to GitHub for the OAuth web flow: builds the authorize URL, swaps the
 * one-time code for a GitHub token and reads the profile. The GitHub token is
 * used once and then dropped; DevConnect does not store it.
 */
@Injectable()
export class GithubOAuthClient {
  private readonly logger = new Logger(GithubOAuthClient.name);

  constructor(private readonly configService: ConfigService) {}

  private get clientId() {
    return this.configService.get<string>('GITHUB_CLIENT_ID');
  }

  private get clientSecret() {
    return this.configService.get<string>('GITHUB_CLIENT_SECRET');
  }

  /** Where GitHub sends the browser back to; must match the OAuth app. */
  get callbackUrl(): string {
    return (
      this.configService.get<string>('GITHUB_CALLBACK_URL') ??
      'http://localhost:3000/v1/auth/github/callback'
    );
  }

  /** GitHub sign-in is offered only when the OAuth app is configured. */
  get isConfigured(): boolean {
    return Boolean(this.clientId && this.clientSecret);
  }

  authorizeUrl(state: string): string {
    const params = new URLSearchParams({
      client_id: this.clientId ?? '',
      redirect_uri: this.callbackUrl,
      scope: SCOPES,
      state,
      allow_signup: 'true',
    });
    return `${AUTHORIZE_URL}?${params.toString()}`;
  }

  /** Swaps the code from the callback for the user's GitHub profile. */
  async fetchProfile(code: string): Promise<GithubProfile> {
    const token = await this.exchangeCode(code);
    const [user, emails] = await Promise.all([
      this.get<GithubUserResponse>('/user', token),
      this.get<GithubEmailResponse[]>('/user/emails', token),
    ]);
    const verified = emails.filter((email) => email.verified);
    const verifiedEmail =
      verified.find((email) => email.primary)?.email ??
      verified[0]?.email ??
      null;

    return {
      id: String(user.id),
      username: user.login,
      name: user.name?.trim() || user.login,
      avatarUrl: user.avatar_url,
      verifiedEmail: verifiedEmail?.toLowerCase() ?? null,
    };
  }

  private async exchangeCode(code: string): Promise<string> {
    const response = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        client_id: this.clientId,
        client_secret: this.clientSecret,
        code,
        redirect_uri: this.callbackUrl,
      }),
    });
    // GitHub answers 200 with an `error` field when the code is bad.
    const body = (await response.json().catch(() => ({}))) as {
      access_token?: string;
      error?: string;
    };
    if (!response.ok || !body.access_token) {
      this.logger.warn(
        `GitHub code exchange failed: ${body.error ?? response.status}`,
      );
      throw new GithubSignInException('failed');
    }
    return body.access_token;
  }

  private async get<T>(path: string, token: string): Promise<T> {
    const response = await fetch(`${API_URL}${path}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'User-Agent': 'DevConnect',
        'X-GitHub-Api-Version': '2022-11-28',
      },
    });
    if (!response.ok) {
      this.logger.warn(`GitHub ${path} answered ${response.status}`);
      throw new GithubSignInException('failed');
    }
    return (await response.json()) as T;
  }
}
