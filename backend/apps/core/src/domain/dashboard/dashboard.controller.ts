import { Controller, Get, Query } from '@nestjs/common';
import { AppException, RESPONSE_CODE } from '@app/common';
import { Ctx, type TenantCtx } from '../../tenant/tenant.decorator';
import { PrincipalService, type Principal, type PrincipalKind } from '../principal';
import { DashboardService } from './dashboard.service';
import { DashboardQuery } from './dashboard.dto';

/**
 * ── 대시보드 3종 ──────────────────────────────────────────────────────────
 * 화면 한 장이 **한 번의 호출**로 필요한 걸 다 받는다 —
 * 위젯마다 엔드포인트를 나누면 대시보드 진입에 15번의 왕복이 생긴다.
 *
 * **누가 무엇을 보는가 — 원본의 방식대로 소속으로 가른다.**
 *
 *   | 계정        | 원도급사 | 하수급사 | 기술인 | 범위                    |
 *   |-------------|---------|---------|-------|-------------------------|
 *   | 관리자      | ○       | ○       | ○     | 전 현장 (현장 선택 자유) |
 *   | 원도급사    | ○       | ○       | ○     | **자기가 수행하는 현장** |
 *   | 하수급사    | ✕       | ○       | ○     | **투입된 현장 · 자기 업체** |
 *   | 기술인      | ✕       | ✕       | ○     | **본인**                |
 *
 * 원도급사가 하수급사·기술인 대시보드를 보는 이유: 자기 현장의 협력사와 인력을
 * 관리하는 게 원도급사의 일이다(원본 GNB에도 세 대시보드가 다 있다).
 * 반대로 하수급사가 원도급사 대시보드를 보면 **다른 하수급사의 성적**이 보인다.
 *
 * ⚠️ 이 표에서 **확실한 것은 관리자 행뿐이다** — 관리자 세션으로 캡처한 화면이 근거다.
 * 나머지 세 행은 원본 HTML에 남아 있던 노출 규칙 주석
 * ("'원도급사' 메뉴는 관리자에서만 노출", "'회사정보' 메뉴는 원도급사에서만 노출")과
 * 소속 기반 분리라는 원본의 구조에서 **추론한 것**이다. 계정을 받으면 대조해야 한다.
 *
 * 게이트웨이에도 같은 제한이 있지만 여기서 한 번 더 막는다 —
 * core는 신원 헤더만 있으면 직접 닿는다.
 * ─────────────────────────────────────────────────────────────────────────
 */

/** 각 대시보드를 볼 수 있는 주체 */
const VIEWERS: Record<'above' | 'under' | 'engineer', PrincipalKind[]> = {
  above: ['admin', 'above'],
  under: ['admin', 'above', 'under'],
  engineer: ['admin', 'above', 'under', 'engineer'],
};

@Controller('dashboard')
export class DashboardController {
  constructor(
    private readonly service: DashboardService,
    private readonly principals: PrincipalService,
  ) {}

  @Get('home')
  async home(@Ctx() ctx: TenantCtx) {
    const principal = await this.principals.resolve(ctx);
    return { path: `/dashboard/${principal.kind === 'admin' ? 'above' : principal.kind}` };
  }

  @Get('above')
  async above(@Ctx() ctx: TenantCtx, @Query() q: DashboardQuery) {
    const principal = await this.allow(ctx, 'above');
    return this.service.above(ctx, q, principal);
  }

  @Get('under')
  async under(@Ctx() ctx: TenantCtx, @Query() q: DashboardQuery) {
    const principal = await this.allow(ctx, 'under');
    return this.service.under(ctx, q, principal);
  }

  @Get('engineer')
  async engineer(@Ctx() ctx: TenantCtx, @Query() q: DashboardQuery) {
    const principal = await this.allow(ctx, 'engineer');
    return this.service.engineer(ctx, q, principal);
  }

  private async allow(ctx: TenantCtx, kind: 'above' | 'under' | 'engineer'): Promise<Principal> {
    const principal = await this.principals.resolve(ctx);
    if (!VIEWERS[kind].includes(principal.kind)) {
      throw AppException.forbidden(RESPONSE_CODE.DASHBOARD_NOT_ALLOWED);
    }
    return principal;
  }
}
