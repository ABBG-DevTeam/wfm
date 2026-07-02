import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, ILike, In, Repository } from 'typeorm';
import { AppException, RESPONSE_CODE } from '@app/common';
import { Evaluation } from '../../entities/evaluation.entity';
import { EvaluationClass } from '../../entities/evaluation-class.entity';
import { EvaluationItem } from '../../entities/evaluation-item.entity';
import type { TenantCtx } from '../../tenant/tenant.decorator';
import { masterScope } from '../access-policy';
import { PageQuery, pageArgs, toPage } from '../pagination';
import {
  CreateEvaluationDto,
  ListEvaluationsQuery,
  SaveEvaluationItemsDto,
  UpdateEvaluationDto,
} from './evaluations.dto';

/**
 * ── 평가표(진단 항목 마스터) ──────────────────────────────────────────────
 * 표 → 분류 → 항목 3단을 통째로 다룬다.
 *
 * 항목 저장이 **전체 교체(replace)** 방식인 이유: 화면이 40행짜리 표를 통으로 편집한다.
 * 행 단위 API로 만들면 화면이 "무엇이 지워졌는지"를 추적해야 하고, 그 계산을 틀리면
 * 유령 항목이 남는다. 서버가 한 트랜잭션에서 갈아끼우는 쪽이 안전하다.
 *
 * 단, **이미 진단에 쓰인 항목은 지우지 않고 비활성화**한다 — 지우면 과거 진단의
 * `itemId`가 고아가 된다(그래서 진단에 이름·배점 스냅샷도 함께 남긴다).
 * ─────────────────────────────────────────────────────────────────────────
 */
@Injectable()
export class EvaluationsService {
  constructor(
    @InjectRepository(Evaluation) private readonly evaluations: Repository<Evaluation>,
    @InjectRepository(EvaluationClass) private readonly classes: Repository<EvaluationClass>,
    @InjectRepository(EvaluationItem) private readonly items: Repository<EvaluationItem>,
    private readonly dataSource: DataSource,
  ) {}

  async list(ctx: TenantCtx, q: ListEvaluationsQuery) {
    const where: Record<string, unknown> = { ...masterScope(ctx) };
    if (q.pointType) where.pointType = q.pointType;
    if (q.keyword) where.name = ILike(`%${q.keyword}%`);

    const found = await this.evaluations.findAndCount({
      where,
      order: { pointType: 'ASC', name: 'ASC' },
      ...pageArgs(q),
    });

    // 목록에 문항 수를 같이 보여준다 — 표를 열지 않고도 채워졌는지 알 수 있어야 한다
    const counts = await this.countItems(
      ctx,
      found[0].map((e) => e.id),
    );
    const rows = found[0].map((e) => ({ ...e, filledCount: counts[e.id] ?? 0 }));
    return toPage([rows, found[1]], q);
  }

  /** 표별로 실제 채워진 항목 수 */
  private async countItems(ctx: TenantCtx, ids: string[]): Promise<Record<string, number>> {
    if (ids.length === 0) return {};
    const raw = await this.items
      .createQueryBuilder('i')
      .select('i.evaluationId', 'id')
      .addSelect('COUNT(*)', 'count')
      .where('i.tenantId = :tenantId', { tenantId: ctx.orgId })
      .andWhere('i.evaluationId IN (:...ids)', { ids })
      .andWhere('i.active = true')
      .groupBy('i.evaluationId')
      .getRawMany<{ id: string; count: string }>();
    return Object.fromEntries(raw.map((r) => [r.id, Number(r.count)]));
  }

  /** 표 + 분류 + 항목 한 번에 — 편집 화면이 이걸 한 방에 받는다 */
  async get(ctx: TenantCtx, id: string) {
    const evaluation = await this.evaluations.findOne({ where: { id, ...masterScope(ctx) } });
    if (!evaluation) throw AppException.notFound(RESPONSE_CODE.EVALUATION_NOT_FOUND);

    const [classes, items] = await Promise.all([
      this.classes.find({
        where: { evaluationId: id, ...masterScope(ctx) },
        order: { sortOrder: 'ASC', name: 'ASC' },
      }),
      this.items.find({
        where: { evaluationId: id, ...masterScope(ctx) },
        order: { no: 'ASC' },
      }),
    ]);
    return { ...evaluation, classes, items };
  }

  async create(ctx: TenantCtx, dto: CreateEvaluationDto) {
    return this.evaluations.save(
      this.evaluations.create({ ...dto, tenantId: ctx.orgId, createdBy: ctx.userId }),
    );
  }

  async update(ctx: TenantCtx, id: string, dto: UpdateEvaluationDto) {
    const evaluation = await this.evaluations.findOne({ where: { id, ...masterScope(ctx) } });
    if (!evaluation) throw AppException.notFound(RESPONSE_CODE.EVALUATION_NOT_FOUND);
    Object.assign(evaluation, dto);
    return this.evaluations.save(evaluation);
  }

  /**
   * 분류·항목 통째로 저장.
   *
   * 순서가 중요하다: 분류를 먼저 확정해야 항목이 붙을 classId가 생긴다.
   * 화면은 새 분류를 임시 id로 참조하므로, 저장된 실제 id로 매핑해 준다.
   */
  async saveItems(ctx: TenantCtx, evaluationId: string, dto: SaveEvaluationItemsDto) {
    const evaluation = await this.evaluations.findOne({
      where: { id: evaluationId, ...masterScope(ctx) },
    });
    if (!evaluation) throw AppException.notFound(RESPONSE_CODE.EVALUATION_NOT_FOUND);

    return this.dataSource.transaction(async (manager) => {
      const classRepo = manager.getRepository(EvaluationClass);
      const itemRepo = manager.getRepository(EvaluationItem);

      // ── 1) 분류 저장 (화면의 임시 id → 실제 id 매핑) ──
      const idMap = new Map<string, string>();
      const keptClassIds: string[] = [];
      for (const c of dto.classes) {
        const entity =
          c.id &&
          (await classRepo.findOne({ where: { id: c.id, evaluationId, tenantId: ctx.orgId } }));
        const saved = await classRepo.save(
          entity
            ? Object.assign(entity, { code: c.code ?? null, name: c.name, sortOrder: c.sortOrder ?? 0 })
            : classRepo.create({
                tenantId: ctx.orgId,
                createdBy: ctx.userId,
                evaluationId,
                code: c.code ?? null,
                name: c.name,
                sortOrder: c.sortOrder ?? 0,
              }),
        );
        if (c.id) idMap.set(c.id, saved.id);
        keptClassIds.push(saved.id);
      }

      /**
       * 화면에서 지워진 분류 제거.
       *
       * ⚠️ **진단이 참조 중인 분류는 지우지 않는다.** 항목은 비활성화로 보호하면서
       * 분류만 그냥 지웠더니, 승인된 진단의 `classId`가 고아가 됐다(실제로 재현했다).
       * 분류를 지우면 그 아래 항목도 통째로 사라져 표가 통으로 날아간다 — 항목보다 더 위험하다.
       */
      const existingClasses = await classRepo.find({
        where: { evaluationId, tenantId: ctx.orgId },
      });
      const toRemove = existingClasses.filter((c) => !keptClassIds.includes(c.id));
      if (toRemove.length) {
        const usedClassIds = await this.usedIds(
          manager,
          ctx,
          'classId',
          toRemove.map((c) => c.id),
        );
        const blocked = toRemove.filter((c) => usedClassIds.has(c.id));
        if (blocked.length) {
          throw AppException.conflict(RESPONSE_CODE.EVALUATION_CLASS_IN_USE);
        }
        await classRepo.remove(toRemove);
      }

      // ── 2) 항목 저장 ──
      const keptItemIds: string[] = [];
      for (const i of dto.items) {
        const classId = idMap.get(i.classId) ?? i.classId;
        if (!keptClassIds.includes(classId)) {
          throw AppException.badRequest(RESPONSE_CODE.EVALUATION_CLASS_NOT_FOUND);
        }
        const entity =
          i.id && (await itemRepo.findOne({ where: { id: i.id, evaluationId, tenantId: ctx.orgId } }));
        const saved = await itemRepo.save(
          entity
            ? Object.assign(entity, {
                classId,
                no: i.no,
                name: i.name,
                detail: i.detail ?? null,
                point: i.point,
                active: true,
              })
            : itemRepo.create({
                tenantId: ctx.orgId,
                createdBy: ctx.userId,
                evaluationId,
                classId,
                no: i.no,
                name: i.name,
                detail: i.detail ?? null,
                point: i.point,
              }),
        );
        keptItemIds.push(saved.id);
      }

      // ── 3) 빠진 항목 정리 ──
      // 진단에 쓰인 항목은 지우지 않는다. 지우면 과거 진단의 itemId가 가리킬 곳을 잃는다.
      const survivors = await itemRepo.find({ where: { evaluationId, tenantId: ctx.orgId } });
      const dropped = survivors.filter((s) => !keptItemIds.includes(s.id));
      if (dropped.length) {
        const usedIds = await this.usedIds(
          manager,
          ctx,
          'itemId',
          dropped.map((d) => d.id),
        );
        const [deactivate, remove] = [
          dropped.filter((d) => usedIds.has(d.id)),
          dropped.filter((d) => !usedIds.has(d.id)),
        ];
        if (deactivate.length) {
          await itemRepo.update(
            { id: In(deactivate.map((d) => d.id)) },
            { active: false },
          );
        }
        if (remove.length) await itemRepo.remove(remove);
      }

      return { saved: keptItemIds.length };
    });
  }

  /**
   * 진단이 참조 중인 id 집합. 분류·항목 둘 다 같은 질문이라 컬럼만 바꿔 쓴다.
   * `column`은 내부 호출자만 정하는 리터럴이라 SQL 조립이 안전하다(외부 입력 아님).
   */
  private async usedIds(
    manager: DataSource['manager'],
    ctx: TenantCtx,
    column: 'classId' | 'itemId',
    ids: string[],
  ): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const rows: Record<string, string>[] = await manager.query(
      `SELECT DISTINCT "${column}" AS id FROM diagnostics WHERE "tenantId" = $1 AND "${column}" = ANY($2)`,
      [ctx.orgId, ids],
    );
    return new Set(rows.map((r) => r.id));
  }

  async remove(ctx: TenantCtx, id: string) {
    const evaluation = await this.evaluations.findOne({ where: { id, ...masterScope(ctx) } });
    if (!evaluation) throw AppException.notFound(RESPONSE_CODE.EVALUATION_NOT_FOUND);

    // 현장에 배정된 표는 못 지운다 — 지우면 그 현장의 진단 등록이 항목을 못 찾는다
    const inUse = await this.dataSource.query(
      `SELECT 1 FROM sites WHERE "tenantId" = $1 AND ("evaluationPlusId" = $2 OR "evaluationMinusId" = $2) LIMIT 1`,
      [ctx.orgId, id],
    );
    if (inUse.length) throw AppException.conflict(RESPONSE_CODE.EVALUATION_IN_USE);

    await this.evaluations.remove(evaluation);
    return { id };
  }

  // ── 진단 등록의 연쇄 조회에 쓰이는 lookup ──

  /** 현장·구분에 맞는 분류 목록 (진단 등록 3단계) */
  async classesFor(ctx: TenantCtx, evaluationId: string) {
    return this.classes.find({
      where: { evaluationId, ...masterScope(ctx) },
      order: { sortOrder: 'ASC', name: 'ASC' },
    });
  }

  /** 분류에 속한 항목 + 배점 (진단 등록 4단계) */
  async itemsFor(ctx: TenantCtx, classId: string) {
    return this.items.find({
      where: { classId, active: true, ...masterScope(ctx) },
      order: { no: 'ASC' },
    });
  }
}
