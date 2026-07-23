import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { CacheService } from '@app/common';

/** 대시보드 집계 캐시의 키 접두사 — 여기와 DashboardService가 같은 규칙을 쓴다. */
export const dashboardCachePrefix = (orgId: string) => `dashboard:${orgId}:`;

/**
 * ── 쓰기 후 대시보드 캐시 무효화 ──────────────────────────────────────────
 * 서비스마다 `cache.invalidate(...)`를 부르게 하지 않는 이유: **잊어버리기 때문이다.**
 * 도메인 모듈이 12개고 앞으로 더 는다. 새 모듈을 만든 사람이 이 한 줄을 빠뜨리면
 * 그 화면에서만 조용히 옛 숫자가 나온다 — 재현도 어렵고 원인도 안 보인다.
 *
 * 그래서 **전역 인터셉터 한 곳**에서 처리한다. 규칙은 단순하다:
 *   GET이 아닌 요청이 성공하면 → 그 조직의 대시보드 캐시를 통째로 버린다.
 *
 * 통째로 버리는 게 과한가? 아니다. 대시보드 캐시는 조직당 3종 × 기간/현장 조합이라
 * 많아야 수십 개이고, 무효화 비용보다 **틀린 숫자를 보여주는 비용이 훨씬 크다.**
 * (진단 한 건이 순위·위험도·월간활동에 동시에 영향을 준다 — 어느 키를 지울지
 * 정확히 계산하려면 결국 집계 로직을 두 번 쓰게 된다.)
 *
 * 실패해도 요청은 성공시킨다. 캐시는 있으면 좋은 것이고, 최악이라도 TTL이 60초다.
 * ─────────────────────────────────────────────────────────────────────────
 */
@Injectable()
export class CacheInvalidationInterceptor implements NestInterceptor {
  constructor(private readonly cache: CacheService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest();
    const method: string = req.method;
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      return next.handle();
    }

    const orgId: string | undefined = req.headers?.['x-org-id'];
    return next.handle().pipe(
      tap(() => {
        // 성공했을 때만 버린다 — 실패한 쓰기는 아무것도 안 바꿨다
        if (orgId) void this.cache.invalidate(dashboardCachePrefix(orgId));
      }),
    );
  }
}
