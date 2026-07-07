import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, Repository } from 'typeorm';
import { AppException, RESPONSE_CODE } from '@app/common';
import type { MachineType } from '@app/contracts';
import { Machine } from '../../entities/machine.entity';
import type { TenantCtx } from '../../tenant/tenant.decorator';
import { masterScope } from '../access-policy';
import { PrincipalScopeService } from '../principal.guard';
import { applySiteScope, siteScopeIds, type SiteScope } from '../dashboard/site-scope';
import { pageArgs, toPage } from '../pagination';
import { CreateMachineDto, ListMachinesQuery, UpdateMachineDto } from './machines.dto';

/**
 * 건설기계. ⚠️ 원본 등록 화면을 확보하지 못해 **추정 구현**이다(엔티티 주석 참고).
 * 대시보드 집계(종류별 레이더 · 업체별 보유)는 원본에서 확인된 것이라 그 모양은 정확하다.
 */
@Injectable()
export class MachinesService {
  constructor(
    @InjectRepository(Machine) private readonly machines: Repository<Machine>,
    private readonly scopes: PrincipalScopeService,
  ) {}

  async list(ctx: TenantCtx, q: ListMachinesQuery) {
    const filter = this.scopes.machines(await this.scopes.resolve(ctx));
    if (filter.empty) return toPage([[], 0], q);

    const base: Record<string, unknown> = { ...masterScope(ctx), ...toMacWhere(filter.where) };
    if (q.siteId) base.siteId = q.siteId;
    if (q.contractorId) base.contractorId = q.contractorId;
    if (q.type) base.type = q.type;
    if (q.status) base.status = q.status;

    const where = q.keyword
      ? [
          { ...base, plateNo: ILike(`%${q.keyword}%`) },
          { ...base, model: ILike(`%${q.keyword}%`) },
          { ...base, driver: ILike(`%${q.keyword}%`) },
        ]
      : base;

    return toPage(
      await this.machines.findAndCount({ where, order: { createdAt: 'DESC' }, ...pageArgs(q) }),
      q,
    );
  }

  /**
   * ⚠️ **상세·삭제도 목록과 같은 스코프를 쓴다.**
   * 목록은 `activityScope`로 걸러 놓고 상세만 `masterScope`로 두면,
   * 목록에서 안 보이는 기록을 `/:id`로 직접 불러 그대로 읽을 수 있다(IDOR).
   * 스코프가 하나라도 어긋나면 그 리소스의 접근 정책은 없는 것과 같다.
   */
  async get(ctx: TenantCtx, id: string) {
    const filter = this.scopes.machines(await this.scopes.resolve(ctx));
    if (filter.empty) throw AppException.notFound(RESPONSE_CODE.MACHINE_NOT_FOUND);
    const found = await this.machines.findOne({
      where: { id, ...masterScope(ctx), ...toMacWhere(filter.where) },
    });
    if (!found) throw AppException.notFound(RESPONSE_CODE.MACHINE_NOT_FOUND);
    return found;
  }

  create(ctx: TenantCtx, dto: CreateMachineDto) {
    return this.machines.save(
      this.machines.create({ ...dto, tenantId: ctx.orgId, createdBy: ctx.userId }),
    );
  }

  async update(ctx: TenantCtx, id: string, dto: UpdateMachineDto) {
    const filter = this.scopes.machines(await this.scopes.resolve(ctx));
    if (filter.empty) throw AppException.notFound(RESPONSE_CODE.MACHINE_NOT_FOUND);
    const found = await this.machines.findOne({
      where: { id, ...masterScope(ctx), ...toMacWhere(filter.where) },
    });
    if (!found) throw AppException.notFound(RESPONSE_CODE.MACHINE_NOT_FOUND);
    Object.assign(found, dto);
    return this.machines.save(found);
  }

  async remove(ctx: TenantCtx, id: string) {
    const filter = this.scopes.machines(await this.scopes.resolve(ctx));
    if (filter.empty) throw AppException.notFound(RESPONSE_CODE.MACHINE_NOT_FOUND);
    const found = await this.machines.findOne({
      where: { id, ...masterScope(ctx), ...toMacWhere(filter.where) },
    });
    if (!found) throw AppException.notFound(RESPONSE_CODE.MACHINE_NOT_FOUND);
    await this.machines.remove(found);
    return { id };
  }

  /**
   * 대시보드 집계 — 종류별(레이더) · 업체별(막대) · 총 대수.
   * `released`(반출)는 세지 않는다 — 현장에 없는 장비다.
   */
  async summary(ctx: TenantCtx, scope: SiteScope) {
    const qb = () =>
      applySiteScope(
        this.machines
          .createQueryBuilder('m')
          .where('m.tenantId = :tenantId', { tenantId: ctx.orgId })
          .andWhere(`m.status <> 'released'`),
        'm',
        scope,
      );

    const [byType, byContractor, total, contractorCount] = await Promise.all([
      qb().select('m.type', 'type').addSelect('COUNT(*)', 'count').groupBy('m.type')
        .getRawMany<{ type: MachineType; count: string }>(),
      // 막대는 상위 10개사만 그린다 — 그 이상은 읽히지 않는다
      qb().select('m.contractorId', 'contractorId').addSelect('COUNT(*)', 'count')
        .groupBy('m.contractorId').orderBy('COUNT(*)', 'DESC').limit(10)
        .getRawMany<{ contractorId: string | null; count: string }>(),
      qb().getCount(),
      /**
       * ⚠️ "N개사"는 **따로 센다.** 앞서 상위 10개만 뽑아 놓고 그 길이를 셌더니,
       * 12개사가 장비를 넣어도 화면에 늘 "10개사"로 나왔다(실제로 재현했다).
       * 막대를 자르는 것과 총계를 세는 것은 다른 질문이다.
       */
      qb()
        .select('COUNT(DISTINCT m."contractorId")', 'count')
        .andWhere('m."contractorId" IS NOT NULL')
        .getRawOne<{ count: string }>()
        .then((r) => Number(r?.count ?? 0)),
    ]);

    const top = byContractor.map((r) => ({
      contractorId: r.contractorId,
      count: Number(r.count),
    }));
    return {
      total,
      byType: byType.map((r) => ({ type: r.type, count: Number(r.count) })),
      byContractor: top,
      /** 몇 개 업체가 장비를 넣었나 — 원본의 "N개사" (막대에 안 그려진 업체도 포함) */
      contractorCount,
      /** 막대에서 잘린 업체 수 — 화면이 "외 N개사"를 붙일 수 있게 */
      truncated: Math.max(0, contractorCount - top.filter((t) => t.contractorId).length),
    };
  }
}

/** ScopeFilter → TypeORM where */
function toMacWhere(w: Record<string, unknown>): Record<string, unknown> {
  if ('siteIds' in w) return siteScopeIds({ siteIds: w.siteIds as string[] });
  return w;
}
