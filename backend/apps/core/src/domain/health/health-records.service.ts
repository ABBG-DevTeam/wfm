import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AppException, RESPONSE_CODE } from '@app/common';
import { HealthRecord } from '../../entities/health-record.entity';
import type { TenantCtx } from '../../tenant/tenant.decorator';
import { masterScope } from '../access-policy';
import { siteScopeIds, type SiteScope } from '../dashboard/site-scope';
import { pageArgs, toPage } from '../pagination';
import { ListHealthQuery, SaveHealthDto } from './health-records.dto';

/** 보건(건강검진) 분기 집계 — 위원회와 같은 upsert 패턴. */
@Injectable()
export class HealthRecordsService {
  constructor(
    @InjectRepository(HealthRecord) private readonly records: Repository<HealthRecord>,
  ) {}

  async list(ctx: TenantCtx, q: ListHealthQuery) {
    const where: Record<string, unknown> = { ...masterScope(ctx) };
    if (q.siteId) where.siteId = q.siteId;
    if (q.year) where.year = q.year;
    return toPage(
      await this.records.findAndCount({
        where,
        order: { year: 'DESC', quarter: 'ASC' },
        ...pageArgs(q),
      }),
      q,
    );
  }

  async save(ctx: TenantCtx, dto: SaveHealthDto) {
    // 수검 인원이 대상 인원을 넘을 수는 없다
    if ((dto.examinedCount ?? 0) > (dto.targetCount ?? 0) && dto.targetCount !== undefined) {
      throw AppException.badRequest(RESPONSE_CODE.HEALTH_EXAMINED_EXCEEDS);
    }
    const existing = await this.records.findOne({
      where: { tenantId: ctx.orgId, siteId: dto.siteId, year: dto.year, quarter: dto.quarter },
    });
    const values = {
      focusCount: dto.focusCount ?? 0,
      cardioHighCount: dto.cardioHighCount ?? 0,
      findingCount: dto.findingCount ?? 0,
      targetCount: dto.targetCount ?? 0,
      examinedCount: dto.examinedCount ?? 0,
    };
    return this.records.save(
      existing
        ? Object.assign(existing, values)
        : this.records.create({
            tenantId: ctx.orgId,
            createdBy: ctx.userId,
            siteId: dto.siteId,
            year: dto.year,
            quarter: dto.quarter,
            ...values,
          }),
    );
  }

  async remove(ctx: TenantCtx, id: string) {
    const found = await this.records.findOne({ where: { id, ...masterScope(ctx) } });
    if (!found) throw AppException.notFound(RESPONSE_CODE.HEALTH_RECORD_NOT_FOUND);
    await this.records.remove(found);
    return { id };
  }

  /** 대시보드 3지표 — 그 해 누적 */
  async summary(ctx: TenantCtx, year: number, scope: SiteScope = {}) {
    const rows = await this.records.find({
      where: { year, ...masterScope(ctx), ...siteScopeIds(scope) },
    });
    return {
      focus: rows.reduce((a, b) => a + b.focusCount, 0),
      cardioHigh: rows.reduce((a, b) => a + b.cardioHighCount, 0),
      findings: rows.reduce((a, b) => a + b.findingCount, 0),
      target: rows.reduce((a, b) => a + b.targetCount, 0),
      examined: rows.reduce((a, b) => a + b.examinedCount, 0),
    };
  }
}
