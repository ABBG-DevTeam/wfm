import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, ILike, In, Repository } from 'typeorm';
import { AppException, RESPONSE_CODE } from '@app/common';
import type { DocStatus } from '@app/contracts';
import { Engineer } from '../../entities/engineer.entity';
import { EngineerDocument } from '../../entities/engineer-document.entity';
import { SiteRequiredDoc } from '../../entities/site-required-doc.entity';
import type { TenantCtx } from '../../tenant/tenant.decorator';
import { masterScope } from '../access-policy';
import { applySiteScope, siteScopeIds, type SiteScope } from '../dashboard/site-scope';
import { PrincipalScopeService } from '../principal.guard';
import { pageArgs, toPage } from '../pagination';
import { calcExpiresAt, evaluateDocStatus, type RequiredDoc } from './doc-status';
import {
  CreateEngineerDto,
  EngineerDocumentDto,
  ListEngineersQuery,
  UpdateEngineerDto,
} from './engineers.dto';

/** 기술인 검색 대상 → 실제 컬럼. 원본 `searchField` select 값과 같다. */
const SEARCH_COLUMNS: Record<string, string[]> = {
  all: ['name', 'nameEn', 'phone'],
  nameKo: ['name'],
  nameEn: ['nameEn'],
  phone: ['phone'],
  birthDate: ['birthDate'],
  visa: ['visa'],
};

/**
 * ── 기술인 ────────────────────────────────────────────────────────────────
 * CRUD 자체는 평범하지만 **서류상태 재계산**이 이 서비스의 핵심 책임이다.
 *
 * `docStatus`는 파생 캐시라 진실과 어긋날 수 있는 값이다. 어긋나는 순간이
 * 정확히 세 군데뿐이도록 좁혀 뒀다:
 *   1) 기술인의 **직무·현장이 바뀔 때** — 요구 서류 목록 자체가 달라진다
 *   2) **제출서류가 바뀔 때**
 *   3) 시간이 흘러 **만료일이 지날 때** — 이건 이벤트가 없어서 조회 시점에 다시 본다
 *
 * 3번 때문에 목록 조회에서 `docStatus`를 그냥 믿지 않고, 만료가 지난 건이 있으면
 * 그 자리에서 다시 계산해 고친다(refreshStale).
 * ─────────────────────────────────────────────────────────────────────────
 */
@Injectable()
export class EngineersService {
  constructor(
    @InjectRepository(Engineer) private readonly engineers: Repository<Engineer>,
    @InjectRepository(EngineerDocument) private readonly documents: Repository<EngineerDocument>,
    @InjectRepository(SiteRequiredDoc) private readonly requiredDocs: Repository<SiteRequiredDoc>,
    private readonly dataSource: DataSource,
    private readonly scopes: PrincipalScopeService,
  ) {}

  async list(ctx: TenantCtx, q: ListEngineersQuery) {
    // **소속 제한이 먼저다.** 하수급사 계정이 이 목록을 부르면 자기 소속만 나와야 한다.
    const filter = this.scopes.engineers(await this.scopes.resolve(ctx));
    if (filter.empty) return toPage([[], 0], q);

    const base: Record<string, unknown> = { ...masterScope(ctx), ...toWhere(filter.where) };
    if (q.siteId) base.siteId = q.siteId;
    if (q.contractorId) base.contractorId = q.contractorId;
    if (q.nationality) base.nationality = q.nationality;
    if (q.position) base.position = q.position;
    if (q.duty) base.duty = q.duty;
    if (q.workStatus) base.workStatus = q.workStatus;

    // 서류상태로 거르기 전에 **만료로 상해 버린 캐시를 먼저 고친다**.
    // 안 고치면 어제까지 🟢였다가 오늘 만료된 사람이 🔴 필터에 안 잡힌다.
    if (q.docStatus) {
      await this.refreshStale(ctx, q.siteId ? { siteId: q.siteId } : {});
      base.docStatus = q.docStatus;
    }

    const cols = SEARCH_COLUMNS[q.searchField ?? 'all'] ?? SEARCH_COLUMNS.all;
    const where = q.keyword
      ? cols.map((c) => ({ ...base, [c]: ILike(`%${q.keyword}%`) }))
      : base;

    return toPage(
      await this.engineers.findAndCount({ where, order: { name: 'ASC' }, ...pageArgs(q) }),
      q,
    );
  }

  async get(ctx: TenantCtx, id: string) {
    // 목록과 같은 제한 — 목록에서 숨긴 사람을 /:id로 읽을 수 없어야 한다
    const filter = this.scopes.engineers(await this.scopes.resolve(ctx));
    if (filter.empty) throw AppException.notFound(RESPONSE_CODE.ENGINEER_NOT_FOUND);
    const engineer = await this.engineers.findOne({
      where: { id, ...masterScope(ctx), ...toWhere(filter.where) },
    });
    if (!engineer) throw AppException.notFound(RESPONSE_CODE.ENGINEER_NOT_FOUND);

    const documents = await this.documents.find({
      where: { engineerId: id, ...masterScope(ctx) },
      order: { docName: 'ASC' },
    });
    // 상세에서는 "무엇이 부족한가"까지 보여준다 — 상태 글자만으로는 조치할 수 없다
    const evaluation = await this.evaluate(ctx, engineer, documents);
    return { ...engineer, documents, docEvaluation: evaluation };
  }

  async create(ctx: TenantCtx, dto: CreateEngineerDto) {
    const { documents, ...rest } = dto;
    return this.dataSource.transaction(async (manager) => {
      const engineer = await manager.getRepository(Engineer).save(
        manager
          .getRepository(Engineer)
          .create({ ...rest, tenantId: ctx.orgId, createdBy: ctx.userId }),
      );
      await this.replaceDocuments(manager, ctx, engineer, documents);
      await this.recalc(manager, ctx, engineer.id);
      return manager.getRepository(Engineer).findOne({ where: { id: engineer.id } });
    });
  }

  async update(ctx: TenantCtx, id: string, dto: UpdateEngineerDto) {
    const engineer = await this.engineers.findOne({ where: { id, ...masterScope(ctx) } });
    if (!engineer) throw AppException.notFound(RESPONSE_CODE.ENGINEER_NOT_FOUND);

    const { documents, ...rest } = dto;
    return this.dataSource.transaction(async (manager) => {
      Object.assign(engineer, rest);
      // 내국인으로 바꾸면 체류자격은 의미가 없다 — 남겨 두면 목록에 유령 비자가 뜬다
      if (engineer.nationality === 'domestic') engineer.visa = null;
      await manager.getRepository(Engineer).save(engineer);
      await this.replaceDocuments(manager, ctx, engineer, documents);
      // 직무·현장이 바뀌면 요구 서류 목록 자체가 달라진다 → 항상 다시 계산
      await this.recalc(manager, ctx, id);
      return manager.getRepository(Engineer).findOne({ where: { id } });
    });
  }

  async remove(ctx: TenantCtx, id: string) {
    const engineer = await this.engineers.findOne({ where: { id, ...masterScope(ctx) } });
    if (!engineer) throw AppException.notFound(RESPONSE_CODE.ENGINEER_NOT_FOUND);

    const used = await this.dataSource.query(
      `SELECT 1 FROM diagnostics WHERE "tenantId" = $1 AND "engineerId" = $2 LIMIT 1`,
      [ctx.orgId, id],
    );
    if (used.length) {
      // 진단 이력이 있으면 퇴직 처리만 — 개인 진단 기록이 대상 없는 점수가 되면 안 된다
      engineer.workStatus = 'retired';
      await this.engineers.save(engineer);
      return { id, retired: true };
    }
    await this.engineers.remove(engineer);
    return { id, retired: false };
  }

  // ── 제출서류 ────────────────────────────────────────────────────────────

  private async replaceDocuments(
    manager: DataSource['manager'],
    ctx: TenantCtx,
    engineer: Engineer,
    documents?: EngineerDocumentDto[],
  ) {
    if (documents === undefined) return;
    const repo = manager.getRepository(EngineerDocument);
    const existing = await repo.find({
      where: { engineerId: engineer.id, tenantId: ctx.orgId },
    });
    const required = await this.requiredFor(ctx, engineer, manager);

    const keep = new Set(documents.map((d) => d.id).filter(Boolean) as string[]);
    const gone = existing.filter((e) => !keep.has(e.id));
    if (gone.length) await repo.remove(gone);

    for (const d of documents) {
      // 만료일은 서버가 계산한다 — 클라이언트가 보낸 값은 참고만 한다.
      // 만료일이 곧 현장 출입 자격이라 클라이언트를 믿을 수 없다.
      const req = required.find((r) => r.id === d.requiredDocId);
      const expiresAt = req
        ? calcExpiresAt(d.issuedAt ?? null, req.validity)
        : (d.expiresAt ?? null);

      const entity = d.id ? existing.find((e) => e.id === d.id) : undefined;
      await repo.save(
        entity
          ? Object.assign(entity, {
              requiredDocId: d.requiredDocId ?? null,
              docName: d.docName,
              issuedAt: d.issuedAt ?? null,
              expiresAt,
              objectKey: d.objectKey ?? entity.objectKey,
              fileName: d.fileName ?? entity.fileName,
              note: d.note ?? null,
            })
          : repo.create({
              tenantId: ctx.orgId,
              createdBy: ctx.userId,
              engineerId: engineer.id,
              requiredDocId: d.requiredDocId ?? null,
              docName: d.docName,
              issuedAt: d.issuedAt ?? null,
              expiresAt,
              objectKey: d.objectKey ?? null,
              fileName: d.fileName ?? null,
              note: d.note ?? null,
            }),
      );
    }
  }

  /** 이 기술인에게 요구되는 서류 목록 = 배치 현장 × 그 직무 */
  private async requiredFor(
    ctx: TenantCtx,
    engineer: Engineer,
    manager?: DataSource['manager'],
  ): Promise<RequiredDoc[]> {
    if (!engineer.siteId) return [];
    const repo = manager ? manager.getRepository(SiteRequiredDoc) : this.requiredDocs;
    const rows = await repo.find({
      where: { siteId: engineer.siteId, duty: engineer.duty, tenantId: ctx.orgId },
    });
    return rows.map((r) => ({
      id: r.id,
      docName: r.docName,
      validity: r.validity,
      renewalWindowDays: r.renewalWindowDays,
    }));
  }

  private async evaluate(ctx: TenantCtx, engineer: Engineer, documents: EngineerDocument[]) {
    const required = await this.requiredFor(ctx, engineer);
    return evaluateDocStatus(
      required,
      documents.map((d) => ({
        requiredDocId: d.requiredDocId,
        docName: d.docName,
        expiresAt: d.expiresAt,
      })),
    );
  }

  /** 한 사람의 서류상태를 다시 계산해 저장한다. */
  private async recalc(manager: DataSource['manager'], ctx: TenantCtx, engineerId: string) {
    const repo = manager.getRepository(Engineer);
    const engineer = await repo.findOne({ where: { id: engineerId, tenantId: ctx.orgId } });
    if (!engineer) return;

    const documents = await manager
      .getRepository(EngineerDocument)
      .find({ where: { engineerId, tenantId: ctx.orgId } });
    const required = await this.requiredFor(ctx, engineer, manager);
    const { status } = evaluateDocStatus(
      required,
      documents.map((d) => ({
        requiredDocId: d.requiredDocId,
        docName: d.docName,
        expiresAt: d.expiresAt,
      })),
    );
    if (engineer.docStatus !== status) await repo.update({ id: engineerId }, { docStatus: status });
  }

  /**
   * ── 시간이 흘러 상한 캐시 고치기 ──────────────────────────────────────
   * 만료는 이벤트 없이 일어난다. 어제 🟢였던 사람이 오늘 🔴가 되는데 아무도
   * 저장 호출을 하지 않는다. 그래서 **만료일이 지났는데 아직 🔴가 아닌 사람**만
   * 골라 다시 계산한다.
   *
   * 전원 재계산이 아니라 조건에 걸린 사람만 보는 이유: 기술인이 수천 명이라
   * 목록 조회마다 전수 계산을 하면 화면이 느려진다.
   */
  async refreshStale(ctx: TenantCtx, scope: SiteScope = {}): Promise<number> {
    const today = new Date().toISOString().slice(0, 10);
    const stale = this.documents
      .createQueryBuilder('d')
      .select('DISTINCT d.engineerId', 'engineerId')
      .innerJoin(Engineer, 'e', 'e.id = d."engineerId"')
      .where('d.tenantId = :tenantId', { tenantId: ctx.orgId })
      .andWhere('d.expiresAt IS NOT NULL')
      .andWhere('d.expiresAt < :today', { today })
      .andWhere(`e."docStatus" <> 'action'`);
    applySiteScope(stale, 'e', scope);
    const staleRows = await stale.limit(500).getRawMany<{ engineerId: string }>();

    if (staleRows.length === 0) return 0;
    await this.dataSource.transaction(async (manager) => {
      for (const s of staleRows) await this.recalc(manager, ctx, s.engineerId);
    });
    return staleRows.length;
  }

  /** 현장의 서류상태 분포 — 대시보드 "하수급사 제출서류 현황" */
  async docStatusCounts(ctx: TenantCtx, scope: SiteScope = {}): Promise<Record<DocStatus, number>> {
    await this.refreshStale(ctx, scope);
    const qb = this.engineers
      .createQueryBuilder('e')
      .select('e.docStatus', 'status')
      .addSelect('COUNT(*)', 'count')
      .where('e.tenantId = :tenantId', { tenantId: ctx.orgId })
      .andWhere(`e.workStatus = 'active'`);
    applySiteScope(qb, 'e', scope);
    const rows = await qb
      .groupBy('e.docStatus')
      .getRawMany<{ status: DocStatus; count: string }>();

    const counts: Record<DocStatus, number> = { action: 0, renewal: 0, normal: 0 };
    for (const r of rows) counts[r.status] = Number(r.count);
    return counts;
  }

  /** 진단 등록 5단계 — 하수급사 소속 기술인 검색 */
  async search(ctx: TenantCtx, keyword: string, contractorId?: string) {
    const filter = this.scopes.engineers(await this.scopes.resolve(ctx));
    if (filter.empty) return [];
    const base: Record<string, unknown> = {
      ...masterScope(ctx),
      workStatus: 'active',
      ...toWhere(filter.where),
    };
    // 하수급사를 고르면 그 소속만 — 남의 업체 사람에게 감점을 줄 수 없어야 한다
    if (contractorId) base.contractorId = contractorId;

    const k = keyword?.trim();
    const where = k
      ? [
          { ...base, name: ILike(`%${k}%`) },
          { ...base, nameEn: ILike(`%${k}%`) },
        ]
      : base;

    return this.engineers.find({
      where,
      order: { name: 'ASC' },
      take: 50,
      select: ['id', 'name', 'nameEn', 'birthDate', 'contractorId', 'duty', 'position'],
    });
  }

  /** 여러 기술인의 이름을 한 번에 — 목록 화면이 N+1을 만들지 않게 */
  async namesOf(ctx: TenantCtx, ids: string[]): Promise<Record<string, string>> {
    if (ids.length === 0) return {};
    const rows = await this.engineers.find({
      where: { id: In(ids), ...masterScope(ctx) },
      select: ['id', 'name'],
    });
    return Object.fromEntries(rows.map((r) => [r.id, r.name]));
  }
}

/**
 * ScopeFilter의 where 조각을 TypeORM where로.
 * `siteIds`는 배열이라 `In()`으로 바꿔야 한다 — 그대로 넣으면 조용히 아무것도 안 걸린다.
 */
function toWhere(w: Record<string, unknown>): Record<string, unknown> {
  if ('siteIds' in w) return siteScopeIds({ siteIds: w.siteIds as string[] });
  return w;
}
