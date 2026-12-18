import { AppRole } from './decorator/roles.decorator';

/** What the access token says about the signed-in user (req.user). */
export interface AuthUser {
  userId: number;
  role: AppRole;
}

/** The claims signed into an access token. */
export interface AccessTokenPayload {
  sub: number;
  email: string;
  role: AppRole;
}

/** Tokens issued before the role claim existed count as USER. */
export const toAppRole = (role: unknown): AppRole =>
  role === 'ADMIN' ? 'ADMIN' : 'USER';

/** Reads the admin flag from the token, with no database lookup. */
export const isAdmin = (user?: Pick<AuthUser, 'role'>): boolean =>
  user?.role === 'ADMIN';
