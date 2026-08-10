import { ExecutionContext, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { AGENT_INTERNAL_HEADER, AGENT_INTERNAL_TOKEN_ENV } from '../constants/internal-auth';
import { ALLOW_INTERNAL_KEY } from './allow-internal.decorator';
import { IS_PUBLIC_KEY } from './public.decorator';

/** 全局 JWT 守卫；@Public() 跳过；@AllowInternal() 可用 x-internal-token */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(
    private readonly reflector: Reflector,
    private readonly configService: ConfigService,
  ) {
    super();
  }

  canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const allowInternal = this.reflector.getAllAndOverride<boolean>(ALLOW_INTERNAL_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (allowInternal) {
      const request = context.switchToHttp().getRequest<{
        headers: Record<string, string | undefined>;
        internalAuth?: boolean;
      }>();
      const headerToken = request.headers[AGENT_INTERNAL_HEADER];
      const expected = this.configService.get<string>(AGENT_INTERNAL_TOKEN_ENV, '');
      if (expected && headerToken && headerToken === expected) {
        request.internalAuth = true;
        return true;
      }
    }

    return super.canActivate(context);
  }
}
