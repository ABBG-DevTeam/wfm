import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AppException, RESPONSE_CODE } from '@app/common';
import { CommitteeMeeting } from '../../entities/committee-meeting.entity';
import type { TenantCtx } from '../../tenant/tenant.decorator';
import { masterScope } from '../access-policy';
import { siteScopeIds, type SiteScope } from '../dashboard/site-scope';
import { pageArgs, toPage } from '../pagination';
import { ListCommitteesQuery, SaveCommitteeDto } from './committees.dto';

/**
 * 산업안전보건위원회 — 현장 × 연도 × 분기로 1행.
 * 저장이 upsert인 이유는 출역과 같다: 같은 분기를 다시 입력하는 건 정정이지 추가가 아니다.
 */
@Injectable()
export class CommitteesService {
  constructor(
    @InjectRepository(CommitteeMeeting) private readonly meetings: Repository<CommitteeMeeting>,
  ) {}

  async list(ctx: TenantCtx, q: ListCommitteesQuery) {
    const where: Record<string, unknown> = { ...masterScope(ctx) };
    if (q.siteId) where.siteId = q.siteId;
    if (q.year) where.year = q.year;

    return toPage(
      await this.meetings.findAndCount({
        where,
        order: { year: 'DESC', quarter: 'ASC' },
        ...pageArgs(q),
      }),
      q,
    );
  }

  async save(ctx: TenantCtx, dto: SaveCommitteeDto) {
    // 처리 > 의결이면 입력 실수다. 통과시키면 처리율이 100%를 넘는다.
    const resolutions = dto.resolutions ?? 0;
    const processed = dto.processed ?? 0;
    if (processed > resolutions) {
      throw AppException.badRequest(RESPONSE_CODE.COMMITTEE_PROCESSED_EXCEEDS);
    }

    const existing = await this.meetings.findOne({
      where: {
        tenantId: ctx.orgId,
        siteId: dto.siteId,
        year: dto.year,
        quarter: dto.quarter,
      },
    });
    const values = {
      heldAt: dto.heldAt ?? null,
      attendanceRate: dto.attendanceRate ?? 0,
      resolutions,
      processed,
      note: dto.note ?? null,
    };
    return this.meetings.save(
      existing
        ? Object.assign(existing, values)
        : this.meetings.create({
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
    const found = await this.meetings.findOne({ where: { id, ...masterScope(ctx) } });
    if (!found) throw AppException.notFound(RESPONSE_CODE.COMMITTEE_NOT_FOUND);
    await this.meetings.remove(found);
    return { id };
  }

  /** 대시보드 — 그 해 4개 분기를 항상 4행으로. 없는 분기는 0으로 채운다. */
  async yearSummary(ctx: TenantCtx, year: number, scope: SiteScope = {}) {
    const rows = await this.meetings.find({
      where: { year, ...masterScope(ctx), ...siteScopeIds(scope) },
      order: { quarter: 'ASC' },
    });
    // 빈 분기를 생략하면 그래프의 x축이 들쭉날쭉해진다 — 4칸을 고정한다
    return [1, 2, 3, 4].map((quarter) => {
      const hit = rows.filter((r) => r.quarter === quarter);
      return {
        quarter,
        attendanceRate: hit.length
          ? Number((hit.reduce((a, b) => a + b.attendanceRate, 0) / hit.length).toFixed(2))
          : 0,
        resolutions: hit.reduce((a, b) => a + b.resolutions, 0),
        processed: hit.reduce((a, b) => a + b.processed, 0),
      };
    });
  }
}
