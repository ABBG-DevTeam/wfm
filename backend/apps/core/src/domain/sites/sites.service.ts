import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, ILike, Not, Repository } from 'typeorm';
import { AppException, RESPONSE_CODE } from '@app/common';
import { Site } from '../../entities/site.entity';
import { SiteLine } from '../../entities/site-line.entity';
import { SiteRequiredDoc } from '../../entities/site-required-doc.entity';
import type { TenantCtx } from '../../tenant/tenant.decorator';
import { masterScope } from '../access-policy';
import { pageArgs, toPage } from '../pagination';
import { CreateSiteDto, ListSitesQuery, UpdateSiteDto } from './sites.dto';

/** 현장정보 검색 대상 → 실제 컬럼. 원본 `searchField` select의 값과 같다. */
const SEARCH_COLUMNS: Record<string, string[]> = {
  all: ['code', 'name', 'orderer'],
  siteCode: ['code'],
  siteName: ['name'],
  orderer: ['orderer'],
};

/**
 * ── 현장 ──────────────────────────────────────────────────────────────────
 * 마스터 CRUD처럼 보이지만 실제로는 **설정 저장소**다. 라인·직무별 필수서류·진단표 배정을
 * 한 폼에서 같이 받으므로 저장도 한 트랜잭션으로 묶는다 — 현장만 저장되고 필수서류가
 * 빠지면, 그 현장 기술인 전원이 잘못된 🟢로 보인다.
 * ─────────────────────────────────────────────────────────────────────────
 */
@Injectable()
export class SitesService {
  constructor(
    @InjectRepository(Site) private readonly sites: Repository<Site>,
    @InjectRepository(SiteLine) private readonly lines: Repository<SiteLine>,
    @InjectRepository(SiteRequiredDoc) private readonly requiredDocs: Repository<SiteRequiredDoc>,
    private readonly dataSource: DataSource,
  ) {}

  async list(ctx: TenantCtx, q: ListSitesQuery) {
    const base: Record<string, unknown> = { ...masterScope(ctx) };
    if (q.active !== undefined) base.active = q.active;
    if (q.aboveContractorId) base.aboveContractorId = q.aboveContractorId;

    // 검색어는 대상 컬럼마다 OR로 펼친다 (TypeORM에서 where 배열 = OR)
    const cols = SEARCH_COLUMNS[q.searchField ?? 'all'] ?? SEARCH_COLUMNS.all;
    const where = q.keyword
      ? cols.map((c) => ({ ...base, [c]: ILike(`%${q.keyword}%`) }))
      : base;

    return toPage(
      await this.sites.findAndCount({ where, order: { code: 'ASC' }, ...pageArgs(q) }),
      q,
    );
  }

  /** 상세 — 라인·필수서류까지 함께. 화면이 한 폼이라 따로 부르게 하지 않는다. */
  async get(ctx: TenantCtx, id: string) {
    const site = await this.sites.findOne({ where: { id, ...masterScope(ctx) } });
    if (!site) throw AppException.notFound(RESPONSE_CODE.SITE_NOT_FOUND);

    const [lines, requiredDocs] = await Promise.all([
      this.lines.find({
        where: { siteId: id, ...masterScope(ctx) },
        order: { sortOrder: 'ASC', name: 'ASC' },
      }),
      this.requiredDocs.find({
        where: { siteId: id, ...masterScope(ctx) },
        order: { duty: 'ASC', sortOrder: 'ASC' },
      }),
    ]);
    return { ...site, lines, requiredDocs };
  }

  async create(ctx: TenantCtx, dto: CreateSiteDto) {
    await this.assertCodeFree(ctx, dto.code);
    const { lines, requiredDocs, ...rest } = dto;

    return this.dataSource.transaction(async (manager) => {
      const site = await manager.getRepository(Site).save(
        manager.getRepository(Site).create({
          ...rest,
          tenantId: ctx.orgId,
          createdBy: ctx.userId,
        }),
      );
      await this.replaceChildren(manager, ctx, site.id, lines, requiredDocs);
      return site;
    });
  }

  async update(ctx: TenantCtx, id: string, dto: UpdateSiteDto) {
    const site = await this.sites.findOne({ where: { id, ...masterScope(ctx) } });
    if (!site) throw AppException.notFound(RESPONSE_CODE.SITE_NOT_FOUND);
    if (dto.code && dto.code !== site.code) await this.assertCodeFree(ctx, dto.code, id);

    const { lines, requiredDocs, ...rest } = dto;
    return this.dataSource.transaction(async (manager) => {
      Object.assign(site, rest);
      const saved = await manager.getRepository(Site).save(site);
      await this.replaceChildren(manager, ctx, id, lines, requiredDocs);
      return saved;
    });
  }

  /**
   * 라인·필수서류 교체.
   * `undefined`(키 자체가 안 옴)와 `[]`(비우겠다)를 구분한다 — 부분 수정 요청이
   * 실수로 전부 지우는 걸 막는다.
   */
  private async replaceChildren(
    manager: DataSource['manager'],
    ctx: TenantCtx,
    siteId: string,
    lines?: CreateSiteDto['lines'],
    requiredDocs?: CreateSiteDto['requiredDocs'],
  ) {
    if (lines !== undefined) {
      const repo = manager.getRepository(SiteLine);
      const existing = await repo.find({ where: { siteId, tenantId: ctx.orgId } });
      const keep = new Set(lines.map((l) => l.id).filter(Boolean) as string[]);
      const gone = existing.filter((e) => !keep.has(e.id));
      // 진단이 참조 중인 라인은 비활성화만 (지우면 과거 진단의 lineId가 고아가 된다)
      for (const g of gone) {
        const used = await manager.query(
          `SELECT 1 FROM diagnostics WHERE "tenantId" = $1 AND "lineId" = $2 LIMIT 1`,
          [ctx.orgId, g.id],
        );
        if (used.length) await repo.update({ id: g.id }, { active: false });
        else await repo.remove(g);
      }
      for (const [i, l] of lines.entries()) {
        const entity = l.id ? existing.find((e) => e.id === l.id) : undefined;
        await repo.save(
          entity
            ? Object.assign(entity, { name: l.name, sortOrder: l.sortOrder ?? i, active: true })
            : repo.create({
                tenantId: ctx.orgId,
                createdBy: ctx.userId,
                siteId,
                name: l.name,
                sortOrder: l.sortOrder ?? i,
              }),
        );
      }
    }

    if (requiredDocs !== undefined) {
      const repo = manager.getRepository(SiteRequiredDoc);
      const existing = await repo.find({ where: { siteId, tenantId: ctx.orgId } });
      const keep = new Set(requiredDocs.map((d) => d.id).filter(Boolean) as string[]);
      const gone = existing.filter((e) => !keep.has(e.id));
      if (gone.length) await repo.remove(gone);
      for (const [i, d] of requiredDocs.entries()) {
        const entity = d.id ? existing.find((e) => e.id === d.id) : undefined;
        await repo.save(
          entity
            ? Object.assign(entity, {
                duty: d.duty,
                docName: d.docName,
                validity: d.validity,
                renewalWindowDays: d.renewalWindowDays ?? 30,
                sortOrder: d.sortOrder ?? i,
              })
            : repo.create({
                tenantId: ctx.orgId,
                createdBy: ctx.userId,
                siteId,
                duty: d.duty,
                docName: d.docName,
                validity: d.validity,
                renewalWindowDays: d.renewalWindowDays ?? 30,
                sortOrder: d.sortOrder ?? i,
              }),
        );
      }
    }
  }

  private async assertCodeFree(ctx: TenantCtx, code: string, exceptId?: string) {
    const dup = await this.sites.findOne({
      where: { code, tenantId: ctx.orgId, ...(exceptId ? { id: Not(exceptId) } : {}) },
    });
    if (dup) throw AppException.conflict(RESPONSE_CODE.SITE_CODE_DUPLICATED);
  }

  async remove(ctx: TenantCtx, id: string) {
    const site = await this.sites.findOne({ where: { id, ...masterScope(ctx) } });
    if (!site) throw AppException.notFound(RESPONSE_CODE.SITE_NOT_FOUND);

    // 활동 데이터가 있으면 지우지 않고 비활성화 — 안전관리 기록은 지워지면 안 된다
    const used = await this.dataSource.query(
      `SELECT 1 FROM diagnostics WHERE "tenantId" = $1 AND "siteId" = $2 LIMIT 1`,
      [ctx.orgId, id],
    );
    if (used.length) {
      site.active = false;
      await this.sites.save(site);
      return { id, deactivated: true };
    }
    await this.sites.remove(site);
    return { id, deactivated: false };
  }

  /** 라인 목록 — 진단 등록 2단계 lookup */
  listLines(ctx: TenantCtx, siteId: string) {
    return this.lines.find({
      where: { siteId, active: true, ...masterScope(ctx) },
      order: { sortOrder: 'ASC', name: 'ASC' },
    });
  }
}
