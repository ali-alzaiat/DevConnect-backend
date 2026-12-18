/**
 * What a personal API token may do. Each public endpoint declares the scope
 * it needs with @ApiTokenScopes(); routes without that decorator reject API
 * tokens entirely, so new endpoints stay closed to tokens by default.
 */
export const API_TOKEN_SCOPES = [
  'articles:read',
  'articles:write',
  'snippets:read',
  'snippets:write',
] as const;

export type ApiTokenScope = (typeof API_TOKEN_SCOPES)[number];

/** Every personal token starts with this, so it can be told apart from a JWT. */
export const API_TOKEN_PREFIX = 'dc_pat_';
