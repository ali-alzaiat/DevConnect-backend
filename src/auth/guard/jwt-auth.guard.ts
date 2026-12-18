import {
  Injectable,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ApiTokenService } from 'src/api-token/api-token.service';
import {
  API_TOKEN_PREFIX,
  type ApiTokenScope,
} from 'src/api-token/api-token.scopes';
import { API_TOKEN_SCOPES_KEY } from '../decorator/api-token-scopes.decorator';
import type { UserEntity } from 'src/user/entities/user.entity';

/** Set on the request when it was authenticated with a personal API token. */
export interface RequestApiToken {
  tokenId: number;
  scopes: ApiTokenScope[];
}

export type AuthenticatedRequest = Request & {
  user?: UserEntity;
  apiToken?: RequestApiToken;
};

function extractApiToken(request: Request): string | undefined {
  const header = request.headers?.authorization;
  if (!header) return undefined;
  const [scheme, value] = header.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !value) return undefined;
  return value.startsWith(API_TOKEN_PREFIX) ? value : undefined;
}

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(
    private reflector: Reflector,
    private apiTokenService: ApiTokenService,
  ) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // Check if the route is marked as "Public"
    const isPublic = this.reflector.getAllAndOverride<boolean>('isPublic', [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true; // Skip authentication
    }

    if (context.getType() === 'http') {
      const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
      const rawToken = extractApiToken(request);
      if (rawToken)
        return this.authenticateApiToken(context, request, rawToken);
    }

    return super.canActivate(context) as Promise<boolean>; // Standard JWT check
  }

  /**
   * Personal API tokens only reach routes marked with @ApiTokenScopes(),
   * and only when the token holds every scope the route asks for.
   */
  private async authenticateApiToken(
    context: ExecutionContext,
    request: AuthenticatedRequest,
    rawToken: string,
  ): Promise<boolean> {
    const auth = await this.apiTokenService.authenticate(rawToken);

    const required = this.reflector.getAllAndOverride<
      ApiTokenScope[] | undefined
    >(API_TOKEN_SCOPES_KEY, [context.getHandler(), context.getClass()]);
    if (!required) {
      throw new ForbiddenException(
        'This endpoint cannot be called with an API token',
      );
    }
    const missing = required.filter((scope) => !auth.scopes.includes(scope));
    if (missing.length > 0) {
      throw new ForbiddenException(
        `API token is missing scope: ${missing.join(', ')}`,
      );
    }

    request.user = { userId: auth.userId, email: auth.email };
    request.apiToken = { tokenId: auth.tokenId, scopes: auth.scopes };
    return true;
  }
}
