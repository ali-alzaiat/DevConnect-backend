import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY, AppRole } from '../decorator/roles.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    // Resolve required roles from handler + controller
    const requiredRoles = this.reflector.getAllAndOverride<
      AppRole[] | undefined
    >(ROLES_KEY, [context.getHandler(), context.getClass()]);

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<{ user?: { userId?: number; role?: AppRole } }>();
    const user = request.user;

    if (!user?.userId) {
      throw new ForbiddenException('Access denied');
    }

    // The role comes from the access token, so a role change takes effect
    // at the user's next token refresh.
    if (!user.role || !requiredRoles.includes(user.role)) {
      throw new ForbiddenException('Insufficient permissions');
    }

    return true;
  }
}
