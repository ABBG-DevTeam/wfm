import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AppException, RESPONSE_CODE } from '@app/common';
import { Contractor } from '../entities/contractor.entity';
import { Engineer } from '../entities/engineer.entity';
import { Site } from '../entities/site.entity';
import type { TenantCtx } from '../tenant/tenant.decorator';

/**
 * ── 주체(principal) — "이 계정은 누구인가" ────────────────────────────────
 * 가디언은 권한을 **역할이 아니라 소속으로** 가른다. 관리자 계정이 있고,
 * 원도급사 계정이 있고, 하수급사 계정이 있고, 기술인 계정이 있다.
 * 하수급사로 로그인하면 **자기 업체 것만** 보인다 — 남의 회사 감점은 안 보인다.
 *
 * 뼈대의 RBAC(owner/admin/member)는 "무엇을 할 수 있나"를 정하고,
 * 여기 주체는 "무엇을 볼 수 있나"를 정한다. 둘은 다른 축이다:
 *   하수급사 계정도 자기 현장에 진단을 등록할 수 있어야 하고(권한),
 *   그래도 남의 업체 진단은 보면 안 된다(범위).
 *
 * 연결 고리는 이미 있었다 — `contractor.userId` / `engineer.userId`.
 * 계정을 발급할 때 그 사람이 어느 업체·기술인인지 적어 두는 컬럼이다.
 * ─────────────────────────────────────────────────────────────────────────
 */
export type PrincipalKind = 'admin' | 'above' | 'under' | 'engineer';

export interface Principal {
  kind: PrincipalKind;
  /** 원도급사·하수급사 계정이면 그 업체 id */
  contractorId?: string;
  /** 기술인 계정이면 본인 id */
  engineerId?: string;
  /**
   * 이 주체가 볼 수 있는 현장.
   * `undefined`면 제한 없음(관리자). 빈 배열이면 볼 수 있는 현장이 없다는 뜻이다.
   */
  siteIds?: string[];
}

@Injectable()
export class PrincipalService {
  constructor(
    @InjectRepository(Contractor) private readonly contractors: Repository<Contractor>,
    @InjectRepository(Engineer) private readonly engineers: Repository<Engineer>,
    @InjectRepository(Site) private readonly sites: Repository<Site>,
  ) {}

  /**
   * 계정 → 주체.
   *
   * 순서가 곧 우선순위다: **업체 연결이 관리자 역할보다 앞선다.**
   * 원도급사 담당자에게 편의상 admin 역할을 줬더라도, 업체에 묶여 있으면
   * 그 업체의 눈으로 본다. 안 그러면 역할 하나 잘못 준 것이 전사 열람 권한이 된다.
   */
  async resolve(ctx: TenantCtx): Promise<Principal> {
    const contractor = await this.contractors.findOne({
      where: { userId: ctx.userId, tenantId: ctx.orgId },
      select: ['id', 'type'],
    });
    if (contractor) {
      return contractor.type === 'above'
        ? {
            kind: 'above',
            contractorId: contractor.id,
            // 원도급사는 **자기가 수행하는 현장 전체**를 본다
            siteIds: await this.siteIdsOfAbove(ctx, contractor.id),
          }
        : {
            kind: 'under',
            contractorId: contractor.id,
            // 하수급사는 **투입된 현장**만 본다
            siteIds: await this.siteIdsOfUnder(ctx, contractor.id),
          };
    }

    const engineer = await this.engineers.findOne({
      where: { userId: ctx.userId, tenantId: ctx.orgId },
      select: ['id', 'siteId', 'contractorId'],
    });
    if (engineer) {
      return {
        kind: 'engineer',
        engineerId: engineer.id,
        contractorId: engineer.contractorId ?? undefined,
        siteIds: engineer.siteId ? [engineer.siteId] : [],
      };
    }

    // 업체·기술인 어디에도 안 묶인 계정은 운영자다. 단, 역할이 관리자여야 한다.
    if (ctx.role === 'owner' || ctx.role === 'admin') return { kind: 'admin' };

    // member인데 소속도 없다 = 아직 계정 설정이 끝나지 않았다.
    // 통과시키면 소속 없는 계정이 전사를 보게 된다 → fail-closed.
    throw AppException.forbidden(RESPONSE_CODE.PRINCIPAL_NOT_LINKED);
  }

  /** 원도급사가 수행하는 현장 */
  private async siteIdsOfAbove(ctx: TenantCtx, contractorId: string): Promise<string[]> {
    const rows = await this.sites.find({
      where: { aboveContractorId: contractorId, tenantId: ctx.orgId },
      select: ['id'],
    });
    return rows.map((r) => r.id);
  }

  /** 하수급사가 투입된 현장 (site_contractors 관계) */
  private async siteIdsOfUnder(ctx: TenantCtx, contractorId: string): Promise<string[]> {
    const rows: { siteId: string }[] = await this.sites.query(
      `SELECT DISTINCT "siteId" FROM site_contractors
        WHERE "tenantId" = $1 AND "contractorId" = $2`,
      [ctx.orgId, contractorId],
    );
    return rows.map((r) => r.siteId);
  }
}

/**
 * 주체의 현장 제한을 요청의 siteId와 합친다.
 *
 * 반환이 `null`이면 **볼 수 있는 게 없다**(빈 결과를 줘야 한다).
 * 요청한 현장이 허용 목록 밖이면 조용히 전체를 보여주는 대신 빈 결과를 준다 —
 * "권한이 없다"가 아니라 "그 현장은 당신 것이 아니다"가 맞는 답이고,
 * 403으로 알려 주면 남의 현장 id의 존재 여부를 알려 주는 셈이 된다.
 */
export function resolveSiteScope(
  principal: Principal,
  requestedSiteId?: string,
): { siteIds?: string[]; siteId?: string } | null {
  // 관리자 — 제한 없음
  if (principal.siteIds === undefined) {
    return requestedSiteId ? { siteId: requestedSiteId } : {};
  }
  if (principal.siteIds.length === 0) return null;

  if (requestedSiteId) {
    return principal.siteIds.includes(requestedSiteId) ? { siteId: requestedSiteId } : null;
  }
  return { siteIds: principal.siteIds };
}
