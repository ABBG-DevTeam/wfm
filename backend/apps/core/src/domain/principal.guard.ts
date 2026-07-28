import { Injectable } from '@nestjs/common';
import { AppException, RESPONSE_CODE } from '@app/common';
import type { TenantCtx } from '../tenant/tenant.decorator';
import { PrincipalService, type Principal } from './principal';

/**
 * ── 목록·상세의 소속 제한 ─────────────────────────────────────────────────
 * 대시보드만 막아서는 소용이 없다. 하수급사 계정이 `/engineers`를 부르면
 * **다른 업체 기술인이 그대로 나온다** — 집계로 못 본 걸 목록으로 보는 셈이다.
 *
 * 그래서 목록 질의에도 같은 제한을 건다. 리소스마다 "무엇으로 좁히는가"가 달라서
 * 여기서 한 번에 계산해 주고, 각 서비스는 받은 조각을 where에 합치기만 한다:
 *
 *   기술인   → 하수급사면 자기 소속, 기술인이면 본인
 *   진단     → 하수급사면 자기 업체 대상 건, 기술인이면 본인 대상 건
 *   업체     → 하수급사면 자기 회사만, 원도급사면 자기 현장의 협력사
 *   현장     → 주체가 볼 수 있는 현장
 *
 * ⚠️ 관리자(admin)는 제한이 없다. 그건 의도다 — 안전관리자는 전 현장을 봐야 한다.
 * ─────────────────────────────────────────────────────────────────────────
 */
export interface ScopeFilter {
  /** where에 그대로 합칠 조각 (빈 객체면 제한 없음) */
  where: Record<string, unknown>;
  /** 볼 수 있는 게 없다 — 호출부는 빈 결과를 줘야 한다 */
  empty: boolean;
}

const NONE: ScopeFilter = { where: {}, empty: true };
const ALL: ScopeFilter = { where: {}, empty: false };

@Injectable()
export class PrincipalScopeService {
  constructor(private readonly principals: PrincipalService) {}

  resolve(ctx: TenantCtx): Promise<Principal> {
    return this.principals.resolve(ctx);
  }

  /** 기술인 목록에 걸 제한 */
  engineers(p: Principal): ScopeFilter {
    if (p.kind === 'admin') return ALL;
    if (p.kind === 'engineer') return { where: { id: p.engineerId }, empty: false };
    if (p.kind === 'under') return { where: { contractorId: p.contractorId }, empty: false };
    // 원도급사 — 자기 현장에 있는 사람 전부
    return this.bySites(p);
  }

  /** 진단 목록에 걸 제한 */
  diagnostics(p: Principal): ScopeFilter {
    if (p.kind === 'admin') return ALL;
    if (p.kind === 'engineer') return { where: { engineerId: p.engineerId }, empty: false };
    if (p.kind === 'under') return { where: { contractorId: p.contractorId }, empty: false };
    return this.bySites(p);
  }

  /** 업체 목록에 걸 제한 */
  contractors(p: Principal): ScopeFilter {
    if (p.kind === 'admin') return ALL;
    // 하수급사·기술인은 자기 회사 정보만
    if (p.kind === 'under' || p.kind === 'engineer') {
      return p.contractorId ? { where: { id: p.contractorId }, empty: false } : NONE;
    }
    // 원도급사는 자기 현장의 협력사 — siteId 기반이라 서비스가 관계 테이블로 푼다
    return ALL;
  }

  /**
   * 건설기계 — 하수급사는 **자기 장비만**, 원도급사는 자기 현장의 장비 전부.
   * 같은 현장에 여러 업체가 장비를 넣으므로 현장만으로는 안 갈린다.
   */
  machines(p: Principal): ScopeFilter {
    if (p.kind === 'admin') return ALL;
    if (p.kind === 'under') return { where: { contractorId: p.contractorId }, empty: false };
    return this.bySites(p);
  }

  /**
   * 출역 — **현장 단위 집계**라 업체로 갈리지 않는다.
   * 그 현장에 들어가 있으면 그 현장의 출역 집계를 본다(자기 인원이 그 안에 있다).
   */
  attendances(p: Principal): ScopeFilter {
    return this.bySites(p);
  }

  /** 현장처럼 `siteId`로 좁히는 리소스 */
  bySites(p: Principal): ScopeFilter {
    if (p.siteIds === undefined) return ALL;
    if (p.siteIds.length === 0) return NONE;
    return { where: { siteIds: p.siteIds }, empty: false };
  }

  /**
   * 상세 조회에서 "이건 내 것인가"를 확인한다.
   * **없다고 답한다(404)**, 권한 없다(403)가 아니라 —
   * 403은 "그 id는 존재한다"를 알려 주는 셈이라 열거 공격의 단서가 된다.
   */
  assertVisible(condition: boolean, code: Parameters<typeof AppException.notFound>[0]) {
    if (!condition) throw AppException.notFound(code);
  }

  /** 소속 계정이 손대면 안 되는 마스터 쓰기 — 관리자만 */
  assertAdmin(p: Principal) {
    if (p.kind !== 'admin') throw AppException.forbidden(RESPONSE_CODE.FORBIDDEN);
  }
}
