import { scopeByRole } from '@app/common';
import type { TenantCtx } from '../tenant/tenant.decorator';

/**
 * ── 안전관리 도메인의 행-수준 접근 정책 ────────────────────────────────────
 *
 * **이 제품의 접근 축은 "누가 등록했나"가 아니라 "누구에 관한 기록인가"다.**
 *
 * 뼈대의 기본값(`scopeByRole`: 관리자=조직 전체 / 그 외=본인 등록분)을 그대로 쓰면
 * 이 도메인이 망가진다. 결정적인 반례가 진단이다:
 *
 *   감점은 **남이 매긴다.** 원도급사 안전관리자가 하수급사 기술인에게 감점을 준다.
 *   등록자 기준으로 막으면 **당사자가 자기 감점을 못 본다** — 이의제기도, 개선도 못 한다.
 *   감점을 당사자에게 안 보여주는 안전관리 시스템은 아무 일도 하지 않는다.
 *   (실제로 이렇게 막아 놨다가 하수급사 계정에서 진단이 0건으로 나왔다.)
 *
 * 그래서 활동 데이터는 `PrincipalScopeService`(소속 기반)로 좁힌다:
 *   관리자   → 전부
 *   원도급사 → 자기가 수행하는 현장
 *   하수급사 → 자기 업체에 관한 기록 (누가 등록했든)
 *   기술인   → 본인에 관한 기록
 *
 * 마스터 데이터(평가표·현장·업체·기술인)도 같은 축으로 좁힌다 — 하수급사가
 * 남의 업체 기술인 명단을 보면 안 된다.
 *
 * 정책을 바꿀 일이 생기면 **`principal.guard.ts` 한 곳**만 고친다.
 * ─────────────────────────────────────────────────────────────────────────
 */

/** 테넌트 격리 — 모든 조회의 최소 조건. 소속 제한은 이 위에 얹는다. */
export function masterScope(ctx: TenantCtx): { tenantId: string } {
  return { tenantId: ctx.orgId };
}

/**
 * ⚠️ **등록자 기준 스코프 — 이 도메인에서는 쓰지 않는다.**
 *
 * 뼈대에서 물려받은 함수다. 감사 로그처럼 "내가 남긴 것만 본다"가 맞는 리소스가
 * 생기면 그때 쓰라고 남겨 뒀다. 활동 데이터에 쓰면 위 반례에 걸린다.
 */
export function createdByScope(ctx: TenantCtx): Record<string, string> | null {
  return scopeByRole({ orgId: ctx.orgId, role: ctx.role, userId: ctx.userId });
}
