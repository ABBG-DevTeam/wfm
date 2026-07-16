import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { CacheService } from '@app/common';
import { POSITIONS, SCORED_APPROVALS, isPlus } from '@app/contracts';
import { Diagnostic } from '../../entities/diagnostic.entity';
import { Contractor } from '../../entities/contractor.entity';
import { Engineer } from '../../entities/engineer.entity';
import { Site } from '../../entities/site.entity';
import type { TenantCtx } from '../../tenant/tenant.decorator';
import { EngineersService } from '../engineers/engineers.service';
import { AttendancesService } from '../attendances/attendances.service';
import { MachinesService } from '../machines/machines.service';
import { CommitteesService } from '../committees/committees.service';
import { HealthRecordsService } from '../health/health-records.service';
import { ContentsService } from '../contents/contents.service';
import type { Principal } from '../principal';
import {
  achievement,
  noAccidentDays,
  riskLevelOf,
  riskScore,
  round2,
  safetyGrade,
  safetyScore,
  summarize,
  type ScoreInput,
} from './scoring';
import type { DashboardQuery } from './dashboard.dto';
import { dashboardCachePrefix } from './cache-invalidation.interceptor';
import { applySiteScope, principalCacheKey, scopeFor, type SiteScope } from './site-scope';

/**
 * ── 대시보드 집계 ─────────────────────────────────────────────────────────
 * 화면 3종이 각각 한 번의 호출로 필요한 걸 다 받는다.
 * 위젯마다 엔드포인트를 나누면 대시보드 한 장에 15번의 왕복이 생긴다.
 *
 * **모든 집계가 주체의 범위 안에서만 돈다.** 관리자는 전 현장, 원도급사는 자기 현장,
 * 하수급사는 투입된 현장 + 자기 업체, 기술인은 본인. 범위는 `SiteScope` 하나로
 * 흐르고 조각마다 `applySiteScope`로 건다 — 조각마다 조건을 손으로 쓰면
 * 새 위젯 하나에서 빠뜨리는 순간 그 위젯만 전사 데이터를 보여준다.
 *
 * **집계 대상은 approved·confirmed 진단뿐이다.** 승인 대기·반려 건이 순위에 섞이면
 * 이의제기 중인 감점이 이미 반영돼 버린다.
 *
 * 캐시: 60초 + 쓰기 시 무효화(CacheInvalidationInterceptor).
 * **키에 주체가 들어간다** — 안 넣으면 하수급사가 관리자의 캐시를 받는다.
 * Redis가 죽어도 동작한다(CacheService가 실패를 삼키고 원본을 부른다).
 * ─────────────────────────────────────────────────────────────────────────
 */
const CACHE_TTL = 60;

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(Diagnostic) private readonly diagnostics: Repository<Diagnostic>,
    @InjectRepository(Contractor) private readonly contractors: Repository<Contractor>,
    @InjectRepository(Engineer) private readonly engineers: Repository<Engineer>,
    @InjectRepository(Site) private readonly sites: Repository<Site>,
    private readonly engineersService: EngineersService,
    private readonly attendances: AttendancesService,
    private readonly machines: MachinesService,
    private readonly committees: CommitteesService,
    private readonly health: HealthRecordsService,
    private readonly contents: ContentsService,
    private readonly cache: CacheService,
  ) {}

  /** 원도급사 대시보드 — 현장 전체를 내려다보는 화면 */
  async above(ctx: TenantCtx, q: DashboardQuery, principal: Principal) {
    return this.cached(ctx, 'above', q, principal, async () => {
      const p = this.period(q, principal);
      if (!p.scope) return this.empty(p, { kind: 'above' });

      const [attendance, machines, docStatus, committee, health, notices, ranking, risk, monthly] =
        await Promise.all([
          this.attendanceTrend(ctx, p.scope),
          this.machineSummary(ctx, p.scope),
          this.docStatus(ctx, p.scope),
          this.committeeSummary(ctx, p),
          this.healthSummary(ctx, p),
          this.contents.recentNotices(ctx),
          this.contractorRanking(ctx, p, principal),
          this.riskGauge(ctx, p),
          this.monthlyActivity(ctx, p),
        ]);

      return {
        period: this.periodOut(p),
        attendance,
        machines,
        documents: docStatus,
        committee,
        health,
        notices,
        ranking,
        risk,
        monthly,
      };
    });
  }

  /** 하수급사 대시보드 — 자기 업체 성적표 */
  async under(ctx: TenantCtx, q: DashboardQuery, principal: Principal) {
    return this.cached(ctx, 'under', q, principal, async () => {
      const p = this.period(q, principal);
      if (!p.scope) return this.empty(p, { kind: 'under' });

      const [ranking, docStatus, monthly, notices, attendance, machines, risk, health, committee, breakdown] =
        await Promise.all([
          this.contractorRanking(ctx, p, principal),
          this.docStatus(ctx, p.scope),
          this.monthlyActivity(ctx, p),
          this.contents.recentNotices(ctx),
          this.attendanceTrend(ctx, p.scope),
          this.machineSummary(ctx, p.scope),
          this.riskGauge(ctx, p),
          this.healthSummary(ctx, p),
          this.committeeSummary(ctx, p),
          this.demeritBreakdown(ctx, p),
        ]);
      return {
        period: this.periodOut(p),
        ranking,
        documents: docStatus,
        monthly,
        notices,
        attendance,
        machines,
        risk,
        health,
        committee,
        breakdown,
      };
    });
  }

  /** 기술인 대시보드 — 개인 순위와 서류. engineerId가 오면 그 사람 한 명을 연다. */
  async engineer(ctx: TenantCtx, q: DashboardQuery, principal: Principal) {
    const p0 = this.period(q, principal);
    // ── 개인 드릴다운 ── 순위에서 한 명을 클릭해 프로필·점수·분기추이를 본다.
    // 캐시는 걸지 않는다 — 사람마다 달라 캐시 키가 복잡해지고, 자주 열리는 화면이 아니다.
    if (q.engineerId) {
      if (!p0.scope) return { period: this.periodOut(p0), detail: null };
      return { period: this.periodOut(p0), detail: await this.engineerDetail(ctx, p0, q.engineerId, principal) };
    }
    return this.cached(ctx, 'engineer', q, principal, async () => {
      const p = this.period(q, principal);
      if (!p.scope) return this.empty(p, { kind: 'engineer' });

      const [ranking, docStatus, byDuty, notices] = await Promise.all([
        this.engineerRanking(ctx, p, principal),
        this.docStatus(ctx, p.scope),
        this.engineersByDuty(ctx, p.scope, principal),
        this.contents.recentNotices(ctx),
      ]);
      return {
        period: this.periodOut(p),
        ranking,
        documents: docStatus,
        byDuty,
        notices,
      };
    });
  }

  /**
   * ── 기술인 한 명 상세 ─────────────────────────────────────────────────
   * 프로필·서류는 `engineersService.get`을 재사용한다(소속 스코프 검사까지 딸려 온다 —
   * 남의 기술인을 engineerId로 열면 거기서 404가 난다).
   * 점수·등급·순위·분기추이는 순위 로직과 **같은 채점 함수**로 계산한다(값이 어긋나면 안 된다).
   * ⚠️ 보건 상세는 아직 개인별 조회가 없어 뺐다(집계만 있다).
   */
  private async engineerDetail(ctx: TenantCtx, p: Period, engineerId: string, principal: Principal) {
    const eng = await this.engineersService.get(ctx, engineerId);
    const contractor = eng.contractorId
      ? await this.contractors.findOne({ where: { id: eng.contractorId, tenantId: ctx.orgId } })
      : null;

    // 이번 분기 점수 — 순위와 동일한 채점
    const cur = await this.scoredDiagnostics(ctx, p, 'engineerId', true);
    const summary = summarize(cur.filter((r) => r.key === engineerId).map(toScoreInput));
    const score = safetyScore(summary);

    // 순위 — 현장 범위 기술인 중 점수순 (동점이면 같은 등수는 안 따진다, 위치만)
    const ids = [...new Set(cur.map((r) => r.key).filter(Boolean))] as string[];
    const scoredAll = ids
      .map((id) => ({ id, score: safetyScore(summarize(cur.filter((r) => r.key === id).map(toScoreInput))) }))
      .sort((a, b) => b.score - a.score);
    const idx = scoredAll.findIndex((s) => s.id === engineerId);

    // 분기별 가/감점 — 분기만 바꿔 4번 읽는다(분기당 건수가 작아 싸다)
    const quarterly = await Promise.all(
      [1, 2, 3, 4].map(async (quarter) => {
        const rows = await this.scoredDiagnostics(ctx, { ...p, quarter }, 'engineerId', true);
        const s = summarize(rows.filter((r) => r.key === engineerId).map(toScoreInput));
        return { quarter, merit: s.merit, demerit: s.demerit };
      }),
    );

    return {
      profile: {
        name: eng.name,
        affiliation: contractor?.name ?? null,
        duty: eng.duty,
        position: eng.position,
        birthDate: eng.birthDate,
        phone: eng.phone,
        bloodRh: eng.bloodRh,
        bloodType: eng.bloodType,
        startDate: eng.startDate,
      },
      score: {
        merit: summary.merit,
        demerit: summary.demerit,
        totalScore: score,
        grade: safetyGrade(score),
        rank: idx >= 0 ? idx + 1 : null,
        rankTotal: scoredAll.length,
      },
      quarterly,
      documents: eng.documents,
      docEvaluation: eng.docEvaluation,
      docStatus: eng.docStatus,
    };
  }

  /**
   * ── 하수급사 감점 6축 분해 (원본 E) ───────────────────────────────────
   * "누가·언제 감점을 받는가"를 축별로 쪼갠다. **개인 진단(IND_MINUS)만** 대상 —
   * 업체 진단(COM_*)은 붙일 기술인이 없어 연령·직위로 못 가른다.
   *
   * 6축 중 5축만 낸다: 연령·근속·직위·요일·시간. **경력(총 경력연수)은 engineer에
   * 저장하지 않아 못 만든다** — 지어내지 않고 빈 배열로 둔다.
   * 월평균 = 분기 총합 ÷ 3(분기=3개월).
   */
  private async demeritBreakdown(ctx: TenantCtx, p: Period) {
    const OP = 3;
    const emptyOut = { operationMonths: OP, career: [], tenure: [], age: [], position: [], weekday: [], time: [] };
    if (!p.scope) return emptyOut;

    const qb = this.diagnostics
      .createQueryBuilder('d')
      .leftJoin(Engineer, 'e', 'e.id = d."engineerId"')
      .select('d."detectedAt"', 'detectedAt')
      .addSelect('d."caseCount"', 'caseCount')
      .addSelect('e."birthDate"', 'birthDate')
      .addSelect('e."startDate"', 'startDate')
      .addSelect('e.position', 'position')
      .where('d.tenantId = :t', { t: ctx.orgId })
      .andWhere('d.year = :y', { y: p.year })
      .andWhere('d.quarter = :q', { q: p.quarter })
      .andWhere('d.approval IN (:...a)', { a: SCORED_APPROVALS })
      .andWhere("d.evlStatus = 'IND_MINUS'")
      .andWhere('d."engineerId" IS NOT NULL');
    applySiteScope(qb, 'd', p.scope);
    if (p.lineId) qb.andWhere('d.lineId = :lineId', { lineId: p.lineId });
    // ⚠️ 소속 제한 필수. 현장만 걸면 같은 현장의 **옆 하수급사 감점**이 내 6축 분해에 섞인다
    // (monthlyActivity와 같은 이유). 하수급사 계정은 자기 업체 소속 기술인 건만 봐야 한다.
    this.applyOwnerScope(qb, 'd', p.principal);
    const rows = await qb.getRawMany<{
      detectedAt: Date; caseCount: string; birthDate: string | null; startDate: string | null; position: string | null;
    }>();

    const now = new Date();
    const bump = (m: Map<string, number>, k: string, n: number) => m.set(k, (m.get(k) ?? 0) + n);
    const age = new Map<string, number>(), tenure = new Map<string, number>(), pos = new Map<string, number>(),
      wday = new Map<string, number>(), time = new Map<string, number>();

    // 요일·시간은 **KST 기준**으로 버킷한다. detectedAt은 UTC로 저장되고 컨테이너 TZ가
    // 무엇이든(getHours는 컨테이너 로컬) 한국 현장의 벽시계와 맞아야 한다 — UTC+9로 고정.
    const KST = 9 * 3_600_000;
    for (const r of rows) {
      const n = Number(r.caseCount) || 1;
      if (r.birthDate) {
        const a = now.getUTCFullYear() - new Date(r.birthDate).getUTCFullYear();
        bump(age, a < 30 ? '20s' : a < 40 ? '30s' : a < 50 ? '40s' : a < 60 ? '50s' : '60plus', n);
      }
      if (r.startDate) {
        const months = (now.getTime() - new Date(r.startDate).getTime()) / (30 * 86_400_000);
        bump(tenure, months < 3 ? 'lt3m' : months < 6 ? 'lt6m' : months < 12 ? 'lt1y' : 'gte1y', n);
      }
      bump(pos, (POSITIONS as readonly string[]).includes(r.position ?? '') ? (r.position as string) : 'etc', n);
      const kst = new Date(new Date(r.detectedAt).getTime() + KST);
      bump(wday, ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][kst.getUTCDay()], n);
      bump(time, `${String(kst.getUTCHours()).padStart(2, '0')}:00`, n);
    }

    const avgB = (keys: string[], prefix: string, m: Map<string, number>) =>
      keys.map((k) => ({ labelKey: `${prefix}.${k}`, total: m.get(k) ?? 0, monthlyAvg: Number(((m.get(k) ?? 0) / OP).toFixed(1)) }));
    const cntB = (keys: string[], prefix: string, m: Map<string, number>) =>
      keys.map((k) => ({ labelKey: `${prefix}.${k}`, total: m.get(k) ?? 0 }));

    return {
      operationMonths: OP,
      career: [], // engineer에 경력연수 미저장 — 도출 불가
      tenure: avgB(['lt3m', 'lt6m', 'lt1y', 'gte1y'], 'code.tenureBucket', tenure),
      age: avgB(['20s', '30s', '40s', '50s', '60plus'], 'code.ageBucket', age),
      position: cntB([...POSITIONS], 'code.position', pos),
      weekday: cntB(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], 'code.weekday', wday),
      time: [...time.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([labelKey, total]) => ({ labelKey, total })),
    };
  }

  // ── 집계 조각 ───────────────────────────────────────────────────────────

  /**
   * 업체 순위 — 가점 / 감점 / 종합. **하수급사만 센다**(원도급사가 섞이면 무의미하다).
   *
   * 순위는 본디 **비교하라고 있는 판**이라, 하수급사에게도 다른 업체가 함께 보인다
   * (그래야 "우리가 몇 등인지"에 의미가 생긴다). 대신 자기 업체 행에 `self: true`를
   * 달아 화면이 강조할 수 있게 한다.
   *
   * ⚠️ 하수급사가 남의 업체 이름·점수를 보는 게 맞는지는 **원본에서 확인하지 못했다**
   * (하수급사 계정이 없었다). 익명화가 맞다면 `anonymize`만 켜면 된다 — 아래 한 곳이다.
   */
  private async contractorRanking(
    ctx: TenantCtx,
    p: Period,
    principal: Principal,
  ) {
    const anonymize = false; // ← 원본 확인 후 정책이 다르면 여기만 바꾼다
    const rows = await this.scoredDiagnostics(ctx, p, 'contractorId');

    const where: Record<string, unknown> = { type: 'under', tenantId: ctx.orgId };
    const subs = await this.contractors.find({ where, select: ['id', 'name'] });

    const scored = subs.map((c) => {
      const summary = summarize(rows.filter((r) => r.key === c.id).map(toScoreInput));
      const score = safetyScore(summary);
      const self = c.id === principal.contractorId;
      return {
        id: c.id,
        name: !self && anonymize && principal.kind === 'under' ? '—' : c.name,
        self,
        merit: summary.merit,
        demerit: summary.demerit,
        score,
        grade: safetyGrade(score),
      };
    });

    return {
      merit: [...scored].sort((a, b) => b.merit - a.merit).slice(0, 5),
      // 감점 순위는 **많은 순**이다 — 개선이 필요한 업체를 위로 올린다
      demerit: [...scored].sort((a, b) => b.demerit - a.demerit).slice(0, 5),
      total: [...scored].sort((a, b) => b.score - a.score).slice(0, 5),
    };
  }

  /**
   * 기술인 순위 — 개인 진단(IND_*)만.
   * **기술인 계정은 본인만 본다** — 동료의 감점 점수가 보이면 안 된다.
   */
  private async engineerRanking(ctx: TenantCtx, p: Period, principal: Principal) {
    const rows = await this.scoredDiagnostics(ctx, p, 'engineerId', true);
    let ids = [...new Set(rows.map((r) => r.key).filter(Boolean))] as string[];

    if (principal.kind === 'engineer') {
      ids = ids.filter((id) => id === principal.engineerId);
    } else if (principal.kind === 'under' && principal.contractorId) {
      // 하수급사는 자기 소속 기술인만
      const mine = await this.engineers.find({
        where: { contractorId: principal.contractorId, tenantId: ctx.orgId },
        select: ['id'],
      });
      const mineSet = new Set(mine.map((m) => m.id));
      ids = ids.filter((id) => mineSet.has(id));
    }
    if (ids.length === 0) return { merit: [], demerit: [] };

    const people = await this.engineers.find({
      where: { id: In(ids), tenantId: ctx.orgId },
      select: ['id', 'name'],
    });

    const scored = people.map((e) => {
      const summary = summarize(rows.filter((r) => r.key === e.id).map(toScoreInput));
      const score = safetyScore(summary);
      return {
        id: e.id,
        name: e.name,
        self: e.id === principal.engineerId,
        merit: summary.merit,
        demerit: summary.demerit,
        score,
        grade: safetyGrade(score),
      };
    });

    return {
      merit: [...scored].sort((a, b) => b.merit - a.merit).slice(0, 5),
      demerit: [...scored].sort((a, b) => b.demerit - a.demerit).slice(0, 5),
    };
  }

  /**
   * 위험 경보 — 무재해 일수 게이지 + 위험 5단계 + 분기 추이.
   * 무재해 일수는 현장의 `noAccidentSince`에서 파생된다(집계가 아니라 사실).
   */
  private async riskGauge(ctx: TenantCtx, p: Period) {
    const sites = await this.scopedSites(ctx, p.scope!);
    const rows = await this.scoredDiagnostics(ctx, p, 'siteId');
    const summary = summarize(rows.map(toScoreInput));

    // 여러 현장을 볼 때 무재해 일수는 **가장 짧은 현장**을 쓴다.
    // 평균을 내면 어제 사고 난 현장이 "평균 200일"에 묻힌다.
    const days = sites.length ? Math.min(...sites.map((s) => noAccidentDays(s.noAccidentSince))) : 0;
    const target = sites.length ? Math.max(...sites.map((s) => s.noAccidentTarget)) : 365;

    const quarterly = await Promise.all(
      [1, 2, 3, 4].map(async (quarter) => {
        const qr = await this.scoredDiagnostics(ctx, { ...p, quarter }, 'siteId');
        const s = summarize(qr.map(toScoreInput));
        return { quarter, merit: s.merit, demerit: s.demerit };
      }),
    );

    return {
      noAccidentDays: { current: days, target, rate: achievement(days, target) },
      score: riskScore(summary),
      level: riskLevelOf(summary),
      merit: summary.merit,
      demerit: summary.demerit,
      quarterly,
    };
  }

  /** 월간 안전활동 — 우수(가점) / 불합리(감점) 건수 */
  private async monthlyActivity(ctx: TenantCtx, p: Period) {
    const qb = this.diagnostics
      .createQueryBuilder('d')
      .select(`EXTRACT(MONTH FROM d."detectedAt")`, 'month')
      .addSelect('d.evlStatus', 'evlStatus')
      .addSelect('COUNT(*)', 'count')
      .where('d.tenantId = :tenantId', { tenantId: ctx.orgId })
      .andWhere('d.year = :year', { year: p.year })
      .andWhere('d.approval IN (:...approvals)', { approvals: SCORED_APPROVALS });
    applySiteScope(qb, 'd', p.scope!);
    if (p.lineId) qb.andWhere('d.lineId = :lineId', { lineId: p.lineId });
    this.applyOwnerScope(qb, 'd', p.principal);

    const raw = await qb
      .groupBy('month')
      .addGroupBy('d.evlStatus')
      .getRawMany<{ month: string; evlStatus: string; count: string }>();

    const months = Array.from({ length: 12 }, (_, i) => i + 1);
    return {
      months,
      merit: months.map((m) =>
        raw
          .filter((r) => Number(r.month) === m && isPlus(r.evlStatus))
          .reduce((a, b) => a + Number(b.count), 0),
      ),
      demerit: months.map((m) =>
        raw
          .filter((r) => Number(r.month) === m && !isPlus(r.evlStatus))
          .reduce((a, b) => a + Number(b.count), 0),
      ),
    };
  }

  /** 출역 추이 — 최근 7일 */
  private async attendanceTrend(ctx: TenantCtx, scope: SiteScope) {
    const [from, to] = this.lastWeek();
    return this.attendances.trend(ctx, scope, from, to);
  }

  /** 건설기계 — 종류별·업체별 + 목표 대비 */
  private async machineSummary(ctx: TenantCtx, scope: SiteScope) {
    const summary = await this.machines.summary(ctx, scope);
    const sites = await this.scopedSites(ctx, scope);
    const target = sites.reduce((a, b) => a + b.machineTarget, 0);
    return { ...summary, target, rate: achievement(summary.total, target) };
  }

  /** 하수급사 제출서류 현황 */
  private docStatus(ctx: TenantCtx, scope: SiteScope) {
    return this.engineersService.docStatusCounts(ctx, scope);
  }

  private async committeeSummary(ctx: TenantCtx, p: Period) {
    return this.committees.yearSummary(ctx, p.year, p.scope!);
  }

  private async healthSummary(ctx: TenantCtx, p: Period) {
    return this.health.summary(ctx, p.year, p.scope!);
  }

  /** 기술인 직무 분포 — 도넛 */
  private async engineersByDuty(ctx: TenantCtx, scope: SiteScope, principal: Principal) {
    const qb = this.engineers
      .createQueryBuilder('e')
      .select('e.duty', 'duty')
      .addSelect('COUNT(*)', 'count')
      .where('e.tenantId = :tenantId', { tenantId: ctx.orgId })
      .andWhere(`e.workStatus = 'active'`);
    applySiteScope(qb, 'e', scope);
    // 하수급사·기술인은 자기 소속만 센다
    if (principal.kind === 'under' && principal.contractorId) {
      qb.andWhere('e."contractorId" = :cid', { cid: principal.contractorId });
    } else if (principal.kind === 'engineer') {
      qb.andWhere('e.id = :eid', { eid: principal.engineerId });
    }

    const raw = await qb
      .groupBy('e.duty')
      .orderBy('COUNT(*)', 'DESC')
      .getRawMany<{ duty: string; count: string }>();
    return raw.map((r) => ({ duty: r.duty, count: Number(r.count) }));
  }

  /**
   * 채점 대상 진단을 한 번에 읽어 메모리에서 가른다.
   * 순위·위험도·월간활동이 같은 데이터를 보므로, SQL로 각각 집계하면 같은 테이블을
   * 세 번 훑는다. 분기 단위라 건수가 크지 않아 한 번 읽는 쪽이 싸다.
   */
  private async scoredDiagnostics(
    ctx: TenantCtx,
    p: Period,
    keyColumn: 'contractorId' | 'engineerId' | 'siteId',
    individualOnly = false,
  ): Promise<{ key: string | null; evlStatus: string; totalScore: number }[]> {
    const qb = this.diagnostics
      .createQueryBuilder('d')
      .select(`d."${keyColumn}"`, 'key')
      .addSelect('d.evlStatus', 'evlStatus')
      .addSelect('d.totalScore', 'totalScore')
      .where('d.tenantId = :tenantId', { tenantId: ctx.orgId })
      .andWhere('d.year = :year', { year: p.year })
      .andWhere('d.quarter = :quarter', { quarter: p.quarter })
      .andWhere('d.approval IN (:...approvals)', { approvals: SCORED_APPROVALS });

    applySiteScope(qb, 'd', p.scope!);
    if (p.lineId) qb.andWhere('d.lineId = :lineId', { lineId: p.lineId });
    if (individualOnly) qb.andWhere(`d.evlStatus LIKE 'IND_%'`);

    const raw = await qb.getRawMany<{ key: string | null; evlStatus: string; totalScore: string }>();
    // numeric은 문자열로 온다 — 여기서 반드시 숫자로 바꾼다
    return raw.map((r) => ({ ...r, totalScore: Number(r.totalScore) }));
  }

  /**
   * 진단을 주체의 **소속**으로 한 번 더 좁힌다.
   * 현장 범위만으로는 부족하다: 같은 현장에 여러 하수급사가 들어가므로,
   * 현장만 걸면 옆 업체의 감점이 내 월간활동 그래프에 섞인다.
   */
  private applyOwnerScope(
    qb: { andWhere: (c: string, p?: object) => unknown },
    alias: string,
    principal: Principal,
  ) {
    if (principal.kind === 'under' && principal.contractorId) {
      qb.andWhere(`${alias}."contractorId" = :ownCid`, { ownCid: principal.contractorId });
    } else if (principal.kind === 'engineer' && principal.engineerId) {
      qb.andWhere(`${alias}."engineerId" = :ownEid`, { ownEid: principal.engineerId });
    }
  }

  /** 범위 안의 활성 현장 */
  private async scopedSites(ctx: TenantCtx, scope: SiteScope) {
    const qb = this.sites
      .createQueryBuilder('s')
      .where('s.tenantId = :tenantId', { tenantId: ctx.orgId })
      .andWhere('s.active = true');
    applySiteScope(qb, 's', scope, 'id');
    return qb.getMany();
  }

  // ── 유틸 ────────────────────────────────────────────────────────────────

  /** 기간 + 주체의 현장 범위. `scope`가 null이면 볼 수 있는 현장이 없다. */
  private period(q: DashboardQuery, principal: Principal): Period {
    const now = new Date();
    return {
      year: q.year ?? now.getFullYear(),
      quarter: q.quarter ?? Math.floor(now.getMonth() / 3) + 1,
      requestedSiteId: q.siteId,
      lineId: q.lineId,
      scope: scopeFor(principal, q.siteId),
      principal,
    };
  }

  private periodOut(p: Period) {
    return {
      year: p.year,
      quarter: p.quarter,
      siteId: p.requestedSiteId ?? null,
      lineId: p.lineId ?? null,
      /** 화면이 "내 범위"를 표시할 수 있게 */
      scope: p.principal.kind,
    };
  }

  /** 볼 수 있는 현장이 없을 때 — 오류가 아니라 **빈 대시보드**다. */
  private empty(p: Period, meta: { kind: 'above' | 'under' | 'engineer' }) {
    const base = {
      period: this.periodOut(p),
      documents: { action: 0, renewal: 0, normal: 0 },
      notices: [],
      monthly: { months: Array.from({ length: 12 }, (_, i) => i + 1), merit: [], demerit: [] },
    };
    if (meta.kind === 'engineer') return { ...base, ranking: { merit: [], demerit: [] }, byDuty: [] };
    if (meta.kind === 'under')
      return {
        ...base,
        ranking: { merit: [], demerit: [], total: [] },
        attendance: { days: [], worker: [], manager: [], engineer: [] },
        machines: { total: 0, byType: [], byContractor: [], contractorCount: 0, truncated: 0, target: 0, rate: 0 },
        risk: { noAccidentDays: { current: 0, target: 365, rate: 0 }, score: 0, level: 'good', merit: 0, demerit: 0, quarterly: [] },
        health: { focus: 0, cardioHigh: 0, findings: 0, target: 0, examined: 0 },
        committee: [1, 2, 3, 4].map((quarter) => ({ quarter, attendanceRate: 0, resolutions: 0, processed: 0 })),
        breakdown: { operationMonths: 3, career: [], tenure: [], age: [], position: [], weekday: [], time: [] },
      };
    return {
      ...base,
      attendance: { days: [], worker: [], manager: [], engineer: [] },
      machines: { total: 0, byType: [], byContractor: [], contractorCount: 0, truncated: 0, target: 0, rate: 0 },
      committee: [1, 2, 3, 4].map((quarter) => ({ quarter, attendanceRate: 0, resolutions: 0, processed: 0 })),
      health: { focus: 0, cardioHigh: 0, findings: 0, target: 0, examined: 0 },
      ranking: { merit: [], demerit: [], total: [] },
      risk: {
        noAccidentDays: { current: 0, target: 365, rate: 0 },
        score: 0,
        level: 'good',
        merit: 0,
        demerit: 0,
        quarterly: [],
      },
    };
  }

  /** 출역 그래프 구간 — 최근 7일 */
  private lastWeek(): [string, string] {
    const to = new Date();
    const from = new Date(to.getTime() - 6 * 86_400_000);
    return [from.toISOString().slice(0, 10), to.toISOString().slice(0, 10)];
  }

  /**
   * **캐시 키에 주체가 들어간다.** 안 넣으면 같은 조직·같은 기간이라는 이유로
   * 하수급사가 관리자의 캐시를 그대로 받는다 — 범위를 아무리 잘 걸어도 한 줄로 샌다.
   */
  private cached<T>(
    ctx: TenantCtx,
    kind: string,
    q: DashboardQuery,
    principal: Principal,
    load: () => Promise<T>,
  ) {
    const { year, quarter } = this.period(q, principal);
    const key =
      `${dashboardCachePrefix(ctx.orgId)}${kind}:${principalCacheKey(principal)}` +
      `:${year}:${quarter}:${q.siteId ?? 'all'}:${q.lineId ?? 'all'}`;
    return this.cache.wrap(key, CACHE_TTL, load);
  }
}

interface Period {
  year: number;
  quarter: number;
  requestedSiteId?: string;
  lineId?: string;
  /** null이면 볼 수 있는 현장이 없다 */
  scope: SiteScope | null;
  principal: Principal;
}

const toScoreInput = (r: { evlStatus: string; totalScore: number }): ScoreInput => ({
  plus: isPlus(r.evlStatus),
  totalScore: r.totalScore,
});

export { round2 };
