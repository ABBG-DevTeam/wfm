import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

import { AppException, RESPONSE_CODE, type Role } from '@app/common';

export interface AuthUser {
  userId: string;
  orgId: string;
  email: string;
  role: Role;
}

/**
 * 게이트웨이의 인증 관문.
 * Authorization: Bearer <JWT> 를 검증하고, 토큰 payload에서 신원을 꺼내 req.user에 싣는다.
 * → 다운스트림 서비스는 "클라이언트가 주장한 헤더"가 아니라 "검증된 토큰의 신원"을 받게 된다.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const header: string | undefined = req.headers['authorization'];
    if (!header?.startsWith('Bearer ')) {
      throw AppException.unauthorized(RESPONSE_CODE.AUTH_TOKEN_REQUIRED);
    }
    const token = header.slice('Bearer '.length);
    try {
      const payload = this.jwt.verify(token);
      // 리프레시 토큰을 Bearer로 들고 오는 걸 막는다 — 같은 비밀키로 서명돼 있어
      // 이 검사가 없으면 14일짜리 토큰이 모든 API를 여는 열쇠가 된다(orgId·role이 없어
      // 뒤에서 터지긴 하지만, 인증을 통과시키는 것 자체가 사고다).
      if (payload?.typ === 'refresh') {
        throw AppException.unauthorized(RESPONSE_CODE.AUTH_TOKEN_INVALID);
      }
      const user: AuthUser = {
        userId: payload.sub,
        orgId: payload.orgId,
        email: payload.email,
        role: payload.role,
      };
      req.user = user;
      return true;
    } catch {
      throw AppException.unauthorized(RESPONSE_CODE.AUTH_TOKEN_INVALID);
    }
  }
}
