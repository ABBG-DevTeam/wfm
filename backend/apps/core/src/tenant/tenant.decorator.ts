import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { AppException, RESPONSE_CODE } from '@app/common';

/** 게이트웨이가 검증된 JWT에서 주입해 준 신원. 클라이언트가 직접 보낸 값이 아니다. */
export interface TenantCtx {
  /** 테넌트 = 조직 id (x-org-id) */
  orgId: string;
  /** 호출자 userId (x-user-id) */
  userId: string;
  /** 호출자 역할 (x-user-role) — owner | admin | member */
  role?: string;
}

/**
 * ── 서비스 합류 규격(docs/service-contract.md)의 단일 구현 지점 ─────────────
 * 보호 엔드포인트는 신원 헤더가 없으면 **거부(fail-closed)** 해야 한다.
 * 컨트롤러마다 @Headers + if문을 반복하는 대신 이 데코레이터 하나로 강제한다.
 *
 *   list(@Ctx() ctx: TenantCtx) { return this.svc.list(ctx); }
 *
 * → core를 직접(:8082) 찔러도 헤더가 없으면 400. 게이트웨이를 우회한 무단 접근이 막힌다.
 * ─────────────────────────────────────────────────────────────────────────
 */
export const Ctx = createParamDecorator((_data: unknown, context: ExecutionContext): TenantCtx => {
  const req = context.switchToHttp().getRequest();
  const orgId = req.headers['x-org-id'];
  const userId = req.headers['x-user-id'];
  if (!orgId || !userId) {
    throw AppException.badRequest(RESPONSE_CODE.TENANT_HEADER_REQUIRED);
  }
  return { orgId, userId, role: req.headers['x-user-role'] };
});
