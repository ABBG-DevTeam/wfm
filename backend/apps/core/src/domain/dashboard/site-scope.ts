import { In, type SelectQueryBuilder } from 'typeorm';
import { resolveSiteScope, type Principal } from '../principal';

/**
 * ── 집계의 현장 범위 ──────────────────────────────────────────────────────
 * 대시보드의 모든 집계가 이 한 가지를 공유한다: **어느 현장을 세는가.**
 *
 * 세 가지 경우뿐이다:
 *   `{}`                  전 현장 (관리자가 현장을 안 골랐을 때)
 *   `{ siteId }`          한 현장
 *   `{ siteIds: [...] }`  주체가 볼 수 있는 현장들 (원도급사·하수급사)
 *
 * 조각마다 `siteId ? 'x.siteId = :siteId' : '1=1'`을 반복하면, 새 위젯을 만들 때
 * 그 한 줄을 빠뜨리는 순간 **그 위젯만 전사 데이터를 보여준다.** 한 곳에 모은다.
 * ─────────────────────────────────────────────────────────────────────────
 */
export interface SiteScope {
  siteId?: string;
  siteIds?: string[];
}

/** 쿼리빌더에 현장 조건을 건다. 조건이 없으면 아무것도 안 붙인다. */
export function applySiteScope<T extends object>(
  qb: SelectQueryBuilder<T>,
  alias: string,
  scope: SiteScope,
  column = 'siteId',
): SelectQueryBuilder<T> {
  if (scope.siteId) {
    return qb.andWhere(`${alias}."${column}" = :scopeSiteId`, { scopeSiteId: scope.siteId });
  }
  if (scope.siteIds) {
    // 빈 배열이면 IN ()이 되어 SQL이 깨진다 — 아무것도 안 나오는 조건으로 바꾼다
    if (scope.siteIds.length === 0) return qb.andWhere('1 = 0');
    return qb.andWhere(`${alias}."${column}" IN (:...scopeSiteIds)`, {
      scopeSiteIds: scope.siteIds,
    });
  }
  return qb;
}

/**
 * TypeORM `find({ where })`용 조각.
 * 빈 배열이면 `In([])`가 되어 SQL이 깨지므로, 아무것도 안 맞는 값을 넣는다.
 */
export function siteScopeIds(scope: SiteScope, column = 'siteId'): Record<string, unknown> {
  if (scope.siteId) return { [column]: scope.siteId };
  if (scope.siteIds) {
    return { [column]: In(scope.siteIds.length ? scope.siteIds : [NO_MATCH]) };
  }
  return {};
}

/** 존재할 수 없는 uuid — "아무것도 안 맞음"을 표현한다. */
const NO_MATCH = '00000000-0000-0000-0000-000000000000';

/**
 * 주체 + 요청 현장 → 집계 범위.
 * `null`이면 볼 수 있는 현장이 없다는 뜻이다(빈 대시보드를 줘야 한다).
 */
export function scopeFor(principal: Principal, requestedSiteId?: string): SiteScope | null {
  return resolveSiteScope(principal, requestedSiteId);
}

/**
 * 캐시 키에 들어갈 주체 식별자.
 * **주체를 키에 안 넣으면 하수급사가 관리자의 캐시를 받는다.** 같은 조직·같은 기간이면
 * 키가 같아지기 때문이다 — 범위를 아무리 잘 걸어도 캐시 한 줄로 전부 새어 나간다.
 */
export function principalCacheKey(principal: Principal): string {
  return `${principal.kind}:${principal.contractorId ?? principal.engineerId ?? 'all'}`;
}
