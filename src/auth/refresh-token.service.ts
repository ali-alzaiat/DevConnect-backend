import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { PrismaService } from 'src/common/prisma/prisma.service';

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_REFRESH_TOKEN_TTL_DAYS = 30;

/**
 * How long a token that was just swapped for a new one is still accepted.
 * Two browser tabs can refresh at the same moment with the same cookie; the
 * slower one should get a new token too instead of signing the user out.
 */
export const ROTATION_GRACE_MS = 30 * 1000;

export const INVALID_REFRESH_TOKEN_MESSAGE =
  'Your session has expired. Please sign in again.';

export interface IssuedRefreshToken {
  token: string;
  expiresAt: Date;
}

export interface RotatedRefreshToken extends IssuedRefreshToken {
  userId: number;
}

export const hashRefreshToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

/**
 * Issues, rotates and revokes refresh tokens. The raw token only ever leaves
 * the server in the httpOnly cookie; the database keeps a SHA-256 hash.
 */
@Injectable()
export class RefreshTokenService {
  private readonly logger = new Logger(RefreshTokenService.name);

  constructor(
    private prisma: PrismaService,
    private configService: ConfigService,
  ) {}

  /** Lifetime of a refresh token, renewed on every refresh. */
  get ttlMs(): number {
    const days = Number(
      this.configService.get<string>('REFRESH_TOKEN_TTL_DAYS') ??
        DEFAULT_REFRESH_TOKEN_TTL_DAYS,
    );
    return (
      (Number.isFinite(days) && days > 0
        ? days
        : DEFAULT_REFRESH_TOKEN_TTL_DAYS) * DAY_MS
    );
  }

  /** Starts a new session (a new token family) for a user who just signed in. */
  async issue(userId: number): Promise<IssuedRefreshToken> {
    // Expired rows are useless, so drop them while we are here.
    await this.prisma.refreshToken.deleteMany({
      where: { userId, expiresAt: { lt: new Date() } },
    });
    return this.create(userId, randomUUID());
  }

  /**
   * Swaps a refresh token for a new one in the same family.
   * Throws 401 when the token is unknown, expired or revoked. A token that was
   * already swapped and comes back after the grace period means it was copied,
   * so the whole family is revoked and the user has to sign in again.
   */
  async rotate(rawToken: string | undefined): Promise<RotatedRefreshToken> {
    if (!rawToken)
      throw new UnauthorizedException(INVALID_REFRESH_TOKEN_MESSAGE);

    const record = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashRefreshToken(rawToken) },
    });
    const now = new Date();

    if (!record || record.revokedAt || record.expiresAt <= now) {
      throw new UnauthorizedException(INVALID_REFRESH_TOKEN_MESSAGE);
    }

    if (record.rotatedAt) {
      if (now.getTime() - record.rotatedAt.getTime() > ROTATION_GRACE_MS) {
        await this.revokeFamily(record.familyId);
        this.logger.warn(
          `refresh token reused after rotation, revoked session of user ${record.userId}`,
        );
        throw new UnauthorizedException(INVALID_REFRESH_TOKEN_MESSAGE);
      }
    } else {
      // Claim the token atomically so two parallel refreshes can't both
      // treat it as fresh. The loser falls into the grace path above next time.
      await this.prisma.refreshToken.updateMany({
        where: { id: record.id, rotatedAt: null },
        data: { rotatedAt: now },
      });
    }

    const next = await this.create(record.userId, record.familyId);
    return { ...next, userId: record.userId };
  }

  /** Signs out the session the token belongs to. Unknown tokens are ignored. */
  async revoke(rawToken: string | undefined): Promise<void> {
    if (!rawToken) return;
    const record = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashRefreshToken(rawToken) },
      select: { familyId: true },
    });
    if (record) await this.revokeFamily(record.familyId);
  }

  /** Signs the user out everywhere, e.g. after a password reset. */
  revokeAllForUser(userId: number) {
    return this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private revokeFamily(familyId: string) {
    return this.prisma.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async create(
    userId: number,
    familyId: string,
  ): Promise<IssuedRefreshToken> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + this.ttlMs);
    await this.prisma.refreshToken.create({
      data: { userId, familyId, tokenHash: hashRefreshToken(token), expiresAt },
    });
    return { token, expiresAt };
  }
}
