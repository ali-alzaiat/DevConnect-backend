import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { ApiToken } from '@prisma/client';
import { PrismaService } from 'src/common/prisma/prisma.service';
import {
  API_TOKEN_PREFIX,
  API_TOKEN_SCOPES,
  type ApiTokenScope,
} from './api-token.scopes';
import { CreateApiTokenDto } from './dto/create-api-token.dto';
import {
  ApiTokenResponseDto,
  CreatedApiTokenResponseDto,
} from './dto/api-token-response.dto';

export const MAX_TOKENS_PER_USER = 20;
/** lastUsedAt is written at most this often per token, to spare the DB. */
const LAST_USED_WRITE_INTERVAL_MS = 60_000;
const DISPLAY_PREFIX_LENGTH = API_TOKEN_PREFIX.length + 4;

export interface AuthenticatedApiToken {
  tokenId: number;
  userId: number;
  email: string;
  scopes: ApiTokenScope[];
}

export function hashApiToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function toScopes(value: unknown): ApiTokenScope[] {
  if (!Array.isArray(value)) return [];
  return value.filter((s): s is ApiTokenScope =>
    (API_TOKEN_SCOPES as readonly string[]).includes(s as string),
  );
}

function toDto(token: ApiToken): ApiTokenResponseDto {
  return {
    id: token.id,
    name: token.name,
    prefix: token.prefix,
    scopes: toScopes(token.scopes),
    expiresAt: token.expiresAt,
    lastUsedAt: token.lastUsedAt,
    createdAt: token.createdAt,
  };
}

@Injectable()
export class ApiTokenService {
  private readonly logger = new Logger(ApiTokenService.name);

  constructor(private prisma: PrismaService) {}

  async list(userId: number): Promise<ApiTokenResponseDto[]> {
    const tokens = await this.prisma.apiToken.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
    return tokens.map(toDto);
  }

  async create(
    userId: number,
    dto: CreateApiTokenDto,
  ): Promise<CreatedApiTokenResponseDto> {
    const count = await this.prisma.apiToken.count({ where: { userId } });
    if (count >= MAX_TOKENS_PER_USER) {
      throw new BadRequestException(
        `You can have at most ${MAX_TOKENS_PER_USER} API tokens. Revoke one first.`,
      );
    }

    const token = API_TOKEN_PREFIX + randomBytes(32).toString('base64url');
    const expiresAt = dto.expiresInDays
      ? new Date(Date.now() + dto.expiresInDays * 24 * 60 * 60 * 1000)
      : null;

    const saved = await this.prisma.apiToken.create({
      data: {
        name: dto.name.trim(),
        prefix: token.slice(0, DISPLAY_PREFIX_LENGTH),
        tokenHash: hashApiToken(token),
        scopes: dto.scopes,
        expiresAt,
        userId,
      },
    });
    this.logger.log(`User ${userId} created API token ${saved.id}`);
    return { ...toDto(saved), token };
  }

  async revoke(userId: number, id: number): Promise<void> {
    const { count } = await this.prisma.apiToken.deleteMany({
      where: { id, userId },
    });
    if (count === 0) throw new NotFoundException('API token not found');
    this.logger.log(`User ${userId} revoked API token ${id}`);
  }

  /** Resolves a raw token to its owner and scopes, or throws 401. */
  async authenticate(rawToken: string): Promise<AuthenticatedApiToken> {
    const token = await this.prisma.apiToken.findUnique({
      where: { tokenHash: hashApiToken(rawToken) },
      include: { user: { select: { email: true } } },
    });
    if (!token) throw new UnauthorizedException('Invalid API token');
    if (token.expiresAt && token.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException('API token has expired');
    }

    const now = Date.now();
    if (
      !token.lastUsedAt ||
      now - token.lastUsedAt.getTime() > LAST_USED_WRITE_INTERVAL_MS
    ) {
      // Bookkeeping only: a failed write must not fail the request
      await this.prisma.apiToken
        .update({ where: { id: token.id }, data: { lastUsedAt: new Date() } })
        .catch((err: Error) =>
          this.logger.warn(`Could not update lastUsedAt: ${err.message}`),
        );
    }

    return {
      tokenId: token.id,
      userId: token.userId,
      email: token.user.email,
      scopes: toScopes(token.scopes),
    };
  }
}
