import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, DataSource, In, Repository } from 'typeorm';
import { AppException, RESPONSE_CODE } from '@app/common';
import { isIndividual, isPlus, type EvlStatus } from '@app/contracts';
import { Diagnostic } from '../../entities/diagnostic.entity';
import { DiagnosticHistory } from '../../entities/diagnostic-history.entity';
import { EvaluationItem } from '../../entities/evaluation-item.entity';
import { EvaluationClass } from '../../entities/evaluation-class.entity';
import { Site } from '../../entities/site.entity';
import { SiteLine } from '../../entities/site-line.entity';
import { Contractor } from '../../entities/contractor.entity';
import { Engineer } from '../../entities/engineer.entity';
import { scoreOf } from '../../entities/numeric.transformer';
import type { TenantCtx } from '../../tenant/tenant.decorator';
import { masterScope } from '../access-policy';
import { pageArgs, toPage } from '../pagination';
import { siteScopeIds } from '../dashboard/site-scope';
import { PrincipalScopeService } from '../principal.guard';
import {
  CreateDiagnosticDto,
  DecideDiagnosticDto,
  ListDiagnosticsQuery,
  UpdateDiagnosticDto,
} from './diagnostics.dto';

/**
 * ── 진단 ──────────────────────────────────────────────────────────────────
 * 이 서비스가 지키는 규칙 세 가지. 셋 다 "조용히 틀리면 사람 평가가 틀어지는" 종류다.
 *
 *  1) **점수는 서버가 계산한다.** 항목 배점 × 건수. 클라이언트 값을 받지 않는다.
 *  2) **구분이 대상을 강제한다.** IND_* → 기술인 필수 / COM_* → 업체 필수.
 *  3) **확정된 진단은 못 고친다.** approved·confirmed는 이미 순위에 반영된 값이라
 *     조용히 바뀌면 지난 분기 점수가 소급 변동한다. 고치려면 반려부터 해야 한다.
 * ─────────────────────────────────────────────────────────────────────────
 */
@Injectable()
export class DiagnosticsService {
  constructor(
    @InjectRepository(Diagnostic) private readonly diagnostics: Repository<Diagnostic>,
    @InjectRepository(DiagnosticHistory) private readonly histories: Repository<DiagnosticHistory>,
    @InjectRepository(EvaluationItem) private readonly items: Repository<EvaluationItem>,
    @InjectRepository(EvaluationClass) private readonly classes: Repository<EvaluationClass>,
    @InjectRepository(Site) private readonly sites: Repository<Site>,
    @InjectRepository(SiteLine) private readonly lines: Repository<SiteLine>,
    @InjectRepository(Contractor) private readonly contractors: Repository<Contractor>,
    @InjectRepository(Engineer) private readonly engineers: Repository<Engineer>,
    private readonly dataSource: DataSource,
    private readonly scopes: PrincipalScopeService,
  ) {}

  async list(ctx: TenantCtx, q: ListDiagnosticsQuery) {
    // 소속 제한 — 하수급사는 자기 업체 대상 건만, 기술인은 본인 건만.
    // **등록자 기준이 아니다** — 감점은 남이 매기고 당사자가 봐야 한다(access-policy.ts).
    const filter = this.scopes.diagnostics(await this.scopes.resolve(ctx));
    if (filter.empty) return toPage([[], 0], q);

    const where: Record<string, unknown> = { ...masterScope(ctx), ...toDiagWhere(filter.where) };
    if (q.evlStatus) where.evlStatus = q.evlStatus;
    // 화면이 감점/가점 탭으로 갈리므로, 구분 4종 중 부호가 맞는 둘만 본다
    else if (q.point) {
      where.evlStatus = In(
        (['IND_PLUS', 'IND_MINUS', 'COM_PLUS', 'COM_MINUS'] as EvlStatus[]).filter(
          (s) => isPlus(s) === (q.point === 'increase'),
        ),
      );
    }
    if (q.approval) where.approval = q.approval;
    if (q.siteId) where.siteId = q.siteId;
    if (q.lineId) where.lineId = q.lineId;
    if (q.contractorId) where.contractorId = q.contractorId;
    if (q.engineerId) where.engineerId = q.engineerId;
    if (q.year) where.year = q.year;
    if (q.quarter) where.quarter = q.quarter;
    if (q.from && q.to) where.detectedAt = Between(new Date(q.from), new Date(q.to));

    return toPage(
      await this.diagnostics.findAndCount({
        where,
        order: { detectedAt: 'DESC' },
        ...pageArgs(q),
      }),
      q,
    );
  }

  async get(ctx: TenantCtx, id: string) {
    const filter = this.scopes.diagnostics(await this.scopes.resolve(ctx));
    if (filter.empty) throw AppException.notFound(RESPONSE_CODE.DIAGNOSTIC_NOT_FOUND);

    const diagnostic = await this.diagnostics.findOne({
      where: { id, ...masterScope(ctx), ...toDiagWhere(filter.where) },
    });
    if (!diagnostic) throw AppException.notFound(RESPONSE_CODE.DIAGNOSTIC_NOT_FOUND);

    const history = await this.histories.find({
      where: { diagnosticId: id, ...masterScope(ctx) },
      order: { createdAt: 'ASC' },
    });
    return { ...diagnostic, history };
  }

  async create(ctx: TenantCtx, dto: CreateDiagnosticDto) {
    // 순서가 중요하다: 참조가 전부 이 테넌트 것이고 서로 아귀가 맞는지 **먼저** 확인한다.
    const site = await this.assertRefs(ctx, dto);
    const { item, className } = await this.resolveItem(ctx, dto.itemId);
    this.assertItemBelongsToSite(site, item, dto.evlStatus);
    this.assertTarget(dto.evlStatus, dto.contractorId, dto.engineerId);

    const detectedAt = new Date(dto.detectedAt);
    const diagnostic = this.diagnostics.create({
      tenantId: ctx.orgId,
      createdBy: ctx.userId,
      evlStatus: dto.evlStatus,
      siteId: dto.siteId,
      lineId: dto.lineId ?? null,
      aboveContractorId: dto.aboveContractorId ?? null,
      contractorId: dto.contractorId ?? null,
      engineerId: dto.engineerId ?? null,
      // 평가표 참조 + **당시 값 스냅샷**. 배점표를 나중에 고쳐도 이 건의 점수는 안 바뀐다.
      evaluationId: item.evaluationId,
      classId: item.classId,
      itemId: item.id,
      className,
      itemName: item.name,
      point: item.point,
      caseCount: dto.caseCount,
      totalScore: scoreOf(item.point, dto.caseCount),
      detectedAt,
      year: detectedAt.getFullYear(),
      quarter: Math.floor(detectedAt.getMonth() / 3) + 1,
      place: dto.place ?? null,
      note: dto.note ?? null,
      approval: 'pending',
    });
    return this.diagnostics.save(diagnostic);
  }

  async update(ctx: TenantCtx, id: string, dto: UpdateDiagnosticDto) {
    const filter = this.scopes.diagnostics(await this.scopes.resolve(ctx));
    if (filter.empty) throw AppException.notFound(RESPONSE_CODE.DIAGNOSTIC_NOT_FOUND);

    const diagnostic = await this.diagnostics.findOne({
      where: { id, ...masterScope(ctx), ...toDiagWhere(filter.where) },
    });
    if (!diagnostic) throw AppException.notFound(RESPONSE_CODE.DIAGNOSTIC_NOT_FOUND);

    // 이미 순위에 반영된 건은 못 고친다. 고치려면 반려부터.
    if (diagnostic.approval === 'approved' || diagnostic.approval === 'confirmed') {
      throw AppException.conflict(RESPONSE_CODE.DIAGNOSTIC_ALREADY_DECIDED);
    }

    if (dto.itemId && dto.itemId !== diagnostic.itemId) {
      const site = await this.sites.findOne({
        where: { id: diagnostic.siteId, ...masterScope(ctx) },
      });
      if (!site) throw AppException.badRequest(RESPONSE_CODE.SITE_NOT_FOUND);
      const { item, className } = await this.resolveItem(ctx, dto.itemId);
      // 등록과 같은 규칙 — 수정 경로로 우회해 남의 표 항목을 붙일 수 없어야 한다
      this.assertItemBelongsToSite(site, item, diagnostic.evlStatus);
      Object.assign(diagnostic, {
        evaluationId: item.evaluationId,
        classId: item.classId,
        itemId: item.id,
        className,
        itemName: item.name,
        point: item.point,
      });
    }
    if (dto.caseCount !== undefined) diagnostic.caseCount = dto.caseCount;
    if (dto.lineId !== undefined) diagnostic.lineId = dto.lineId;
    if (dto.contractorId !== undefined) diagnostic.contractorId = dto.contractorId;
    if (dto.engineerId !== undefined) diagnostic.engineerId = dto.engineerId;
    if (dto.place !== undefined) diagnostic.place = dto.place;
    if (dto.note !== undefined) diagnostic.note = dto.note;
    if (dto.detectedAt) {
      diagnostic.detectedAt = new Date(dto.detectedAt);
      diagnostic.year = diagnostic.detectedAt.getFullYear();
      diagnostic.quarter = Math.floor(diagnostic.detectedAt.getMonth() / 3) + 1;
    }

    this.assertTarget(diagnostic.evlStatus, diagnostic.contractorId, diagnostic.engineerId);
    // 배점이든 건수든 바뀌면 총점은 항상 다시 계산한다
    diagnostic.totalScore = scoreOf(diagnostic.point, diagnostic.caseCount);

    /**
     * **반려된 건을 고치면 자동으로 재상신된다(pending).**
     * 이게 없으면 반려가 사형선고가 된다: rejected에서 나가는 전이가 없어서
     * 고쳐도 영원히 rejected로 남고, 현장은 같은 지적을 새로 등록하는 수밖에 없다
     * (그러면 반려 이력이 끊기고 같은 사건이 두 건으로 남는다).
     */
    if (diagnostic.approval === 'rejected') {
      diagnostic.approval = 'pending';
      diagnostic.approvedAt = null;
      diagnostic.approvedBy = null;
      const saved = await this.diagnostics.save(diagnostic);
      await this.histories.save(
        this.histories.create({
          tenantId: ctx.orgId,
          createdBy: ctx.userId,
          diagnosticId: id,
          status: 'pending',
          previousStatus: 'rejected',
          reason: '수정 후 재상신',
        }),
      );
      return saved;
    }
    return this.diagnostics.save(diagnostic);
  }

  /**
   * ── 승인 / 반려 / 확정 ────────────────────────────────────────────────
   * ⚠️ 원본에서 **승인(approve) 경로를 찾지 못했다** — 확보한 상세 화면에는 반려만 있었다.
   * 상태값 4종(pending/approved/rejected/confirmed)은 목록 필터에서 확인된 실제 값이므로,
   * 전이 규칙은 그 값들이 성립하도록 세운 것이다. 원본 동작이 확인되면 여기만 고치면 된다.
   *
   * 전이: pending → approved | rejected,  approved → confirmed | rejected,
   *       rejected → (다시 pending으로만, 수정 후 재상신)
   */
  async decide(ctx: TenantCtx, id: string, dto: DecideDiagnosticDto) {
    const diagnostic = await this.diagnostics.findOne({ where: { id, ...masterScope(ctx) } });
    if (!diagnostic) throw AppException.notFound(RESPONSE_CODE.DIAGNOSTIC_NOT_FOUND);

    // 반려는 사유가 필수 — 사유 없는 반려는 이의제기에 대답할 수 없다
    if (dto.status === 'rejected' && !dto.reason?.trim()) {
      throw AppException.badRequest(RESPONSE_CODE.DIAGNOSTIC_REJECT_REASON_REQUIRED);
    }
    if (!this.canTransition(diagnostic.approval, dto.status)) {
      throw AppException.conflict(RESPONSE_CODE.DIAGNOSTIC_INVALID_TRANSITION);
    }

    return this.dataSource.transaction(async (manager) => {
      const previous = diagnostic.approval;
      diagnostic.approval = dto.status;
      diagnostic.approvedAt = new Date();
      diagnostic.approvedBy = ctx.userId;
      const saved = await manager.getRepository(Diagnostic).save(diagnostic);

      await manager.getRepository(DiagnosticHistory).save(
        manager.getRepository(DiagnosticHistory).create({
          tenantId: ctx.orgId,
          createdBy: ctx.userId,
          diagnosticId: id,
          status: dto.status,
          previousStatus: previous,
          reason: dto.reason ?? null,
        }),
      );
      return saved;
    });
  }

  private canTransition(from: string, to: string): boolean {
    const allowed: Record<string, string[]> = {
      pending: ['approved', 'rejected'],
      approved: ['confirmed', 'rejected'],
      // 반려된 건은 **수정하면 자동으로 pending**이 된다(update 참고).
      // 수정 없이 관리자가 되살리는 경로도 열어 둔다 — 반려가 오판이었을 때 필요하다.
      rejected: ['pending'],
      confirmed: [],
    };
    return (allowed[from] ?? []).includes(to);
  }

  async remove(ctx: TenantCtx, id: string) {
    const filter = this.scopes.diagnostics(await this.scopes.resolve(ctx));
    if (filter.empty) throw AppException.notFound(RESPONSE_CODE.DIAGNOSTIC_NOT_FOUND);

    const diagnostic = await this.diagnostics.findOne({
      where: { id, ...masterScope(ctx), ...toDiagWhere(filter.where) },
    });
    if (!diagnostic) throw AppException.notFound(RESPONSE_CODE.DIAGNOSTIC_NOT_FOUND);
    if (diagnostic.approval === 'approved' || diagnostic.approval === 'confirmed') {
      throw AppException.conflict(RESPONSE_CODE.DIAGNOSTIC_ALREADY_DECIDED);
    }
    await this.diagnostics.remove(diagnostic);
    return { id };
  }

  // ── 규칙 ────────────────────────────────────────────────────────────────

  /**
   * ── 참조 무결성 검사 ──────────────────────────────────────────────────
   * 이 시스템엔 외래키가 없다(테넌트별 uuid 참조라 FK만으로는 테넌트 격리를 못 지킨다).
   * 그래서 **모든 참조를 이 테넌트 안에서 실제로 읽어 확인한다.**
   *
   * 안 하면 다른 조직의 현장·업체·기술인 id로 진단이 등록된다. 행은 우리 테넌트 소유로
   * 저장되지만 가리키는 대상은 남의 것이라, **양쪽 화면 어디에도 안 보이는 유령 데이터**가 된다.
   * 화면은 드롭다운으로 고르니 이런 요청을 안 만들지만, API는 화면이 아니다.
   */
  private async assertRefs(ctx: TenantCtx, dto: CreateDiagnosticDto): Promise<Site> {
    const site = await this.sites.findOne({ where: { id: dto.siteId, ...masterScope(ctx) } });
    if (!site) throw AppException.badRequest(RESPONSE_CODE.SITE_NOT_FOUND);

    if (dto.lineId) {
      const line = await this.lines.findOne({
        where: { id: dto.lineId, siteId: dto.siteId, ...masterScope(ctx) },
      });
      // 라인은 **그 현장의 것**이어야 한다 — 다른 현장 라인이면 필터가 영원히 안 맞는다
      if (!line) throw AppException.badRequest(RESPONSE_CODE.SITE_LINE_NOT_FOUND);
    }

    for (const id of [dto.contractorId, dto.aboveContractorId]) {
      if (!id) continue;
      const found = await this.contractors.findOne({ where: { id, ...masterScope(ctx) } });
      if (!found) throw AppException.badRequest(RESPONSE_CODE.CONTRACTOR_NOT_FOUND);
    }

    if (dto.engineerId) {
      const engineer = await this.engineers.findOne({
        where: { id: dto.engineerId, ...masterScope(ctx) },
      });
      if (!engineer) throw AppException.badRequest(RESPONSE_CODE.ENGINEER_NOT_FOUND);
    }
    return site;
  }

  /**
   * 항목이 **이 현장에 배정된 진단표**의 것인지, 그리고 **부호가 맞는지** 확인한다.
   *
   * 두 가지를 한꺼번에 막는다:
   *  1) 배정되지 않은 평가표의 항목 — lookup은 배정표만 주지만 create는 itemId를 그대로 받는다.
   *     막지 않으면 배점 99점짜리 남의 표 항목으로 감점을 때릴 수 있다.
   *  2) 가점 진단(IND_PLUS)에 감점표 항목 — 부호가 뒤집힌 점수가 가점으로 집계된다.
   */
  private assertItemBelongsToSite(site: Site, item: EvaluationItem, evlStatus: EvlStatus) {
    const expected = isPlus(evlStatus) ? site.evaluationPlusId : site.evaluationMinusId;
    if (!expected) throw AppException.badRequest(RESPONSE_CODE.SITE_EVALUATION_NOT_ASSIGNED);
    if (item.evaluationId !== expected) {
      throw AppException.badRequest(RESPONSE_CODE.DIAGNOSTIC_ITEM_NOT_ASSIGNED);
    }
  }

  /**
   * 구분이 대상을 강제한다.
   * DB 제약으로 표현하기 어려운(조건부 NOT NULL) 규칙이라 여기서 막는다.
   */
  private assertTarget(evlStatus: EvlStatus, contractorId?: string | null, engineerId?: string | null) {
    if (isIndividual(evlStatus)) {
      if (!engineerId) throw AppException.badRequest(RESPONSE_CODE.DIAGNOSTIC_ENGINEER_REQUIRED);
    } else if (!contractorId) {
      throw AppException.badRequest(RESPONSE_CODE.DIAGNOSTIC_CONTRACTOR_REQUIRED);
    }
  }

  /** 항목 + 그 분류명. 점수의 근거가 되므로 반드시 DB에서 읽는다. */
  private async resolveItem(ctx: TenantCtx, itemId: string) {
    const item = await this.items.findOne({ where: { id: itemId, ...masterScope(ctx) } });
    if (!item) throw AppException.badRequest(RESPONSE_CODE.EVALUATION_ITEM_NOT_FOUND);

    const cls = await this.classes.findOne({ where: { id: item.classId, ...masterScope(ctx) } });
    return { item, className: cls?.name ?? null };
  }

  // ── 진단 등록 연쇄 조회 (원본 5-endpoint cascade) ────────────────────────

  /**
   * 3단계 — 현장·구분에 맞는 분류 목록.
   * **현장에 배정된 진단표에서만** 뽑는다. 다른 현장의 항목이 섞이면 그 현장에 없는
   * 기준으로 감점이 매겨진다.
   */
  async lookupClasses(ctx: TenantCtx, siteId: string, evlStatus: EvlStatus) {
    const site = await this.sites.findOne({ where: { id: siteId, ...masterScope(ctx) } });
    if (!site) throw AppException.notFound(RESPONSE_CODE.SITE_NOT_FOUND);

    const evaluationId = isPlus(evlStatus) ? site.evaluationPlusId : site.evaluationMinusId;
    if (!evaluationId) throw AppException.badRequest(RESPONSE_CODE.SITE_EVALUATION_NOT_ASSIGNED);

    return this.classes.find({
      where: { evaluationId, ...masterScope(ctx) },
      order: { sortOrder: 'ASC', name: 'ASC' },
    });
  }

  /** 4단계 — 분류에 속한 항목 + 배점 */
  async lookupItems(ctx: TenantCtx, classId: string) {
    return this.items.find({
      where: { classId, active: true, ...masterScope(ctx) },
      order: { no: 'ASC' },
      select: ['id', 'no', 'name', 'detail', 'point'],
    });
  }
}

/** ScopeFilter → TypeORM where (siteIds는 In()으로) */
function toDiagWhere(w: Record<string, unknown>): Record<string, unknown> {
  if ('siteIds' in w) return siteScopeIds({ siteIds: w.siteIds as string[] });
  return w;
}
