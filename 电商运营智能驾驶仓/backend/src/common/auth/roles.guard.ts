import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY, RoleCode } from './roles.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<RoleCode[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) {
      return true;
    }
    const request = context.switchToHttp().getRequest<{
      user?: { roleCodes?: string[] };
      internalAuth?: boolean;
    }>();
    if (request.internalAuth) {
      return true;
    }
    const roleCodes = request.user?.roleCodes ?? [];
    // 多角色取并集：具备任一所需角色即通过
    const allowed = required.some((role) => roleCodes.includes(role));
    if (!allowed) {
      throw new ForbiddenException('权限不足');
    }
    return true;
  }
}
