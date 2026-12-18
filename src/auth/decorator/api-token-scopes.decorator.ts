import { applyDecorators, SetMetadata } from '@nestjs/common';
import {
  ApiExtension,
  ApiForbiddenResponse,
  ApiSecurity,
} from '@nestjs/swagger';
import type { ApiTokenScope } from 'src/api-token/api-token.scopes';

export const API_TOKEN_SCOPES_KEY = 'apiTokenScopes';

/**
 * Opens a route to personal API tokens that hold all the given scopes.
 * Signed-in users (JWT) are not affected. With no scopes, any valid token
 * may call the route (used by the MCP endpoint, which checks per tool).
 */
export const ApiTokenScopes = (...scopes: ApiTokenScope[]) =>
  applyDecorators(
    SetMetadata(API_TOKEN_SCOPES_KEY, scopes),
    ApiSecurity('JWT-auth'),
    ApiSecurity('api-token'),
    ApiExtension('x-api-token-scopes', scopes),
    ApiForbiddenResponse({
      description: 'The API token is missing a required scope',
    }),
  );
