import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, ILike, In, Not, Repository } from 'typeorm';
import { AppException, RESPONSE_CODE } from '@app/common';
import { Contractor } from '../../entities/contractor.entity';
import { SiteContractor } from '../../entities/site-contractor.entity';
import type { TenantCtx } from '../../tenant/tenant.decorator';
import { masterScope } from '../access-policy';
import { pageArgs, toPage } from '../pagination';
import { PrincipalScopeService } from '../principal.guard';
import {
  CreateContractorDto,
  ListContractorsQuery,
  UpdateContractorDto,
} from './contractors.dto';

/**
 * ── 업체 (원도급사 / 하수급사) ────────────────────────────────────────────
 * `type` 하나로 두 화면을 함께 처리한다. 다만 **집계에서는 반드시 type을 건다** —
 * 하수급사 순위에 원도급사가 섞이면 순위가 통째로 무의미해진다.
 *
 * 현장 투입 관계(SiteContractor)를 여기서 함께 저장한다. 업체 등록 화면이
 * 현장을 여러 개 붙이는 한 폼이기 때문이다.
 * ─────────────────────────────────────────────────────────────────────────
 */
@Injectable()
export class ContractorsService {
  constructor(
    @InjectRepository(Contractor) private readonly contractors: Repository<Contractor>,
    @InjectRepository(SiteContractor) private readonly links: Repository<SiteContractor>,
    private readonly dataSource: DataSource,
    private readonly scopes: PrincipalScopeService,
  ) {}

  /**
   * 소속 제한 — 볼 수 있는 업체 id 집합.
   * ⚠️ 이게 없으면 하수급사·기술인 계정이 `/contractors`로 **전사 업체 명단**(경쟁사
   * 사업자번호·안전점수 포함)을 보고, `/:id`로 남의 업체를 읽고 고칠 수 있다(IDOR).
   *
   * 반환: `undefined`=제한 없음(관리자) · `null`=아무것도 못 봄 · `string[]`=그 id만.
   *  - 하수급사·기술인 → 자기 업체 하나.
   *  - 원도급사 → **자기 현장에 투입된 협력사 + 자기 자신**(가드가 "서비스가 관계 테이블로
   *    푼다"고 위임한 부분). 안 걸면 원도급사가 남의 현장·타 원도급사 업체까지 본다.
   */
  private async allowedContractorIds(ctx: TenantCtx): Promise<string[] | null | undefined> {
    const p = await this.scopes.resolve(ctx);
    if (p.kind === 'admin') return undefined;
    if (p.kind === 'under' || p.kind === 'engineer') {
      return p.contractorId ? [p.contractorId] : null;
    }
    // 원도급사 — 자기 현장의 협력사 + 자기 자신
    const ids = new Set<string>();
    if (p.contractorId) ids.add(p.contractorId);
    const siteIds = p.siteIds ?? [];
    if (siteIds.length) {
      const links = await this.links.find({
        where: { siteId: In(siteIds), tenantId: ctx.orgId },
        select: ['contractorId'],
      });
      links.forEach((l) => ids.add(l.contractorId));
    }
    return ids.size ? [...ids] : null;
  }

  async list(ctx: TenantCtx, q: ListContractorsQuery) {
    const allowed = await this.allowedContractorIds(ctx);
    if (allowed === null) return toPage([[], 0], q);

    const base: Record<string, unknown> = { ...masterScope(ctx) };
    if (q.type) base.type = q.type;
    if (q.active !== undefined) base.active = q.active;

    // 현장 필터는 투입 관계를 먼저 풀어서 id 목록으로 좁힌다
    if (q.siteId) {
      const ids = await this.links.find({
        where: { siteId: q.siteId, tenantId: ctx.orgId },
        select: ['contractorId'],
      });
      if (ids.length === 0) return toPage([[], 0], q);
      base.id = In(ids.map((l) => l.contractorId));
    }

    // 소속 제한은 **맨 마지막에** 건다 — 위의 siteId 필터가 id를 덮어써서
    // 남의 업체가 새지 않게. (제한 없는 주체면 allowed=undefined라 그대로 둔다)
    if (allowed) base.id = In(allowed);

    const where = q.keyword
      ? [
          { ...base, name: ILike(`%${q.keyword}%`) },
          { ...base, businessNo: ILike(`%${q.keyword}%`) },
          { ...base, representative: ILike(`%${q.keyword}%`) },
        ]
      : base;

    return toPage(
      await this.contractors.findAndCount({ where, order: { name: 'ASC' }, ...pageArgs(q) }),
      q,
    );
  }

  async get(ctx: TenantCtx, id: string) {
    // 소속 밖 업체는 없는 것처럼 404 — 하수급사가 /:id로 남의 업체를 못 읽게
    const allowed = await this.allowedContractorIds(ctx);
    if (allowed === null || (allowed && !allowed.includes(id))) {
      throw AppException.notFound(RESPONSE_CODE.CONTRACTOR_NOT_FOUND);
    }

    const contractor = await this.contractors.findOne({ where: { id, ...masterScope(ctx) } });
    if (!contractor) throw AppException.notFound(RESPONSE_CODE.CONTRACTOR_NOT_FOUND);

    const sites = await this.links.find({
      where: { contractorId: id, ...masterScope(ctx) },
      order: { startDate: 'DESC' },
    });
    return { ...contractor, sites };
  }

  async create(ctx: TenantCtx, dto: CreateContractorDto) {
    await this.assertBusinessNoFree(ctx, dto.businessNo);
    const { sites, ...rest } = dto;

    return this.dataSource.transaction(async (manager) => {
      const contractor = await manager.getRepository(Contractor).save(
        manager
          .getRepository(Contractor)
          .create({ ...rest, tenantId: ctx.orgId, createdBy: ctx.userId }),
      );
      await this.replaceSites(manager, ctx, contractor.id, sites);
      return contractor;
    });
  }

  async update(ctx: TenantCtx, id: string, dto: UpdateContractorDto) {
    // 소속 밖 업체는 수정 불가 — 하수급사가 남의 업체를 고치는 IDOR 차단
    const allowed = await this.allowedContractorIds(ctx);
    if (allowed === null || (allowed && !allowed.includes(id))) {
      throw AppException.notFound(RESPONSE_CODE.CONTRACTOR_NOT_FOUND);
    }

    const contractor = await this.contractors.findOne({ where: { id, ...masterScope(ctx) } });
    if (!contractor) throw AppException.notFound(RESPONSE_CODE.CONTRACTOR_NOT_FOUND);
    if (dto.businessNo && dto.businessNo !== contractor.businessNo) {
      await this.assertBusinessNoFree(ctx, dto.businessNo, id);
    }

    const { sites, ...rest } = dto;
    return this.dataSource.transaction(async (manager) => {
      Object.assign(contractor, rest);
      const saved = await manager.getRepository(Contractor).save(contractor);
      await this.replaceSites(manager, ctx, id, sites);
      return saved;
    });
  }

  /**
   * 현장 투입 관계 교체.
   * 빠진 관계를 **지우지 않고 endDate를 찍는다** — 철수한 업체를 관계째 지우면
   * 그 현장에서 받았던 진단이 소속 없는 기록이 된다.
   */
  private async replaceSites(
    manager: DataSource['manager'],
    ctx: TenantCtx,
    contractorId: string,
    sites?: CreateContractorDto['sites'],
  ) {
    if (sites === undefined) return;
    const repo = manager.getRepository(SiteContractor);
    const existing = await repo.find({ where: { contractorId, tenantId: ctx.orgId } });
    const wanted = new Set(sites.map((s) => s.siteId));

    const today = new Date().toISOString().slice(0, 10);
    for (const e of existing) {
      if (!wanted.has(e.siteId) && !e.endDate) {
        await repo.update({ id: e.id }, { endDate: today });
      }
    }

    for (const s of sites) {
      const found = existing.find((e) => e.siteId === s.siteId);
      await repo.save(
        found
          ? Object.assign(found, {
              startDate: s.startDate ?? found.startDate,
              endDate: s.endDate ?? null, // 재투입이면 철수일을 지운다
              scope: s.scope ?? found.scope,
            })
          : repo.create({
              tenantId: ctx.orgId,
              createdBy: ctx.userId,
              contractorId,
              siteId: s.siteId,
              startDate: s.startDate ?? null,
              endDate: s.endDate ?? null,
              scope: s.scope ?? null,
            }),
      );
    }
  }

  private async assertBusinessNoFree(ctx: TenantCtx, businessNo: string, exceptId?: string) {
    const dup = await this.contractors.findOne({
      where: { businessNo, tenantId: ctx.orgId, ...(exceptId ? { id: Not(exceptId) } : {}) },
    });
    if (dup) throw AppException.conflict(RESPONSE_CODE.CONTRACTOR_BUSINESS_NO_DUPLICATED);
  }

  async remove(ctx: TenantCtx, id: string) {
    // 소속 밖 업체는 삭제 불가 — 하수급사가 남의 업체를 지우는 IDOR 차단
    const allowed = await this.allowedContractorIds(ctx);
    if (allowed === null || (allowed && !allowed.includes(id))) {
      throw AppException.notFound(RESPONSE_CODE.CONTRACTOR_NOT_FOUND);
    }

    const contractor = await this.contractors.findOne({ where: { id, ...masterScope(ctx) } });
    if (!contractor) throw AppException.notFound(RESPONSE_CODE.CONTRACTOR_NOT_FOUND);

    // 진단 이력이 있으면 비활성화만. 안전관리 기록을 끊지 않는다.
    const used = await this.dataSource.query(
      `SELECT 1 FROM diagnostics WHERE "tenantId" = $1 AND "contractorId" = $2 LIMIT 1`,
      [ctx.orgId, id],
    );
    if (used.length) {
      contractor.active = false;
      await this.contractors.save(contractor);
      return { id, deactivated: true };
    }
    await this.contractors.remove(contractor);
    return { id, deactivated: false };
  }
}
