import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppException, RESPONSE_CODE, type Role } from '@app/common';
import { ROLES_KEY } from './roles.decorator';

/**
 * @Roles로 지정된 역할을 req.user.role과 대조해 인가한다.
 * (JwtAuthGuard가 먼저 토큰을 검증해 req.user를 채운 뒤 동작)
 * @Roles가 없는 라우트는 통과.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;

    const req = context.switchToHttp().getRequest();
    if (!req.user || !required.includes(req.user.role)) {
      throw AppException.forbidden(RESPONSE_CODE.AUTH_ROLE_REQUIRED, {
        roles: required.join('/'),
      });
    }
    return true;
  }
}
