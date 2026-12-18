import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard';
import { AppRole } from '../decorator/roles.decorator';

const contextFor = (user?: { userId?: number; role?: AppRole }) =>
  ({
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  }) as unknown as ExecutionContext;

describe('RolesGuard', () => {
  const reflector = { getAllAndOverride: jest.fn() };
  const guard = new RolesGuard(reflector as unknown as Reflector);

  afterEach(() => jest.clearAllMocks());

  it('allows routes without @Roles', () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);
    expect(guard.canActivate(contextFor())).toBe(true);
  });

  it('allows a user whose token carries a required role', () => {
    reflector.getAllAndOverride.mockReturnValue(['ADMIN']);
    expect(guard.canActivate(contextFor({ userId: 1, role: 'ADMIN' }))).toBe(
      true,
    );
  });

  it('rejects a user whose token carries another role', () => {
    reflector.getAllAndOverride.mockReturnValue(['ADMIN']);
    expect(() =>
      guard.canActivate(contextFor({ userId: 1, role: 'USER' })),
    ).toThrow(ForbiddenException);
  });

  it('rejects a request with no signed-in user', () => {
    reflector.getAllAndOverride.mockReturnValue(['ADMIN']);
    expect(() => guard.canActivate(contextFor())).toThrow(ForbiddenException);
  });
});
